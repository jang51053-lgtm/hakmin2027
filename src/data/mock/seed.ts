import { defaultPolicies, type Policies } from '../policies'
import type { Law, LedgerTransaction, Position, PositionAssignment, Student, TeacherSettings } from '../types'

/**
 * 가짜 데이터 (개발용 가상 학생만 사용한다. 실제 학생 정보 금지)
 *
 * 테스트 계정
 *  - 학생: 아이디 2701 / 2702 / 2703, 비밀번호 hakmin1
 *  - 교사: teacher@hakmin.test, 비밀번호 teacher1
 */
export const MOCK_STUDENT_PASSWORD = 'hakmin1'
export const MOCK_TEACHER = { email: 'teacher@hakmin.test', password: 'teacher1', name: '담임 선생님' }
export const DEFAULT_PIN = '0000'

/** 가짜 데이터 저장소 전체 모양. localStorage에 통째로 저장한다. */
export interface MockDb {
  version: 2
  settings: TeacherSettings
  policies: Policies
  students: Student[]
  /** 학생 비밀번호·PIN (가짜 데이터 전용 평문. Supabase에서는 Auth와 해시 저장) */
  secrets: Record<string, { password: string; pin: string; mustChangePassword: boolean; pinFails: number }>
  positions: Position[]
  assignments: PositionAssignment[]
  ledger: LedgerTransaction[]
  laws: Law[]
}

const at = (d: string) => new Date(d).toISOString()

const seedStudents: Student[] = [
  { id: 's1', loginId: '2701', number: 1, name: '가상학생1', talent: '학습' },
  { id: 's2', loginId: '2702', number: 2, name: '가상학생2', talent: '미술' },
  { id: 's3', loginId: '2703', number: 3, name: '가상학생3', talent: '체육' },
]

/** 기본 직책 템플릿 (마스터 플랜 v1.1 4장) */
const seedPositions: Position[] = [
  { id: 'president', name: '대통령', permissions: ['law.promulgate', 'gov.executiveOrder', 'gov.viewAllReports'], salaryPolicy: 'salary.president' },
  { id: 'env', name: '환경부 장관', alias: '청소부장', permissions: ['duty.assign', 'violation.record'], salaryPolicy: 'salary.minister' },
  { id: 'edu', name: '교육부 장관', alias: '숙제부장', permissions: ['quest.confirm', 'growth.homework', 'violation.record'], salaryPolicy: 'salary.minister' },
  { id: 'meal', name: '급식부 장관', alias: '급식부장', permissions: ['duty.assign'], salaryPolicy: 'salary.minister' },
  { id: 'sports', name: '체육부 장관', alias: '체육부장', permissions: ['quest.post'], salaryPolicy: 'salary.minister' },
  { id: 'bank', name: '은행 총재', permissions: ['treasury.manage', 'pos.operate', 'lotto.run'], salaryPolicy: 'salary.minister' },
  { id: 'prosecutor', name: '검사', permissions: ['violation.review'], salaryPolicy: 'salary.minister' },
  { id: 'clerk', name: '회의록 기록자', permissions: ['minutes.write'] },
  { id: 'partyLeader', name: '정당 대표', permissions: ['bill.propose.solo', 'party.adoptLine'] },
]

const seedAssignments: PositionAssignment[] = [
  { id: 'a1', positionId: 'president', studentId: 's1', startedAt: at('2027-03-15T09:00:00') },
  { id: 'a2', positionId: 'bank', studentId: 's2', startedAt: at('2027-03-20T09:00:00') },
]

const seedSettings: TeacherSettings = {
  yearName: '2027학년도',
  loginPrefix: '27',
  treasuryRatio: 10,
  treasuryBase: 1_000_000,
  minusLimit: 20_000,
  rfidLimit: 5_000,
  levelUpReward: 2_000,
  levelUpBonus: [
    { fromLevel: 10, multiplier: 2 },
    { fromLevel: 20, multiplier: 3 },
    { fromLevel: 30, multiplier: 4 },
  ],
  unlocks: { impeachment: false, veto: false, extraTaxes: false },
}

/** 국고 기본금 + 예시 거래 몇 건 */
const seedLedger: LedgerTransaction[] = [
  { id: 't1', requestId: 'seed-1', at: at('2027-03-02T09:00:00'), from: { kind: 'issuance' }, to: { kind: 'treasury' }, amount: 1_000_000, reason: '국고 기본금', category: 'base', by: '교사' },
  { id: 't2', requestId: 'seed-2', at: at('2027-03-10T15:00:00'), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's1' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth', by: '교사' },
  { id: 't3', requestId: 'seed-3', at: at('2027-03-10T15:00:00'), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's2' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth', by: '교사' },
  { id: 't4', requestId: 'seed-4', at: at('2027-03-28T09:00:00'), from: { kind: 'treasury' }, to: { kind: 'student', studentId: 's1' }, amount: 10000, reason: '3월 월급 (대통령)', category: 'salary', by: '자동' },
  { id: 't5', requestId: 'seed-5', at: at('2027-03-28T09:00:00'), from: { kind: 'student', studentId: 's1' }, to: { kind: 'treasury' }, amount: 1000, reason: '소득세 10%', category: 'tax', by: '자동' },
  { id: 't6', requestId: 'seed-6', at: at('2027-04-01T12:30:00'), from: { kind: 'student', studentId: 's1' }, to: { kind: 'treasury' }, amount: 1500, reason: '상점 구매: 연필', category: 'shop', by: '가상학생1' },
]

const rev = (summary: string) => [{ at: at('2027-03-02T09:00:00'), by: '교사', summary }]

/**
 * 법전 템플릿 (D-016)
 * 헌법은 제헌국회(오프라인) 후 교사가 입력한다. 아래는 자리만 잡아 둔 예시다.
 * 일반 법률은 교사 템플릿: 학생들이 읽고 검토·수정한다. 일부러 허점을 둔다.
 */
const seedLaws: Law[] = [
  {
    id: 'constitution',
    kind: 'constitution',
    title: '학민국 헌법',
    articles: [
      { id: 'c1', title: '제1조 (국가)', text: '학민국은 민주공화국이다. 모든 권력은 학급 구성원에게서 나온다.' },
      { id: 'c2', title: '제2조 (평등)', text: '모든 구성원은 법 앞에 평등하다.' },
      { id: 'c3', title: '제3조 (입법)', text: '법률은 국회가 의결하고 대통령이 공포한다. 헌법은 재적 구성원 전원의 찬성으로만 고칠 수 있다.' },
    ],
    teacherNote: '제헌국회(오프라인)에서 학생들이 정한 내용으로 바꿔 입력하세요.',
    revisions: rev('헌법 자리 만들기 (제헌국회 후 교사가 입력)'),
  },
  {
    id: 'assembly',
    kind: 'law',
    title: '국회법',
    articles: [
      { id: 'as1', title: '제1조 (가결)', text: '법률안은 출석 의원의 {vote.passRate} 이상이 찬성하면 가결된다.' },
      { id: 'as2', title: '제2조 (발의)', text: '정당 대표는 혼자 발의할 수 있다. 정당 소속 의원은 {bill.partyMembers}이 모이고 정당 대표가 동의하면 발의할 수 있다. 무소속 의원은 본인을 포함해 {bill.independents}이 모이면 발의할 수 있다.' },
      { id: 'as3', title: '제3조 (공포)', text: '대통령은 교사의 허가를 받은 법률을 {promulgation.days} 안에 공포한다. 기한이 지나면 자동으로 공포된다.' },
    ],
    teacherNote: '허점: 회기 중 같은 법안을 다시 올리는 것을 막는 조항이 없음.',
    revisions: rev('교사 템플릿'),
  },
  {
    id: 'tax',
    kind: 'law',
    title: '세법',
    articles: [{ id: 'tx1', title: '제1조 (소득세)', text: '월급을 받을 때 월급의 {tax.income}를 소득세로 국고에 낸다.' }],
    teacherNote: '허점: 의뢰 보상·이자에 세금을 매기는지 정하지 않음.',
    revisions: rev('교사 템플릿'),
  },
  {
    id: 'salary',
    kind: 'law',
    title: '공무원 보수법',
    articles: [
      { id: 'sa1', title: '제1조 (월급일)', text: '월급은 매월 {payday}에 국고에서 지급한다.' },
      { id: 'sa2', title: '제2조 (월급)', text: '대통령은 {salary.president}, 장관·은행 총재·검사는 {salary.minister}을 받는다. 시민의무를 맡은 사람은 {salary.duty}을 더 받는다.' },
    ],
    teacherNote: '허점: 한 사람이 직책을 여러 개 맡을 때 월급을 모두 받는지 정하지 않음.',
    revisions: rev('교사 템플릿'),
  },
  {
    id: 'bank',
    kind: 'law',
    title: '은행법',
    articles: [
      { id: 'bk1', title: '제1조 (자유입출금 이자)', text: '자유입출금 계좌에는 매주 최저 잔액의 {interest.free}를 이자로 준다.' },
      { id: 'bk2', title: '제2조 (정기예금 이자)', text: '정기예금은 2주 만기에 {interest.term2w}, 4주 만기에 {interest.term4w}를 이자로 준다. 중도 해지하면 이자가 없다.' },
      { id: 'bk3', title: '제3조 (수수료)', text: '주식을 팔 때 판 금액의 {fee.stockSell}를 수수료로 국고에 낸다.' },
      { id: 'bk4', title: '제4조 (체납)', text: '계좌가 마이너스인 사람은 들어오는 돈의 {arrears.repay}를 먼저 갚는다.' },
    ],
    revisions: rev('교사 템플릿'),
  },
]

export function createSeedDb(): MockDb {
  const secrets: MockDb['secrets'] = {}
  for (const s of seedStudents) {
    secrets[s.id] = { password: MOCK_STUDENT_PASSWORD, pin: DEFAULT_PIN, mustChangePassword: false, pinFails: 0 }
  }
  return structuredClone({
    version: 2,
    settings: seedSettings,
    policies: defaultPolicies(),
    students: seedStudents,
    secrets,
    positions: seedPositions,
    assignments: seedAssignments,
    ledger: seedLedger,
    laws: seedLaws,
  })
}
