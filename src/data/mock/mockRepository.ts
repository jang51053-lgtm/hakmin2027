import { POLICY_DEFS, POLICY_KEYS, formatPolicy, type Policies, type PolicyKey } from '../policies'
import { DataError, type DataRepository } from '../repository'
import {
  PERMISSION_KEYS,
  TALENTS,
  type AccountRef,
  type AdjustRequest,
  type Law,
  type LedgerTransaction,
  type MyAccount,
  type Permission,
  type Position,
  type Session,
  type Student,
  type TeacherSettings,
} from '../types'
import { DEFAULT_PIN, MOCK_TEACHER, createSeedDb, type MockDb } from './seed'

const SESSION_KEY = 'hakmin2027.mock.session'
const DB_KEY = 'hakmin2027.mock.db'

/** 네트워크처럼 보이도록 약간 기다린다 (로딩 화면 확인용) */
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

const sameAccount = (a: AccountRef, b: AccountRef) =>
  a.kind === b.kind && (a.kind !== 'student' || (b.kind === 'student' && a.studentId === b.studentId))

const isWholeWon = (n: number) => Number.isInteger(n) && n > 0 && n <= 100_000_000

function balanceOf(ledger: LedgerTransaction[], account: AccountRef) {
  let sum = 0
  for (const t of ledger) {
    if (sameAccount(t.to, account)) sum += t.amount
    if (sameAccount(t.from, account)) sum -= t.amount
  }
  return sum
}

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
        if (parsed.version === 2) return parsed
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

  async assignPosition(studentId: string, positionId: string, scope?: string) {
    await delay()
    this.requireTeacher()
    return this.mutate((db) => {
      this.findStudent(db, studentId)
      if (!db.positions.some((p) => p.id === positionId)) throw new DataError('invalid', '직책을 찾을 수 없어요.')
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
    this.requireTeacher()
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
    this.requirePermission('treasury.manage')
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
      return tx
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
    if (parsed.version !== 2 || !Array.isArray(parsed.students) || !Array.isArray(parsed.ledger)) {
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
