import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { PayrollAdjust, PayrollPreview } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { useToast } from '../../lib/useToast'

/** 은행 업무 (은행 총재·교사): 국고, 주간 이자, 월급 미리보기·지급 — D-013, D-014, D-022 */
export function BankTab() {
  const { state, reload } = useData(async () => {
    const [treasury, goals, interest, payroll] = await Promise.all([repo.getTreasury(), repo.getClassGoals(), repo.getInterestStatus(), repo.previewPayroll()])
    return { treasury, goals, interest, payroll }
  })
  const toast = useToast()
  const interestAct = useAction()
  const done = (msg: string) => {
    toast.show(msg)
    reload()
  }

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ treasury, goals, interest, payroll }) => (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-3">
              <Stat label="국고" value={won(treasury.balance)} hint={`실물 예산 약 ${won(Math.floor(treasury.balance / treasury.ratio))}`} />
              <Stat label="학급 총 저축 (정기예금)" value={won(goals.totalSavings)} hint="개인별은 공개하지 않아요" />
              <Stat label="학급 전체 체납액" value={won(goals.totalArrears)} hint="개인 체납액은 본인과 선생님만" />
            </section>

            <PayrollSection payroll={payroll} onDone={done} />

            <section className="card p-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-black text-brand-d">💧 자유입출금 주간 이자</h3>
                <button
                  className="btn bg-brand px-4 py-2 text-sm text-white"
                  disabled={interestAct.busy || !interest.canPay}
                  onClick={() =>
                    confirm(`이번 주 이자 ${won(interest.totalPreview ?? 0)}을 국고에서 지급할까요?`) &&
                    interestAct.run(() => repo.payWeeklyInterest(), (total) => done(`이자 ${won(total)}을 지급했어요`))
                  }
                >
                  {interest.canPay ? `이번 주 이자 지급 (${won(interest.totalPreview ?? 0)})` : '이번 주는 지급 완료'}
                </button>
              </div>
              <p className="text-xs text-stock-ink3">
                지난 7일 동안의 <b>최저 잔액</b> × {interest.ratePct}% (은행법). 지급 직전에 돈을 넣었다 빼도 소용없어요. 1원 미만은 버려요.
                {interest.lastPaidAt && ` 지난 지급: ${shortDate(interest.lastPaidAt)}`}
              </p>
              <ErrorText>{interestAct.error}</ErrorText>
              {interest.preview && (
                <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                  {interest.preview.map((p) => (
                    <li key={p.studentId} className="flex justify-between rounded-lg bg-stock-sub px-3 py-1.5">
                      <span>{p.name}</span>
                      <span className="text-stock-ink3">
                        최저 {won(p.minBalance)} → <b className="text-stock-ink">{won(p.interest)}</b>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {treasury.recent && (
              <section className="card p-5">
                <h3 className="mb-2 text-lg font-black text-brand-d">🏦 국고 거래 (최근 30건)</h3>
                <LedgerList items={treasury.recent} perspective={{ kind: 'treasury' }} />
              </section>
            )}
          </div>
        )}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-bold text-stock-ink3">{label}</p>
      <p className="mt-1 text-xl font-black">{value}</p>
      <p className="text-[11px] text-stock-ink4">{hint}</p>
    </div>
  )
}

/** 급여 미리보기: 개별 보류·감액(사유 필수) 후 지급 */
function PayrollSection({ payroll, onDone }: { payroll: PayrollPreview; onDone: (msg: string) => void }) {
  const [adj, setAdj] = useState<Record<string, PayrollAdjust>>({})
  const { run, busy, error } = useAction()
  const set = (id: string, patch: PayrollAdjust) => setAdj({ ...adj, [id]: { ...adj[id], ...patch } })
  const total = payroll.lines.reduce((s, l) => {
    const a = adj[l.studentId]
    return s + (a?.hold ? 0 : l.gross - Math.min(l.gross, a?.reduce ?? 0))
  }, 0)

  return (
    <section className="card p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-black text-brand-d">💼 월급</h3>
        {!payroll.alreadyPaid && payroll.lines.length > 0 && (
          <button
            className="btn bg-brand px-4 py-2 text-sm text-white"
            disabled={busy}
            onClick={() => confirm(`월급 ${won(total)}을 국고에서 지급할까요? (소득세 ${payroll.taxPct}%는 다시 국고로)`) && run(() => repo.runPayroll(adj), (n) => onDone(`${n}명에게 월급을 지급했어요`))}
          >
            월급 지급 ({won(total)})
          </button>
        )}
      </div>
      <p className="text-xs text-stock-ink3">
        {!payroll.alreadyPaid && `지급 기간 ${payroll.periodStart} ~ ${payroll.periodEnd} · `}직책 월급 + 시민의무 월급을 합산하고, 기간 중 직책이 바뀌면 일한 날만큼 나눠요. 소득세 {payroll.taxPct}%.
        {' '}지금은 이 버튼으로 지급하고, Supabase를 붙이면 월급일에 자동으로 지급돼요.
      </p>
      <ErrorText>{error}</ErrorText>
      {payroll.alreadyPaid ? (
        <p className="mt-3 rounded-xl bg-brand-t p-3 text-sm font-bold text-brand-d">이번 월급일까지 지급을 마쳤어요. 다음 월급일에 다시 열려요.</p>
      ) : payroll.lines.length === 0 ? (
        <p className="mt-3 text-sm text-stock-ink4">이번 기간에 월급을 받을 사람이 없어요.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-stock-line text-left text-xs text-stock-ink4">
                <th className="py-2">이름</th>
                <th>내역</th>
                <th className="text-right">합계</th>
                <th className="w-24">감액</th>
                <th className="w-16 text-center">보류</th>
                <th>사유</th>
              </tr>
            </thead>
            <tbody>
              {payroll.lines.map((l) => {
                const a = adj[l.studentId] ?? {}
                return (
                  <tr key={l.studentId} className="border-b border-stock-sub2 align-top">
                    <td className="py-2 font-bold">{l.name}</td>
                    <td className="py-2 text-xs text-stock-ink3">
                      {l.items.map((it, i) => (
                        <div key={i}>
                          {it.label} {won(it.amount)}
                          {it.days < it.periodDays && <Pill tone="gold">{it.days}/{it.periodDays}일</Pill>}
                        </div>
                      ))}
                    </td>
                    <td className="py-2 text-right font-black">{won(l.gross)}</td>
                    <td className="py-2">
                      <input className="field px-2 py-1 text-xs" inputMode="numeric" value={a.reduce ?? ''} onChange={(e) => set(l.studentId, { reduce: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} />
                    </td>
                    <td className="py-2 text-center">
                      <input type="checkbox" className="h-4 w-4" checked={!!a.hold} onChange={(e) => set(l.studentId, { hold: e.target.checked })} />
                    </td>
                    <td className="py-2">
                      <input className="field px-2 py-1 text-xs" value={a.note ?? ''} placeholder={a.hold || a.reduce ? '사유 꼭 적기' : ''} onChange={(e) => set(l.studentId, { note: e.target.value })} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
