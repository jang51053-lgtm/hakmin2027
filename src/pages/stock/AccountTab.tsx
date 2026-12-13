import { useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { Payslip, TermDeposit } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { useToast } from '../../lib/useToast'

/** 내 계좌: 자유입출금 + 정기예금 + 급여명세서 + 최근 거래 (D-013, D-014) */
export function AccountTab() {
  const { session } = useAuth()
  if (session?.role !== 'student') {
    return <div className="card p-6 text-center text-stock-ink3">선생님 계정에는 개인 지갑이 없어요. 학생 지갑은 교사 관리 › 학생과 직책, 국고·월급·이자는 🏦 은행 업무 탭에서 다뤄요.</div>
  }
  return <StudentAccount name={session.name} studentId={session.studentId} />
}

function StudentAccount({ name, studentId }: { name: string; studentId: string }) {
  const { state, reload } = useData(async () => {
    const [wallet, deposits, payslips, policies, interest, market] = await Promise.all([
      repo.getMyWallet(30),
      repo.listMyDeposits(),
      repo.listMyPayslips(),
      repo.getPolicies(),
      repo.getInterestStatus(),
      repo.getMarket(),
    ])
    return { wallet, deposits, payslips, policies, interest, market }
  })
  const [openDeposit, setOpenDeposit] = useState(false)
  const [slip, setSlip] = useState<Payslip | null>(null)
  const toast = useToast()
  const { run, error } = useAction()

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ wallet, deposits, payslips, policies, interest, market }) => {
          const active = deposits.filter((d) => d.status === 'active')
          const saved = active.reduce((s, d) => s + d.principal, 0)
          const stockValue = (market.holdings ?? []).reduce((s, h) => s + (market.stocks.find((x) => x.id === h.stockId)?.price ?? 0) * h.qty, 0)
          const arrears = wallet.balance < 0
          return (
            <div className="space-y-5">
              {arrears && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-up">
                  <p className="font-black">⚠️ 체납 중이에요 ({won(-wallet.balance)})</p>
                  <p className="mt-1 font-bold">주식·상점·로또는 멈춰요. 의뢰사무소와 상시 과제로 돈을 벌면 자동으로 먼저 갚아져요.</p>
                </div>
              )}
              <section className="card p-5">
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-5">
                    <div className={`p-5 ${arrears ? 'rounded-[1.25rem] bg-gradient-to-br from-up to-[#ff6b6b] text-white' : 'acct-hero'}`}>
                      <p className="text-xs font-bold opacity-90">{name}님의 계좌 · 자유입출금</p>
                      <p className="mt-2 text-3xl font-black">{won(wallet.balance)}</p>
                      <p className="mt-2 text-xs opacity-90">
                        매주 최저 잔액의 {interest.ratePct}% 이자{interest.lastPaidAt && ` · 지난 지급 ${shortDate(interest.lastPaidAt)}`}
                      </p>
                      <p className="mt-2 text-[11px] opacity-80">수업용 가상화폐예요. 실제 돈으로 바꿀 수 없어요.</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-stock-sub p-3">
                        <p className="text-[10px] font-bold text-stock-ink3">정기예금</p>
                        <p className="text-sm font-black">{won(saved)}</p>
                      </div>
                      <div className="rounded-xl bg-stock-sub p-3">
                        <p className="text-[10px] font-bold text-stock-ink3">보유 주식 (현재가)</p>
                        <p className="text-sm font-black">{won(stockValue)}</p>
                      </div>
                    </div>
                  </div>
                  <div className="lg:col-span-7">
                    <h3 className="mb-2 text-sm font-black text-brand-d">최근 거래</h3>
                    <LedgerList items={wallet.recent} perspective={{ kind: 'student', studentId }} />
                  </div>
                </div>
              </section>

              <section className="card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-black text-brand-d">🐷 정기예금</h3>
                  <button className="btn bg-brand px-4 py-2 text-sm text-white" disabled={arrears} onClick={() => setOpenDeposit(true)}>
                    + 새 예금 넣기
                  </button>
                </div>
                <p className="mb-3 text-xs text-stock-ink3">
                  2주 {policies['interest.term2w']}% · 4주 {policies['interest.term4w']}%. 만기에 원금과 이자가 자유입출금으로 들어와요. 중도 해지하면 이자가 없어요. (은행법)
                </p>
                <ErrorText>{error}</ErrorText>
                {deposits.length === 0 ? (
                  <p className="py-4 text-center text-sm text-stock-ink4">아직 정기예금이 없어요.</p>
                ) : (
                  <ul className="space-y-2">
                    {deposits.map((d) => (
                      <DepositRow
                        key={d.id}
                        d={d}
                        onCancel={() =>
                          confirm('중도 해지하면 이자 없이 원금만 돌려받아요. 해지할까요?') &&
                          run(() => repo.cancelDeposit(d.id), () => {
                            toast.show('해지했어요')
                            reload()
                          })
                        }
                      />
                    ))}
                  </ul>
                )}
              </section>

              <section className="card p-5">
                <h3 className="mb-3 text-lg font-black text-brand-d">🧾 급여명세서</h3>
                {payslips.length === 0 ? (
                  <p className="py-4 text-center text-sm text-stock-ink4">아직 받은 월급이 없어요. 직책이나 시민의무를 맡으면 월급일에 자동으로 들어와요.</p>
                ) : (
                  <ul className="divide-y divide-stock-sub2">
                    {payslips.map((p) => (
                      <li key={p.runId}>
                        <button className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setSlip(p)}>
                          <span className="text-sm font-bold">
                            {p.periodStart.slice(5)} ~ {p.periodEnd.slice(5)} 월급
                            {p.line.hold && <Pill tone="gold">보류</Pill>}
                          </span>
                          <span className="text-sm font-black text-brand-d">실수령 {won(p.line.net)} ›</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {openDeposit && (
                <DepositModal
                  balance={wallet.balance}
                  rates={{ 2: policies['interest.term2w'], 4: policies['interest.term4w'] }}
                  onClose={() => setOpenDeposit(false)}
                  onDone={() => {
                    setOpenDeposit(false)
                    toast.show('정기예금에 넣었어요')
                    reload()
                  }}
                />
              )}
              {slip && <PayslipModal slip={slip} onClose={() => setSlip(null)} />}
            </div>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function DepositRow({ d, onCancel }: { d: TermDeposit; onCancel: () => void }) {
  const [nowMs] = useState(() => Date.now())
  const total = new Date(d.maturesAt).getTime() - new Date(d.startAt).getTime()
  const done = Math.min(1, Math.max(0, (nowMs - new Date(d.startAt).getTime()) / total))
  const expected = Math.floor((d.principal * d.ratePct) / 100)
  return (
    <li className="rounded-xl bg-stock-sub p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold">
          {d.weeks}주 · {won(d.principal)} · {d.ratePct}%
          {d.status === 'matured' && <Pill tone="green">만기 · 이자 {won(d.interestPaid ?? 0)}</Pill>}
          {d.status === 'cancelled' && <Pill>해지</Pill>}
        </span>
        {d.status === 'active' && (
          <span className="flex items-center gap-2">
            <span className="text-xs text-stock-ink3">
              {shortDate(d.maturesAt)} 만기 · 이자 {won(expected)} 예정
            </span>
            <button className="btn bg-white px-3 py-1 text-xs text-stock-ink2" onClick={onCancel}>
              중도 해지
            </button>
          </span>
        )}
      </div>
      {d.status === 'active' && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
          <div className="h-full rounded-full bg-brand" style={{ width: `${done * 100}%` }} />
        </div>
      )}
    </li>
  )
}

function DepositModal({ balance, rates, onClose, onDone }: { balance: number; rates: Record<2 | 4, number>; onClose: () => void; onDone: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [amount, setAmount] = useState('')
  const [weeks, setWeeks] = useState<2 | 4>(2)
  const { run, busy, error } = useAction()
  const n = Number(amount)
  return (
    <Modal title="정기예금 넣기" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-stock-ink3">지금 잔액 {won(balance)}</p>
        <div className="grid grid-cols-2 gap-2">
          {([2, 4] as const).map((w) => (
            <button key={w} className={`rounded-xl border-2 p-3 text-left ${weeks === w ? 'border-brand bg-brand-t' : 'border-stock-line'}`} onClick={() => setWeeks(w)}>
              <p className="font-black">{w}주</p>
              <p className="text-xs text-stock-ink3">이자 {rates[w]}%</p>
            </button>
          ))}
        </div>
        <Label text="넣을 금액 (원)">
          <input className="field" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} />
        </Label>
        {n > 0 && <p className="text-sm font-bold text-brand-d">만기에 {won(n + Math.floor((n * rates[weeks]) / 100))}을 받아요.</p>}
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy || !n} onClick={() => run(() => repo.openDeposit(requestId, n, weeks), onDone)}>
          {busy ? '처리 중…' : '예금 넣기'}
        </button>
      </div>
    </Modal>
  )
}

function PayslipModal({ slip, onClose }: { slip: Payslip; onClose: () => void }) {
  const l = slip.line
  return (
    <Modal title={`급여명세서 ${slip.periodStart.slice(5)} ~ ${slip.periodEnd.slice(5)}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        {l.items.map((it, i) => (
          <div key={i} className="rounded-xl bg-stock-sub p-3">
            <div className="flex justify-between font-bold">
              <span>{it.label}</span>
              <span>{won(it.amount)}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" title={`${it.days}일 / ${it.periodDays}일`}>
              <div className="h-full bg-brand" style={{ width: `${(it.days / it.periodDays) * 100}%` }} />
            </div>
            <p className="mt-1 text-xs text-stock-ink3">
              {won(it.monthly)} × {it.days}일 ÷ {it.periodDays}일 = {won(it.amount)}
            </p>
          </div>
        ))}
        <dl className="space-y-1 border-t border-stock-line pt-3">
          <Row k="월급 합계" v={won(l.gross)} />
          {l.reduce > 0 && <Row k={`감액 (${l.note ?? ''})`} v={`-${won(l.reduce)}`} />}
          <Row k="소득세 (국고로)" v={`-${won(l.tax)}`} />
          <Row k="실수령" v={l.hold ? `보류 (${l.note ?? ''})` : won(l.net)} strong />
        </dl>
        <p className="text-xs text-stock-ink4">체납이 있었다면 실수령액이 들어오면서 빚이 먼저 줄어요.</p>
      </div>
    </Modal>
  )
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-black text-brand-d' : 'text-stock-ink2'}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  )
}
