// 학민 2027 도메인 타입
// 마스터 플랜 v1.1 / decisions.md의 결정 번호(D-xxx)를 주석으로 남긴다.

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

/** 직책 = 교사가 이름을 붙인 권한 묶음 (D-003) */
export interface Position {
  id: string
  name: string
  /** 원래 부르던 이름 (예: 청소부장) */
  alias?: string
  permissions: Permission[]
  /** 월급 (정책 값, 법으로 정함) — 정수 원 */
  salary: number
}

export type Talent = '미술' | '체육' | '학습' | '봉사'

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
  positionId: string
  studentId: string
  /** 범위 (예: 정당 id) */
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
  /** 새 돈이 생기는 곳 (성장 보상) — D-022 */
  | { kind: 'issuance' }

/** 추가 전용 원장의 거래 한 건. 금액은 정수 원. */
export interface LedgerTransaction {
  id: string
  /** 같은 요청의 중복 처리를 막는 키 */
  requestId: string
  at: string
  from: AccountRef
  to: AccountRef
  amount: number
  reason: string
  category: 'salary' | 'tax' | 'fine' | 'shop' | 'interest' | 'growth' | 'manual' | 'quest' | 'lotto' | 'fee' | 'budget'
}

export interface WalletSummary {
  balance: number
  recent: LedgerTransaction[]
}

export interface TreasurySummary {
  balance: number
  /** 국고 : 실물 비율 (기본 10) — D-022 */
  ratio: number
}
