import type { LedgerTransaction, Position, PositionAssignment, Student } from '../types'

/**
 * 가짜 데이터 (개발용 가상 학생만 사용한다. 실제 학생 정보 금지)
 *
 * 테스트 계정
 *  - 학생: 아이디 2701 / 2702 / 2703, 비밀번호 hakmin1
 *  - 교사: teacher@hakmin.test, 비밀번호 teacher1
 */
export const MOCK_STUDENT_PASSWORD = 'hakmin1'
export const MOCK_TEACHER = { email: 'teacher@hakmin.test', password: 'teacher1', name: '담임 선생님' }

export const seedStudents: Student[] = [
  { id: 's1', loginId: '2701', number: 1, name: '가상학생1', talent: '학습' },
  { id: 's2', loginId: '2702', number: 2, name: '가상학생2', talent: '미술' },
  { id: 's3', loginId: '2703', number: 3, name: '가상학생3', talent: '체육' },
]

/** 기본 직책 템플릿 (마스터 플랜 v1.1 4장). 월급은 10장 임시값. */
export const seedPositions: Position[] = [
  { id: 'president', name: '대통령', permissions: ['law.promulgate', 'gov.executiveOrder', 'gov.viewAllReports'], salary: 10000 },
  { id: 'env', name: '환경부 장관', alias: '청소부장', permissions: ['duty.assign', 'violation.record'], salary: 5000 },
  { id: 'edu', name: '교육부 장관', alias: '숙제부장', permissions: ['quest.confirm', 'growth.homework', 'violation.record'], salary: 5000 },
  { id: 'meal', name: '급식부 장관', alias: '급식부장', permissions: ['duty.assign'], salary: 5000 },
  { id: 'sports', name: '체육부 장관', alias: '체육부장', permissions: ['quest.post'], salary: 5000 },
  { id: 'bank', name: '은행 총재', permissions: ['treasury.manage', 'pos.operate', 'lotto.run'], salary: 5000 },
  { id: 'prosecutor', name: '검사', permissions: ['violation.review'], salary: 5000 },
  { id: 'clerk', name: '회의록 기록자', permissions: ['minutes.write'], salary: 0 },
  { id: 'partyLeader', name: '정당 대표', permissions: ['bill.propose.solo', 'party.adoptLine'], salary: 0 },
]

export const seedAssignments: PositionAssignment[] = [
  { positionId: 'president', studentId: 's1', startedAt: '2027-03-15' },
  { positionId: 'bank', studentId: 's2', startedAt: '2027-03-20' },
]

const at = (d: string) => new Date(d).toISOString()

/** 국고 기본금 1,000,000원 + 예시 거래 몇 건 */
export const seedLedger: LedgerTransaction[] = [
  { id: 't1', requestId: 'seed-1', at: at('2027-03-02T09:00:00'), from: { kind: 'issuance' }, to: { kind: 'treasury' }, amount: 1_000_000, reason: '국고 기본금', category: 'manual' },
  { id: 't2', requestId: 'seed-2', at: at('2027-03-10T15:00:00'), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's1' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth' },
  { id: 't3', requestId: 'seed-3', at: at('2027-03-10T15:00:00'), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's2' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth' },
  { id: 't4', requestId: 'seed-4', at: at('2027-03-28T09:00:00'), from: { kind: 'treasury' }, to: { kind: 'student', studentId: 's1' }, amount: 10000, reason: '3월 월급 (대통령)', category: 'salary' },
  { id: 't5', requestId: 'seed-5', at: at('2027-03-28T09:00:00'), from: { kind: 'student', studentId: 's1' }, to: { kind: 'treasury' }, amount: 1000, reason: '소득세 10%', category: 'tax' },
  { id: 't6', requestId: 'seed-6', at: at('2027-04-01T12:30:00'), from: { kind: 'student', studentId: 's1' }, to: { kind: 'treasury' }, amount: 1500, reason: '상점 구매: 연필', category: 'shop' },
]
