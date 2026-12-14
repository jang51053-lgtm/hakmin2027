// 학민 2027 도메인 타입
// 마스터 플랜 v1.1 / decisions.md의 결정 번호(D-xxx)를 주석으로 남긴다.

import type { ExtraTaxKey, FinePolicyKey, MonthlyTaxKey, PolicyKey, SalaryPolicyKey } from './policies'
import type { AvatarAppearance } from './avatar'

/** 시스템이 할 수 있는 일. 목록은 코드에 고정한다 (D-003). */
export const PERMISSIONS = {
  // 학민정부
  'law.promulgate': '법안 공포',
  'gov.executiveOrder': '행정명령 발령',
  'gov.viewAllReports': '모든 부처 보고 열람',
  'complaint.answer': '민원 답변',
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
  'market.run': '주식시장 장 진행',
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
      'complaint.answer',
      'session.run',
      'minutes.write',
      'violation.record',
      'violation.review',
      'duty.assign',
    ],
  },
  { name: '학민증권', keys: ['treasury.manage', 'pos.operate', 'lotto.run', 'quest.post', 'quest.confirm', 'market.run'] },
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
  /** 시민의무(청소구역 등). 환경부 장관(duty.assign)도 배정할 수 있다 — D-014 */
  isDuty?: boolean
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
  /** 주식시장 (사고팔 때 오가는 곳. 시세 차익만큼 늘거나 준다) */
  | { kind: 'market' }
  /** 정기예금에 묶인 돈 */
  | { kind: 'deposit' }
  /** 학생 의뢰 보관금 — D-011 */
  | { kind: 'escrow' }
  /** 정당이 당원에게 분배할 보조금 — D-027 */
  | { kind: 'party'; partyId: string }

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
  | 'stock'
  | 'deposit'
  | 'dividend'
  | 'refund'
  | 'subsidy'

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
  stock: '주식',
  deposit: '정기예금',
  dividend: '배당',
  refund: '환불·청산',
  subsidy: '정당 보조금',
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
  extraTaxEnabled: Partial<Record<ExtraTaxKey, boolean>>
  /** 학년도 시작일 (첫 월급 기간의 시작) */
  yearStart: string
  /** 유료 로또 응모 허용 — D-012 */
  paidLotto: boolean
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

// ───────────────────────── 3단계: 학민증권 ─────────────────────────

/** 상점 물건 (교사 상점만) — D-009 */
export interface ShopItem {
  id: string
  name: string
  icon: string
  price: number
  /** ticket = 사용권 (체납 시 판매가로 청산), avatar = 캐릭터 아이템 */
  kind: 'ticket' | 'avatar'
  avatarPartId?: string
  desc?: string
  /** 남은 수량. null이면 무제한 */
  stock: number | null
  active: boolean
}

/** 보관함 (쿠폰·조각함을 하나로) — D-012 */
export interface InventoryItem {
  id: string
  studentId: string
  itemId: string
  name: string
  icon: string
  kind: ShopItem['kind']
  avatarPartId?: string
  price: number
  taxPaid?: number
  boughtAt: string
  usedAt?: string
  liquidatedAt?: string
}

export type QuestEntryStatus = 'joined' | 'waiting' | 'submitted' | 'done' | 'failed' | 'removed' | 'cancelled'

export interface QuestEntry {
  id: string
  studentId: string
  status: QuestEntryStatus
  /** 제출 내용 / 판정 사유 */
  note?: string
  reason?: string
  at: string
}

/** 의뢰 — D-011. standing = 상시 과제(정원 없음), recruit = 모집 의뢰(정원 있음) */
export interface Quest {
  id: string
  title: string
  desc: string
  reward: number
  kind: 'standing' | 'recruit'
  capacity?: number
  /** 마감일 (YYYY-MM-DD). 지나면 미완료 참여자는 자동으로 빠진다 */
  deadline?: string
  poster: { kind: 'teacher' } | { kind: 'student'; studentId: string; name: string }
  createdAt: string
  closed?: boolean
  entries: QuestEntry[]
}

/** 로또 회차 — D-012 */
export interface LottoRound {
  id: string
  title: string
  /** 당첨자 1명당 상금 (국고에서) */
  prize: number
  winners: number
  /** 응모비 (0이면 응모권 지급형) */
  fee: number
  status: 'open' | 'drawn'
  /** 학생별 응모권 수 */
  tickets: Record<string, number>
  result?: string[]
  createdAt: string
  drawnAt?: string
}

/** 정기예금 — D-013 */
export interface TermDeposit {
  id: string
  studentId: string
  principal: number
  weeks: 2 | 4
  ratePct: number
  startAt: string
  maturesAt: string
  status: 'active' | 'matured' | 'cancelled'
  closedAt?: string
  interestPaid?: number
}

/** 가상 주식 종목 — D-008 (정수 원) */
export interface Stock {
  id: string
  name: string
  icon: string
  desc: string
  price: number
  initPrice: number
  /** 그날 시작가. 하루 변동은 ±30%까지 */
  basePrice: number
  /** 변동성 (0.05 = 안정, 0.2 = 출렁임) */
  vol: number
  /** 거래정지 남은 날 */
  suspension: number
  dividend: boolean
  /** 날마다 종가 (최근 30일) */
  history: number[]
}

export interface Holding {
  stockId: string
  qty: number
  /** 평균 매입가 */
  avgPrice: number
}

export interface NewsItem {
  id: string
  at: string
  text: string
  tone: 'info' | 'good' | 'bad' | 'rumor'
}

/** 장 상태. phase 0 = 장 마감(대기), 1 = 오전장, 2 = 오후장 */
export interface MarketState {
  day: number
  phase: 0 | 1 | 2
  pendingRumor?: { text: string; effects: { id: string; dir: 'up' | 'down' }[] }
  news: NewsItem[]
}

export interface MarketView {
  state: MarketState
  stocks: Stock[]
  /** 학생에게만 */
  holdings?: Holding[]
  feePct: number
  tradeTaxPct: number
}

export interface MonthlyTaxRun {
  key: MonthlyTaxKey
  month: string
  collected: number
  paidCount: number
  skipped: string[]
}

export interface ExtraTaxView {
  month: string
  monthlyDay: number
  rates: Record<ExtraTaxKey, number>
  runs: MonthlyTaxRun[]
}

/** 급여 한 사람분 — D-014 */
export interface PayrollLine {
  studentId: string
  name: string
  items: { label: string; monthly: number; days: number; periodDays: number; amount: number }[]
  gross: number
  /** 감액 (사유 필수) */
  reduce: number
  hold: boolean
  note?: string
  tax: number
  net: number
}

export interface PayrollPreview {
  periodStart: string
  periodEnd: string
  /** 이미 지급한 기간이면 true (지급할 것 없음) */
  alreadyPaid: boolean
  lines: PayrollLine[]
  taxPct: number
  treasuryBalance: number
}

export interface PayrollAdjust {
  hold?: boolean
  reduce?: number
  note?: string
}

export interface Payslip {
  runId: string
  periodStart: string
  periodEnd: string
  paidAt: string
  line: PayrollLine
}

export interface InterestStatus {
  ratePct: number
  lastPaidAt?: string
  /** 이번 주에 지급할 수 있는가 */
  canPay: boolean
  /** 학생별 예상 이자 (지급 권한자에게만) */
  preview?: { studentId: string; name: string; minBalance: number; interest: number }[]
  /** 이번 주 이자 합계 (국고 관리 권한자에게) */
  totalPreview?: number
}

export interface ClassGoals {
  treasury: number
  ratio: number
  /** 정기예금 합계 */
  totalSavings: number
  /** 마이너스 잔액 합계 (양수) */
  totalArrears: number
}

// ───────────────────────── 4단계: 학민정부 ─────────────────────────

export interface PartyFunding {
  balance: number
  amountThisMonth: number
  paidThisMonth: boolean
  recentGrants: Pick<LedgerTransaction, 'id' | 'at' | 'amount'>[]
}

/** 정당 — D-017, D-020. 당대표는 1인 발의·당원 발의 동의·회기당 당론 채택 1회 */
export interface Party {
  id: string
  name: string
  color: string
  leaderId: string
  /** 당대표 포함 */
  members: string[]
  /** 가입 신청 (당대표가 승인) */
  pending: string[]
  createdAt: string
}

/** 회기: 월별 정기회 + 필요할 때 여는 임시회 — D-017 */
export interface AssemblySession {
  id: string
  kind: 'regular' | 'special'
  title: string
  openedAt: string
  closedAt?: string
  /** 회의록 (기록자 1명이 쓰는 칸) — D-020 */
  minutes: string
  minutesBy?: string
  minutesAt?: string
}

export type VoteChoice = 'yes' | 'no' | 'abstain'
export const VOTE_LABEL: Record<VoteChoice, string> = { yes: '찬성', no: '반대', abstain: '기권' }

/** 법안 내용 — D-015 (제정·개정·폐지·정책 값 변경) + D-020 (예산안) */
export type BillChange =
  | { kind: 'enact'; lawId?: string; newLawTitle?: string; articleTitle: string; text: string }
  | { kind: 'amend'; lawId: string; articleId: string; articleTitle: string; text: string; before: { title: string; text: string } }
  | { kind: 'repeal'; lawId: string; articleId: string; before: { title: string; text: string } }
  | { kind: 'policy'; key: PolicyKey; from: number; to: number }
  | { kind: 'budget'; items: { name: string; amount: number }[]; total: number }
  | { kind: 'removeOfficial'; target: RemovalTarget }

export interface RemovalTarget {
  assignmentId: string
  studentId: string
  positionName: string
  kind: 'impeachment' | 'noConfidence'
}

export const REMOVAL_LABEL = { impeachment: '탄핵', noConfidence: '불신임' } as const

export const BILL_KIND_LABEL: Record<BillChange['kind'], string> = {
  enact: '제정',
  amend: '개정',
  repeal: '폐지',
  policy: '정책 값 변경',
  budget: '예산안',
  removeOfficial: '탄핵·불신임',
}

/**
 * gathering 공동발의 모으는 중 → tabled 안건 → voting 표결 중 → passed 가결 / failed 부결
 * 가결 → approved 교사 허가 / returned 교사 반려 → promulgated 공포 / vetoed 거부권
 * 예산안: passed → executed 교사 구매·집행
 */
export type BillStatus = 'gathering' | 'tabled' | 'voting' | 'passed' | 'failed' | 'approved' | 'returned' | 'promulgated' | 'vetoed' | 'executed' | 'officeEnded' | 'withdrawn'

export interface Cosigner {
  studentId: string
  status: 'requested' | 'agreed' | 'declined'
}

export interface BillResult {
  yes: number
  no: number
  abstain: number
  /** 재적 (투표권 있는 사람) */
  eligible: number
  passRate: number
  requiredRemovalVotes?: number
  passed: boolean
  closedAt: string
}

export interface Bill {
  id: string
  /** 법안 번호 (제N호) */
  no: number
  sessionId: string
  title: string
  reason: string
  change: BillChange
  proposerId: string
  cosigners: Cosigner[]
  status: BillStatus
  /** 헌법 개정: 재적 전원 찬성 — D-015 */
  constitutional: boolean
  /** 표결 전에 내용을 고친 때 */
  editedAt?: string
  createdAt: string
  votes: Record<string, VoteChoice>
  partyLines: { partyId: string; choice: VoteChoice; at: string }[]
  removalVote?: { voters: string[]; numerator: number; denominator: number }
  result?: BillResult
  returnReason?: string
  vetoReason?: string
  approvedAt?: string
  /** 공포 기한 (지나면 자동 공포) */
  dueAt?: string
  promulgatedAt?: string
  promulgatedBy?: string
  executedAt?: string
}

/** 화면에 보내는 법안. 표결 중에는 남의 표와 남의 당론 내용을 숨긴다 — D-017 */
export interface BillView extends Omit<Bill, 'votes' | 'partyLines'> {
  /** 마감 후에만 */
  votes?: Record<string, VoteChoice>
  myVote?: VoteChoice
  votedCount: number
  /** choice는 같은 당이거나 마감 후에만 */
  partyLines: { partyId: string; partyName: string; choice?: VoteChoice }[]
  /** 내가 당원이면, 내 당의 당론 (강제 선택) */
  myLine?: VoteChoice
}

export interface AssemblyView {
  sessions: AssemblySession[]
  current?: AssemblySession
  bills: BillView[]
  parties: Party[]
  /** 투표권 있는 학생 id (대통령·투표권 없음 제외) */
  voters: string[]
  presidentIds: string[]
  removalTargets: RemovalTarget[]
  /** 내가 당대표인 정당 / 이번 회기 당론을 이미 썼는지 */
  myParty?: { party: Party; isLeader: boolean; lineUsedThisSession: boolean }
}

/** 표결 전 법안 고치기 (법안 종류와 공동발의자는 그대로) */
export interface UpdateBillInput {
  title: string
  reason: string
  change: BillChange
}

export interface ProposeBillInput {
  title: string
  reason: string
  change: BillChange
  cosignerIds: string[]
}

/** 행정명령 (공고형) — D-018 */
export interface ExecutiveOrder {
  id: string
  no: number
  title: string
  body: string
  lawRef: { lawId: string; articleId: string; label: string }
  issuedAt: string
  /** 이날까지 (포함) */
  until: string
  issuedBy: string
  status: 'active' | 'expired' | 'revoked'
  revoked?: { by: 'assembly' | 'court'; reason: string; at: string }
}

/** 민원 — D-018. 이름은 교사만 본다 */
export interface Complaint {
  id: string
  board: 'president' | 'class'
  title: string
  body: string
  at: string
  /** 교사에게만 */
  authorName?: string
  mine?: boolean
  answer?: { text: string; by: string; at: string }
}

/** 부처별 주간 보고 — D-018 */
export interface WeeklyReport {
  id: string
  positionId: string
  positionName: string
  /** 그 주 월요일 */
  weekStart: string
  text: string
  by: string
  at: string
}

/** 위반 기록 → 검사 상신 → 교사 결재 — D-019 */
export interface Violation {
  id: string
  studentId: string
  studentName: string
  fineKey: FinePolicyKey
  /** 기록할 때의 벌금액 */
  amount: number
  lawLabel: string
  note: string
  recordedBy: string
  recordedAt: string
  status: 'recorded' | 'submitted' | 'approved' | 'dismissed'
  reviewedBy?: string
  submittedAt?: string
  decidedAt?: string
  dismissReason?: string
}

/** 여론조사 — D-020 */
export interface Poll {
  id: string
  question: string
  options: string[]
  createdBy: string
  createdAt: string
  closed: boolean
  total: number
  /** 내가 투표했거나 마감 후에만 */
  counts?: number[]
  myVote?: number
}

// ───────────────────────── 5단계: 성장 ─────────────────────────

/** 칸 채우기 종류 — D-024: 출석(교사 전원 체크), 과제(교육부 장관 확인), 수업 미션(교사 지급) */
export type StampKind = 'attendance' | 'homework' | 'mission'
export const STAMP_LABEL: Record<StampKind, string> = { attendance: '출석', homework: '과제', mission: '수업 미션' }

export interface GrowthStamp {
  id: string
  studentId: string
  kind: StampKind
  /** 그날 (출석·과제는 하루 한 번) */
  date: string
  at: string
  by: string
  note?: string
  /** 이 칸으로 레벨업했으면 새 레벨 */
  levelUp?: number
}

/** 성장 카드 (환경판의 학생별 카드) */
export interface GrowthCard {
  studentId: string
  avatar?: AvatarAppearance
  name: string
  number: number
  talent?: Talent
  level: number
  /** 0~11 */
  filled: number
  attendedToday: boolean
  homeworkToday: boolean
}

export interface GrowthBoard {
  cards: GrowthCard[]
  /** 한 레벨에 필요한 칸 */
  slots: number
  levelUpReward: number
  levelUpBonus: { fromLevel: number; multiplier: number }[]
  /** 내 최근 칸 기록 (학생) */
  myStamps: GrowthStamp[]
  today: string
}

export interface StampResult {
  stamped: number
  levelUps: { name: string; level: number; reward: number }[]
}

/** 칭찬 게시판 — D-020, D-023 */
export interface Praise {
  id: string
  toId: string
  toName: string
  fromName: string
  text: string
  at: string
  mine?: boolean
}
