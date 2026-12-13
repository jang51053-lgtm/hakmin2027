// 학민 2027 도메인 타입
// 마스터 플랜 v1.1 / decisions.md의 결정 번호(D-xxx)를 주석으로 남긴다.

import type { PolicyKey, SalaryPolicyKey } from './policies'

/** 시스템이 할 수 있는 일. 목록은 코드에 고정한다 (D-003). */
export const PERMISSIONS = {
  // 학민정부
  'law.promulgate': '법안 공포',
  'gov.executiveOrder': '행정명령 발령',
  'gov.viewAllReports': '모든 부처 보고·민원 열람',
  'bill.propose.solo': '1인 발의 (당대표)',
  'party.adoptLine': '당론 채택',
  'session.run': '회의 진행 (표결 시작·마감, 임시회 소집)',
  'minutes.write': '회의록 작성',
  'violation.record': '위반 기록',
  'violation.review': '위반 체크리스트 검사·상신',
  'duty.assign': '시민의무 배정',
  // 학민증권
  'treasury.manage': '국고 관리·예산안 작성',
  'pos.operate': '상점 POS 결제 처리',
  'lotto.run': '로또 회차 운영',
  'quest.post': '의뢰 등록',
  'quest.confirm': '의뢰·상시 과제 완료 확인',
  // 성장
  'growth.homework': '과제 칸 채우기',
} as const

export type Permission = keyof typeof PERMISSIONS
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[]

/** 권한을 화면에서 묶어 보여 줄 때 쓰는 분류 */
export const PERMISSION_GROUPS: { name: string; keys: Permission[] }[] = [
  {
    name: '학민정부',
    keys: [
      'law.promulgate',
      'gov.executiveOrder',
      'gov.viewAllReports',
      'bill.propose.solo',
      'party.adoptLine',
      'session.run',
      'minutes.write',
      'violation.record',
      'violation.review',
      'duty.assign',
    ],
  },
  { name: '학민증권', keys: ['treasury.manage', 'pos.operate', 'lotto.run', 'quest.post', 'quest.confirm'] },
  { name: '성장', keys: ['growth.homework'] },
]

/** 직책 = 교사가 이름을 붙인 권한 묶음 (D-003) */
export interface Position {
  id: string
  name: string
  /** 원래 부르던 이름 (예: 청소부장) */
  alias?: string
  permissions: Permission[]
  /** 월급은 법으로 정한 정책 값을 가리킨다 (D-016). 없으면 월급 없음 */
  salaryPolicy?: SalaryPolicyKey
}

export const TALENTS = ['미술', '체육', '학습', '봉사'] as const
export type Talent = (typeof TALENTS)[number]

export interface Student {
  id: string
  /** 학년도 + 번호 (예: 2701) — D-025 */
  loginId: string
  number: number
  name: string
  talent?: Talent
  /** 투표권 없음 (재적 제외) */
  noVote?: boolean
}

export interface PositionAssignment {
  id: string
  positionId: string
  studentId: string
  /** 범위 (예: 정당 이름) */
  scope?: string
  startedAt: string
  endedAt?: string
}

export type Session =
  | { role: 'student'; studentId: string; name: string; loginId: string }
  | { role: 'teacher'; name: string; email: string }

/** 원장 계좌 종류 */
export type AccountRef =
  | { kind: 'student'; studentId: string }
  | { kind: 'treasury' }
  /** 새 돈이 생기고 사라지는 곳 (성장 보상, 기본금) — D-022 */
  | { kind: 'issuance' }

export type LedgerCategory =
  | 'salary'
  | 'tax'
  | 'fine'
  | 'shop'
  | 'interest'
  | 'growth'
  | 'manual'
  | 'quest'
  | 'lotto'
  | 'fee'
  | 'budget'
  | 'base'

export const CATEGORY_LABEL: Record<LedgerCategory, string> = {
  salary: '월급',
  tax: '세금',
  fine: '벌금',
  shop: '상점',
  interest: '이자',
  growth: '성장 보상',
  manual: '교사 지급·회수',
  quest: '의뢰',
  lotto: '로또',
  fee: '수수료',
  budget: '예산',
  base: '국고 기본금',
}

/** 추가 전용 원장의 거래 한 건. 금액은 정수 원. 고치거나 지우지 않는다. */
export interface LedgerTransaction {
  id: string
  /** 같은 요청의 중복 처리를 막는 키 */
  requestId: string
  at: string
  from: AccountRef
  to: AccountRef
  amount: number
  reason: string
  category: LedgerCategory
  /** 처리한 사람 (교사 / 학생 이름) */
  by?: string
}

export interface WalletSummary {
  balance: number
  recent: LedgerTransaction[]
}

export interface TreasurySummary {
  balance: number
  /** 국고 : 실물 비율 (기본 10) — D-022 */
  ratio: number
  /** 국고 기본금 */
  base: number
  /** 국고 관리 권한자·교사에게만 채워진다 */
  recent?: LedgerTransaction[]
}

/** 교사 설정 (법이 아닌 값) — v1.1 10장 */
export interface TeacherSettings {
  yearName: string
  /** 아이디 앞자리 (학년도 두 자리, 예: 27) */
  loginPrefix: string
  treasuryRatio: number
  treasuryBase: number
  /** 마이너스 한도 (양수로 적는다. 20000 → -20,000원까지) */
  minusLimit: number
  rfidLimit: number
  levelUpReward: number
  /** 레벨 구간별 배수 (예: 10레벨부터 ×2) */
  levelUpBonus: { fromLevel: number; multiplier: number }[]
  /** 법으로 해금되는 제도 (D-021) */
  unlocks: { impeachment: boolean; veto: boolean; extraTaxes: boolean }
}

export interface LawArticle {
  id: string
  title: string
  /** 본문. {정책키} 자리에 현재 값이 보인다 */
  text: string
}

export interface LawRevision {
  at: string
  by: string
  summary: string
}

export interface Law {
  id: string
  kind: 'constitution' | 'law'
  title: string
  articles: LawArticle[]
  /** 교사 메모 (일부러 파 둔 허점 등). 학생에게는 오지 않는다 */
  teacherNote?: string
  revisions: LawRevision[]
}

export interface MyAccount {
  student: Student
  mustChangePassword: boolean
  pinIsDefault: boolean
  pinLocked: boolean
  assignments: { assignment: PositionAssignment; position: Position }[]
  permissions: Permission[]
}

export interface AdjustRequest {
  requestId: string
  studentId: string
  direction: 'give' | 'take'
  /** 지급할 때 돈이 나오는 곳 */
  source: 'treasury' | 'issuance'
  amount: number
  reason: string
}

export type { PolicyKey }
