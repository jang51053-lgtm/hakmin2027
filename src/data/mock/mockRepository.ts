import { DataError, type DataRepository } from '../repository'
import type { AccountRef, LedgerTransaction, Permission, Session } from '../types'
import {
  MOCK_STUDENT_PASSWORD,
  MOCK_TEACHER,
  seedAssignments,
  seedLedger,
  seedPositions,
  seedStudents,
} from './seed'

const SESSION_KEY = 'hakmin2027.mock.session'
/** 네트워크처럼 보이도록 약간 기다린다 (로딩 화면 확인용) */
const delay = (ms = 150) => new Promise((r) => setTimeout(r, ms))

const sameAccount = (a: AccountRef, b: AccountRef) =>
  a.kind === b.kind && (a.kind !== 'student' || (b.kind === 'student' && a.studentId === b.studentId))

/** 원장에서 잔액을 계산한다 (추가 전용 원장, 정수 원) */
function balanceOf(ledger: LedgerTransaction[], account: AccountRef) {
  let sum = 0
  for (const t of ledger) {
    if (sameAccount(t.to, account)) sum += t.amount
    if (sameAccount(t.from, account)) sum -= t.amount
  }
  return sum
}

export class MockRepository implements DataRepository {
  private students = [...seedStudents]
  private positions = [...seedPositions]
  private assignments = [...seedAssignments]
  private ledger = [...seedLedger]

  private readSession(): Session | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY)
      return raw ? (JSON.parse(raw) as Session) : null
    } catch {
      return null
    }
  }

  private requireSession(): Session {
    const s = this.readSession()
    if (!s) throw new DataError('auth', '로그인이 필요해요.')
    return s
  }

  async getSession() {
    await delay(50)
    return this.readSession()
  }

  async signIn(loginIdOrEmail: string, password: string) {
    await delay()
    const id = loginIdOrEmail.trim()
    let session: Session | null = null
    if (id === MOCK_TEACHER.email && password === MOCK_TEACHER.password) {
      session = { role: 'teacher', name: MOCK_TEACHER.name, email: MOCK_TEACHER.email }
    } else {
      const st = this.students.find((s) => s.loginId === id)
      if (st && password === MOCK_STUDENT_PASSWORD) {
        session = { role: 'student', studentId: st.id, name: st.name, loginId: st.loginId }
      }
    }
    if (!session) throw new DataError('auth', '아이디 또는 비밀번호가 맞지 않아요.')
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  async signOut() {
    await delay(50)
    localStorage.removeItem(SESSION_KEY)
  }

  async listStudents() {
    await delay()
    this.requireSession()
    return [...this.students]
  }

  async listPositions() {
    await delay()
    return [...this.positions]
  }

  async listAssignments() {
    await delay()
    return this.assignments.filter((a) => !a.endedAt)
  }

  async getMyPermissions(): Promise<Permission[]> {
    await delay(50)
    const s = this.requireSession()
    if (s.role === 'teacher') return []
    const mine = this.assignments.filter((a) => a.studentId === s.studentId && !a.endedAt)
    const perms = new Set<Permission>()
    for (const a of mine) {
      this.positions.find((p) => p.id === a.positionId)?.permissions.forEach((p) => perms.add(p))
    }
    return [...perms]
  }

  async getMyWallet(limit = 20) {
    await delay()
    const s = this.requireSession()
    if (s.role !== 'student') throw new DataError('forbidden', '학생 계정만 지갑이 있어요.')
    const me: AccountRef = { kind: 'student', studentId: s.studentId }
    const mine = this.ledger.filter((t) => sameAccount(t.to, me) || sameAccount(t.from, me))
    return {
      balance: balanceOf(this.ledger, me),
      recent: mine.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit),
    }
  }

  async getTreasury() {
    await delay()
    this.requireSession()
    return { balance: balanceOf(this.ledger, { kind: 'treasury' }), ratio: 10 }
  }
}
