import { defaultPolicies, type Policies } from '../policies'
import type {
  Holding,
  InventoryItem,
  Law,
  LedgerTransaction,
  LottoRound,
  MarketState,
  Position,
  PositionAssignment,
  PayrollLine,
  Quest,
  ShopItem,
  Stock,
  Student,
  TeacherSettings,
  TermDeposit,
} from '../types'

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

export const DB_VERSION = 4

/** 가짜 데이터 저장소 전체 모양. localStorage에 통째로 저장한다. */
export interface MockDb {
  version: typeof DB_VERSION
  settings: TeacherSettings
  policies: Policies
  students: Student[]
  /** 학생 비밀번호·PIN (가짜 데이터 전용 평문. Supabase에서는 Auth와 해시 저장) */
  secrets: Record<string, { password: string; pin: string; mustChangePassword: boolean; pinFails: number }>
  positions: Position[]
  assignments: PositionAssignment[]
  ledger: LedgerTransaction[]
  laws: Law[]
  // 3단계
  shopItems: ShopItem[]
  inventory: InventoryItem[]
  quests: Quest[]
  lotto: LottoRound[]
  deposits: TermDeposit[]
  stocks: Stock[]
  holdings: Record<string, Holding[]>
  market: MarketState
  payrollRuns: { id: string; periodStart: string; periodEnd: string; paidAt: string; lines: PayrollLine[] }[]
  economy: { lastInterestAt?: string }
}

/** 오늘을 기준으로 n일 전 (가짜 데이터가 늘 '지금' 근처에 있게) */
const daysAgo = (n: number, hour = 9) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(hour, 0, 0, 0)
  return d
}
const iso = (n: number, hour = 9) => daysAgo(n, hour).toISOString()
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const seedStudents: Student[] = [
  { id: 's1', loginId: '2701', number: 1, name: '가상학생1', talent: '학습' },
  { id: 's2', loginId: '2702', number: 2, name: '가상학생2', talent: '미술' },
  { id: 's3', loginId: '2703', number: 3, name: '가상학생3', talent: '체육' },
]

/** 기본 직책 템플릿 (마스터 플랜 v1.1 4장) + 시민의무(청소구역) */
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
  { id: 'duty-floor', name: '교실 바닥', permissions: [], salaryPolicy: 'salary.duty', isDuty: true },
  { id: 'duty-board', name: '칠판·교탁', permissions: [], salaryPolicy: 'salary.duty', isDuty: true },
  { id: 'duty-recycle', name: '분리수거', permissions: [], salaryPolicy: 'salary.duty', isDuty: true },
  { id: 'duty-hall', name: '복도', permissions: [], salaryPolicy: 'salary.duty', isDuty: true },
]

const seedAssignments: PositionAssignment[] = [
  { id: 'a1', positionId: 'president', studentId: 's1', startedAt: iso(40) },
  { id: 'a2', positionId: 'bank', studentId: 's2', startedAt: iso(35) },
  { id: 'a3', positionId: 'duty-floor', studentId: 's1', startedAt: iso(44) },
  { id: 'a4', positionId: 'duty-recycle', studentId: 's3', startedAt: iso(44) },
]

const seedSettings = (): TeacherSettings => ({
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
  yearStart: ymd(daysAgo(45)),
  paidLotto: false,
})

/** 국고 기본금 + 예시 거래 몇 건 */
const seedLedger = (): LedgerTransaction[] => [
  { id: 't1', requestId: 'seed-1', at: iso(45), from: { kind: 'issuance' }, to: { kind: 'treasury' }, amount: 1_000_000, reason: '국고 기본금', category: 'base', by: '교사' },
  { id: 't2', requestId: 'seed-2', at: iso(30, 15), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's1' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth', by: '교사' },
  { id: 't3', requestId: 'seed-3', at: iso(30, 15), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's2' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth', by: '교사' },
  { id: 't3b', requestId: 'seed-3b', at: iso(30, 15), from: { kind: 'issuance' }, to: { kind: 'student', studentId: 's3' }, amount: 2000, reason: '1레벨 달성 보상', category: 'growth', by: '교사' },
  { id: 't6', requestId: 'seed-6', at: iso(12, 12), from: { kind: 'student', studentId: 's1' }, to: { kind: 'treasury' }, amount: 500, reason: '상점 구매: 연필', category: 'shop', by: '가상학생1' },
]

const seedShop: ShopItem[] = [
  { id: 'i-seat', name: '자리 바꾸기권', icon: '💺', price: 3000, kind: 'ticket', desc: '원하는 친구와 하루 자리 바꾸기', stock: null, active: true },
  { id: 'i-hw', name: '숙제 하루 면제권', icon: '📚', price: 5000, kind: 'ticket', desc: '숙제 한 번을 면제받아요', stock: 5, active: true },
  { id: 'i-music', name: '점심 음악 신청권', icon: '🎵', price: 1000, kind: 'ticket', desc: '점심시간에 듣고 싶은 노래 한 곡', stock: null, active: true },
  { id: 'i-pencil', name: '연필', icon: '✏️', price: 500, kind: 'ticket', desc: '실물 연필 1자루 (선생님께 받기)', stock: 20, active: true },
  { id: 'i-hat', name: '캐릭터 모자', icon: '🎩', price: 2000, kind: 'avatar', desc: '2D 캐릭터 꾸미기 아이템 (8단계에서 연결)', stock: null, active: true },
]

const seedInventory: InventoryItem[] = [
  { id: 'inv1', studentId: 's1', itemId: 'i-pencil', name: '연필', icon: '✏️', kind: 'ticket', price: 500, boughtAt: iso(12, 12), usedAt: iso(12, 13) },
]

const seedQuests = (): Quest[] => [
  {
    id: 'q1',
    title: '추가 수학 문제 풀기',
    desc: '수학 익힘책 심화 문제 한 쪽을 풀고 선생님께 확인받기',
    reward: 1000,
    kind: 'standing',
    poster: { kind: 'teacher' },
    createdAt: iso(20),
    entries: [{ id: 'e1', studentId: 's3', status: 'submitted', note: '심화 32쪽 다 풀었어요', at: iso(1, 14) }],
  },
  {
    id: 'q2',
    title: '리코더 연습 (곡 하나 완주)',
    desc: '음악 시간 곡 하나를 틀리지 않고 완주하기',
    reward: 1500,
    kind: 'standing',
    poster: { kind: 'teacher' },
    createdAt: iso(20),
    entries: [],
  },
  {
    id: 'q3',
    title: '게시판 꾸미기 도우미',
    desc: '이번 주 금요일까지 뒤 게시판 꾸미기 (2명)',
    reward: 3000,
    kind: 'recruit',
    capacity: 2,
    deadline: ymd(daysAgo(-5)),
    poster: { kind: 'teacher' },
    createdAt: iso(2),
    entries: [{ id: 'e2', studentId: 's2', status: 'joined', at: iso(2, 11) }],
  },
]

const seedLotto = (): LottoRound[] => [
  { id: 'l1', title: '독서 주간 단체 보상 로또', prize: 5000, winners: 1, fee: 0, status: 'open', tickets: { s1: 1, s2: 2, s3: 1 }, createdAt: iso(3) },
]

/** v2026 종목을 원 단위(×100)로 옮김 */
const seedStocks = (): Stock[] =>
  (
    [
      ['GP', '고블린포션화학', '🧪', 1000, 0.18, false, '신소재 포션을 개발하는 화학 기업. 기술주라 출렁임이 커요.'],
      ['DA', '대한드래곤항공', '✈️', 2500, 0.2, false, '하늘을 나는 드래곤 수송 서비스. 여행 소식에 민감해요.'],
      ['SF', '슬라E마트', '🛒', 500, 0.08, true, '생활용품 대형 마트 체인. 꾸준하고 배당을 줘요.'],
      ['HW', '삼성지팡이', '📱', 800, 0.2, false, '최첨단 마법 지팡이 기술 기업. 신제품 소식에 크게 움직여요.'],
      ['HA', '한국용사전력공사', '⚡', 1500, 0.05, true, '왕국의 전력을 책임지는 공공기관. 아주 안정적이고 배당을 줘요.'],
      ['GC', '현대골렘', '🏗️', 1200, 0.14, false, '골렘으로 건물을 짓는 건설 기업. 경기와 금리에 민감해요.'],
      ['EH', '엘프릭스', '💊', 4000, 0.12, false, '치유 마법 헬스케어 기업. 비교적 안정적이에요.'],
      ['MM', '미믹은행', '🏦', 300, 0.1, true, '예금과 대출을 다루는 은행. 금리 소식에 움직이고 배당을 줘요.'],
    ] as const
  ).map(([id, name, icon, price, vol, dividend, desc]) => ({
    id,
    name,
    icon,
    desc,
    price,
    initPrice: price,
    basePrice: price,
    vol,
    suspension: 0,
    dividend,
    history: [price],
  }))

const seedMarket = (): MarketState => ({
  day: 1,
  phase: 0,
  news: [{ id: 'n1', at: iso(0, 8), text: '🔔 학민증권 2027 시즌이 열렸어요. 장 진행을 누르면 제1일 오전장이 시작돼요.', tone: 'info' }],
})

const rev = (summary: string) => [{ at: iso(45), by: '교사', summary }]

/**
 * 법전 템플릿 (D-016)
 * 헌법은 제헌국회(오프라인) 후 교사가 입력한다. 아래는 자리만 잡아 둔 예시다.
 * 일반 법률은 교사 템플릿: 학생들이 읽고 검토·수정한다. 일부러 허점을 둔다.
 */
const seedLaws = (): Law[] => [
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
      { id: 'bk4', title: '제4조 (체납)', text: '계좌가 마이너스인 사람은 들어오는 돈으로 빚을 먼저 모두 갚는다. 체납 중에는 주식·상점·로또를 쓸 수 없고, 보유 주식·사용권·정기예금은 자동으로 정리한다.' },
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
    version: DB_VERSION,
    settings: seedSettings(),
    policies: defaultPolicies(),
    students: seedStudents,
    secrets,
    positions: seedPositions,
    assignments: seedAssignments,
    ledger: seedLedger(),
    laws: seedLaws(),
    shopItems: seedShop,
    inventory: seedInventory,
    quests: seedQuests(),
    lotto: seedLotto(),
    deposits: [],
    stocks: seedStocks(),
    holdings: {},
    market: seedMarket(),
    payrollRuns: [],
    economy: {},
  })
}
