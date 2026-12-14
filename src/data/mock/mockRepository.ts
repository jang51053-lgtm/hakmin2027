import { AVATAR_SLOT_KEYS, PREMIUM_AVATAR_PARTS, avatarPartForProduct, resolveAvatar, type AvatarAppearance } from '../avatar'
import { EXTRA_TAX_KEYS, FINE_POLICY_KEYS, POLICY_DEFS, POLICY_KEYS, defaultPolicies, formatPolicy, hasExtraTaxLaw, type ExtraTaxKey, type FinePolicyKey, type Policies, type PolicyKey } from '../policies'
import { DataError, type DataRepository } from '../repository'
import {
  PERMISSION_KEYS,
  REMOVAL_LABEL,
  TALENTS,
  VOTE_LABEL,
  type GrowthBoard,
  type GrowthStamp,
  type Praise,
  type StampKind,
  type StampResult,
  type Talent,
  type AssemblyView,
  type Bill,
  type BillView,
  type Complaint,
  type ExecutiveOrder,
  type ExtraTaxView,
  type Poll,
  type ProposeBillInput,
  type UpdateBillInput,
  type VoteChoice,
  type AccountRef,
  type AdjustRequest,
  type LottoRound,
  type Quest,
  type ShopItem,
  type Stock,
  type Law,
  type LedgerTransaction,
  type MyAccount,
  type Party,
  type PartyFunding,
  type Permission,
  type Position,
  type RemovalTarget,
  type Session,
  type Student,
  type TeacherSettings,
} from '../types'
import {
  advanceMarketDraft,
  applyAdjust,
  balanceOf,
  buildPayroll,
  closeQuestDraft,
  collectMonthlyTaxes,
  dueMonthlyTaxes,
  enforceArrears,
  extraTaxRate,
  inArrears,
  isDuplicate,
  minBalanceSince,
  post,
  sameAccount,
  seoulDate,
  settleDue,
  studentBalance,
  studentRef,
  treasuryBalance,
  ymd,
} from './economy'
import { DB_VERSION, DEFAULT_PIN, MOCK_TEACHER, createSeedDb, partySubsidyArticle, type MockDb } from './seed'

/** 한 레벨에 필요한 칸 — D-024 */
const GROWTH_SLOTS = 12

const SESSION_KEY = 'hakmin2027.mock.session'
const DB_KEY = 'hakmin2027.mock.db'

/** 네트워크처럼 보이도록 약간 기다린다 (로딩 화면 확인용). 서버에서는 끈다 */
let delayOn = true
export function setMockDelay(on: boolean) {
  delayOn = on
}
const delay = (ms = 120): Promise<void> => (delayOn ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve())

/** 저장 장소. 브라우저는 localStorage, 서버는 요청마다 메모리 */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export interface MockOptions {
  storage?: StorageLike
  /** 서버: 세션은 Supabase 로그인에서 확인해 넣으므로 그대로 믿는다 */
  trustSession?: boolean
}
const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

const isWholeWon = (n: number) => Number.isInteger(n) && n > 0 && n <= 100_000_000

const latestFirst = (list: LedgerTransaction[], limit: number) =>
  [...list].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)

const subsidyMonth = () => seoulDate().slice(0, 7)
const subsidyKey = (partyId: string, month: string) => `subsidy:grant:${partyId}:${month}`
const partyRef = (partyId: string): AccountRef => ({ kind: 'party', partyId })
const currentPartyMembers = (db: MockDb, party: Party) => db.students.filter((student) => party.members.includes(student.id))
const subsidyAmount = (db: MockDb, party: Party) =>
  db.policies['party.subsidyBase'] + db.policies['party.subsidyPerMember'] * currentPartyMembers(db, party).length

function upgradeDb(data: Omit<MockDb, 'version'> & { version: number }): MockDb | null {
  if (!Array.isArray(data?.students) || !Array.isArray(data.ledger)) return null
  if (data.version === DB_VERSION) return { ...data, version: DB_VERSION }
  if (![6, 7, 8, 9].includes(data.version) || !Array.isArray(data.laws) || !data.policies || !data.settings) return null

  const revision = { at: now(), by: '시스템', summary: '정당 보조금 조항 추가' }
  const assemblyLaw = data.laws.find((law) => law.id === 'assembly')
  if (data.version === 6 && assemblyLaw) {
    if (!assemblyLaw.articles.some((article) => article.id === partySubsidyArticle.id)) {
      assemblyLaw.articles.push({ ...partySubsidyArticle })
      assemblyLaw.revisions.unshift(revision)
    }
  } else if (data.version === 6) {
    data.laws.push({ id: 'party-subsidy', kind: 'law', title: '정당 보조금법', articles: [{ ...partySubsidyArticle }], revisions: [revision] })
  }

  return {
    ...data,
    version: DB_VERSION,
    policies: { ...defaultPolicies(), ...data.policies },
    settings: { ...data.settings, extraTaxEnabled: data.settings.extraTaxEnabled ?? {} },
    monthlyTaxRuns: data.monthlyTaxRuns ?? [],
    avatars: data.avatars ?? {},
  }
}

/**
 * 가짜 데이터 창구. 브라우저 localStorage에 저장한다 (기기마다 따로).
 * 권한 검사와 돈 규칙은 여기서 지킨다. Supabase 구현에서는 RLS·RPC가 같은 일을 한다.
 */
export class MockRepository implements DataRepository {
  private store: StorageLike
  private trustSession: boolean
  private db: MockDb

  constructor(opts: MockOptions = {}) {
    this.store = opts.storage ?? localStorage
    this.trustSession = !!opts.trustSession
    this.db = this.load()
  }

  /** 한 번에 하나씩 (브라우저 탭끼리). 서버는 요청마다 따로라 그냥 실행한다 */
  private lock<T>(fn: () => T): Promise<T> {
    const locks = globalThis.navigator?.locks
    return locks ? locks.request(DB_KEY, fn) : Promise.resolve().then(fn)
  }

  // ── 저장
  private load(): MockDb {
    try {
      const raw = this.store.getItem(DB_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        const upgraded = upgradeDb(parsed)
        if (upgraded) {
          if (parsed.version !== DB_VERSION) this.store.setItem(DB_KEY, JSON.stringify(upgraded))
          return upgraded
        }
      }
    } catch {
      /* 깨진 저장값은 새로 만든다 */
    }
    const fresh = createSeedDb()
    this.store.setItem(DB_KEY, JSON.stringify(fresh))
    return fresh
  }

  /** 변경을 한 번에 적용한다. 실패하면 저장하지 않는다. */
  private mutate<T>(fn: (db: MockDb) => T): T {
    const draft = structuredClone(this.db)
    const result = fn(draft)
    this.store.setItem(DB_KEY, JSON.stringify(draft))
    this.db = draft
    return result
  }

  private async settleMonthlyTaxes() {
    const today = seoulDate()
    if (dueMonthlyTaxes(this.db, today).length === 0) return
    await this.lock(() => {
      this.db = this.load()
      if (dueMonthlyTaxes(this.db, today).length > 0) this.mutate((db) => collectMonthlyTaxes(db, today))
    })
  }

  // ── 세션과 권한
  private readSession(): Session | null {
    try {
      const raw = this.store.getItem(SESSION_KEY)
      if (!raw) return null
      try {
        const s = JSON.parse(raw) as Session | null
        if (s?.role === 'teacher' && (this.trustSession || s.email === MOCK_TEACHER.email)) return s
        if (s?.role === 'student' && this.db.students.some((student) => student.id === s.studentId)) return s
      } catch {
        // 읽을 수 없는 값도 무효 세션으로 정리한다.
      }
      this.store.removeItem(SESSION_KEY)
    } catch {
      // 브라우저가 저장소 접근을 막으면 로그아웃 상태로 처리한다.
    }
    return null
  }

  private requireSession(): Session {
    const s = this.readSession()
    if (!s) throw new DataError('auth', '로그인이 필요해요.')
    return s
  }

  private requireTeacher() {
    const s = this.requireSession()
    if (s.role !== 'teacher') throw new DataError('forbidden', '선생님만 할 수 있어요.')
    return s
  }

  private requireStudent() {
    const s = this.requireSession()
    if (s.role !== 'student') throw new DataError('forbidden', '학생 계정에서만 할 수 있어요.')
    return s
  }

  private permissionsOf(studentId: string): Permission[] {
    return this.permissionsOfIn(this.db, studentId)
  }

  /** 교사 또는 해당 권한을 가진 학생 */
  private requirePermission(perm: Permission) {
    const s = this.requireSession()
    if (s.role === 'teacher') return s
    if (!this.permissionsOf(s.studentId).includes(perm)) throw new DataError('forbidden', '이 일을 할 권한이 없어요.')
    return s
  }

  private actorName(s: Session) {
    return s.role === 'teacher' ? '교사' : s.name
  }

  private findStudent(db: MockDb, id: string) {
    const st = db.students.find((s) => s.id === id)
    if (!st) throw new DataError('invalid', '학생을 찾을 수 없어요.')
    return st
  }

  // ── 로그인
  async getSession() {
    await delay(40)
    const session = this.readSession()
    if (session) await this.settleMonthlyTaxes()
    return session
  }

  async signIn(loginIdOrEmail: string, password: string) {
    await delay()
    const id = loginIdOrEmail.trim()
    let session: Session | null = null
    if (id === MOCK_TEACHER.email && password === MOCK_TEACHER.password) {
      session = { role: 'teacher', name: MOCK_TEACHER.name, email: MOCK_TEACHER.email }
    } else {
      const st = this.db.students.find((s) => s.loginId === id)
      if (st && this.db.secrets[st.id]?.password === password) {
        session = { role: 'student', studentId: st.id, name: st.name, loginId: st.loginId }
      }
    }
    if (!session) throw new DataError('auth', '아이디 또는 비밀번호가 맞지 않아요.')
    await this.settleMonthlyTaxes()
    this.store.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  async signOut() {
    await delay(40)
    this.store.removeItem(SESSION_KEY)
  }

  // ── 내 계정
  async getMyAccount(): Promise<MyAccount> {
    await delay()
    const s = this.requireStudent()
    const student = this.findStudent(this.db, s.studentId)
    const secret = this.db.secrets[s.studentId]
    const assignments = this.db.assignments
      .filter((a) => a.studentId === s.studentId && !a.endedAt)
      .flatMap((assignment) => {
        const position = this.db.positions.find((p) => p.id === assignment.positionId)
        return position ? [{ assignment, position }] : []
      })
    return {
      student,
      mustChangePassword: secret.mustChangePassword,
      pinIsDefault: secret.pin === DEFAULT_PIN,
      pinLocked: secret.pinFails >= 5,
      assignments,
      permissions: this.permissionsOf(s.studentId),
    }
  }

  async getMyPermissions(): Promise<Permission[]> {
    await delay(40)
    const s = this.requireSession()
    return s.role === 'teacher' ? [...PERMISSION_KEYS] : this.permissionsOf(s.studentId)
  }

  async changeMyPassword(current: string, next: string) {
    await delay()
    const s = this.requireStudent()
    if (this.db.secrets[s.studentId].password !== current) throw new DataError('invalid', '지금 비밀번호가 맞지 않아요.')
    if (next.length < 6) throw new DataError('invalid', '새 비밀번호는 6자 이상으로 정해 주세요.')
    if (next === current) throw new DataError('invalid', '지금과 다른 비밀번호로 정해 주세요.')
    this.mutate((db) => {
      db.secrets[s.studentId].password = next
      db.secrets[s.studentId].mustChangePassword = false
    })
  }

  async changeMyPin(password: string, pin: string) {
    await delay()
    const s = this.requireStudent()
    if (this.db.secrets[s.studentId].password !== password) throw new DataError('invalid', '로그인 비밀번호가 맞지 않아요.')
    if (!/^\d{4}$/.test(pin)) throw new DataError('invalid', 'PIN은 숫자 4자리예요.')
    if (pin === DEFAULT_PIN) throw new DataError('invalid', '0000이 아닌 숫자로 정해 주세요.')
    this.mutate((db) => {
      db.secrets[s.studentId].pin = pin
      db.secrets[s.studentId].pinFails = 0
    })
  }

  // ── 학생 계정 (교사)
  async listStudents() {
    await delay()
    this.requireSession()
    return [...this.db.students].sort((a, b) => a.number - b.number)
  }

  async createStudents(rows: { number: number; name: string }[], initialPassword: string) {
    await delay()
    this.requireTeacher()
    if (initialPassword.length < 6) throw new DataError('invalid', '초기 비밀번호는 6자 이상이에요. (예: 숫자 6자리)')
    if (rows.length === 0) throw new DataError('invalid', '추가할 학생이 없어요.')
    return this.mutate((db) => {
      const created: Student[] = []
      for (const r of rows) {
        const name = r.name.trim()
        if (!Number.isInteger(r.number) || r.number < 1 || r.number > 99) throw new DataError('invalid', `번호 ${r.number}는 1~99 사이여야 해요.`)
        if (!name) throw new DataError('invalid', `${r.number}번 이름이 비어 있어요.`)
        const loginId = `${db.settings.loginPrefix}${String(r.number).padStart(2, '0')}`
        if (db.students.some((s) => s.loginId === loginId)) throw new DataError('invalid', `${loginId} 아이디가 이미 있어요.`)
        const st: Student = { id: newId(), loginId, number: r.number, name }
        db.students.push(st)
        db.secrets[st.id] = { password: initialPassword, pin: DEFAULT_PIN, mustChangePassword: true, pinFails: 0 }
        created.push(st)
      }
      return created
    })
  }

  async updateStudent(id: string, patch: Partial<Pick<Student, 'name' | 'talent' | 'noVote'>>) {
    await delay()
    this.requireTeacher()
    if (patch.name !== undefined && !patch.name.trim()) throw new DataError('invalid', '이름을 입력하세요.')
    if (patch.talent && !TALENTS.includes(patch.talent)) throw new DataError('invalid', '재능을 다시 고르세요.')
    this.mutate((db) => {
      const st = this.findStudent(db, id)
      if (patch.name !== undefined) st.name = patch.name.trim()
      if ('talent' in patch) st.talent = patch.talent
      if (patch.noVote !== undefined) st.noVote = patch.noVote
    })
  }

  async resetStudentPassword(id: string, initialPassword: string) {
    await delay()
    this.requireTeacher()
    if (initialPassword.length < 6) throw new DataError('invalid', '초기 비밀번호는 6자 이상이에요. (예: 숫자 6자리)')
    this.mutate((db) => {
      this.findStudent(db, id)
      db.secrets[id].password = initialPassword
      db.secrets[id].mustChangePassword = true
    })
  }

  async resetStudentPin(id: string) {
    await delay()
    this.requireTeacher()
    this.mutate((db) => {
      this.findStudent(db, id)
      db.secrets[id].pin = DEFAULT_PIN
      db.secrets[id].pinFails = 0
    })
  }

  // ── 직책
  async listPositions() {
    await delay()
    return [...this.db.positions]
  }

  async savePosition(p: Omit<Position, 'id'> & { id?: string }) {
    await delay()
    this.requireTeacher()
    const name = p.name.trim()
    if (!name) throw new DataError('invalid', '직책 이름을 입력하세요.')
    const permissions = p.permissions.filter((k) => PERMISSION_KEYS.includes(k))
    return this.mutate((db) => {
      if (db.positions.some((x) => x.name === name && x.id !== p.id)) throw new DataError('invalid', '같은 이름의 직책이 있어요.')
      const next: Position = { id: p.id ?? newId(), name, alias: p.alias?.trim() || undefined, permissions, salaryPolicy: p.salaryPolicy, isDuty: p.isDuty || undefined }
      const i = db.positions.findIndex((x) => x.id === next.id)
      if (i >= 0) db.positions[i] = next
      else db.positions.push(next)
      return next
    })
  }

  async deletePosition(id: string) {
    await delay()
    this.requireTeacher()
    if (this.db.assignments.some((a) => a.positionId === id && !a.endedAt)) {
      throw new DataError('invalid', '지금 이 직책을 맡은 학생이 있어요. 먼저 회수하세요.')
    }
    this.mutate((db) => {
      db.positions = db.positions.filter((p) => p.id !== id)
    })
  }

  async listAssignments(opts?: { includeEnded?: boolean }) {
    await delay()
    this.requireSession()
    return this.db.assignments.filter((a) => opts?.includeEnded || !a.endedAt)
  }

  /** 교사는 모든 직책, 시민의무 배정 권한(환경부 장관 등)은 시민의무만 */
  private requireAssigner(positionId: string) {
    const pos = this.db.positions.find((p) => p.id === positionId)
    if (!pos) throw new DataError('invalid', '직책을 찾을 수 없어요.')
    if (pos.isDuty) this.requirePermission('duty.assign')
    else this.requireTeacher()
  }

  async assignPosition(studentId: string, positionId: string, scope?: string) {
    await delay()
    this.requireAssigner(positionId)
    return this.mutate((db) => {
      this.findStudent(db, studentId)
      if (db.assignments.some((a) => a.studentId === studentId && a.positionId === positionId && !a.endedAt)) {
        throw new DataError('invalid', '이미 이 직책을 맡고 있어요.')
      }
      const a = { id: newId(), studentId, positionId, scope: scope?.trim() || undefined, startedAt: now() }
      db.assignments.push(a)
      return a
    })
  }

  async endAssignment(assignmentId: string) {
    await delay()
    const target = this.db.assignments.find((x) => x.id === assignmentId)
    if (!target) throw new DataError('invalid', '임기를 찾을 수 없어요.')
    this.requireAssigner(target.positionId)
    this.mutate((db) => {
      const a = db.assignments.find((x) => x.id === assignmentId)
      if (!a || a.endedAt) throw new DataError('invalid', '이미 끝난 임기예요.')
      a.endedAt = now()
    })
  }

  // ── 지갑과 국고
  async getMyWallet(limit = 20) {
    await delay()
    const s = this.requireStudent()
    await this.settleMonthlyTaxes()
    return this.walletOf(s.studentId, limit)
  }

  private walletOf(studentId: string, limit: number) {
    const me: AccountRef = { kind: 'student', studentId }
    const mine = this.db.ledger.filter((t) => sameAccount(t.to, me) || sameAccount(t.from, me))
    return { balance: balanceOf(this.db.ledger, me), recent: latestFirst(mine, limit) }
  }

  async getTreasury() {
    await delay()
    const s = this.requireSession()
    await this.settleMonthlyTaxes()
    const t: AccountRef = { kind: 'treasury' }
    const canSee = s.role === 'teacher' || this.permissionsOf(s.studentId).includes('treasury.manage')
    return {
      balance: balanceOf(this.db.ledger, t),
      ratio: this.db.settings.treasuryRatio,
      base: this.db.settings.treasuryBase,
      recent: canSee ? latestFirst(this.db.ledger.filter((x) => sameAccount(x.to, t) || sameAccount(x.from, t)), 30) : undefined,
    }
  }

  async listBalances() {
    await delay()
    // 개인 잔액·체납액은 본인과 교사만 본다 (D-012)
    this.requireTeacher()
    return Object.fromEntries(this.db.students.map((s) => [s.id, balanceOf(this.db.ledger, { kind: 'student', studentId: s.id })]))
  }

  async getStudentLedger(studentId: string, limit = 50) {
    await delay()
    this.requireTeacher()
    return this.walletOf(studentId, limit)
  }

  async listLedger(limit = 100) {
    await delay()
    this.requireTeacher()
    return latestFirst(this.db.ledger, limit)
  }

  async adjustBalance(req: AdjustRequest) {
    await delay()
    const s = this.requireTeacher()
    // 같은 요청은 한 번만 (버튼을 두 번 눌러도 안전)
    const dup = this.db.ledger.find((t) => t.requestId === req.requestId)
    if (dup) return dup
    if (!isWholeWon(req.amount)) throw new DataError('invalid', '금액은 1원 이상의 정수로 입력하세요.')
    const reason = req.reason.trim()
    if (!reason) throw new DataError('invalid', '사유를 꼭 적어 주세요.')

    return this.mutate((db) => {
      const st = this.findStudent(db, req.studentId)
      const student: AccountRef = { kind: 'student', studentId: st.id }
      let from: AccountRef
      let to: AccountRef
      if (req.direction === 'give') {
        from = req.source === 'treasury' ? { kind: 'treasury' } : { kind: 'issuance' }
        to = student
        if (req.source === 'treasury' && balanceOf(db.ledger, from) < req.amount) {
          throw new DataError('invalid', '국고가 부족해요.')
        }
      } else {
        // 회수는 정부 부과라 마이너스가 될 수 있다. 단 마이너스 한도까지 (D-013)
        from = student
        to = { kind: 'treasury' }
        const after = balanceOf(db.ledger, student) - req.amount
        if (after < -db.settings.minusLimit) {
          throw new DataError('invalid', `마이너스 한도(-${db.settings.minusLimit.toLocaleString('ko-KR')}원)를 넘어요.`)
        }
      }
      const tx: LedgerTransaction = {
        id: newId(),
        requestId: req.requestId,
        at: now(),
        from,
        to,
        amount: req.amount,
        reason,
        category: 'manual',
        by: this.actorName(s),
      }
      db.ledger.push(tx)
      // 회수로 마이너스가 되면 체납 처리 (주식 강제 매도, 사용권 청산, 정기예금 해지)
      if (req.direction === 'take') enforceArrears(db, st.id)
      return tx
    })
  }

  // ───────────────────────── 3단계: 학민증권 ─────────────────────────

  /** 서버 예약 작업 대신: 읽을 때 만기·마감을 처리한다 */
  private settle() {
    this.mutate(settleDue)
  }

  /** 학생이 스스로 쓰는 돈: 체납 중이거나 잔액이 모자라면 거절 (D-012) */
  private requireSpend(db: MockDb, studentId: string, amount: number) {
    if (inArrears(db, studentId)) throw new DataError('invalid', '체납 중에는 쓸 수 없어요. 의뢰·상시 과제로 먼저 갚아요.')
    if (studentBalance(db, studentId) < amount) throw new DataError('invalid', '잔액이 모자라요.')
  }

  async getClassGoals() {
    await delay()
    this.requireSession()
    this.settle()
    let totalArrears = 0
    for (const s of this.db.students) totalArrears += Math.max(0, -studentBalance(this.db, s.id))
    return {
      treasury: treasuryBalance(this.db),
      ratio: this.db.settings.treasuryRatio,
      totalSavings: this.db.deposits.filter((d) => d.status === 'active').reduce((sum, d) => sum + d.principal, 0),
      totalArrears,
    }
  }

  // 정기예금·이자
  async listMyDeposits() {
    await delay()
    const s = this.requireStudent()
    this.settle()
    return this.db.deposits.filter((d) => d.studentId === s.studentId).sort((a, b) => b.startAt.localeCompare(a.startAt))
  }

  async openDeposit(requestId: string, amount: number, weeks: 2 | 4) {
    await delay()
    const s = this.requireStudent()
    if (isDuplicate(this.db, requestId)) return this.db.deposits.filter((d) => d.studentId === s.studentId).at(-1)!
    if (!isWholeWon(amount)) throw new DataError('invalid', '금액은 1원 이상의 정수로 입력하세요.')
    if (weeks !== 2 && weeks !== 4) throw new DataError('invalid', '기간은 2주나 4주예요.')
    return this.mutate((db) => {
      this.requireSpend(db, s.studentId, amount)
      const start = new Date()
      const end = new Date(start.getTime() + weeks * 7 * 86_400_000)
      const d = {
        id: newId(),
        studentId: s.studentId,
        principal: amount,
        weeks,
        ratePct: weeks === 2 ? db.policies['interest.term2w'] : db.policies['interest.term4w'],
        startAt: start.toISOString(),
        maturesAt: end.toISOString(),
        status: 'active' as const,
      }
      db.deposits.push(d)
      post(db, { requestId, from: studentRef(s.studentId), to: { kind: 'deposit' }, amount, reason: `정기예금 ${weeks}주 가입`, category: 'deposit', by: s.name })
      return d
    })
  }

  async cancelDeposit(id: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const d = db.deposits.find((x) => x.id === id && x.studentId === s.studentId)
      if (!d || d.status !== 'active') throw new DataError('invalid', '해지할 수 있는 예금이 아니에요.')
      d.status = 'cancelled'
      d.closedAt = now()
      d.interestPaid = 0
      post(db, { from: { kind: 'deposit' }, to: studentRef(s.studentId), amount: d.principal, reason: `정기예금 ${d.weeks}주 중도 해지 (이자 없음)`, category: 'deposit', by: s.name })
    })
  }

  private interestPlan(db: MockDb) {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
    const rate = db.policies['interest.free']
    return db.students.map((st) => {
      const minBalance = minBalanceSince(db, st.id, since)
      return { studentId: st.id, name: st.name, minBalance, interest: minBalance > 0 ? Math.floor((minBalance * rate) / 100) : 0 }
    })
  }

  private canPayInterest(db: MockDb) {
    const last = db.economy.lastInterestAt
    return !last || Date.now() - new Date(last).getTime() >= 6 * 86_400_000
  }

  async getInterestStatus() {
    await delay()
    const s = this.requireSession()
    const manager = s.role === 'teacher' || this.permissionsOf(s.studentId).includes('treasury.manage')
    const plan = manager ? this.interestPlan(this.db) : undefined
    return {
      ratePct: this.db.policies['interest.free'],
      lastPaidAt: this.db.economy.lastInterestAt,
      canPay: this.canPayInterest(this.db),
      // 학생별 내역은 교사만, 은행 총재는 합계만 (개인 잔액 보호)
      preview: s.role === 'teacher' ? plan : undefined,
      totalPreview: plan?.reduce((sum, p) => sum + p.interest, 0),
    }
  }

  async payWeeklyInterest() {
    await delay()
    const s = this.requirePermission('treasury.manage')
    return this.mutate((db) => {
      if (!this.canPayInterest(db)) throw new DataError('invalid', '이번 주 이자는 이미 지급했어요.')
      const plan = this.interestPlan(db).filter((p) => p.interest > 0)
      const total = plan.reduce((sum, p) => sum + p.interest, 0)
      if (treasuryBalance(db) < total) throw new DataError('invalid', '국고가 부족해서 이자를 줄 수 없어요.')
      for (const p of plan) {
        post(db, { from: { kind: 'treasury' }, to: studentRef(p.studentId), amount: p.interest, reason: `자유입출금 주간 이자 ${db.policies['interest.free']}% (최저 잔액 ${p.minBalance.toLocaleString('ko-KR')}원)`, category: 'interest', by: this.actorName(s) })
      }
      db.economy.lastInterestAt = now()
      return total
    })
  }

  // 월급
  async previewPayroll() {
    await delay()
    this.requirePermission('treasury.manage')
    return buildPayroll(this.db)
  }

  async runPayroll(adjust: Record<string, { hold?: boolean; reduce?: number; note?: string }>) {
    await delay()
    const s = this.requirePermission('treasury.manage')
    for (const [, a] of Object.entries(adjust)) {
      if ((a.hold || (a.reduce ?? 0) > 0) && !a.note?.trim()) throw new DataError('invalid', '보류·감액에는 사유를 꼭 적어 주세요.')
    }
    return this.mutate((db) => {
      const preview = buildPayroll(db)
      if (preview.alreadyPaid) throw new DataError('invalid', '이번 기간 월급은 이미 지급했어요.')
      const lines = preview.lines.map((l) => applyAdjust(l, preview.taxPct, adjust[l.studentId]))
      const total = lines.reduce((sum, l) => sum + (l.hold ? 0 : l.gross - l.reduce), 0)
      if (treasuryBalance(db) < total) throw new DataError('invalid', `국고가 부족해서 월급 지급을 보류해요. (필요 ${total.toLocaleString('ko-KR')}원)`)
      const period = `${preview.periodStart.slice(5)}~${preview.periodEnd.slice(5)}`
      for (const l of lines) {
        if (l.hold) continue
        const me = studentRef(l.studentId)
        post(db, { from: { kind: 'treasury' }, to: me, amount: l.gross - l.reduce, reason: `월급 (${period})${l.reduce ? ` 감액 ${l.reduce.toLocaleString('ko-KR')}원` : ''}`, category: 'salary', by: this.actorName(s) })
        post(db, { from: me, to: { kind: 'treasury' }, amount: l.tax, reason: `소득세 ${preview.taxPct}%`, category: 'tax', by: '자동' })
      }
      db.payrollRuns.push({ id: newId(), periodStart: preview.periodStart, periodEnd: preview.periodEnd, paidAt: now(), lines })
      return lines.filter((l) => !l.hold).length
    })
  }

  async listMyPayslips() {
    await delay()
    const s = this.requireStudent()
    return this.db.payrollRuns
      .flatMap((r) => {
        const line = r.lines.find((l) => l.studentId === s.studentId)
        return line ? [{ runId: r.id, periodStart: r.periodStart, periodEnd: r.periodEnd, paidAt: r.paidAt, line }] : []
      })
      .reverse()
  }

  // 상점·보관함
  async listShopItems() {
    await delay()
    const s = this.requireSession()
    return this.db.shopItems.filter((i) => s.role === 'teacher' || i.active)
  }

  async saveShopItem(item: Omit<ShopItem, 'id'> & { id?: string }) {
    await delay()
    this.requireTeacher()
    if (item.avatarPartId && (item.kind !== 'avatar' || !PREMIUM_AVATAR_PARTS.some((part) => part.id === item.avatarPartId))) {
      throw new DataError('invalid', '상점에서 판매할 아바타 파츠를 확인해 주세요.')
    }
    if (!item.name.trim()) throw new DataError('invalid', '물건 이름을 입력하세요.')
    if (!isWholeWon(item.price)) throw new DataError('invalid', '가격은 1원 이상의 정수예요.')
    if (item.stock !== null && (!Number.isInteger(item.stock) || item.stock < 0)) throw new DataError('invalid', '수량은 0 이상의 정수예요.')
    return this.mutate((db) => {
      const next: ShopItem = { ...item, id: item.id ?? newId(), name: item.name.trim(), icon: item.icon.trim() || '🎁', desc: item.desc?.trim() || undefined }
      const i = db.shopItems.findIndex((x) => x.id === next.id)
      if (i >= 0) db.shopItems[i] = next
      else db.shopItems.push(next)
      return next
    })
  }

  async buyItem(requestId: string, itemId: string) {
    await delay()
    const s = this.requireStudent()
    await this.settleMonthlyTaxes()
    const previous = this.db.ledger.find((entry) => entry.requestId === requestId)
    if (previous) {
      const receipt = this.db.inventory.find((item) => item.id === previous.id && item.studentId === s.studentId && item.itemId === itemId)
        ?? this.db.inventory.find((item) => item.studentId === s.studentId && item.itemId === itemId && previous.category === 'shop' && sameAccount(previous.from, studentRef(s.studentId)) && Math.abs(Date.parse(item.boughtAt) - Date.parse(previous.at)) < 1000)
      if (receipt) return receipt
      throw new DataError('invalid', '이 결제 요청은 이미 처리됐어요.')
    }
    return this.mutate((db) => {
      const item = db.shopItems.find((i) => i.id === itemId && i.active)
      if (!item) throw new DataError('invalid', '지금 팔지 않는 물건이에요.')
      const avatarPart = avatarPartForProduct(item)
      if (avatarPart && this.ownedAvatarParts(db, s.studentId).includes(avatarPart.id)) {
        throw new DataError('invalid', '이미 보관함에 있는 아바타 파츠예요.')
      }
      if (item.stock !== null && item.stock <= 0) throw new DataError('invalid', '다 팔렸어요.')
      const taxPct = extraTaxRate(db, 'tax.consumption')
      const taxPaid = Math.floor(item.price * taxPct / 100)
      this.requireSpend(db, s.studentId, item.price + taxPaid)
      const purchase = post(db, { requestId, from: studentRef(s.studentId), to: { kind: 'treasury' }, amount: item.price, reason: `상점 구매: ${item.name}`, category: 'shop', by: s.name })!
      post(db, { requestId: `tax:consumption:${requestId}`, from: studentRef(s.studentId), to: { kind: 'treasury' }, amount: taxPaid, reason: `소비세 ${taxPct}%: ${item.name}`, category: 'tax', by: '자동' })
      if (item.stock !== null) item.stock -= 1
      const inv = { id: purchase.id, studentId: s.studentId, itemId: item.id, name: item.name, icon: item.icon, kind: item.kind, avatarPartId: avatarPart?.id ?? (item.kind === 'avatar' ? '' : undefined), price: item.price, taxPaid, boughtAt: purchase.at }
      db.inventory.push(inv)
      return inv
    })
  }

  async listMyInventory() {
    await delay()
    const s = this.requireStudent()
    return this.db.inventory.filter((i) => i.studentId === s.studentId).sort((a, b) => b.boughtAt.localeCompare(a.boughtAt))
  }

  async useItem(id: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const inv = db.inventory.find((i) => i.id === id && i.studentId === s.studentId)
      if (!inv || inv.kind !== 'ticket' || inv.usedAt || inv.liquidatedAt) throw new DataError('invalid', '쓸 수 있는 사용권이 아니에요.')
      inv.usedAt = now()
    })
  }

  // 의뢰사무소
  private canManageQuest(q: Quest) {
    const s = this.requireSession()
    if (s.role === 'teacher') return s
    if (q.poster.kind === 'student' && q.poster.studentId === s.studentId) return s
    if (this.permissionsOf(s.studentId).includes('quest.confirm')) return s
    throw new DataError('forbidden', '이 의뢰를 관리할 권한이 없어요.')
  }

  private findQuest(db: MockDb, id: string) {
    const q = db.quests.find((x) => x.id === id)
    if (!q) throw new DataError('invalid', '의뢰를 찾을 수 없어요.')
    return q
  }

  /** 모집 의뢰에 빈자리가 생기면 대기 1번이 들어간다 */
  private promoteWaiting(q: Quest) {
    if (q.kind !== 'recruit' || !q.capacity) return
    const active = q.entries.filter((e) => e.status === 'joined' || e.status === 'submitted' || e.status === 'done').length
    if (active >= q.capacity) return
    const next = q.entries.find((e) => e.status === 'waiting')
    if (next) {
      next.status = 'joined'
      next.at = now()
    }
  }

  async listQuests() {
    await delay()
    this.requireSession()
    this.settle()
    return [...this.db.quests].sort((a, b) => Number(!!a.closed) - Number(!!b.closed) || b.createdAt.localeCompare(a.createdAt))
  }

  async saveQuest(q: Pick<Quest, 'title' | 'desc' | 'reward' | 'kind' | 'capacity' | 'deadline'>) {
    await delay()
    const s = this.requirePermission('quest.post')
    if (!q.title.trim()) throw new DataError('invalid', '의뢰 제목을 입력하세요.')
    if (!isWholeWon(q.reward)) throw new DataError('invalid', '보상은 1원 이상의 정수예요.')
    if (q.kind === 'recruit' && (!Number.isInteger(q.capacity) || q.capacity! < 1 || q.capacity! > 30)) throw new DataError('invalid', '모집 인원은 1~30명이에요.')
    if (s.role === 'student' && q.kind !== 'recruit') throw new DataError('invalid', '학생은 모집 의뢰만 올릴 수 있어요.')
    if (q.deadline && q.deadline < ymd(new Date())) throw new DataError('invalid', '마감일이 이미 지났어요.')
    return this.mutate((db) => {
      const quest: Quest = {
        id: newId(),
        title: q.title.trim(),
        desc: q.desc.trim(),
        reward: q.reward,
        kind: q.kind,
        capacity: q.kind === 'recruit' ? q.capacity : undefined,
        deadline: q.deadline || undefined,
        poster: s.role === 'teacher' ? { kind: 'teacher' } : { kind: 'student', studentId: s.studentId, name: s.name },
        createdAt: now(),
        entries: [],
      }
      // 학생 의뢰는 보상을 미리 보관금으로 빼 둔다 (D-011)
      if (s.role === 'student') {
        const total = q.reward * q.capacity!
        this.requireSpend(db, s.studentId, total)
        post(db, { from: studentRef(s.studentId), to: { kind: 'escrow' }, amount: total, reason: `의뢰 보관금: ${quest.title}`, category: 'quest', by: s.name })
      }
      db.quests.push(quest)
      return quest
    })
  }

  async joinQuest(questId: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      if (q.closed) throw new DataError('invalid', '마감된 의뢰예요.')
      if (q.kind !== 'recruit') throw new DataError('invalid', '상시 과제는 신청 없이 결과를 제출해요.')
      if (q.poster.kind === 'student' && q.poster.studentId === s.studentId) throw new DataError('invalid', '내가 올린 의뢰예요.')
      if (q.entries.some((e) => e.studentId === s.studentId && ['joined', 'waiting', 'submitted', 'done'].includes(e.status))) {
        throw new DataError('invalid', '이미 신청했어요.')
      }
      const active = q.entries.filter((e) => e.status === 'joined' || e.status === 'submitted' || e.status === 'done').length
      q.entries.push({ id: newId(), studentId: s.studentId, status: active < (q.capacity ?? 0) ? 'joined' : 'waiting', at: now() })
    })
  }

  async cancelQuestEntry(questId: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      const e = q.entries.find((x) => x.studentId === s.studentId && (x.status === 'joined' || x.status === 'waiting' || x.status === 'submitted'))
      if (!e) throw new DataError('invalid', '취소할 신청이 없어요.')
      const wasIn = e.status !== 'waiting'
      e.status = 'cancelled'
      e.reason = '스스로 취소'
      e.at = now()
      if (wasIn) this.promoteWaiting(q)
    })
  }

  async submitQuest(questId: string, note: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      if (q.closed) throw new DataError('invalid', '마감된 의뢰예요.')
      if (q.kind === 'standing') {
        if (q.entries.some((e) => e.studentId === s.studentId && e.status === 'submitted')) throw new DataError('invalid', '확인을 기다리는 제출이 있어요.')
        q.entries.push({ id: newId(), studentId: s.studentId, status: 'submitted', note: note.trim() || undefined, at: now() })
      } else {
        const e = q.entries.find((x) => x.studentId === s.studentId && x.status === 'joined')
        if (!e) throw new DataError('invalid', '참여 중일 때만 완료를 알릴 수 있어요.')
        e.status = 'submitted'
        e.note = note.trim() || undefined
        e.at = now()
      }
    })
  }

  async judgeQuestEntry(questId: string, entryId: string, result: 'done' | 'failed', reason?: string) {
    await delay()
    const q0 = this.findQuest(this.db, questId)
    const s = this.canManageQuest(q0)
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      const e = q.entries.find((x) => x.id === entryId)
      if (!e || (e.status !== 'submitted' && e.status !== 'joined')) throw new DataError('invalid', '판정할 수 있는 참여가 아니에요.')
      if (s.role === 'student' && e.studentId === s.studentId) throw new DataError('invalid', '내 참여는 내가 판정할 수 없어요.')
      if (result === 'done') {
        const from: AccountRef = q.poster.kind === 'teacher' ? { kind: 'treasury' } : { kind: 'escrow' }
        if (from.kind === 'treasury' && treasuryBalance(db) < q.reward) throw new DataError('invalid', '국고가 부족해요.')
        post(db, { from, to: studentRef(e.studentId), amount: q.reward, reason: `의뢰 보상: ${q.title}`, category: 'quest', by: this.actorName(s) })
        e.status = 'done'
      } else {
        e.status = 'failed'
        e.reason = reason?.trim() || '미완료'
        this.promoteWaiting(q)
      }
      e.at = now()
    })
  }

  async removeQuestEntry(questId: string, entryId: string, reason: string) {
    await delay()
    const s = this.canManageQuest(this.findQuest(this.db, questId))
    if (!reason.trim()) throw new DataError('invalid', '빼는 사유를 꼭 적어 주세요.')
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      const e = q.entries.find((x) => x.id === entryId)
      if (!e || !['joined', 'waiting', 'submitted'].includes(e.status)) throw new DataError('invalid', '뺄 수 있는 참여가 아니에요.')
      const wasIn = e.status !== 'waiting'
      e.status = 'removed'
      e.reason = `${reason.trim()} (${this.actorName(s)})`
      e.at = now()
      if (wasIn) this.promoteWaiting(q)
    })
  }

  async closeQuest(questId: string) {
    await delay()
    this.canManageQuest(this.findQuest(this.db, questId))
    const waiting = this.findQuest(this.db, questId).entries.filter((e) => e.status === 'submitted').length
    if (waiting > 0) throw new DataError('invalid', `확인 대기 ${waiting}건을 먼저 판정해 주세요.`)
    this.mutate((db) => {
      const q = this.findQuest(db, questId)
      for (const e of q.entries) {
        if (e.status === 'waiting' || e.status === 'joined') {
          e.status = 'cancelled'
          e.reason = '의뢰 마감'
        }
      }
      closeQuestDraft(db, questId)
    })
  }

  // 로또
  async listLottoRounds() {
    await delay()
    this.requireSession()
    return [...this.db.lotto].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async createLottoRound(r: Pick<LottoRound, 'title' | 'prize' | 'winners' | 'fee'>) {
    await delay()
    this.requirePermission('lotto.run')
    if (!r.title.trim()) throw new DataError('invalid', '회차 이름을 입력하세요.')
    if (!Number.isInteger(r.prize) || r.prize < 0) throw new DataError('invalid', '상금은 0 이상의 정수예요.')
    if (!Number.isInteger(r.winners) || r.winners < 1 || r.winners > 5) throw new DataError('invalid', '당첨자는 1~5명이에요.')
    if (!Number.isInteger(r.fee) || r.fee < 0) throw new DataError('invalid', '응모비는 0 이상의 정수예요.')
    if (r.fee > 0 && !this.db.settings.paidLotto) throw new DataError('invalid', '유료 응모는 교사 설정에서 켜야 해요.')
    return this.mutate((db) => {
      const round: LottoRound = { id: newId(), title: r.title.trim(), prize: r.prize, winners: r.winners, fee: r.fee, status: 'open', tickets: {}, createdAt: now() }
      db.lotto.push(round)
      return round
    })
  }

  async grantLottoTickets(roundId: string, studentIds: string[], count: number) {
    await delay()
    this.requirePermission('lotto.run')
    if (!Number.isInteger(count) || count < 1 || count > 10) throw new DataError('invalid', '응모권은 1~10장씩 줄 수 있어요.')
    this.mutate((db) => {
      const r = db.lotto.find((x) => x.id === roundId)
      if (!r || r.status !== 'open') throw new DataError('invalid', '진행 중인 회차가 아니에요.')
      for (const id of studentIds) {
        this.findStudent(db, id)
        r.tickets[id] = (r.tickets[id] ?? 0) + count
      }
    })
  }

  async buyLottoTicket(requestId: string, roundId: string) {
    await delay()
    const s = this.requireStudent()
    if (isDuplicate(this.db, requestId)) return
    this.mutate((db) => {
      const r = db.lotto.find((x) => x.id === roundId)
      if (!r || r.status !== 'open') throw new DataError('invalid', '진행 중인 회차가 아니에요.')
      if (r.fee <= 0) throw new DataError('invalid', '이 회차는 응모권을 받아서 참여해요.')
      this.requireSpend(db, s.studentId, r.fee)
      post(db, { requestId, from: studentRef(s.studentId), to: { kind: 'treasury' }, amount: r.fee, reason: `로또 응모: ${r.title}`, category: 'lotto', by: s.name })
      r.tickets[s.studentId] = (r.tickets[s.studentId] ?? 0) + 1
    })
  }

  async drawLotto(roundId: string) {
    await delay(400)
    const s = this.requirePermission('lotto.run')
    return this.mutate((db) => {
      const r = db.lotto.find((x) => x.id === roundId)
      if (!r || r.status !== 'open') throw new DataError('invalid', '진행 중인 회차가 아니에요.')
      const pool = Object.entries(r.tickets).flatMap(([id, n]) => Array<string>(n).fill(id))
      if (pool.length === 0) throw new DataError('invalid', '응모한 사람이 없어요.')
      const winners: string[] = []
      while (winners.length < r.winners && pool.some((id) => !winners.includes(id))) {
        const pick = pool[Math.floor(Math.random() * pool.length)]
        if (!winners.includes(pick)) winners.push(pick)
      }
      if (treasuryBalance(db) < r.prize * winners.length) throw new DataError('invalid', '국고가 부족해서 상금을 줄 수 없어요.')
      for (const id of winners) post(db, { from: { kind: 'treasury' }, to: studentRef(id), amount: r.prize, reason: `로또 당첨: ${r.title}`, category: 'lotto', by: this.actorName(s) })
      r.status = 'drawn'
      r.result = winners
      r.drawnAt = now()
      return winners
    })
  }

  // 주식
  async getMarket() {
    await delay()
    const s = this.requireSession()
    return {
      state: structuredClone(this.db.market),
      stocks: structuredClone(this.db.stocks),
      holdings: s.role === 'student' ? structuredClone(this.db.holdings[s.studentId] ?? []) : undefined,
      feePct: this.db.policies['fee.stockSell'],
      tradeTaxPct: extraTaxRate(this.db, 'tax.stockSale'),
    }
  }

  async trade(requestId: string, stockId: string, side: 'buy' | 'sell', qty: number) {
    await delay()
    const s = this.requireStudent()
    await this.settleMonthlyTaxes()
    if (isDuplicate(this.db, requestId)) return
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new DataError('invalid', '수량은 1~1000주예요.')
    this.mutate((db) => {
      if (db.market.phase === 0) throw new DataError('invalid', '장이 열렸을 때만 사고팔 수 있어요.')
      const stock = db.stocks.find((x) => x.id === stockId)
      if (!stock) throw new DataError('invalid', '종목을 찾을 수 없어요.')
      if (stock.suspension > 0) throw new DataError('invalid', '거래정지 중인 종목이에요.')
      const me = studentRef(s.studentId)
      const list = (db.holdings[s.studentId] ??= [])
      const h = list.find((x) => x.stockId === stockId)
      const amount = stock.price * qty
      if (side === 'buy') {
        this.requireSpend(db, s.studentId, amount)
        post(db, { requestId, from: me, to: { kind: 'market' }, amount, reason: `매수: ${stock.name} ${qty}주 × ${stock.price.toLocaleString('ko-KR')}원`, category: 'stock', by: s.name })
        if (h) {
          h.avgPrice = Math.round((h.avgPrice * h.qty + amount) / (h.qty + qty))
          h.qty += qty
        } else list.push({ stockId, qty, avgPrice: stock.price })
      } else {
        if (!h || h.qty < qty) throw new DataError('invalid', '가진 주식보다 많이 팔 수 없어요.')
        const fee = Math.floor((amount * db.policies['fee.stockSell']) / 100)
        const taxPct = extraTaxRate(db, 'tax.stockSale')
        const tax = Math.floor(amount * taxPct / 100)
        if (fee + tax > amount) this.requireSpend(db, s.studentId, fee + tax - amount)
        post(db, { requestId, from: { kind: 'market' }, to: me, amount, reason: `매도: ${stock.name} ${qty}주 × ${stock.price.toLocaleString('ko-KR')}원`, category: 'stock', by: s.name })
        post(db, { from: me, to: { kind: 'treasury' }, amount: fee, reason: `매도 수수료 ${db.policies['fee.stockSell']}%`, category: 'fee', by: '자동' })
        post(db, { requestId: `tax:stock-sale:${requestId}`, from: me, to: { kind: 'treasury' }, amount: tax, reason: `주식 거래세 ${taxPct}%: ${stock.name}`, category: 'tax', by: '자동' })
        h.qty -= qty
        if (h.qty === 0) db.holdings[s.studentId] = list.filter((x) => x !== h)
      }
    })
  }

  async advanceMarket() {
    await delay(300)
    this.requirePermission('market.run')
    return this.mutate((db) => structuredClone(advanceMarketDraft(db)))
  }

  async saveStock(st: Pick<Stock, 'id' | 'name' | 'icon' | 'desc' | 'vol' | 'dividend'>) {
    await delay()
    this.requireTeacher()
    if (!st.name.trim()) throw new DataError('invalid', '종목 이름을 입력하세요.')
    if (!(st.vol >= 0.01 && st.vol <= 0.5)) throw new DataError('invalid', '변동성은 0.01~0.5 사이예요.')
    this.mutate((db) => {
      const s = db.stocks.find((x) => x.id === st.id)
      if (!s) throw new DataError('invalid', '종목을 찾을 수 없어요.')
      Object.assign(s, { name: st.name.trim(), icon: st.icon.trim() || s.icon, desc: st.desc.trim(), vol: st.vol, dividend: st.dividend })
    })
  }

  // ── 법과 설정
  async getSettings() {
    await delay()
    this.requireSession()
    return structuredClone(this.db.settings)
  }

  async saveSettings(patch: Partial<TeacherSettings>) {
    await delay()
    const s = this.requireTeacher()
    const next: TeacherSettings = { ...this.db.settings, ...patch }
    const checks: [number, string][] = [
      [next.treasuryRatio, '국고 비율'],
      [next.minusLimit, '마이너스 한도'],
      [next.rfidLimit, 'RFID 한도'],
      [next.levelUpReward, '레벨업 보상'],
    ]
    for (const [v, label] of checks) {
      if (!Number.isInteger(v) || v < 0) throw new DataError('invalid', `${label}는 0 이상의 정수로 입력하세요.`)
    }
    if (next.treasuryRatio < 1) throw new DataError('invalid', '국고 비율은 1 이상이에요.')
    if (!Number.isInteger(next.treasuryBase) || next.treasuryBase < 0) throw new DataError('invalid', '국고 기본금은 0 이상의 정수예요.')
    if (!/^\d{2}$/.test(next.loginPrefix)) throw new DataError('invalid', '아이디 앞자리는 숫자 두 자리예요 (예: 27).')
    for (const key of EXTRA_TAX_KEYS) {
      if (next.extraTaxEnabled[key] && !this.db.settings.extraTaxEnabled[key] &&
        (!next.unlocks.extraTaxes || !hasExtraTaxLaw(this.db.laws, key))) {
        throw new DataError('invalid', `${POLICY_DEFS[key].label}를 켜려면 세금 기능을 해금하고 관련 법을 공포해야 해요.`)
      }
    }

    return this.mutate((db) => {
      // 기본금을 바꾸면 차이만큼 원장에 남긴다 (원장은 고치지 않고 더하기만)
      const diff = next.treasuryBase - db.settings.treasuryBase
      if (diff !== 0) {
        const treasury: AccountRef = { kind: 'treasury' }
        if (diff < 0 && balanceOf(db.ledger, treasury) < -diff) throw new DataError('invalid', '국고 잔액보다 많이 줄일 수 없어요.')
        db.ledger.push({
          id: newId(),
          requestId: newId(),
          at: now(),
          from: diff > 0 ? { kind: 'issuance' } : treasury,
          to: diff > 0 ? treasury : { kind: 'issuance' },
          amount: Math.abs(diff),
          reason: `국고 기본금 조정 (${db.settings.treasuryBase.toLocaleString('ko-KR')} → ${next.treasuryBase.toLocaleString('ko-KR')}원)`,
          category: 'base',
          by: this.actorName(s),
        })
      }
      db.settings = next
      return structuredClone(next)
    })
  }

  async getPolicies() {
    await delay()
    return { ...this.db.policies }
  }

  async getExtraTaxes(): Promise<ExtraTaxView | null> {
    await delay()
    const session = this.requireSession()
    if (!this.db.settings.unlocks.extraTaxes) return null
    await this.settleMonthlyTaxes()
    const month = subsidyMonth()
    const rates = Object.fromEntries(EXTRA_TAX_KEYS.map((key) => [key, extraTaxRate(this.db, key)])) as Record<ExtraTaxKey, number>
    const runs = this.db.monthlyTaxRuns.filter((run) => run.month === month).map((run) => ({
      ...run,
      skipped: session.role === 'teacher' ? run.skipped.map((id) => this.db.students.find((student) => student.id === id)?.name ?? '학생') : [],
    }))
    return { month, monthlyDay: this.db.policies['tax.monthlyDay'], rates, runs }
  }

  async setPolicies(patch: Partial<Record<PolicyKey, number>>) {
    await delay()
    this.requireTeacher()
    const changes: [PolicyKey, number, number][] = []
    for (const key of POLICY_KEYS) {
      const v = patch[key]
      if (v === undefined || v === this.db.policies[key]) continue
      const def = POLICY_DEFS[key]
      if (!Number.isInteger(v) || v < def.min || v > def.max) {
        throw new DataError('invalid', `${def.label}은(는) ${def.min}~${def.max} 사이 정수예요.`)
      }
      changes.push([key, this.db.policies[key], v])
    }
    return this.mutate((db) => {
      for (const [key, before, after] of changes) {
        db.policies[key] = after
        // 이 값을 쓰는 법에 개정 이력을 남긴다
        for (const law of db.laws) {
          if (law.articles.some((a) => a.text.includes(`{${key}}`))) {
            law.revisions.push({
              at: now(),
              by: '교사',
              summary: `${POLICY_DEFS[key].label}: ${formatPolicy(key, before)} → ${formatPolicy(key, after)}`,
            })
          }
        }
      }
      this.validateRemovalRatio(db.policies)
      return { ...db.policies } as Policies
    })
  }

  async listLaws() {
    await delay()
    const s = this.readSession()
    const laws = structuredClone(this.db.laws)
    // 교사 메모는 학생에게 보내지 않는다
    if (s?.role !== 'teacher') laws.forEach((l) => delete l.teacherNote)
    return laws
  }

  async saveLaw(law: Omit<Law, 'revisions'>, summary: string) {
    await delay()
    const s = this.requireTeacher()
    const title = law.title.trim()
    if (!title) throw new DataError('invalid', '법 이름을 입력하세요.')
    if (law.articles.some((a) => !a.title.trim() || !a.text.trim())) throw new DataError('invalid', '비어 있는 조항이 있어요.')
    return this.mutate((db) => {
      const prev = db.laws.find((l) => l.id === law.id)
      if (law.kind === 'constitution' && !prev && db.laws.some((l) => l.kind === 'constitution')) {
        throw new DataError('invalid', '헌법은 하나만 있어요.')
      }
      const next: Law = {
        ...law,
        title,
        teacherNote: law.teacherNote?.trim() || undefined,
        revisions: [...(prev?.revisions ?? []), { at: now(), by: this.actorName(s), summary: summary.trim() || (prev ? '교사 수정' : '새 법 만들기') }],
      }
      if (prev) db.laws[db.laws.indexOf(prev)] = next
      else db.laws.push(next)
      return structuredClone(next)
    })
  }

  async deleteLaw(id: string) {
    await delay()
    this.requireTeacher()
    if (this.db.laws.find((l) => l.id === id)?.kind === 'constitution') throw new DataError('invalid', '헌법은 지울 수 없어요.')
    this.mutate((db) => {
      db.laws = db.laws.filter((l) => l.id !== id)
    })
  }

  // ───────────────────────── 4단계: 학민정부 ─────────────────────────

  /** 대통령 = 법안 공포 권한을 가진 학생 (중립: 발의·투표·정당 없음 — D-017) */
  private presidentIds(db: MockDb = this.db) {
    return db.students.filter((st) => this.permissionsOfIn(db, st.id).includes('law.promulgate')).map((st) => st.id)
  }

  private permissionsOfIn(db: MockDb, studentId: string): Permission[] {
    const perms = new Set<Permission>()
    for (const a of db.assignments) {
      if (a.studentId !== studentId || a.endedAt) continue
      db.positions.find((p) => p.id === a.positionId)?.permissions.forEach((p) => perms.add(p))
    }
    return [...perms]
  }

  /** 투표권 있는 사람 = 재적 (대통령, 투표권 없음 제외) */
  private voterIds(db: MockDb = this.db) {
    const pres = new Set(this.presidentIds(db))
    return db.students.filter((st) => !st.noVote && !pres.has(st.id)).map((st) => st.id)
  }

  private removalTargets(db: MockDb): RemovalTarget[] {
    if (!db.settings.unlocks.impeachment) return []
    return db.assignments.flatMap((assignment) => {
      if (assignment.endedAt) return []
      const position = db.positions.find((p) => p.id === assignment.positionId)
      if (!position || position.isDuty) return []
      return [{
        assignmentId: assignment.id, studentId: assignment.studentId, positionName: position.name,
        kind: position.id === 'president' || position.permissions.includes('law.promulgate') ? 'impeachment' : 'noConfidence',
      }]
    })
  }

  private requireRemovalUnlocked(db: MockDb, change: Bill['change']) {
    if (change.kind === 'removeOfficial' && !db.settings.unlocks.impeachment) {
      throw new DataError('forbidden', '탄핵·불신임은 아직 해금되지 않았어요.')
    }
  }

  private validateRemovalRatio(policies: Policies) {
    if (policies['vote.removalNumerator'] > policies['vote.removalDenominator']) {
      throw new DataError('invalid', '탄핵·불신임 기준의 분자는 분모보다 클 수 없어요.')
    }
  }

  private partyOf(db: MockDb, studentId: string) {
    return db.parties.find((p) => p.members.includes(studentId))
  }

  private currentSession(db: MockDb = this.db) {
    return db.sessions.find((s) => !s.closedAt)
  }

  private findBill(db: MockDb, id: string) {
    const b = db.bills.find((x) => x.id === id)
    if (!b) throw new DataError('invalid', '법안을 찾을 수 없어요.')
    return b
  }

  /** 기한이 지난 것들: 공포 기한 → 자동 공포, 행정명령 기간 → 만료 */
  private settleGov() {
    const nowMs = Date.now()
    const today = ymd(new Date())
    const due = this.db.bills.some((b) => b.status === 'approved' && b.dueAt && new Date(b.dueAt).getTime() < nowMs)
    const expired = this.db.orders.some((o) => o.status === 'active' && o.until < today)
    if (!due && !expired) return
    this.mutate((db) => {
      for (const b of db.bills) {
        if (b.status === 'approved' && b.dueAt && new Date(b.dueAt).getTime() < nowMs) this.applyBill(db, b, '자동 공포 (기한 경과)')
      }
      for (const o of db.orders) if (o.status === 'active' && o.until < today) o.status = 'expired'
    })
  }

  /** 공포: 법전에 바로 반영 (당일 시행 — D-016) */
  private applyBill(db: MockDb, b: Bill, by: string) {
    const head = `제${b.no}호 법안 공포`
    const c = b.change
    const at = now()
    if (c.kind === 'enact') {
      const article = { id: newId(), title: c.articleTitle, text: c.text }
      const law = c.lawId ? db.laws.find((l) => l.id === c.lawId) : undefined
      if (law) {
        law.articles.push(article)
        law.revisions.push({ at, by, summary: `${head} (제정): ${c.articleTitle} 신설` })
      } else {
        db.laws.push({ id: newId(), kind: 'law', title: c.newLawTitle ?? b.title, articles: [article], revisions: [{ at, by, summary: `${head} (제정): 새 법률` }] })
      }
    } else if (c.kind === 'amend' || c.kind === 'repeal') {
      const law = db.laws.find((l) => l.id === c.lawId)
      const idx = law?.articles.findIndex((a) => a.id === c.articleId) ?? -1
      if (law && idx >= 0) {
        if (c.kind === 'amend') {
          law.articles[idx] = { ...law.articles[idx], title: c.articleTitle, text: c.text }
          law.revisions.push({ at, by, summary: `${head} (개정): ${c.articleTitle} — 이전: “${c.before.text}”` })
        } else {
          law.articles.splice(idx, 1)
          law.revisions.push({ at, by, summary: `${head} (폐지): ${c.before.title} 삭제 — “${c.before.text}”` })
        }
      }
    } else if (c.kind === 'policy') {
      const before = db.policies[c.key]
      if ((c.key === 'vote.removalNumerator' && c.to > db.policies['vote.removalDenominator']) ||
        (c.key === 'vote.removalDenominator' && c.to < db.policies['vote.removalNumerator'])) {
        b.status = 'returned'
        b.returnReason = '공포 시점의 탄핵·불신임 기준에서 분자가 분모보다 커요.'
        return
      }
      db.policies[c.key] = c.to
      for (const law of db.laws) {
        if (law.articles.some((a) => a.text.includes(`{${c.key}}`))) {
          law.revisions.push({ at, by, summary: `${head}: ${POLICY_DEFS[c.key].label} ${formatPolicy(c.key, before)} → ${formatPolicy(c.key, c.to)}` })
        }
      }
    }
    b.status = 'promulgated'
    b.promulgatedAt = at
    b.promulgatedBy = by
  }

  private billView(db: MockDb, b: Bill, s: Session | null): BillView {
    const { votes, partyLines, ...rest } = b
    const open = b.status === 'voting'
    const me = s?.role === 'student' ? s.studentId : undefined
    const myParty = me ? this.partyOf(db, me) : undefined
    const myLine = myParty ? partyLines.find((l) => l.partyId === myParty.id)?.choice : undefined
    const removal = b.change.kind === 'removeOfficial' ? b.change.target : undefined
    const privateReason = removal && s?.role !== 'teacher' && me !== removal.studentId
    return {
      ...structuredClone(rest),
      reason: privateReason ? '' : rest.reason,
      returnReason: privateReason ? undefined : rest.returnReason,
      votes: open || removal ? undefined : { ...votes },
      myVote: me ? votes[me] : undefined,
      votedCount: Object.keys(votes).length,
      partyLines: partyLines.map((l) => ({
        partyId: l.partyId,
        partyName: db.parties.find((p) => p.id === l.partyId)?.name ?? '정당',
        choice: !open || l.partyId === myParty?.id ? l.choice : undefined,
      })),
      myLine: myParty && myParty.leaderId !== me ? myLine : undefined,
    }
  }

  async getAssembly(): Promise<AssemblyView> {
    await delay()
    const s = this.requireSession()
    this.settleGov()
    const db = this.db
    const current = this.currentSession(db)
    const me = s.role === 'student' ? s.studentId : undefined
    const party = me ? this.partyOf(db, me) : undefined
    return {
      sessions: structuredClone(db.sessions),
      current: current && structuredClone(current),
      bills: db.bills.filter((b) => db.settings.unlocks.impeachment || b.change.kind !== 'removeOfficial').sort((a, b) => b.no - a.no).map((b) => this.billView(db, b, s)),
      parties: structuredClone(db.parties),
      voters: this.voterIds(db),
      presidentIds: this.presidentIds(db),
      removalTargets: this.removalTargets(db),
      myParty: party && {
        party: structuredClone(party),
        isLeader: party.leaderId === me,
        lineUsedThisSession: db.bills.some((b) => b.sessionId === current?.id && b.partyLines.some((l) => l.partyId === party.id)),
      },
    }
  }

  async openSession(kind: 'regular' | 'special', title: string) {
    await delay()
    this.requirePermission('session.run')
    const t = title.trim()
    if (!t) throw new DataError('invalid', '회기 이름을 적어 주세요.')
    if (this.db.bills.some((b) => b.status === 'voting' && (this.db.settings.unlocks.impeachment || b.change.kind !== 'removeOfficial'))) {
      throw new DataError('invalid', '표결 중인 법안을 먼저 마감하세요.')
    }
    this.mutate((db) => {
      const at = now()
      const prev = this.currentSession(db)
      if (prev) prev.closedAt = at
      const id = newId()
      db.sessions.push({ id, kind, title: t, openedAt: at, minutes: '' })
      // 계류 법안 이월
      for (const b of db.bills) if (b.status === 'gathering' || b.status === 'tabled') b.sessionId = id
    })
  }

  async saveMinutes(sessionId: string, text: string) {
    await delay()
    const s = this.requirePermission('minutes.write')
    this.mutate((db) => {
      const sess = db.sessions.find((x) => x.id === sessionId)
      if (!sess) throw new DataError('invalid', '회기를 찾을 수 없어요.')
      sess.minutes = text
      sess.minutesBy = this.actorName(s)
      sess.minutesAt = now()
    })
  }

  /** 법안 내용 확인 + 바뀌기 전 모습 채우기 (발의·수정 공용). billId는 수정하는 법안 */
  private checkBillChange(db: MockDb, input: Bill['change'], name: string, proposerId: string, billId?: string) {
    let title = name
    // 내용 확인 + 바뀌기 전 모습 채우기
    const c = structuredClone(input)
    this.requireRemovalUnlocked(db, c)
    let constitutional = false
    const lawOf = (id: string) => {
      const law = db.laws.find((l) => l.id === id)
      if (!law) throw new DataError('invalid', '법률을 찾을 수 없어요.')
      if (law.kind === 'constitution') constitutional = true
      return law
    }
    const articleOf = (lawId: string, articleId: string) => {
      const a = lawOf(lawId).articles.find((x) => x.id === articleId)
      if (!a) throw new DataError('invalid', '조항을 찾을 수 없어요.')
      return a
    }
    if (c.kind === 'enact') {
      if (c.lawId) lawOf(c.lawId)
      else if (!c.newLawTitle?.trim()) throw new DataError('invalid', '새 법률 이름을 적어 주세요.')
      if (!c.articleTitle.trim() || !c.text.trim()) throw new DataError('invalid', '조항 제목과 내용을 적어 주세요.')
    } else if (c.kind === 'amend') {
      const a = articleOf(c.lawId, c.articleId)
      if (!c.text.trim()) throw new DataError('invalid', '바뀐 내용을 적어 주세요.')
      if (a.text === c.text && a.title === c.articleTitle) throw new DataError('invalid', '바뀐 곳이 없어요.')
      c.before = { title: a.title, text: a.text }
    } else if (c.kind === 'repeal') {
      const a = articleOf(c.lawId, c.articleId)
      c.before = { title: a.title, text: a.text }
    } else if (c.kind === 'policy') {
      const def = POLICY_DEFS[c.key]
      if (!def) throw new DataError('invalid', '정책 값을 골라 주세요.')
      if (c.key.startsWith('vote.removal') && !db.settings.unlocks.impeachment) throw new DataError('forbidden', '탄핵·불신임은 아직 해금되지 않았어요.')
      if (c.key.startsWith('tax.') && c.key !== 'tax.income' && !db.laws.some((law) => law.articles.some((article) => article.text.includes(`{${c.key}}`)))) {
        throw new DataError('invalid', '관련 세법을 먼저 공포해 주세요.')
      }
      if (!Number.isInteger(c.to) || c.to < def.min || c.to > def.max) throw new DataError('invalid', `${def.label}은(는) ${def.min}~${def.max} 사이 정수예요.`)
      if (c.to === db.policies[c.key]) throw new DataError('invalid', '지금 값과 같아요.')
      this.validateRemovalRatio({ ...db.policies, [c.key]: c.to })
      c.from = db.policies[c.key]
    } else if (c.kind === 'budget') {
      if (!this.permissionsOf(proposerId).includes('treasury.manage')) throw new DataError('forbidden', '예산안은 은행 총재가 제출해요.')
      c.items = c.items.map((it) => ({ name: it.name.trim(), amount: it.amount })).filter((it) => it.name)
      if (c.items.length === 0 || c.items.some((it) => !isWholeWon(it.amount))) throw new DataError('invalid', '항목 이름과 금액(원)을 확인해 주세요.')
      c.total = c.items.reduce((sum, it) => sum + it.amount, 0)
    } else if (c.kind === 'removeOfficial') {
      const target = this.removalTargets(db).find((option) => option.assignmentId === c.target.assignmentId)
      if (!target) throw new DataError('invalid', '현재 임기 중인 대통령이나 임명직을 골라 주세요.')
      if (target.studentId === proposerId) throw new DataError('forbidden', '본인 직책에 대한 안건은 발의할 수 없어요.')
      if (db.bills.some((b) => b.id !== billId && b.change.kind === 'removeOfficial' && b.change.target.assignmentId === target.assignmentId &&
        ['gathering', 'tabled', 'voting', 'passed'].includes(b.status))) {
        throw new DataError('invalid', '이 임기에 대해 처리 중인 안건이 있어요.')
      }
      c.target = target
      title = `${target.positionName} ${REMOVAL_LABEL[target.kind]}안`
    }
    return { change: c, title, constitutional }
  }

  async proposeBill(input: ProposeBillInput) {
    await delay()
    const s = this.requireStudent()
    const db = this.db
    const current = this.currentSession(db)
    if (!current) throw new DataError('invalid', '열린 회기가 없어요.')
    if (this.presidentIds(db).includes(s.studentId)) throw new DataError('forbidden', '대통령은 회의 진행자라 발의하지 않아요.')
    if (!this.voterIds(db).includes(s.studentId)) throw new DataError('forbidden', '투표권이 있는 의원만 발의할 수 있어요.')
    let title = input.title.trim()
    const reason = input.reason.trim()
    if (!reason || (input.change.kind !== 'removeOfficial' && !title)) throw new DataError('invalid', '법안 이름과 제안 이유를 적어 주세요.')

    const checked = this.checkBillChange(db, input.change, title, s.studentId)
    const c = checked.change
    const { constitutional } = checked
    title = checked.title

    // 발의 요건 (D-017): 당대표 혼자 / 당원은 당대표 동의 포함 N명 / 무소속은 본인 포함 N명. 예산안은 은행 총재 혼자
    const targetId = c.kind === 'removeOfficial' ? c.target.studentId : undefined
    const affiliation = this.partyOf(db, s.studentId)
    const party = affiliation?.leaderId === targetId ? undefined : affiliation
    const voters = new Set(this.voterIds(db))
    if (targetId) voters.delete(targetId)
    let cosignerIds = [...new Set(input.cosignerIds)].filter((id) => id !== s.studentId)
    let ready = false
    if (c.kind === 'budget' || party?.leaderId === s.studentId) {
      cosignerIds = []
      ready = true
    } else {
      if (cosignerIds.some((id) => !voters.has(id))) throw new DataError('invalid', '공동발의자는 투표권이 있는 의원이어야 해요.')
      if (party) {
        const need = db.policies['bill.partyMembers']
        if (!cosignerIds.includes(party.leaderId)) throw new DataError('invalid', `당원 발의에는 당대표(${this.nameOf(db, party.leaderId)})의 동의가 필요해요.`)
        if (cosignerIds.length + 1 < need) throw new DataError('invalid', `당원 발의는 본인 포함 ${need}명이 필요해요.`)
      } else {
        const need = db.policies['bill.independents']
        if (cosignerIds.length + 1 < need) throw new DataError('invalid', `무소속 발의는 본인 포함 ${need}명이 필요해요.`)
      }
    }
    return this.mutate((d) => {
      const bill: Bill = {
        id: newId(),
        no: Math.max(0, ...d.bills.map((b) => b.no)) + 1,
        sessionId: current.id,
        title,
        reason,
        change: c,
        proposerId: s.studentId,
        cosigners: cosignerIds.map((studentId) => ({ studentId, status: 'requested' as const })),
        status: ready ? 'tabled' : 'gathering',
        constitutional,
        createdAt: now(),
        votes: {},
        partyLines: [],
      }
      d.bills.push(bill)
      return structuredClone(bill)
    })
  }

  private nameOf(db: MockDb, id: string) {
    return db.students.find((st) => st.id === id)?.name ?? '학생'
  }

  /** 공동발의가 다 모였는지 */
  private cosignReady(db: MockDb, b: Bill) {
    const agreed = b.cosigners.filter((c) => c.status === 'agreed').map((c) => c.studentId)
    const affiliation = this.partyOf(db, b.proposerId)
    const party = b.change.kind === 'removeOfficial' && affiliation?.leaderId === b.change.target.studentId ? undefined : affiliation
    if (party) return agreed.includes(party.leaderId) && agreed.length + 1 >= db.policies['bill.partyMembers']
    return agreed.length + 1 >= db.policies['bill.independents']
  }

  async respondCosign(billId: string, agree: boolean) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      const c = b.cosigners.find((x) => x.studentId === s.studentId)
      if (!c || b.status !== 'gathering') throw new DataError('invalid', '동의할 수 있는 법안이 아니에요.')
      c.status = agree ? 'agreed' : 'declined'
      if (this.cosignReady(db, b)) b.status = 'tabled'
    })
  }

  async withdrawBill(billId: string) {
    await delay()
    const s = this.requireSession()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      if (s.role === 'student' && b.proposerId !== s.studentId) throw new DataError('forbidden', '발의한 사람만 철회할 수 있어요.')
      if (b.status !== 'gathering' && b.status !== 'tabled') throw new DataError('invalid', '표결 전에만 철회할 수 있어요.')
      b.status = 'withdrawn'
    })
  }

  async updateBill(billId: string, input: UpdateBillInput) {
    await delay()
    const s = this.requireSession()
    const db = this.db
    const old = this.findBill(db, billId)
    this.requireRemovalUnlocked(db, old.change)
    this.requireEditableBill(s, old, '수정')
    if (old.change.kind === 'removeOfficial') throw new DataError('invalid', '탄핵·불신임안은 삭제하고 다시 올려 주세요.')
    if (input.change.kind !== old.change.kind) throw new DataError('invalid', '법안 종류는 바꿀 수 없어요.')
    const title = input.title.trim()
    const reason = input.reason.trim()
    if (!title || !reason) throw new DataError('invalid', '법안 이름과 제안 이유를 적어 주세요.')
    const checked = this.checkBillChange(db, input.change, title, old.proposerId, billId)
    this.mutate((d) => {
      const b = this.findBill(d, billId)
      b.title = checked.title
      b.reason = reason
      b.change = checked.change
      b.constitutional = checked.constitutional
      b.editedAt = now()
    })
  }

  async deleteBill(billId: string) {
    await delay()
    const s = this.requireSession()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      this.requireEditableBill(s, b, '삭제')
      db.bills = db.bills.filter((x) => x.id !== billId)
    })
  }

  /** 수정·삭제는 표결 전에, 발의한 사람과 교사만 */
  private requireEditableBill(s: Session, b: Bill, action: string) {
    if (s.role === 'student' && b.proposerId !== s.studentId) throw new DataError('forbidden', `발의한 사람만 ${action}할 수 있어요.`)
    if (b.status !== 'gathering' && b.status !== 'tabled') throw new DataError('invalid', `표결 전에만 ${action}할 수 있어요.`)
  }

  async startVote(billId: string) {
    await delay()
    const s = this.requirePermission('session.run')
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      if (b.status !== 'tabled') throw new DataError('invalid', '안건으로 올라온 법안만 표결할 수 있어요.')
      if (b.change.kind === 'removeOfficial') {
        const { assignmentId, studentId } = b.change.target
        if (s.role === 'student' && s.studentId === studentId) throw new DataError('forbidden', '대상 학생은 표결을 진행할 수 없어요.')
        if (!db.assignments.some((assignment) => assignment.id === assignmentId && !assignment.endedAt)) {
          throw new DataError('invalid', '이미 끝난 임기에 대한 안건이에요.')
        }
        b.removalVote = {
          voters: this.voterIds(db).filter((id) => id !== studentId),
          numerator: db.policies['vote.removalNumerator'], denominator: db.policies['vote.removalDenominator'],
        }
      }
      b.status = 'voting'
    })
  }

  async castVote(billId: string, choice: VoteChoice) {
    await delay(60)
    const s = this.requireStudent()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      if (b.status !== 'voting') throw new DataError('invalid', '지금은 표결 중이 아니에요.')
      if (!(b.removalVote?.voters ?? this.voterIds(db)).includes(s.studentId)) throw new DataError('forbidden', '이 안건에는 투표권이 없어요.')
      const party = this.partyOf(db, s.studentId)
      const line = party && b.partyLines.find((l) => l.partyId === party.id)
      if (line && line.choice !== choice) throw new DataError('invalid', `${party.name} 당론(${VOTE_LABEL[line.choice]})에 따라야 해요.`)
      b.votes[s.studentId] = choice
    })
  }

  async adoptPartyLine(billId: string, choice: VoteChoice) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      if (b.change.kind === 'removeOfficial') throw new DataError('forbidden', '탄핵·불신임 안건에는 당론을 적용하지 않아요.')
      const party = this.partyOf(db, s.studentId)
      if (!party || party.leaderId !== s.studentId) throw new DataError('forbidden', '당대표만 당론을 채택할 수 있어요.')
      if (b.status !== 'voting') throw new DataError('invalid', '표결 중인 법안에만 당론을 정할 수 있어요.')
      if (db.bills.some((x) => x.sessionId === b.sessionId && x.partyLines.some((l) => l.partyId === party.id))) {
        throw new DataError('invalid', '이번 회기에는 당론을 이미 썼어요.')
      }
      b.partyLines.push({ partyId: party.id, choice, at: now() })
      // 이미 던진 당원 표도 당론으로 바뀐다 — D-017
      for (const m of party.members) if (m === s.studentId || b.votes[m]) b.votes[m] = choice
    })
  }

  async closeVote(billId: string) {
    await delay()
    const s = this.requirePermission('session.run')
    return this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      if (b.status !== 'voting') throw new DataError('invalid', '표결 중인 법안이 아니에요.')
      if (b.change.kind === 'removeOfficial' && s.role === 'student' && b.change.target.studentId === s.studentId) {
        throw new DataError('forbidden', '대상 학생은 표결을 마감할 수 없어요.')
      }
      const removal = b.removalVote
      const voters = removal?.voters ?? this.voterIds(db)
      const count = (c: VoteChoice) => voters.filter((v) => b.votes[v] === c).length
      const yes = count('yes')
      const no = count('no')
      const abstain = count('abstain')
      const passRate = removal ? (removal.numerator / removal.denominator) * 100 : b.constitutional ? 100 : db.policies['vote.passRate']
      const requiredRemovalVotes = removal ? Math.ceil(voters.length * removal.numerator / removal.denominator) : undefined
      const present = yes + no + abstain
      // 헌법은 재적 전원 찬성, 법률은 출석 대비 가결 기준 — D-015
      const passed = requiredRemovalVotes !== undefined ? voters.length > 0 && yes >= requiredRemovalVotes :
        b.constitutional ? voters.length > 0 && yes === voters.length : present > 0 && yes * 100 >= passRate * present
      b.result = { yes, no, abstain, eligible: voters.length, passRate, requiredRemovalVotes, passed, closedAt: now() }
      b.status = passed ? 'passed' : 'failed'
      return this.billView(db, b, s)
    })
  }

  async reviewBill(billId: string, ok: boolean, reason?: string) {
    await delay()
    this.requireTeacher()
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      this.requireRemovalUnlocked(db, b.change)
      if (b.status !== 'passed' || b.change.kind === 'budget') throw new DataError('invalid', '가결된 법안만 허가·반려할 수 있어요.')
      if (ok && b.change.kind === 'removeOfficial') {
        const { assignmentId } = b.change.target
        const assignment = db.assignments.find((entry) => entry.id === assignmentId && !entry.endedAt)
        if (!assignment) throw new DataError('invalid', '이미 끝난 임기예요.')
        const at = now()
        assignment.endedAt = at
        b.status = 'officeEnded'
        b.executedAt = at
      } else if (ok) {
        b.status = 'approved'
        b.approvedAt = now()
        b.dueAt = new Date(Date.now() + db.policies['promulgation.days'] * 86_400_000).toISOString()
      } else {
        if (!reason?.trim()) throw new DataError('invalid', '반려 사유(헌법 위배 내용)를 적어 주세요.')
        b.status = 'returned'
        b.returnReason = reason.trim()
      }
    })
  }

  async promulgateBill(billId: string) {
    await delay()
    const s = this.requirePermission('law.promulgate')
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      if (b.status !== 'approved') throw new DataError('invalid', '교사 허가를 받은 법안만 공포할 수 있어요.')
      if (b.change.kind === 'policy') this.validateRemovalRatio({ ...db.policies, [b.change.key]: b.change.to })
      this.applyBill(db, b, s.role === 'teacher' ? '교사 (비상 공포)' : `대통령 ${s.name}`)
    })
  }

  async vetoBill(billId: string, reason: string) {
    await delay()
    this.requirePermission('law.promulgate')
    if (!this.db.settings.unlocks.veto) throw new DataError('forbidden', '거부권은 아직 법으로 도입되지 않았어요.')
    if (!reason.trim()) throw new DataError('invalid', '거부 사유를 적어 주세요.')
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      if (b.status !== 'approved') throw new DataError('invalid', '공포를 기다리는 법안만 거부할 수 있어요.')
      b.status = 'vetoed'
      b.vetoReason = reason.trim()
    })
  }

  async executeBudget(requestId: string, billId: string) {
    await delay()
    const s = this.requireTeacher()
    if (isDuplicate(this.db, requestId)) return
    this.mutate((db) => {
      const b = this.findBill(db, billId)
      if (b.change.kind !== 'budget' || b.status !== 'passed') throw new DataError('invalid', '가결된 예산안만 집행할 수 있어요.')
      if (treasuryBalance(db) < b.change.total) throw new DataError('invalid', '국고가 모자라요.')
      post(db, { requestId, from: { kind: 'treasury' }, to: { kind: 'issuance' }, amount: b.change.total, reason: `예산 집행: 제${b.no}호 ${b.title}`, category: 'budget', by: this.actorName(s) })
      b.status = 'executed'
      b.executedAt = now()
    })
  }

  // ── 정당
  async getPartyFunding() {
    await delay()
    this.requireSession()
    const db = this.db
    const month = subsidyMonth()
    const parties: Record<string, PartyFunding> = Object.fromEntries(db.parties.map((party) => {
      const account = partyRef(party.id)
      const grants = db.ledger.filter((entry) => entry.category === 'subsidy' && entry.from.kind === 'treasury' && sameAccount(entry.to, account))
      return [party.id, {
        balance: balanceOf(db.ledger, account),
        amountThisMonth: subsidyAmount(db, party),
        paidThisMonth: grants.some((entry) => entry.requestId === subsidyKey(party.id, month)),
        recentGrants: latestFirst(grants, 3).map(({ id, at, amount }) => ({ id, at, amount })),
      }]
    }))
    return { month, base: db.policies['party.subsidyBase'], perMember: db.policies['party.subsidyPerMember'], parties }
  }

  async grantPartySubsidy(partyId: string, month: string) {
    await delay()
    await this.lock(() => {
      this.db = this.load()
      const s = this.requirePermission('treasury.manage')
      if (month !== subsidyMonth()) throw new DataError('invalid', '지급 월이 바뀌었어요. 정당 화면을 새로 열어 주세요.')
      this.mutate((db) => {
        const party = db.parties.find((p) => p.id === partyId)
        if (!party) throw new DataError('invalid', '정당을 찾을 수 없어요.')
        const requestId = subsidyKey(partyId, month)
        if (isDuplicate(db, requestId)) return
        const amount = subsidyAmount(db, party)
        if (!isWholeWon(amount)) throw new DataError('invalid', '이번 달 지급할 보조금이 없어요.')
        if (treasuryBalance(db) < amount) throw new DataError('invalid', '국고 잔액이 부족해요.')
        post(db, { from: { kind: 'treasury' }, to: partyRef(partyId), amount, reason: `${party.name} ${month} 보조금`, category: 'subsidy', by: this.actorName(s), requestId })
      })
    })
  }

  async distributePartySubsidy(partyId: string, requestId: string) {
    await delay()
    await this.lock(() => {
      this.db = this.load()
      const s = this.requireSession()
      this.mutate((db) => {
        const party = db.parties.find((p) => p.id === partyId)
        if (!party) throw new DataError('invalid', '정당을 찾을 수 없어요.')
        if (s.role === 'student' && s.studentId !== party.leaderId) throw new DataError('forbidden', '당대표나 선생님만 분배할 수 있어요.')
        const key = `subsidy:distribute:${partyId}:${requestId}`
        if (isDuplicate(db, `${key}:0`)) return
        const from = partyRef(partyId)
        const balance = balanceOf(db.ledger, from)
        if (balance <= 0) throw new DataError('invalid', '분배할 보조금이 없어요.')
        const members = currentPartyMembers(db, party).sort((a, b) => a.number - b.number)
        if (members.length === 0) throw new DataError('invalid', '지급할 당원이 없어요.')
        const share = Math.floor(balance / members.length)
        const remainder = balance % members.length
        members.forEach((member, index) => {
          const amount = share + (index < remainder ? 1 : 0)
          post(db, { from, to: studentRef(member.id), amount, reason: `${party.name} 보조금 분배`, category: 'subsidy', by: this.actorName(s), requestId: `${key}:${index}` })
        })
      })
    })
  }

  async saveParty(p: { id?: string; name: string; color: string; leaderId: string }) {
    await delay()
    this.requireTeacher()
    const name = p.name.trim()
    if (!name) throw new DataError('invalid', '정당 이름을 적어 주세요.')
    if (!this.voterIds().includes(p.leaderId)) throw new DataError('invalid', '당대표는 투표권이 있는 의원이어야 해요 (대통령 제외).')
    this.mutate((db) => {
      const other = db.parties.find((x) => x.id !== p.id && x.members.includes(p.leaderId))
      if (other) throw new DataError('invalid', `그 학생은 이미 ${other.name} 소속이에요.`)
      const prev = db.parties.find((x) => x.id === p.id)
      if (prev) {
        prev.name = name
        prev.color = p.color
        prev.leaderId = p.leaderId
        if (!prev.members.includes(p.leaderId)) prev.members.push(p.leaderId)
        prev.pending = prev.pending.filter((x) => x !== p.leaderId)
      } else {
        db.parties.push({ id: newId(), name, color: p.color, leaderId: p.leaderId, members: [p.leaderId], pending: [], createdAt: now() })
      }
    })
  }

  async deleteParty(partyId: string) {
    await delay()
    await this.lock(() => {
      this.db = this.load()
      const s = this.requireTeacher()
      this.mutate((db) => {
        const party = db.parties.find((p) => p.id === partyId)
        if (!party) return
        const from = partyRef(partyId)
        const amount = balanceOf(db.ledger, from)
        if (amount > 0) post(db, { from, to: { kind: 'treasury' }, amount, reason: `${party.name} 해산으로 보조금 반환`, category: 'subsidy', by: this.actorName(s) })
        db.parties = db.parties.filter((p) => p.id !== partyId)
      })
    })
  }

  async requestJoinParty(partyId: string) {
    await delay()
    const s = this.requireStudent()
    this.mutate((db) => {
      const p = db.parties.find((x) => x.id === partyId)
      if (!p) throw new DataError('invalid', '정당을 찾을 수 없어요.')
      if (!this.voterIds(db).includes(s.studentId)) throw new DataError('forbidden', '대통령은 정당에 들어가지 않아요.')
      if (this.partyOf(db, s.studentId)) throw new DataError('invalid', '이미 정당에 들어가 있어요. 먼저 탈퇴하세요.')
      for (const x of db.parties) x.pending = x.pending.filter((id) => id !== s.studentId)
      p.pending.push(s.studentId)
    })
  }

  async decideJoin(partyId: string, studentId: string, ok: boolean) {
    await delay()
    const s = this.requireSession()
    this.mutate((db) => {
      const p = db.parties.find((x) => x.id === partyId)
      if (!p) throw new DataError('invalid', '정당을 찾을 수 없어요.')
      if (s.role === 'student' && p.leaderId !== s.studentId) throw new DataError('forbidden', '당대표만 가입을 승인할 수 있어요.')
      p.pending = p.pending.filter((id) => id !== studentId)
      if (ok) {
        if (this.partyOf(db, studentId)) throw new DataError('invalid', '그 학생은 이미 다른 정당 소속이에요.')
        p.members.push(studentId)
      }
    })
  }

  async leaveParty(partyId: string, studentId?: string) {
    await delay()
    const s = this.requireSession()
    this.mutate((db) => {
      const p = db.parties.find((x) => x.id === partyId)
      if (!p) throw new DataError('invalid', '정당을 찾을 수 없어요.')
      const target = studentId ?? (s.role === 'student' ? s.studentId : '')
      const self = s.role === 'student' && target === s.studentId
      if (!self && s.role === 'student' && p.leaderId !== s.studentId) throw new DataError('forbidden', '당대표나 본인만 할 수 있어요.')
      if (target === p.leaderId) throw new DataError('invalid', '당대표는 탈퇴할 수 없어요. 선생님이 당대표를 바꿔 주세요.')
      p.members = p.members.filter((id) => id !== target)
      p.pending = p.pending.filter((id) => id !== target)
    })
  }

  // ── 행정부
  async listOrders() {
    await delay()
    this.requireSession()
    this.settleGov()
    return structuredClone([...this.db.orders].sort((a, b) => b.no - a.no))
  }

  async issueOrder(o: Pick<ExecutiveOrder, 'title' | 'body' | 'until'> & { lawId: string; articleId: string }) {
    await delay()
    const s = this.requirePermission('gov.executiveOrder')
    const law = this.db.laws.find((l) => l.id === o.lawId)
    const art = law?.articles.find((a) => a.id === o.articleId)
    if (!law || !art) throw new DataError('invalid', '근거 법 조항을 골라 주세요.')
    if (!o.title.trim() || !o.body.trim()) throw new DataError('invalid', '제목과 내용을 적어 주세요.')
    if (!o.until || o.until < ymd(new Date())) throw new DataError('invalid', '기간(끝나는 날)을 오늘 이후로 정해 주세요.')
    this.mutate((db) => {
      db.orders.push({
        id: newId(),
        no: Math.max(0, ...db.orders.map((x) => x.no)) + 1,
        title: o.title.trim(),
        body: o.body.trim(),
        lawRef: { lawId: law.id, articleId: art.id, label: `${law.title} ${art.title}` },
        issuedAt: now(),
        until: o.until,
        issuedBy: this.actorName(s),
        status: 'active',
      })
    })
  }

  async revokeOrder(orderId: string, by: 'assembly' | 'court', reason: string) {
    await delay()
    if (by === 'court') this.requireTeacher()
    else this.requirePermission('session.run')
    if (!reason.trim()) throw new DataError('invalid', '사유를 적어 주세요.')
    this.mutate((db) => {
      const o = db.orders.find((x) => x.id === orderId)
      if (!o || o.status !== 'active') throw new DataError('invalid', '시행 중인 행정명령이 아니에요.')
      o.status = 'revoked'
      o.revoked = { by, reason: reason.trim(), at: now() }
    })
  }

  async listComplaints(): Promise<Complaint[]> {
    await delay()
    const s = this.requireSession()
    return [...this.db.complaints]
      .sort((a, b) => b.at.localeCompare(a.at))
      .map(({ authorId, ...c }) => ({
        ...structuredClone(c),
        // 민원인 이름은 교사만 — D-018
        authorName: s.role === 'teacher' ? this.nameOf(this.db, authorId) : undefined,
        mine: s.role === 'student' && s.studentId === authorId,
      }))
  }

  async postComplaint(c: Pick<Complaint, 'board' | 'title' | 'body'>) {
    await delay()
    const s = this.requireStudent()
    if (!c.title.trim() || !c.body.trim()) throw new DataError('invalid', '제목과 내용을 적어 주세요.')
    this.mutate((db) => {
      db.complaints.push({ id: newId(), board: c.board, title: c.title.trim(), body: c.body.trim(), at: now(), authorId: s.studentId })
    })
  }

  async answerComplaint(id: string, text: string) {
    await delay()
    const s = this.requirePermission('complaint.answer')
    if (!text.trim()) throw new DataError('invalid', '답변을 적어 주세요.')
    this.mutate((db) => {
      const c = db.complaints.find((x) => x.id === id)
      if (!c) throw new DataError('invalid', '민원을 찾을 수 없어요.')
      let by = this.actorName(s)
      if (s.role === 'student') {
        const pos = db.assignments
          .filter((a) => a.studentId === s.studentId && !a.endedAt)
          .map((a) => db.positions.find((p) => p.id === a.positionId))
          .find((p) => p && !p.isDuty && p.permissions.includes('complaint.answer'))
        if (pos) by = `${s.name} (${pos.name})`
      }
      c.answer = { text: text.trim(), by, at: now() }
    })
  }

  /** 내가 맡은 부처 직책 (시민의무 제외) */
  private myOfficePositions(db: MockDb, studentId: string) {
    return db.assignments
      .filter((a) => a.studentId === studentId && !a.endedAt)
      .map((a) => db.positions.find((p) => p.id === a.positionId))
      .filter((p): p is Position => !!p && !p.isDuty && p.permissions.length > 0)
  }

  async listReports() {
    await delay()
    const s = this.requireSession()
    const all = s.role === 'teacher' || this.permissionsOf(s.studentId).includes('gov.viewAllReports')
    const mine = s.role === 'student' ? this.myOfficePositions(this.db, s.studentId) : []
    const ids = new Set(mine.map((p) => p.id))
    return {
      reports: structuredClone(this.db.reports.filter((r) => all || ids.has(r.positionId)).sort((a, b) => b.at.localeCompare(a.at))),
      myPositions: mine.map((p) => ({ id: p.id, name: p.name })),
    }
  }

  async saveReport(positionId: string, text: string) {
    await delay()
    const s = this.requireStudent()
    const pos = this.myOfficePositions(this.db, s.studentId).find((p) => p.id === positionId)
    if (!pos) throw new DataError('forbidden', '맡고 있는 부처의 보고만 쓸 수 있어요.')
    if (!text.trim()) throw new DataError('invalid', '보고 내용을 적어 주세요.')
    const d = new Date()
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const weekStart = ymd(d)
    this.mutate((db) => {
      const prev = db.reports.find((r) => r.positionId === positionId && r.weekStart === weekStart)
      if (prev) Object.assign(prev, { text: text.trim(), by: s.name, at: now() })
      else db.reports.push({ id: newId(), positionId, positionName: pos.name, weekStart, text: text.trim(), by: s.name, at: now() })
    })
  }

  // ── 사법부
  async listViolations() {
    await delay()
    const s = this.requireSession()
    if (s.role === 'teacher') return structuredClone(this.db.violations)
    const perms = this.permissionsOf(s.studentId)
    return structuredClone(
      this.db.violations.filter(
        (v) => perms.includes('violation.review') || v.studentId === s.studentId || (perms.includes('violation.record') && v.recordedBy === s.name),
      ),
    )
  }

  async recordViolation(v: { studentId: string; fineKey: FinePolicyKey; note: string }) {
    await delay()
    const s = this.requirePermission('violation.record')
    if (!FINE_POLICY_KEYS.includes(v.fineKey)) throw new DataError('invalid', '벌금 종류를 골라 주세요.')
    this.mutate((db) => {
      const st = this.findStudent(db, v.studentId)
      const law = db.laws.find((l) => l.articles.some((a) => a.text.includes(`{${v.fineKey}}`)))
      const art = law?.articles.find((a) => a.text.includes(`{${v.fineKey}}`))
      db.violations.push({
        id: newId(),
        studentId: st.id,
        studentName: st.name,
        fineKey: v.fineKey,
        amount: db.policies[v.fineKey],
        lawLabel: law && art ? `${law.title} ${art.title}` : POLICY_DEFS[v.fineKey].label,
        note: v.note.trim(),
        recordedBy: this.actorName(s),
        recordedAt: now(),
        status: 'recorded',
      })
    })
  }

  async reviewViolations(ids: string[], ok: boolean, reason?: string) {
    await delay()
    const s = this.requirePermission('violation.review')
    if (!ok && !reason?.trim()) throw new DataError('invalid', '빼는 사유를 적어 주세요.')
    this.mutate((db) => {
      for (const v of db.violations) {
        if (!ids.includes(v.id) || v.status !== 'recorded') continue
        v.reviewedBy = this.actorName(s)
        if (ok) {
          v.status = 'submitted'
          v.submittedAt = now()
        } else {
          v.status = 'dismissed'
          v.decidedAt = now()
          v.dismissReason = `검사 확인: ${reason!.trim()}`
        }
      }
    })
  }

  async decideViolations(ids: string[], ok: boolean, reason?: string) {
    await delay()
    const s = this.requireTeacher()
    if (!ok && !reason?.trim()) throw new DataError('invalid', '기각 사유를 적어 주세요.')
    return this.mutate((db) => {
      let charged = 0
      const skipped: string[] = []
      for (const v of db.violations) {
        if (!ids.includes(v.id) || (v.status !== 'submitted' && v.status !== 'recorded')) continue
        if (!ok) {
          v.status = 'dismissed'
          v.decidedAt = now()
          v.dismissReason = reason!.trim()
          continue
        }
        if (studentBalance(db, v.studentId) - v.amount < -db.settings.minusLimit) {
          skipped.push(v.studentName)
          continue
        }
        post(db, { requestId: `fine-${v.id}`, from: studentRef(v.studentId), to: { kind: 'treasury' }, amount: v.amount, reason: `벌금: ${v.lawLabel}${v.note ? ` (${v.note})` : ''}`, category: 'fine', by: this.actorName(s) })
        enforceArrears(db, v.studentId)
        v.status = 'approved'
        v.decidedAt = now()
        charged += 1
      }
      return { charged, skipped }
    })
  }

  // ── 여론조사
  async listPolls(): Promise<Poll[]> {
    await delay()
    const s = this.requireSession()
    const me = s.role === 'student' ? s.studentId : undefined
    return [...this.db.polls]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ votes, ...p }) => {
        const myVote = me !== undefined ? votes[me] : undefined
        const show = p.closed || myVote !== undefined || s.role === 'teacher'
        return {
          ...structuredClone(p),
          total: Object.keys(votes).length,
          myVote,
          counts: show ? p.options.map((_, i) => Object.values(votes).filter((v) => v === i).length) : undefined,
        }
      })
  }

  private requirePollAdmin() {
    const s = this.requireSession()
    if (s.role === 'teacher') return s
    if (!this.permissionsOf(s.studentId).includes('gov.executiveOrder')) throw new DataError('forbidden', '여론조사는 선생님과 대통령이 열어요.')
    return s
  }

  async createPoll(question: string, options: string[]) {
    await delay()
    const s = this.requirePollAdmin()
    const q = question.trim()
    const opts = options.map((o) => o.trim()).filter(Boolean)
    if (!q || opts.length < 2 || opts.length > 6) throw new DataError('invalid', '질문과 보기 2~6개를 적어 주세요.')
    this.mutate((db) => {
      db.polls.push({ id: newId(), question: q, options: opts, createdBy: this.actorName(s), createdAt: now(), closed: false, votes: {} })
    })
  }

  async votePoll(pollId: string, option: number) {
    await delay(60)
    const s = this.requireStudent()
    this.mutate((db) => {
      const p = db.polls.find((x) => x.id === pollId)
      if (!p || p.closed) throw new DataError('invalid', '마감된 여론조사예요.')
      if (p.votes[s.studentId] !== undefined) throw new DataError('invalid', '이미 응답했어요.')
      if (!Number.isInteger(option) || option < 0 || option >= p.options.length) throw new DataError('invalid', '보기를 골라 주세요.')
      p.votes[s.studentId] = option
    })
  }

  async closePoll(pollId: string) {
    await delay()
    this.requirePollAdmin()
    this.mutate((db) => {
      const p = db.polls.find((x) => x.id === pollId)
      if (p) p.closed = true
    })
  }

  // ───────────────────────── 5단계: 성장 ─────────────────────────

  /** 레벨 N 달성 보상 = 기본 보상 × 그 구간 배수 (D-024, 교사 설정) */
  private levelReward(db: MockDb, level: number) {
    const tiers = [...db.settings.levelUpBonus].sort((a, b) => a.fromLevel - b.fromLevel)
    const mult = tiers.filter((t) => level >= t.fromLevel).at(-1)?.multiplier ?? 1
    return db.settings.levelUpReward * mult
  }

  /** 한 칸 채우기. 12칸이 차면 레벨업하고 보상은 새로 발행 (D-022) */
  private stamp(db: MockDb, studentId: string, kind: StampKind, by: string, result: StampResult, note?: string) {
    const g = (db.growth[studentId] ??= { level: 0, filled: 0 })
    const rec: GrowthStamp = { id: newId(), studentId, kind, date: ymd(new Date()), at: now(), by, note: note?.trim() || undefined }
    g.filled += 1
    result.stamped += 1
    if (g.filled >= GROWTH_SLOTS) {
      g.filled -= GROWTH_SLOTS
      g.level += 1
      rec.levelUp = g.level
      const reward = this.levelReward(db, g.level)
      const name = this.nameOf(db, studentId)
      if (reward > 0) {
        post(db, { requestId: `levelup-${studentId}-${g.level}`, from: { kind: 'issuance' }, to: studentRef(studentId), amount: reward, reason: `${g.level}레벨 달성 보상`, category: 'growth', by })
      }
      result.levelUps.push({ name, level: g.level, reward })
    }
    db.stamps.push(rec)
  }

  private stampedToday(db: MockDb, studentId: string, kind: StampKind) {
    const today = ymd(new Date())
    return db.stamps.some((s) => s.studentId === studentId && s.kind === kind && s.date === today)
  }

  private ownedAvatarParts(db: MockDb, studentId: string) {
    const owned = new Set<string>()
    for (const item of db.inventory) {
      if (item.studentId !== studentId || item.liquidatedAt || item.usedAt) continue
      const part = avatarPartForProduct({ ...item, id: item.itemId })
      if (part) owned.add(part.id)
    }
    return [...owned]
  }

  async getMyAvatar() {
    await delay()
    const { studentId } = this.requireStudent()
    const owned = this.ownedAvatarParts(this.db, studentId)
    return { appearance: resolveAvatar(this.db.avatars[studentId], owned), owned }
  }

  async saveMyAvatar(appearance: AvatarAppearance) {
    await delay()
    const { studentId } = this.requireStudent()
    return this.mutate((db) => {
      const resolved = resolveAvatar(appearance, this.ownedAvatarParts(db, studentId))
      if (!appearance || AVATAR_SLOT_KEYS.some((slot) => appearance[slot] !== resolved[slot])) {
        throw new DataError('invalid', '사용할 수 있는 파츠만 선택해 주세요. 유료 파츠는 구매한 뒤 장착할 수 있어요.')
      }
      db.avatars[studentId] = resolved
      return { ...resolved }
    })
  }

  async getGrowthBoard(): Promise<GrowthBoard> {
    await delay()
    const s = this.requireSession()
    const db = this.db
    const today = ymd(new Date())
    return {
      cards: [...db.students]
        .sort((a, b) => a.number - b.number)
        .map((st) => {
          const g = db.growth[st.id] ?? { level: 0, filled: 0 }
          return {
            studentId: st.id,
            avatar: db.avatars[st.id] ? resolveAvatar(db.avatars[st.id], this.ownedAvatarParts(db, st.id)) : undefined,
            name: st.name,
            number: st.number,
            talent: st.talent,
            level: g.level,
            filled: g.filled,
            attendedToday: this.stampedToday(db, st.id, 'attendance'),
            homeworkToday: this.stampedToday(db, st.id, 'homework'),
          }
        }),
      slots: GROWTH_SLOTS,
      levelUpReward: db.settings.levelUpReward,
      levelUpBonus: structuredClone(db.settings.levelUpBonus),
      myStamps:
        s.role === 'student'
          ? structuredClone(db.stamps.filter((x) => x.studentId === s.studentId).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20))
          : [],
      today,
    }
  }

  async checkAttendance(absentIds: string[]) {
    await delay()
    const s = this.requireTeacher()
    return this.mutate((db) => {
      const result: StampResult = { stamped: 0, levelUps: [] }
      for (const st of db.students) {
        if (absentIds.includes(st.id) || this.stampedToday(db, st.id, 'attendance')) continue
        this.stamp(db, st.id, 'attendance', this.actorName(s), result)
      }
      return result
    })
  }

  async checkHomework(studentIds: string[]) {
    await delay()
    const s = this.requirePermission('growth.homework')
    return this.mutate((db) => {
      const result: StampResult = { stamped: 0, levelUps: [] }
      for (const id of new Set(studentIds)) {
        this.findStudent(db, id)
        if (this.stampedToday(db, id, 'homework')) continue
        this.stamp(db, id, 'homework', this.actorName(s), result)
      }
      return result
    })
  }

  async giveMission(studentIds: string[], note: string) {
    await delay()
    const s = this.requireTeacher()
    if (studentIds.length === 0) throw new DataError('invalid', '학생을 골라 주세요.')
    return this.mutate((db) => {
      const result: StampResult = { stamped: 0, levelUps: [] }
      for (const id of new Set(studentIds)) {
        this.findStudent(db, id)
        this.stamp(db, id, 'mission', this.actorName(s), result, note)
      }
      return result
    })
  }

  async setTalent(studentId: string, talent: Talent) {
    await delay()
    const s = this.requireSession()
    if (!TALENTS.includes(talent)) throw new DataError('invalid', '재능을 골라 주세요.')
    this.mutate((db) => {
      const st = this.findStudent(db, studentId)
      if (s.role === 'student') {
        if (s.studentId !== studentId) throw new DataError('forbidden', '내 재능만 정할 수 있어요.')
        if (st.talent) throw new DataError('invalid', '재능은 한 번 정하면 선생님만 바꿀 수 있어요.')
      }
      st.talent = talent
    })
  }

  async listStamps(studentId: string): Promise<GrowthStamp[]> {
    await delay()
    this.requireTeacher()
    this.findStudent(this.db, studentId)
    return structuredClone(this.db.stamps.filter((x) => x.studentId === studentId).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30))
  }

  /** 잘못 채운 칸 되돌리기: 마지막 레벨업 뒤에 채운 칸만 (보상이 이미 나간 칸은 그대로) */
  async undoStamp(stampId: string) {
    await delay()
    this.requireTeacher()
    this.mutate((db) => {
      const st = db.stamps.find((x) => x.id === stampId)
      if (!st) throw new DataError('invalid', '기록을 찾을 수 없어요.')
      const lastUp = db.stamps.filter((x) => x.studentId === st.studentId && x.levelUp).sort((a, b) => b.at.localeCompare(a.at))[0]
      const g = db.growth[st.studentId]
      if (st.levelUp || (lastUp && st.at <= lastUp.at) || !g || g.filled < 1) {
        throw new DataError('invalid', '레벨업에 쓰인 칸은 되돌릴 수 없어요.')
      }
      g.filled -= 1
      db.stamps = db.stamps.filter((x) => x.id !== stampId)
    })
  }

  async listPraise(): Promise<Praise[]> {
    await delay()
    const s = this.requireSession()
    return [...this.db.praise]
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((p) => ({
        id: p.id,
        toId: p.toId,
        toName: this.nameOf(this.db, p.toId),
        fromName: this.nameOf(this.db, p.fromId),
        text: p.text,
        at: p.at,
        mine: s.role === 'student' && s.studentId === p.fromId,
      }))
  }

  async postPraise(toId: string, text: string) {
    await delay()
    const s = this.requireStudent()
    const t = text.trim()
    if (!t) throw new DataError('invalid', '칭찬할 내용을 적어 주세요.')
    if (t.length > 200) throw new DataError('invalid', '200자 안으로 적어 주세요.')
    if (toId === s.studentId) throw new DataError('invalid', '친구를 칭찬해 주세요.')
    this.mutate((db) => {
      this.findStudent(db, toId)
      db.praise.push({ id: newId(), toId, fromId: s.studentId, text: t, at: now() })
    })
  }

  async deletePraise(id: string) {
    await delay()
    const s = this.requireSession()
    this.mutate((db) => {
      const p = db.praise.find((x) => x.id === id)
      if (!p) return
      if (s.role === 'student' && p.fromId !== s.studentId) throw new DataError('forbidden', '내가 쓴 칭찬만 지울 수 있어요.')
      db.praise = db.praise.filter((x) => x.id !== id)
    })
  }

  // ── 학년도와 데이터
  async exportData() {
    await delay()
    this.requireTeacher()
    return JSON.stringify(this.db, null, 2)
  }

  async importData(json: string) {
    await delay()
    this.requireTeacher()
    let data: Parameters<typeof upgradeDb>[0]
    try {
      data = JSON.parse(json)
    } catch {
      throw new DataError('invalid', '파일을 읽을 수 없어요. 내보내기로 만든 파일인지 확인하세요.')
    }
    const parsed = upgradeDb(data)
    if (!parsed) throw new DataError('invalid', '학민 2027 데이터 파일이 아니에요.')
    this.mutate((db) => Object.assign(db, parsed))
  }

  async resetData() {
    await delay()
    this.requireTeacher()
    this.mutate((db) => Object.assign(db, createSeedDb()))
  }

  async clearClass() {
    await delay()
    this.requireTeacher()
    this.mutate((db) => {
      // 학생과 학생이 남긴 기록은 모두 비운다
      Object.assign(db, {
        students: [],
        secrets: {},
        assignments: [],
        ledger: [],
        inventory: [],
        quests: [],
        lotto: [],
        deposits: [],
        holdings: {},
        payrollRuns: [],
        economy: {},
        monthlyTaxRuns: [],
        parties: [],
        sessions: [],
        bills: [],
        orders: [],
        complaints: [],
        reports: [],
        violations: [],
        polls: [],
        growth: {},
        avatars: {},
        stamps: [],
        praise: [],
      } satisfies Partial<MockDb>)
    })
  }
}
