import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { Holding, MarketView, NewsItem, Stock } from '../../data/types'
import { won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'

const PHASE_LABEL = ['장 마감', '오전장', '오후장'] as const

/** 전날 종가 대비 */
const changeOf = (s: Stock) => {
  const prev = s.history.length >= 2 ? s.history[s.history.length - 2] : s.initPrice
  return { diff: s.price - prev, pct: prev ? ((s.price - prev) / prev) * 100 : 0 }
}

/** 시황 중계 (v2026 유지: 가상 종목, 소문·뉴스, 배당, 거래정지) — D-008 */
export function MarketTab({ onPhaseChange }: { onPhaseChange?: () => void }) {
  const { state, reload } = useData(() => repo.getMarket())
  const { can, isTeacher, studentId } = usePermissions()
  const [trade, setTrade] = useState<{ stock: Stock; side: 'buy' | 'sell' } | null>(null)
  const [edit, setEdit] = useState<Stock | null>(null)
  const toast = useToast()
  const advance = useAction()

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {(m) => (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black">제{m.state.day}일</span>
                  <PhaseBadge phase={m.state.phase} />
                  <span className="text-xs text-stock-ink3">매도 수수료 {m.feePct}% (국고로)</span>
                  {m.tradeTaxPct > 0 && <span className="text-xs text-stock-ink3">주식 거래세 {m.tradeTaxPct}%</span>}
                </div>
                {can('market.run') && (
                  <button
                    className="btn bg-stock-ink px-4 py-2 text-sm text-white"
                    disabled={advance.busy}
                    onClick={() =>
                      advance.run(() => repo.advanceMarket(), (st) => {
                        toast.show(`${PHASE_LABEL[st.phase]}으로 넘어갔어요`)
                        reload()
                        onPhaseChange?.()
                      })
                    }
                  >
                    ⏭️ 장 진행 → {PHASE_LABEL[(m.state.phase + 1) % 3]}
                  </button>
                )}
              </div>
              <ErrorText>{advance.error}</ErrorText>
              {studentId && <MyHoldings m={m} />}
              <div className="grid gap-3 sm:grid-cols-2">
                {m.stocks.map((s) => (
                  <StockCard
                    key={s.id}
                    s={s}
                    holding={m.holdings?.find((h) => h.stockId === s.id)}
                    canTrade={!!studentId && m.state.phase !== 0 && s.suspension === 0}
                    onTrade={(side) => setTrade({ stock: s, side })}
                    onEdit={isTeacher ? () => setEdit(s) : undefined}
                  />
                ))}
              </div>
              {studentId && m.state.phase === 0 && <p className="text-center text-xs text-stock-ink4">지금은 장 마감이라 사고팔 수 없어요. 오전장·오후장에 거래해요.</p>}
            </div>
            <aside className="lg:col-span-4">
              <NewsFeed news={m.state.news} />
            </aside>
            {trade && (
              <TradeModal
                {...trade}
                holding={m.holdings?.find((h) => h.stockId === trade.stock.id)}
                feePct={m.feePct}
                tradeTaxPct={m.tradeTaxPct}
                onClose={() => setTrade(null)}
                onDone={(msg) => {
                  setTrade(null)
                  toast.show(msg)
                  reload()
                }}
              />
            )}
            {edit && (
              <EditStockModal
                s={edit}
                onClose={() => setEdit(null)}
                onDone={() => {
                  setEdit(null)
                  toast.show('종목을 고쳤어요')
                  reload()
                }}
              />
            )}
          </div>
        )}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

export function PhaseBadge({ phase }: { phase: 0 | 1 | 2 }) {
  const cls = phase === 0 ? 'bg-[#fff4e0] text-[#c76e00]' : 'bg-brand-t text-brand-d'
  return <span className={`rounded-full px-3 py-1 text-[11px] font-black ${cls}`}>{phase === 0 ? '장 마감' : `${PHASE_LABEL[phase]} 진행 중`}</span>
}

function Sparkline({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return <div className="h-10" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${36 - ((v - min) / (max - min || 1)) * 32 + 2}`).join(' ')
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? '#e42939' : '#1f6fe5'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function StockCard({
  s,
  holding,
  canTrade,
  onTrade,
  onEdit,
}: {
  s: Stock
  holding?: Holding
  canTrade: boolean
  onTrade: (side: 'buy' | 'sell') => void
  onEdit?: () => void
}) {
  const { diff, pct } = changeOf(s)
  const tone = diff > 0 ? 'text-up' : diff < 0 ? 'text-down' : 'text-stock-ink3'
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{s.icon}</span>
          <div>
            <p className="font-black leading-tight">{s.name}</p>
            <p className="text-[11px] text-stock-ink4">
              {s.id}
              {s.dividend && ' · 배당'}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-black">{won(s.price)}</p>
          <p className={`text-xs font-bold ${tone}`}>
            {diff > 0 ? '▲' : diff < 0 ? '▼' : '-'} {Math.abs(diff).toLocaleString('ko-KR')} ({pct > 0 ? '+' : ''}
            {pct.toFixed(1)}%)
          </p>
        </div>
      </div>
      <Sparkline values={s.history} up={s.price >= s.history[0]} />
      {s.suspension > 0 && <p className="mb-2 rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-up">🚫 거래정지 {s.suspension}일 남음</p>}
      <p className="line-clamp-2 text-xs text-stock-ink3">{s.desc}</p>
      {holding && (
        <p className="mt-2 text-xs font-bold text-stock-ink2">
          보유 {holding.qty}주 · 평균 {won(holding.avgPrice)}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button className="btn flex-1 bg-up py-2 text-sm text-white" disabled={!canTrade} onClick={() => onTrade('buy')}>
          사기
        </button>
        <button className="btn flex-1 bg-down py-2 text-sm text-white" disabled={!canTrade || !holding} onClick={() => onTrade('sell')}>
          팔기
        </button>
        {onEdit && (
          <button className="btn bg-stock-sub2 px-3 py-2 text-sm text-stock-ink2" onClick={onEdit} aria-label={`${s.name} 고치기`}>
            ✏️
          </button>
        )}
      </div>
    </div>
  )
}

function MyHoldings({ m }: { m: MarketView }) {
  const rows = (m.holdings ?? []).map((h) => {
    const s = m.stocks.find((x) => x.id === h.stockId)!
    const value = s.price * h.qty
    const profit = value - h.avgPrice * h.qty
    return { h, s, value, profit }
  })
  if (rows.length === 0) return null
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const profit = rows.reduce((sum, r) => sum + r.profit, 0)
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-black text-brand-d">내 주식</h3>
        <span className="text-sm font-bold">
          평가 {won(total)} <span className={profit >= 0 ? 'text-up' : 'text-down'}>({profit >= 0 ? '+' : ''}{profit.toLocaleString('ko-KR')}원)</span>
        </span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {rows.map((r) => (
          <li key={r.s.id} className="rounded-lg bg-stock-sub px-3 py-1.5 text-xs font-bold">
            {r.s.icon} {r.s.name} {r.h.qty}주 <span className={r.profit >= 0 ? 'text-up' : 'text-down'}>{r.profit >= 0 ? '+' : ''}{r.profit.toLocaleString('ko-KR')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function NewsFeed({ news }: { news: NewsItem[] }) {
  const tone = { info: 'border-stock-line', good: 'border-up/40 bg-red-50/50', bad: 'border-down/40 bg-blue-50/50', rumor: 'border-gov-gold/60 bg-amber-50/60' }
  return (
    <div className="card p-4">
      <h3 className="mb-3 font-black">📰 시황 뉴스</h3>
      <ul className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
        {news.map((n) => (
          <li key={n.id} className={`rounded-xl border px-3 py-2 text-xs leading-5 text-stock-ink2 ${tone[n.tone]}`}>
            {n.text}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TradeModal({
  stock,
  side,
  holding,
  feePct,
  tradeTaxPct,
  onClose,
  onDone,
}: {
  stock: Stock
  side: 'buy' | 'sell'
  holding?: Holding
  feePct: number
  tradeTaxPct: number
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [qty, setQty] = useState('1')
  const { run, busy, error } = useAction()
  const n = Number(qty)
  const amount = stock.price * n
  const fee = side === 'sell' ? Math.floor((amount * feePct) / 100) : 0
  const tax = side === 'sell' ? Math.floor(amount * tradeTaxPct / 100) : 0
  return (
    <Modal title={`${stock.icon} ${stock.name} ${side === 'buy' ? '사기' : '팔기'}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm">
          현재가 <b>{won(stock.price)}</b>
          {holding && ` · 보유 ${holding.qty}주`}
        </p>
        <Label text="수량 (주)">
          <div className="flex gap-2">
            <input className="field" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ''))} />
            {side === 'sell' && holding && (
              <button className="btn shrink-0 bg-stock-sub2 px-3 text-sm text-stock-ink2" onClick={() => setQty(String(holding.qty))}>
                전부
              </button>
            )}
          </div>
        </Label>
        {n > 0 && (
          <div className="rounded-xl bg-stock-sub p-3 text-sm">
            <p>
              {side === 'buy' ? '내는 돈' : '판 금액'} {won(amount)}
            </p>
            {side === 'sell' && (
              <div className="text-stock-ink3">
                <p>수수료 {feePct}% −{won(fee)}</p>
                {tradeTaxPct > 0 && <p>거래세 {tradeTaxPct}% −{won(tax)}</p>}
                <p>정산 금액 <b className="text-stock-ink">{won(amount - fee - tax)}</b></p>
              </div>
            )}
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        <button
          className={`btn w-full py-3 text-white ${side === 'buy' ? 'bg-up' : 'bg-down'}`}
          disabled={busy || !n}
          onClick={() => run(() => repo.trade(requestId, stock.id, side, n), () => onDone(`${stock.name} ${n}주를 ${side === 'buy' ? '샀어요' : '팔았어요'}`))}
        >
          {busy ? '주문 중…' : `${n || ''}주 ${side === 'buy' ? '사기' : '팔기'}`}
        </button>
      </div>
    </Modal>
  )
}

function EditStockModal({ s, onClose, onDone }: { s: Stock; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState({ id: s.id, name: s.name, icon: s.icon, desc: s.desc, vol: s.vol, dividend: s.dividend })
  const { run, busy, error } = useAction()
  return (
    <Modal title={`${s.name} 종목 설정 (교사)`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <Label text="아이콘">
            <input className="field text-center" value={d.icon} onChange={(e) => setD({ ...d, icon: e.target.value })} />
          </Label>
          <Label text="이름">
            <input className="field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Label>
        </div>
        <Label text="설명">
          <textarea className="field h-20" value={d.desc} onChange={(e) => setD({ ...d, desc: e.target.value })} />
        </Label>
        <Label text={`변동성 ${d.vol.toFixed(2)} (0.05 안정 ~ 0.2 출렁임)`}>
          <input type="range" min={0.01} max={0.5} step={0.01} value={d.vol} onChange={(e) => setD({ ...d, vol: Number(e.target.value) })} className="w-full" />
        </Label>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-4 w-4" checked={d.dividend} onChange={(e) => setD({ ...d, dividend: e.target.checked })} />
          배당주 (10일마다 주가의 5%, 국고에서)
        </label>
        <div className="flex flex-wrap gap-1">
          <Pill>시작가 {won(s.initPrice)}</Pill>
          <Pill>하루 변동 ±30%</Pill>
        </div>
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-stock-ink py-3 text-white" disabled={busy} onClick={() => run(() => repo.saveStock(d), onDone)}>
          저장
        </button>
      </div>
    </Modal>
  )
}
