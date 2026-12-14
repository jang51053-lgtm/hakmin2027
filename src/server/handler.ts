/**
 * 서버(Supabase Edge Function)에서 돌아가는 부분.
 * 브라우저에서 검증한 규칙 코드(MockRepository)를 그대로 쓰고, 저장 장소만 요청마다 메모리로 바꾼다.
 * 로그인 확인, DB 읽기·쓰기, 학생 로그인 계정 맞추기는 supabase/functions/api/index.ts가 한다.
 */
import { MOCK_TEACHER, type MockDb } from '../data/mock/seed'
import { MockRepository, setMockDelay, type StorageLike } from '../data/mock/mockRepository'
import { DataError, type DataRepository } from '../data/repository'
import type { Session } from '../data/types'

setMockDelay(false)

const DB_KEY = 'hakmin2027.mock.db'
const SESSION_KEY = 'hakmin2027.mock.session'

/** 학생 로그인 계정의 이메일. 실제로 메일을 받지 않는 주소(.invalid)다. */
export const STUDENT_EMAIL_DOMAIN = 'students.hakmin2027.invalid'
export const studentEmail = (loginId: string) => `${loginId}@${STUDENT_EMAIL_DOMAIN}`

/** 브라우저가 부를 수 있는 기능. 로그인·로그아웃은 Supabase 로그인이 맡는다 */
const METHODS = [
  'getSession', 'getMyAccount', 'getMyPermissions', 'changeMyPassword', 'changeMyPin',
  'listStudents', 'createStudents', 'updateStudent', 'resetStudentPassword', 'resetStudentPin',
  'listPositions', 'savePosition', 'deletePosition', 'listAssignments', 'assignPosition', 'endAssignment',
  'getMyWallet', 'getTreasury', 'listBalances', 'getStudentLedger', 'listLedger', 'adjustBalance',
  'getSettings', 'saveSettings', 'getPolicies', 'setPolicies', 'getExtraTaxes', 'listLaws', 'saveLaw', 'deleteLaw',
  'getClassGoals', 'listMyDeposits', 'openDeposit', 'cancelDeposit', 'getInterestStatus', 'payWeeklyInterest',
  'previewPayroll', 'runPayroll', 'listMyPayslips', 'listShopItems', 'saveShopItem', 'buyItem', 'listMyInventory', 'useItem',
  'listQuests', 'saveQuest', 'joinQuest', 'cancelQuestEntry', 'submitQuest', 'judgeQuestEntry', 'removeQuestEntry', 'closeQuest',
  'listLottoRounds', 'createLottoRound', 'grantLottoTickets', 'buyLottoTicket', 'drawLotto',
  'getMarket', 'trade', 'advanceMarket', 'saveStock',
  'getAssembly', 'openSession', 'saveMinutes', 'proposeBill', 'respondCosign', 'withdrawBill', 'updateBill', 'deleteBill', 'startVote', 'castVote',
  'adoptPartyLine', 'closeVote', 'reviewBill', 'promulgateBill', 'vetoBill', 'executeBudget',
  'getPartyFunding', 'grantPartySubsidy', 'distributePartySubsidy', 'saveParty', 'deleteParty', 'requestJoinParty', 'decideJoin', 'leaveParty',
  'listOrders', 'issueOrder', 'revokeOrder', 'listComplaints', 'postComplaint', 'answerComplaint', 'listReports', 'saveReport',
  'listViolations', 'recordViolation', 'reviewViolations', 'decideViolations',
  'listPolls', 'createPoll', 'votePoll', 'closePoll',
  'getGrowthBoard', 'getMyAvatar', 'saveMyAvatar', 'checkAttendance', 'checkHomework', 'giveMission', 'setTalent', 'listStamps', 'undoStamp',
  'listPraise', 'postPraise', 'deletePraise',
  'exportData', 'importData', 'resetData', 'clearClass',
] as const satisfies readonly (keyof DataRepository)[]
export type ServerMethod = (typeof METHODS)[number]

// 인터페이스에 기능이 늘었는데 여기 빠뜨리면 타입 검사에서 걸리게 한다
type Missing = Exclude<keyof DataRepository, ServerMethod | 'signIn' | 'signOut'>
const allListed: [Missing] extends [never] ? true : Missing = true
void allListed

export const isServerMethod = (m: unknown): m is ServerMethod => typeof m === 'string' && (METHODS as readonly string[]).includes(m)

/** Supabase 로그인에서 확인한 사람 */
export type Identity = { role: 'teacher'; email: string } | { role: 'student'; studentId: string }

/** 비밀번호를 확인해야 하는 기능 (현재 비밀번호를 Supabase 로그인으로 먼저 확인한다) */
export const PASSWORD_CHECKED: Partial<Record<ServerMethod, number>> = { changeMyPassword: 0, changeMyPin: 0 }

export interface Outcome {
  ok: boolean
  result?: unknown
  error?: { code: DataError['code']; message: string }
  /** 바뀌었을 때만: 저장할 새 데이터 */
  data?: string
  /** 처음 만든 데이터인지 (예시 학생 비밀번호로 계정을 만들지 않기 위해) */
  initialized: boolean
  /** 로그인 계정에 반영할 새 비밀번호 (데이터에는 남기지 않는다) */
  passwords: { studentId: string; loginId: string; password: string }[]
  /** 학생 명단이 바뀌었으면 지금 명단 */
  students?: { id: string; loginId: string }[]
}

const studentList = (db: MockDb | null) => (db?.students ?? []).map((s) => ({ id: s.id, loginId: s.loginId }))

export function sessionFor(identity: Identity, db: MockDb | null): Session | null {
  if (identity.role === 'teacher') return { role: 'teacher', name: MOCK_TEACHER.name, email: identity.email }
  const st = db?.students.find((s) => s.id === identity.studentId)
  return st ? { role: 'student', studentId: st.id, name: st.name, loginId: st.loginId } : null
}

/**
 * 기능 하나를 실행한다.
 * @param verifiedPassword 비밀번호를 확인하는 기능에서, 서버가 Supabase 로그인으로 이미 확인한 현재 비밀번호
 */
export async function runMethod(method: ServerMethod, args: unknown[], identity: Identity, dataJson: string | null, verifiedPassword?: string): Promise<Outcome> {
  const before: MockDb | null = dataJson ? JSON.parse(dataJson) : null
  const base: Outcome = { ok: false, initialized: !dataJson, passwords: [] }
  // 저장된 데이터를 못 읽으면 절대 새로 만들지 않는다 (반 기록이 통째로 사라질 수 있다)
  if (dataJson && (typeof before !== 'object' || before === null || !Array.isArray(before.students) || !Array.isArray(before.ledger))) {
    return { ...base, error: { code: 'network', message: '서버 데이터를 읽지 못했어요. 선생님께 알려 주세요.' } }
  }
  const session = sessionFor(identity, before)
  if (!session && dataJson) return { ...base, error: { code: 'auth', message: '로그인 정보가 학급 명단에 없어요. 선생님께 문의하세요.' } }

  if (before && session?.role === 'student' && verifiedPassword !== undefined) {
    // 규칙 코드는 비밀번호를 데이터에서 비교한다. 서버가 이미 확인했으니 그 값을 잠깐 넣어 준다.
    const secret = before.secrets[session.studentId]
    if (secret) secret.password = verifiedPassword
  }

  const mem = new Map<string, string>()
  if (before) mem.set(DB_KEY, JSON.stringify(before))
  const storage: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
    removeItem: (k) => void mem.delete(k),
  }
  const repo = new MockRepository({ storage, trustSession: true })
  // 처음이면 예시 데이터가 만들어진 뒤 세션을 다시 확인한다
  const current: MockDb = JSON.parse(mem.get(DB_KEY)!)
  if (before && current.ledger.length < before.ledger.length) {
    // 규칙 코드가 데이터를 못 알아보고 예시 데이터로 바꿨다는 뜻
    return { ...base, error: { code: 'network', message: '서버 데이터 형식을 읽지 못했어요. 선생님께 알려 주세요.' } }
  }
  const s = session ?? sessionFor(identity, current)
  if (!s) return { ...base, error: { code: 'auth', message: '로그인 정보가 학급 명단에 없어요. 선생님께 문의하세요.' } }
  mem.set(SESSION_KEY, JSON.stringify(s))
  const start = mem.get(DB_KEY)!

  let out: Outcome
  try {
    const result = method === 'getSession' ? s : await (repo[method] as (...a: unknown[]) => Promise<unknown>).apply(repo, args)
    out = { ...base, ok: true, result: result ?? null }
  } catch (e) {
    if (e instanceof DataError) out = { ...base, error: { code: e.code, message: e.message } }
    else throw e
  }

  const end = mem.get(DB_KEY)!
  if (end === start && dataJson) return out

  // 비밀번호는 데이터에 남기지 않는다 → 로그인 계정으로 보낸다
  // (처음 만들 때와 초기화 때 들어오는 예시 비밀번호는 공개돼 있으니 계정에 쓰지 않는다)
  const after: MockDb = JSON.parse(end)
  for (const st of after.students) {
    const secret = after.secrets[st.id]
    if (secret && 'password' in secret) {
      if (!out.initialized && method !== 'resetData' && secret.password && secret.password !== verifiedPassword) {
        out.passwords.push({ studentId: st.id, loginId: st.loginId, password: secret.password })
      }
      delete (secret as { password?: string }).password
    }
  }
  const prevList = JSON.stringify(studentList(before))
  const nextList = studentList(after)
  if (JSON.stringify(nextList) !== prevList) out.students = nextList
  out.data = JSON.stringify(after)
  return out
}
