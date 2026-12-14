import type { FinePolicyKey, Policies, PolicyKey } from './policies'
import type { AvatarAppearance } from './avatar'
import type {
  GrowthBoard,
  GrowthStamp,
  Praise,
  StampResult,
  Talent,
  AssemblyView,
  Bill,
  BillView,
  Complaint,
  ExecutiveOrder,
  ExtraTaxView,
  Poll,
  ProposeBillInput,
  UpdateBillInput,
  Violation,
  VoteChoice,
  WeeklyReport,
  AdjustRequest,
  ClassGoals,
  InterestStatus,
  InventoryItem,
  LottoRound,
  MarketState,
  MarketView,
  PayrollAdjust,
  PayrollPreview,
  Payslip,
  Quest,
  ShopItem,
  Stock,
  TermDeposit,
  Law,
  LedgerTransaction,
  MyAccount,
  PartyFunding,
  Permission,
  Position,
  PositionAssignment,
  Session,
  Student,
  TeacherSettings,
  TreasurySummary,
  WalletSummary,
} from './types'

/**
 * 데이터 창구 (마스터 플랜 v1.1 3장)
 *
 * 화면은 이 인터페이스만 사용한다. 지금은 가짜 데이터(mock)가 구현하고,
 * 나중에 Supabase 구현으로 교체한다. 돈의 이동과 권한 검사는 창구 안에서 한다
 * (Supabase에서는 RPC/RLS가 같은 일을 한다). 화면의 버튼 숨김은 편의일 뿐이다.
 */
export interface DataRepository {
  // ── 로그인 (D-006, D-025)
  getSession(): Promise<Session | null>
  signIn(loginIdOrEmail: string, password: string): Promise<Session>
  signOut(): Promise<void>

  // ── 내 계정
  getMyAccount(): Promise<MyAccount>
  getMyPermissions(): Promise<Permission[]>
  changeMyPassword(current: string, next: string): Promise<void>
  /** 결제 PIN 변경: 로그인 비밀번호를 다시 확인한다 (D-009) */
  changeMyPin(password: string, pin: string): Promise<void>

  // ── 학생 계정 (교사)
  listStudents(): Promise<Student[]>
  createStudents(rows: { number: number; name: string }[], initialPassword: string): Promise<Student[]>
  updateStudent(id: string, patch: Partial<Pick<Student, 'name' | 'talent' | 'noVote'>>): Promise<void>
  resetStudentPassword(id: string, initialPassword: string): Promise<void>
  /** PIN을 0000으로 되돌리고 잠금을 푼다 */
  resetStudentPin(id: string): Promise<void>

  // ── 직책 (D-003)
  listPositions(): Promise<Position[]>
  savePosition(p: Omit<Position, 'id'> & { id?: string }): Promise<Position>
  deletePosition(id: string): Promise<void>
  listAssignments(opts?: { includeEnded?: boolean }): Promise<PositionAssignment[]>
  assignPosition(studentId: string, positionId: string, scope?: string): Promise<PositionAssignment>
  endAssignment(assignmentId: string): Promise<void>

  // ── 지갑과 국고 (D-005, D-010, D-022, D-007: 필요한 만큼만 읽는다)
  getMyWallet(limit?: number): Promise<WalletSummary>
  getTreasury(): Promise<TreasurySummary>
  /** 학생별 잔액 (교사만 — 개인 체납액 보호, D-012) */
  listBalances(): Promise<Record<string, number>>
  /** 한 학생의 거래 (교사) */
  getStudentLedger(studentId: string, limit?: number): Promise<WalletSummary>
  /** 전체 원장 최근 기록 (교사) */
  listLedger(limit?: number): Promise<LedgerTransaction[]>
  /** 교사 수동 지급·회수. 사유 필수, 같은 requestId는 한 번만 처리 */
  adjustBalance(req: AdjustRequest): Promise<LedgerTransaction>

  // ── 법과 설정 (D-015, D-016, D-021)
  getSettings(): Promise<TeacherSettings>
  saveSettings(patch: Partial<TeacherSettings>): Promise<TeacherSettings>
  getPolicies(): Promise<Policies>
  /** 학기 초 템플릿 조정용. 학기 중에는 개정 법안(4단계)으로 바꾼다 */
  setPolicies(patch: Partial<Record<PolicyKey, number>>): Promise<Policies>
  getExtraTaxes(): Promise<ExtraTaxView | null>
  listLaws(): Promise<Law[]>
  saveLaw(law: Omit<Law, 'revisions'>, summary: string): Promise<Law>
  deleteLaw(id: string): Promise<void>

  // ── 학민증권 (3단계)
  getClassGoals(): Promise<ClassGoals>

  // 정기예금·이자 (D-013)
  listMyDeposits(): Promise<TermDeposit[]>
  openDeposit(requestId: string, amount: number, weeks: 2 | 4): Promise<TermDeposit>
  /** 중도 해지: 원금만 돌려받는다 */
  cancelDeposit(id: string): Promise<void>
  getInterestStatus(): Promise<InterestStatus>
  /** 자유입출금 주간 이자 (국고 관리 권한). 그 주 최저 잔액 기준 */
  payWeeklyInterest(): Promise<number>

  // 월급 (D-014)
  previewPayroll(): Promise<PayrollPreview>
  runPayroll(adjust: Record<string, PayrollAdjust>): Promise<number>
  listMyPayslips(): Promise<Payslip[]>

  // 상점·보관함 (D-009, D-012)
  listShopItems(): Promise<ShopItem[]>
  saveShopItem(item: Omit<ShopItem, 'id'> & { id?: string }): Promise<ShopItem>
  buyItem(requestId: string, itemId: string): Promise<InventoryItem>
  listMyInventory(): Promise<InventoryItem[]>
  useItem(id: string): Promise<void>

  // 의뢰사무소 (D-011)
  listQuests(): Promise<Quest[]>
  saveQuest(q: Pick<Quest, 'title' | 'desc' | 'reward' | 'kind' | 'capacity' | 'deadline'>): Promise<Quest>
  joinQuest(questId: string): Promise<void>
  cancelQuestEntry(questId: string): Promise<void>
  submitQuest(questId: string, note: string): Promise<void>
  judgeQuestEntry(questId: string, entryId: string, result: 'done' | 'failed', reason?: string): Promise<void>
  removeQuestEntry(questId: string, entryId: string, reason: string): Promise<void>
  closeQuest(questId: string): Promise<void>

  // 로또 (D-012)
  listLottoRounds(): Promise<LottoRound[]>
  createLottoRound(r: Pick<LottoRound, 'title' | 'prize' | 'winners' | 'fee'>): Promise<LottoRound>
  grantLottoTickets(roundId: string, studentIds: string[], count: number): Promise<void>
  buyLottoTicket(requestId: string, roundId: string): Promise<void>
  drawLotto(roundId: string): Promise<string[]>

  // 주식 (D-008)
  getMarket(): Promise<MarketView>
  trade(requestId: string, stockId: string, side: 'buy' | 'sell', qty: number): Promise<void>
  /** 장 진행: 마감 → 오전장 → 오후장 → 마감(정산) */
  advanceMarket(): Promise<MarketState>
  saveStock(s: Pick<Stock, 'id' | 'name' | 'icon' | 'desc' | 'vol' | 'dividend'>): Promise<void>

  // ── 4단계: 학민정부
  // 국회 (D-015, D-017)
  getAssembly(): Promise<AssemblyView>
  /** 새 회기 (정기회는 월별, 임시회는 필요할 때). 계류 법안은 새 회기로 넘어간다 */
  openSession(kind: 'regular' | 'special', title: string): Promise<void>
  saveMinutes(sessionId: string, text: string): Promise<void>
  proposeBill(input: ProposeBillInput): Promise<Bill>
  respondCosign(billId: string, agree: boolean): Promise<void>
  withdrawBill(billId: string): Promise<void>
  updateBill(billId: string, input: UpdateBillInput): Promise<void>
  deleteBill(billId: string): Promise<void>
  startVote(billId: string): Promise<void>
  castVote(billId: string, choice: VoteChoice): Promise<void>
  adoptPartyLine(billId: string, choice: VoteChoice): Promise<void>
  closeVote(billId: string): Promise<BillView>
  /** 교사(헌법재판관): 허가 또는 사유를 적어 반려 */
  reviewBill(billId: string, ok: boolean, reason?: string): Promise<void>
  promulgateBill(billId: string): Promise<void>
  vetoBill(billId: string, reason: string): Promise<void>
  /** 가결된 예산안을 교사가 실물로 구매하고 국고에서 집행 */
  executeBudget(requestId: string, billId: string): Promise<void>

  // 정당 (D-017, D-020)
  getPartyFunding(): Promise<{ month: string; base: number; perMember: number; parties: Record<string, PartyFunding> }>
  grantPartySubsidy(partyId: string, month: string): Promise<void>
  distributePartySubsidy(partyId: string, requestId: string): Promise<void>
  saveParty(p: { id?: string; name: string; color: string; leaderId: string }): Promise<void>
  deleteParty(partyId: string): Promise<void>
  requestJoinParty(partyId: string): Promise<void>
  decideJoin(partyId: string, studentId: string, ok: boolean): Promise<void>
  leaveParty(partyId: string, studentId?: string): Promise<void>

  // 행정부 (D-018)
  listOrders(): Promise<ExecutiveOrder[]>
  issueOrder(o: Pick<ExecutiveOrder, 'title' | 'body' | 'until'> & { lawId: string; articleId: string }): Promise<void>
  revokeOrder(orderId: string, by: 'assembly' | 'court', reason: string): Promise<void>
  listComplaints(): Promise<Complaint[]>
  postComplaint(c: Pick<Complaint, 'board' | 'title' | 'body'>): Promise<void>
  answerComplaint(id: string, text: string): Promise<void>
  listReports(): Promise<{ reports: WeeklyReport[]; myPositions: { id: string; name: string }[] }>
  saveReport(positionId: string, text: string): Promise<void>

  // 사법부 (D-019)
  listViolations(): Promise<Violation[]>
  recordViolation(v: { studentId: string; fineKey: FinePolicyKey; note: string }): Promise<void>
  /** 검사: 상신하거나(ok) 기록 오류로 빼기 */
  reviewViolations(ids: string[], ok: boolean, reason?: string): Promise<void>
  /** 교사 일괄 결재: 벌금 부과 (잔액이 모자라면 체납) */
  decideViolations(ids: string[], ok: boolean, reason?: string): Promise<{ charged: number; skipped: string[] }>

  // 여론조사 (D-020)
  listPolls(): Promise<Poll[]>
  createPoll(question: string, options: string[]): Promise<void>
  votePoll(pollId: string, option: number): Promise<void>
  closePoll(pollId: string): Promise<void>

  // ── 5단계: 성장 (D-023, D-024)
  getGrowthBoard(): Promise<GrowthBoard>
  getMyAvatar(): Promise<{ appearance: AvatarAppearance; owned: string[] }>
  saveMyAvatar(appearance: AvatarAppearance): Promise<AvatarAppearance>
  /** 교사: 오늘 출석 전원 체크, 결석자만 뺀다 */
  checkAttendance(absentIds: string[]): Promise<StampResult>
  /** 교육부 장관·교사: 오늘 과제 낸 학생 */
  checkHomework(studentIds: string[]): Promise<StampResult>
  /** 교사: 수업 미션 칸 (한 명 또는 여러 명) */
  giveMission(studentIds: string[], note: string): Promise<StampResult>
  /** 재능: 학생은 비어 있을 때 한 번, 교사는 언제든 */
  setTalent(studentId: string, talent: Talent): Promise<void>
  /** 교사: 한 학생의 칸 기록 */
  listStamps(studentId: string): Promise<GrowthStamp[]>
  /** 교사: 잘못 채운 칸 되돌리기 (마지막 레벨업 뒤의 칸만) */
  undoStamp(stampId: string): Promise<void>
  listPraise(): Promise<Praise[]>
  postPraise(toId: string, text: string): Promise<void>
  deletePraise(id: string): Promise<void>

  // ── 학년도와 데이터 (D-004)
  exportData(): Promise<string>
  importData(json: string): Promise<void>
  resetData(): Promise<void>
  /** 학생과 학생 기록을 모두 지우고 빈 반으로 시작 (법·정책·직책·상점·주식 설정은 남긴다). 학생 로그인 계정도 함께 지워진다. */
  clearClass(): Promise<void>
}

/** 읽기 실패를 빈 데이터와 구분하기 위한 오류 (D-007) */
export class DataError extends Error {
  readonly code: 'network' | 'auth' | 'forbidden' | 'invalid'
  constructor(code: DataError['code'], message: string) {
    super(message)
    this.code = code
  }
}
