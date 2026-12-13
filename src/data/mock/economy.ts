/**
 * 학민증권 규칙 (가짜 데이터용). Supabase에서는 같은 규칙을 RPC·예약 작업으로 옮긴다.
 * 모든 함수는 MockDb 초안(draft)을 직접 고친다. 호출하는 쪽이 저장한다.
 */
import { POLICY_DEFS, hasExtraTaxLaw, type ExtraTaxKey } from '../policies'
import type { AccountRef, LedgerTransaction, MarketState, MonthlyTaxRun, PayrollLine, PayrollPreview, Stock } from '../types'
import type { MockDb } from './seed'

// ── 날짜 (로컬 날짜 YYYY-MM-DD)
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const seoulDate = (date = new Date()) => date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (s: string, n: number) => {
  const d = parseYmd(s)
  d.setDate(d.getDate() + n)
  return ymd(d)
}
/** 양 끝 포함 날짜 수 */
export const daysInclusive = (a: string, b: string) => Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86_400_000) + 1
const maxYmd = (a: string, b: string) => (a > b ? a : b)
const minYmd = (a: string, b: string) => (a < b ? a : b)

export const newId = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()

// ── 원장
export function sameAccount(a: AccountRef, b: AccountRef) {
  if (a.kind === 'student') return b.kind === 'student' && a.studentId === b.studentId
  if (a.kind === 'party') return b.kind === 'party' && a.partyId === b.partyId
  return a.kind === b.kind
}

export function balanceOf(ledger: LedgerTransaction[], account: AccountRef) {
  let sum = 0
  for (const t of ledger) {
    if (sameAccount(t.to, account)) sum += t.amount
    if (sameAccount(t.from, account)) sum -= t.amount
  }
  return sum
}

export const studentRef = (studentId: string): AccountRef => ({ kind: 'student', studentId })
export const studentBalance = (db: MockDb, studentId: string) => balanceOf(db.ledger, studentRef(studentId))
export const treasuryBalance = (db: MockDb) => balanceOf(db.ledger, { kind: 'treasury' })

/** 원장에 한 줄 더한다 (고치거나 지우지 않는다) */
export function post(db: MockDb, tx: Omit<LedgerTransaction, 'id' | 'at' | 'requestId'> & { requestId?: string }) {
  if (!Number.isInteger(tx.amount) || tx.amount <= 0) return null
  const full: LedgerTransaction = { id: newId(), at: nowIso(), requestId: tx.requestId ?? newId(), ...tx }
  db.ledger.push(full)
  return full
}

export const isDuplicate = (db: MockDb, requestId: string) => db.ledger.some((t) => t.requestId === requestId)

// ── 체납 (D-012)
/**
 * 잔액이 마이너스면 증권 활동을 정리한다.
 * 주식 강제 매도 → 사용권만 판매가로 청산 → 정기예금 자동 해지. 들어온 돈은 곧바로 빚을 줄인다.
 */
export function enforceArrears(db: MockDb, studentId: string) {
  if (studentBalance(db, studentId) >= 0) return
  const me = studentRef(studentId)
  // 주식 강제 매도 (수수료 없이 현재가)
  for (const h of db.holdings[studentId] ?? []) {
    const stock = db.stocks.find((s) => s.id === h.stockId)
    if (!stock || h.qty <= 0) continue
    post(db, { from: { kind: 'market' }, to: me, amount: stock.price * h.qty, reason: `체납 강제 매도: ${stock.name} ${h.qty}주`, category: 'stock', by: '자동' })
  }
  db.holdings[studentId] = []
  // 사용권 청산 (캐릭터 아이템은 그대로)
  for (const inv of db.inventory) {
    if (inv.studentId !== studentId || inv.kind !== 'ticket' || inv.usedAt || inv.liquidatedAt) continue
    inv.liquidatedAt = nowIso()
    post(db, { from: { kind: 'treasury' }, to: me, amount: inv.price, reason: `체납 청산: ${inv.name}`, category: 'refund', by: '자동' })
  }
  // 정기예금 자동 해지 (이자 없음)
  for (const d of db.deposits) {
    if (d.studentId !== studentId || d.status !== 'active') continue
    d.status = 'cancelled'
    d.closedAt = nowIso()
    post(db, { from: { kind: 'deposit' }, to: me, amount: d.principal, reason: `체납 자동 해지: 정기예금 ${d.weeks}주`, category: 'deposit', by: '자동' })
  }
}

export const inArrears = (db: MockDb, studentId: string) => studentBalance(db, studentId) < 0

// ── 추가 세금 (D-021)
export function extraTaxRate(db: MockDb, key: ExtraTaxKey) {
  return db.settings.unlocks.extraTaxes && db.settings.extraTaxEnabled[key] && hasExtraTaxLaw(db.laws, key) ? db.policies[key] : 0
}

export function dueMonthlyTaxes(db: MockDb, today: string) {
  const month = today.slice(0, 7)
  if (Number(today.slice(8)) < db.policies['tax.monthlyDay']) return []
  return (['tax.holdings', 'tax.flat'] as const).filter((key) =>
    extraTaxRate(db, key) > 0 && !db.monthlyTaxRuns.some((run) => run.key === key && run.month === month),
  )
}

export function collectMonthlyTaxes(db: MockDb, today: string) {
  const month = today.slice(0, 7)
  for (const key of dueMonthlyTaxes(db, today)) {
    const rate = extraTaxRate(db, key)
    const result: MonthlyTaxRun = { key, month, collected: 0, paidCount: 0, skipped: [] }
    for (const student of db.students) {
      const balance = studentBalance(db, student.id)
      const amount = key === 'tax.holdings' ? Math.floor(Math.max(0, balance) * rate / 100) : rate
      if (amount === 0) continue
      if (balance - amount < -db.settings.minusLimit) {
        result.skipped.push(student.id)
        continue
      }
      post(db, {
        requestId: `monthly-tax:${key}:${month}:${student.id}`, from: studentRef(student.id), to: { kind: 'treasury' },
        amount, reason: `${month} ${POLICY_DEFS[key].label}`, category: 'tax', by: '자동',
      })
      result.collected += amount
      result.paidCount += 1
      enforceArrears(db, student.id)
    }
    db.monthlyTaxRuns.push(result)
  }
}

// ── 때가 된 일 처리 (서버 예약 작업이 할 일을 가짜 데이터에서는 읽을 때 처리)
export function settleDue(db: MockDb) {
  const now = nowIso()
  const today = ymd(new Date())
  // 정기예금 만기
  for (const d of db.deposits) {
    if (d.status !== 'active' || d.maturesAt > now) continue
    const interest = Math.floor((d.principal * d.ratePct) / 100)
    const me = studentRef(d.studentId)
    post(db, { from: { kind: 'deposit' }, to: me, amount: d.principal, reason: `정기예금 ${d.weeks}주 만기 원금`, category: 'deposit', by: '자동' })
    const paid = interest > 0 && treasuryBalance(db) >= interest
    if (paid) post(db, { from: { kind: 'treasury' }, to: me, amount: interest, reason: `정기예금 ${d.weeks}주 이자 ${d.ratePct}%`, category: 'interest', by: '자동' })
    d.status = 'matured'
    d.closedAt = now
    d.interestPaid = paid ? interest : 0
  }
  // 모집 의뢰 마감: 완료 확인을 못 받은 참여자는 자동으로 빠진다
  for (const q of db.quests) {
    if (q.kind !== 'recruit' || !q.deadline || q.deadline >= today) continue
    for (const e of q.entries) {
      if (e.status === 'joined' || e.status === 'submitted') {
        e.status = 'failed'
        e.reason = '기한 지남'
      } else if (e.status === 'waiting') {
        e.status = 'cancelled'
        e.reason = '기한 지남'
      }
    }
    if (!q.closed) closeQuestDraft(db, q.id)
  }
}

/** 의뢰 닫기: 학생 의뢰면 남은 보관금을 돌려준다 */
export function closeQuestDraft(db: MockDb, questId: string) {
  const q = db.quests.find((x) => x.id === questId)
  if (!q || q.closed) return
  q.closed = true
  if (q.poster.kind === 'student' && q.capacity) {
    const paidCount = q.entries.filter((e) => e.status === 'done').length
    const left = (q.capacity - paidCount) * q.reward
    if (left > 0) post(db, { from: { kind: 'escrow' }, to: studentRef(q.poster.studentId), amount: left, reason: `의뢰 보관금 환불: ${q.title}`, category: 'refund', by: '자동' })
  }
}

// ── 자유입출금 주간 이자 (D-013): 지난 7일 동안의 최저 잔액 기준
export function minBalanceSince(db: MockDb, studentId: string, sinceIso: string) {
  const me = studentRef(studentId)
  const txs = db.ledger.filter((t) => sameAccount(t.to, me) || sameAccount(t.from, me)).sort((a, b) => a.at.localeCompare(b.at))
  let bal = 0
  let i = 0
  for (; i < txs.length && txs[i].at < sinceIso; i++) bal += sameAccount(txs[i].to, me) ? txs[i].amount : -txs[i].amount
  let min = bal
  for (; i < txs.length; i++) {
    bal += sameAccount(txs[i].to, me) ? txs[i].amount : -txs[i].amount
    min = Math.min(min, bal)
  }
  return min
}

// ── 월급 (D-014)
const lastDay = (y: number, m: number) => new Date(y, m + 1, 0).getDate()
/** 오늘 기준 가장 최근의 월급일 (29~31일은 그 달 말일) */
export function latestPayday(payday: number, today = new Date()) {
  let y = today.getFullYear()
  let m = today.getMonth()
  let d = new Date(y, m, Math.min(payday, lastDay(y, m)))
  if (ymd(d) > ymd(today)) {
    m -= 1
    if (m < 0) {
      m = 11
      y -= 1
    }
    d = new Date(y, m, Math.min(payday, lastDay(y, m)))
  }
  return ymd(d)
}

export function buildPayroll(db: MockDb): PayrollPreview {
  const periodEnd = latestPayday(db.policies.payday)
  const lastRun = [...db.payrollRuns].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0]
  const periodStart = lastRun ? addDays(lastRun.periodEnd, 1) : db.settings.yearStart
  const taxPct = db.policies['tax.income']
  const base = { periodStart, periodEnd, taxPct, treasuryBalance: treasuryBalance(db) }
  if (periodStart > periodEnd) return { ...base, alreadyPaid: true, lines: [] }

  const periodDays = daysInclusive(periodStart, periodEnd)
  const lines: PayrollLine[] = []
  for (const st of [...db.students].sort((a, b) => a.number - b.number)) {
    const items: PayrollLine['items'] = []
    for (const a of db.assignments) {
      if (a.studentId !== st.id) continue
      const pos = db.positions.find((p) => p.id === a.positionId)
      if (!pos?.salaryPolicy) continue
      const aStart = ymd(new Date(a.startedAt))
      const aEnd = a.endedAt ? ymd(new Date(a.endedAt)) : periodEnd
      const from = maxYmd(aStart, periodStart)
      const to = minYmd(aEnd, periodEnd)
      if (from > to) continue
      const days = daysInclusive(from, to)
      const monthly = db.policies[pos.salaryPolicy]
      // 일할 계산: 월급 × 일한 날 ÷ 기간 날 (1원 미만 버림)
      const amount = Math.floor((monthly * days) / periodDays)
      if (amount > 0) items.push({ label: `${pos.name}${pos.isDuty ? ' (시민의무)' : ''}`, monthly, days, periodDays, amount })
    }
    if (items.length === 0) continue
    const gross = items.reduce((s, x) => s + x.amount, 0)
    const tax = Math.floor((gross * taxPct) / 100)
    lines.push({ studentId: st.id, name: st.name, items, gross, reduce: 0, hold: false, tax, net: gross - tax })
  }
  return { ...base, alreadyPaid: false, lines }
}

export function applyAdjust(line: PayrollLine, taxPct: number, adj?: { hold?: boolean; reduce?: number; note?: string }) {
  const reduce = Math.min(line.gross, Math.max(0, Math.floor(adj?.reduce ?? 0)))
  const hold = !!adj?.hold
  const taxable = hold ? 0 : line.gross - reduce
  const tax = Math.floor((taxable * taxPct) / 100)
  return { ...line, hold, reduce, note: adj?.note?.trim() || undefined, tax, net: taxable - tax }
}

// ── 주식 (D-008, v2026 규칙을 정수 원으로)
const RUMOR_ACCURACY = 0.7
const BIG_MOVE = 15
/** 이 값 이하로 떨어지면 거래정지 + 강제 청산 */
export const STOCK_FLOOR = 10

const NEWS_EVENTS: { text: string; effects: { id: string; dir: 'up' | 'down' }[] }[] = [
  { text: '감염병이 발생할 것이라는 예상이 돌고 있습니다.', effects: [{ id: 'EH', dir: 'up' }, { id: 'DA', dir: 'down' }] },
  { text: '국제 유가가 폭등할 조짐이 보입니다.', effects: [{ id: 'DA', dir: 'down' }, { id: 'HA', dir: 'down' }] },
  { text: '중앙은행이 금리를 인상할 것이라는 전망이 나옵니다.', effects: [{ id: 'MM', dir: 'up' }, { id: 'GC', dir: 'down' }] },
  { text: '중앙은행이 금리를 인하할 것이라는 전망이 나옵니다.', effects: [{ id: 'MM', dir: 'down' }, { id: 'GC', dir: 'up' }] },
  { text: '삼성지팡이의 신제품이 대박날 조짐이라고 합니다.', effects: [{ id: 'HW', dir: 'up' }] },
  { text: '삼성지팡이 제품에서 결함이 발견됐다는 소문이 돕니다.', effects: [{ id: 'HW', dir: 'down' }] },
  { text: '해외여행 붐이 다시 일어날 거란 기대가 나옵니다.', effects: [{ id: 'DA', dir: 'up' }] },
  { text: '정부가 여행 자제를 권고할 거라는 소문이 있습니다.', effects: [{ id: 'DA', dir: 'down' }, { id: 'SF', dir: 'up' }] },
  { text: '전기 요금이 인상될 거라는 발표가 임박했습니다.', effects: [{ id: 'HA', dir: 'up' }, { id: 'SF', dir: 'down' }, { id: 'GP', dir: 'down' }] },
  { text: '대규모 정전 사태가 발생했다는 소식입니다.', effects: [{ id: 'HA', dir: 'down' }] },
  { text: '고블린포션화학이 신소재 개발에 성공했다는 소식입니다.', effects: [{ id: 'GP', dir: 'up' }] },
  { text: '고블린포션화학 공장에서 사고가 났다는 소문이 돕니다.', effects: [{ id: 'GP', dir: 'down' }] },
  { text: '명절 대목을 앞두고 마트 특수가 기대됩니다.', effects: [{ id: 'SF', dir: 'up' }] },
  { text: '미믹은행이 해킹 공격을 당했다는 소문이 퍼지고 있습니다.', effects: [{ id: 'MM', dir: 'down' }] },
  { text: '엘프릭스가 신약 개발에 성공했다는 소식입니다.', effects: [{ id: 'EH', dir: 'up' }] },
  { text: '엘프릭스 관련 의료사고 소문이 돕니다.', effects: [{ id: 'EH', dir: 'down' }] },
  { text: '현대골렘이 대형 공사를 수주했다는 소식입니다.', effects: [{ id: 'GC', dir: 'up' }] },
  { text: '현대골렘의 부실공사 논란이 불거지고 있습니다.', effects: [{ id: 'GC', dir: 'down' }] },
  { text: '소비 심리가 크게 위축되고 있다는 조사 결과가 나왔습니다.', effects: [{ id: 'SF', dir: 'down' }, { id: 'DA', dir: 'down' }] },
  { text: '소비 심리가 살아나고 있다는 조사 결과가 나왔습니다.', effects: [{ id: 'SF', dir: 'up' }, { id: 'DA', dir: 'up' }] },
  { text: '태풍이 북상하고 있다는 예보가 나왔습니다.', effects: [{ id: 'DA', dir: 'down' }, { id: 'GC', dir: 'up' }] },
  { text: '경기가 호황 국면에 접어들었다는 발표가 나왔습니다.', effects: [{ id: 'HW', dir: 'up' }, { id: 'GP', dir: 'up' }, { id: 'MM', dir: 'up' }] },
  { text: '경기 침체가 공식화됐다는 발표가 나왔습니다.', effects: [{ id: 'HW', dir: 'down' }, { id: 'GP', dir: 'down' }, { id: 'MM', dir: 'down' }] },
  { text: '정부가 대규모 공공사업 투자 계획을 발표했습니다.', effects: [{ id: 'GC', dir: 'up' }, { id: 'HA', dir: 'up' }] },
  { text: '마법기술 규제가 강화될 거라는 소문이 돕니다.', effects: [{ id: 'HW', dir: 'down' }, { id: 'GP', dir: 'down' }] },
  { text: '대한드래곤항공이 신규 노선을 취항한다는 소식입니다.', effects: [{ id: 'DA', dir: 'up' }] },
  { text: '전국에 한파가 몰아칠 거라는 예보가 나왔습니다.', effects: [{ id: 'HA', dir: 'up' }] },
]

function addNews(m: MarketState, text: string, tone: 'info' | 'good' | 'bad' | 'rumor') {
  m.news.unshift({ id: newId(), at: nowIso(), text, tone })
  m.news = m.news.slice(0, 60)
}

/** 한 번 장이 움직인다 (v2026 applyMarket) */
function moveMarket(db: MockDb) {
  const m = db.market
  const rumor = m.pendingRumor
  const results: string[] = []
  const suspended: Stock[] = []
  for (const s of db.stocks) {
    if (s.suspension > 0) continue
    const old = s.price
    const effect = rumor?.effects.find((e) => e.id === s.id)
    const magnitude = Math.random() * s.vol * 1.25
    const sign = effect && Math.random() < RUMOR_ACCURACY ? (effect.dir === 'up' ? 1 : -1) : Math.random() < 0.5 ? 1 : -1
    let p = old * (1 + sign * magnitude)
    const band = s.basePrice * 0.3
    p = Math.min(s.basePrice + band, Math.max(s.basePrice - band, p))
    p = Math.round(p)
    if (p <= STOCK_FLOOR) {
      p = STOCK_FLOOR
      s.suspension = 4
      suspended.push(s)
      addNews(m, `🚨 [거래정지] ${s.icon} ${s.name}, 하한가로 4일간 거래정지 및 보유자 강제 청산`, 'bad')
    }
    s.price = p
    s.history[s.history.length - 1] = p
    const pct = ((p - old) / old) * 100
    if (Math.abs(pct) >= BIG_MOVE) addNews(m, `${pct > 0 ? '🚀' : '📉'} ${s.icon} ${s.name} ${pct > 0 ? '급등' : '급락'} (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)`, pct > 0 ? 'good' : 'bad')
    if (effect) {
      const hint = effect.dir === 'up' ? '호재' : '악재'
      const matched = (p > old && effect.dir === 'up') || (p < old && effect.dir === 'down')
      results.push(`${s.icon}${s.name}(${hint}) → ${matched ? '예상대로' : '예상과 달리'} ${p > old ? '상승' : p < old ? '하락' : '보합'} ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`)
    }
  }
  // 거래정지 종목 강제 청산 (하한가로)
  for (const s of suspended) {
    for (const [studentId, list] of Object.entries(db.holdings)) {
      const h = list.find((x) => x.stockId === s.id)
      if (!h || h.qty <= 0) continue
      post(db, { from: { kind: 'market' }, to: studentRef(studentId), amount: s.price * h.qty, reason: `거래정지 강제 청산: ${s.name} ${h.qty}주`, category: 'stock', by: '자동' })
      db.holdings[studentId] = list.filter((x) => x.stockId !== s.id)
    }
  }
  if (rumor && results.length) addNews(m, `📊 [결과] "${rumor.text}" ${results.join(' / ')}`, 'info')
  // 다음 장을 위한 소문 (약 70%)
  m.pendingRumor = undefined
  if (Math.random() < 0.7) {
    const t = NEWS_EVENTS[Math.floor(Math.random() * NEWS_EVENTS.length)]
    m.pendingRumor = { text: t.text, effects: t.effects }
    addNews(m, `📰 [속보] ${t.text}`, 'rumor')
  }
}

/** 장 마감 정산: 10일마다 배당 (국고에서, 주가의 5%) */
function settleDay(db: MockDb) {
  const m = db.market
  if (m.day % 10 === 0) {
    const divStocks = db.stocks.filter((s) => s.dividend && s.suspension === 0)
    let total = 0
    const pays: { studentId: string; amount: number }[] = []
    for (const [studentId, list] of Object.entries(db.holdings)) {
      let amount = 0
      for (const h of list) {
        const s = divStocks.find((x) => x.id === h.stockId)
        if (s) amount += Math.floor(s.price * 0.05) * h.qty
      }
      if (amount > 0) {
        pays.push({ studentId, amount })
        total += amount
      }
    }
    if (total > 0 && treasuryBalance(db) >= total) {
      for (const p of pays) post(db, { from: { kind: 'treasury' }, to: studentRef(p.studentId), amount: p.amount, reason: `제${m.day}일 정기 배당`, category: 'dividend', by: '자동' })
      addNews(m, `💰 정기 배당일! ${divStocks.map((s) => s.name).join('/')} 보유자에게 배당금이 지급되었습니다.`, 'good')
    } else if (total > 0) {
      addNews(m, '⚠️ 국고가 부족해서 이번 배당은 보류되었습니다.', 'bad')
    }
  }
  for (const s of db.stocks) {
    s.history.push(s.price)
    s.history = s.history.slice(-31)
  }
}

/** 마감(0) → 오전장(1) → 오후장(2) → 마감(0, 정산) */
export function advanceMarketDraft(db: MockDb) {
  const m = db.market
  if (m.phase === 0) {
    const reopened: Stock[] = []
    for (const s of db.stocks) {
      s.basePrice = s.price
      if (s.suspension > 0) {
        s.suspension -= 1
        if (s.suspension === 0) reopened.push(s)
      }
    }
    m.phase = 1
    addNews(m, `🔔 제${m.day}일 오전장이 시작됩니다.`, 'info')
    for (const s of reopened) addNews(m, `🔓 [거래재개] ${s.icon} ${s.name} 거래가 재개되었습니다.`, 'info')
    moveMarket(db)
  } else if (m.phase === 1) {
    m.phase = 2
    addNews(m, `🔔 제${m.day}일 오후장이 시작됩니다.`, 'info')
    moveMarket(db)
  } else {
    addNews(m, `🌙 제${m.day}일 장 마감. 정산을 진행합니다.`, 'info')
    settleDay(db)
    m.day += 1
    m.phase = 0
  }
  return m
}

export const policyLabel = (k: keyof typeof POLICY_DEFS) => POLICY_DEFS[k].label
