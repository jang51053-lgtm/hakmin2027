import { POLICY_DEFS, POLICY_KEYS, formatPolicy, type Policies, type PolicyKey } from '../policies'
import { DataError, type DataRepository } from '../repository'
import {
  PERMISSION_KEYS,
  TALENTS,
  type AccountRef,
  type AdjustRequest,
  type LottoRound,
  type Quest,
  type ShopItem,
  type Stock,
  type Law,
  type LedgerTransaction,
  type MyAccount,
  type Permission,
  type Position,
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
  enforceArrears,
  inArrears,
  isDuplicate,
  minBalanceSince,
  post,
  sameAccount,
  settleDue,
  studentBalance,
  studentRef,
  treasuryBalance,
  ymd,
} from './economy'
import { DB_VERSION, DEFAULT_PIN, MOCK_TEACHER, createSeedDb, type MockDb } from './seed'

const SESSION_KEY = 'hakmin2027.mock.session'
const DB_KEY = 'hakmin2027.mock.db'

/** 네트워크처럼 보이도록 약간 기다린다 (로딩 화면 확인용) */
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

const isWholeWon = (n: number) => Number.isInteger(n) && n > 0 && n <= 100_000_000

const latestFirst = (list: LedgerTransaction[], limit: number) =>
  [...list].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)

/**
 * 가짜 데이터 창구. 브라우저 localStorage에 저장한다 (기기마다 따로).
 * 권한 검사와 돈 규칙은 여기서 지킨다. Supabase 구현에서는 RLS·RPC가 같은 일을 한다.
 */
export class MockRepository implements DataRepository {
  private db: MockDb = this.load()

  // ── 저장
  private load(): MockDb {
    try {
      const raw = localStorage.getItem(DB_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as MockDb
        if (parsed.version === DB_VERSION) return parsed
      }
    } catch {
      /* 깨진 저장값은 새로 만든다 */
    }
    const fresh = createSeedDb()
    localStorage.setItem(DB_KEY, JSON.stringify(fresh))
    return fresh
  }

  /** 변경을 한 번에 적용한다. 실패하면 저장하지 않는다. */
  private mutate<T>(fn: (db: MockDb) => T): T {
    const draft = structuredClone(this.db)
    const result = fn(draft)
    this.db = draft
    localStorage.setItem(DB_KEY, JSON.stringify(draft))
    return result
  }

  // ── 세션과 권한
  private readSession(): Session | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY)
      const s = raw ? (JSON.parse(raw) as Session) : null
      // 가져오기·초기화로 학생이 사라졌으면 로그인을 끊는다
      if (s?.role === 'student' && !this.db.students.some((st) => st.id === s.studentId)) return null
      return s
    } catch {
      return null
    }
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
    const perms = new Set<Permission>()
    for (const a of this.db.assignments) {
      if (a.studentId !== studentId || a.endedAt) continue
      this.db.positions.find((p) => p.id === a.positionId)?.permissions.forEach((p) => perms.add(p))
    }
    return [...perms]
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
    return this.readSession()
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
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  async signOut() {
    await delay(40)
    localStorage.removeItem(SESSION_KEY)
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
    if (next.length < 4) throw new DataError('invalid', '새 비밀번호는 4자 이상으로 정해 주세요.')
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
    if (initialPassword.length < 4) throw new DataError('invalid', '초기 비밀번호는 4자 이상이에요.')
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
    if (initialPassword.length < 4) throw new DataError('invalid', '초기 비밀번호는 4자 이상이에요.')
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
      const next: Position = { id: p.id ?? newId(), name, alias: p.alias?.trim() || undefined, permissions, salaryPolicy: p.salaryPolicy }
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
    if (isDuplicate(this.db, requestId)) return this.db.inventory.filter((i) => i.studentId === s.studentId).at(-1)!
    return this.mutate((db) => {
      const item = db.shopItems.find((i) => i.id === itemId && i.active)
      if (!item) throw new DataError('invalid', '지금 팔지 않는 물건이에요.')
      if (item.stock !== null && item.stock <= 0) throw new DataError('invalid', '다 팔렸어요.')
      this.requireSpend(db, s.studentId, item.price)
      post(db, { requestId, from: studentRef(s.studentId), to: { kind: 'treasury' }, amount: item.price, reason: `상점 구매: ${item.name}`, category: 'shop', by: s.name })
      if (item.stock !== null) item.stock -= 1
      const inv = { id: newId(), studentId: s.studentId, itemId: item.id, name: item.name, icon: item.icon, kind: item.kind, price: item.price, boughtAt: now() }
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
    }
  }

  async trade(requestId: string, stockId: string, side: 'buy' | 'sell', qty: number) {
    await delay()
    const s = this.requireStudent()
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
        post(db, { requestId, from: { kind: 'market' }, to: me, amount, reason: `매도: ${stock.name} ${qty}주 × ${stock.price.toLocaleString('ko-KR')}원`, category: 'stock', by: s.name })
        post(db, { from: me, to: { kind: 'treasury' }, amount: fee, reason: `매도 수수료 ${db.policies['fee.stockSell']}%`, category: 'fee', by: '자동' })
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

  // ── 학년도와 데이터
  async exportData() {
    await delay()
    this.requireTeacher()
    return JSON.stringify(this.db, null, 2)
  }

  async importData(json: string) {
    await delay()
    this.requireTeacher()
    let parsed: MockDb
    try {
      parsed = JSON.parse(json) as MockDb
    } catch {
      throw new DataError('invalid', '파일을 읽을 수 없어요. 내보내기로 만든 파일인지 확인하세요.')
    }
    if (parsed.version !== DB_VERSION || !Array.isArray(parsed.students) || !Array.isArray(parsed.ledger)) {
      throw new DataError('invalid', '학민 2027 데이터 파일이 아니에요.')
    }
    this.mutate((db) => Object.assign(db, parsed))
  }

  async resetData() {
    await delay()
    this.requireTeacher()
    this.mutate((db) => Object.assign(db, createSeedDb()))
  }
}
