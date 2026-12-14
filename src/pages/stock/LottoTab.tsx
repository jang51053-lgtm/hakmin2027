import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { AvatarRace, type RaceRunner } from '../../components/avatar/AvatarRace'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { LottoRound, Student } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'

/** 로또 — D-012. 회차는 교사·권한자만, 기본은 응모권 지급형, 상금은 국고에서 */
export function LottoTab() {
  const { can, studentId } = usePermissions()
  const { state, reload } = useData(async () => {
    const [rounds, students, settings] = await Promise.all([repo.listLottoRounds(), repo.listStudents(), repo.getSettings()])
    return { rounds, students, settings }
  })
  const [creating, setCreating] = useState(false)
  const [granting, setGranting] = useState<LottoRound | null>(null)
  const [drawing, setDrawing] = useState<{ round: LottoRound; winners: string[]; names: string[]; runners: RaceRunner[] } | null>(null)
  const toast = useToast()
  const { run, busy, error } = useAction()

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ rounds, students, settings }) => {
          const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? '학생'
          return (
            <div className="space-y-4">
              {can('lotto.run') && (
                <div className="card flex flex-wrap items-center justify-between gap-2 p-4">
                  <p className="text-sm text-stock-ink3">단체 활동 보상으로 응모권을 나눠 주고 추첨해요. 상금은 국고에서 나가요.</p>
                  <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => setCreating(true)}>
                    + 새 회차
                  </button>
                </div>
              )}
              <ErrorText>{error}</ErrorText>
              {rounds.length === 0 && <p className="card p-8 text-center text-sm text-stock-ink4">아직 로또 회차가 없어요.</p>}
              {rounds.map((r) => {
                const total = Object.values(r.tickets).reduce((s, n) => s + n, 0)
                const mine = studentId ? (r.tickets[studentId] ?? 0) : 0
                return (
                  <article key={r.id} className="card p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex gap-1">
                          <Pill tone={r.status === 'open' ? 'green' : 'gray'}>{r.status === 'open' ? '응모 중' : `추첨 완료 ${r.drawnAt ? shortDate(r.drawnAt) : ''}`}</Pill>
                          <Pill>{r.fee > 0 ? `응모비 ${won(r.fee)}` : '응모권 지급형'}</Pill>
                        </div>
                        <h3 className="mt-2 text-lg font-black">🎰 {r.title}</h3>
                        <p className="text-sm text-stock-ink3">
                          당첨 {r.winners}명 × {won(r.prize)} · 응모권 {total}장
                        </p>
                      </div>
                      {studentId && <p className="rounded-xl bg-brand-t px-4 py-2 text-sm font-black text-brand-d">내 응모권 {mine}장</p>}
                    </div>
                    {r.result && (
                      <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-black text-amber-800">
                        🎉 당첨: {r.result.map(nameOf).join(', ')}
                        {studentId && r.result.includes(studentId) && ' — 축하해요!'}
                      </p>
                    )}
                    {r.status === 'open' && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {studentId && r.fee > 0 && settings.paidLotto && (
                          <button
                            className="btn bg-brand px-4 py-2 text-sm text-white"
                            disabled={busy}
                            onClick={() =>
                              run(() => repo.buyLottoTicket(crypto.randomUUID(), r.id), () => {
                                toast.show('응모했어요')
                                reload()
                              })
                            }
                          >
                            응모하기 ({won(r.fee)})
                          </button>
                        )}
                        {can('lotto.run') && (
                          <>
                            <button className="btn bg-stock-sub2 px-4 py-2 text-sm text-stock-ink2" onClick={() => setGranting(r)}>
                              🎟️ 응모권 주기
                            </button>
                            <button
                              className="btn bg-gov-gold px-4 py-2 text-sm text-gov-blue"
                              disabled={busy || total === 0}
                              onClick={() =>
                                confirm(`${r.title} 추첨할까요?`) &&
                                run(async () => {
                                  const board = await repo.getGrowthBoard().catch(() => null)
                                  const winners = await repo.drawLotto(r.id)
                                  const avatars = new Map(board?.cards.map((card) => [card.studentId, card.avatar]))
                                  const participants = Object.entries(r.tickets).filter(([, count]) => count > 0).map(([id]) => id)
                                  const runners = [...new Set([...participants, ...winners])].map((id) => ({ id, name: nameOf(id), avatar: avatars.get(id) }))
                                  return { round: r, winners, names: winners.map(nameOf), runners }
                                }, (result) => {
                                  setDrawing(result)
                                  reload()
                                })
                              }
                            >
                              추첨하기
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {can('lotto.run') && total > 0 && (
                      <p className="mt-2 text-xs text-stock-ink4">
                        응모: {Object.entries(r.tickets).map(([id, n]) => `${nameOf(id)} ${n}`).join(' · ')}
                      </p>
                    )}
                  </article>
                )
              })}
              {creating && (
                <RoundEditor
                  paidLotto={settings.paidLotto}
                  onClose={() => setCreating(false)}
                  onDone={() => {
                    setCreating(false)
                    toast.show('회차를 열었어요')
                    reload()
                  }}
                />
              )}
              {granting && (
                <GrantModal
                  round={granting}
                  students={students}
                  onClose={() => setGranting(null)}
                  onDone={() => {
                    setGranting(null)
                    toast.show('응모권을 줬어요')
                    reload()
                  }}
                />
              )}
              {drawing && <DrawShow {...drawing} onClose={() => setDrawing(null)} />}
            </div>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function RoundEditor({ paidLotto, onClose, onDone }: { paidLotto: boolean; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState({ title: '', prize: 5000, winners: 1, fee: 0 })
  const { run, busy, error } = useAction()
  const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0
  return (
    <Modal title="새 로또 회차" onClose={onClose}>
      <div className="space-y-3">
        <Label text="회차 이름">
          <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="예: 독서 주간 단체 보상" />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Label text="상금 (1명당)">
            <input className="field" inputMode="numeric" value={d.prize} onChange={(e) => setD({ ...d, prize: num(e.target.value) })} />
          </Label>
          <Label text="당첨자 수 (1~5)">
            <input className="field" inputMode="numeric" value={d.winners} onChange={(e) => setD({ ...d, winners: num(e.target.value) })} />
          </Label>
        </div>
        <Label text="응모비" hint={paidLotto ? '0원이면 응모권을 나눠 주는 방식이에요. 응모비는 국고로 들어가요.' : '유료 응모는 교사 설정에서 켜야 해요.'}>
          <input className="field" inputMode="numeric" disabled={!paidLotto} value={d.fee} onChange={(e) => setD({ ...d, fee: num(e.target.value) })} />
        </Label>
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy} onClick={() => run(() => repo.createLottoRound(d), onDone)}>
          회차 열기
        </button>
      </div>
    </Modal>
  )
}

function GrantModal({ round, students, onClose, onDone }: { round: LottoRound; students: Student[]; onClose: () => void; onDone: () => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const [count, setCount] = useState(1)
  const { run, busy, error } = useAction()
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
  return (
    <Modal title={`${round.title} 응모권 주기`} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex gap-2">
          <button className="btn bg-stock-sub2 px-3 py-1.5 text-xs text-stock-ink2" onClick={() => setPicked(students.map((s) => s.id))}>
            모두 고르기
          </button>
          <button className="btn bg-stock-sub2 px-3 py-1.5 text-xs text-stock-ink2" onClick={() => setPicked([])}>
            모두 풀기
          </button>
        </div>
        <div className="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">
          {students.map((s) => (
            <label key={s.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${picked.includes(s.id) ? 'bg-brand-t font-bold' : 'hover:bg-stock-sub'}`}>
              <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
              {s.name}
            </label>
          ))}
        </div>
        <Label text="한 명당 응모권 (장)">
          <input className="field" inputMode="numeric" value={count} onChange={(e) => setCount(Number(e.target.value.replace(/[^\d]/g, '')) || 0)} />
        </Label>
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy || picked.length === 0} onClick={() => run(() => repo.grantLottoTickets(round.id, picked, count), onDone)}>
          {picked.length}명에게 {count}장씩 주기
        </button>
      </div>
    </Modal>
  )
}

/** 추첨 결과 연출 (추첨 자체는 데이터 창구에서 끝남) */
function DrawShow({ round, names, winners, runners, onClose }: { round: LottoRound; names: string[]; winners: string[]; runners: RaceRunner[]; onClose: () => void }) {
  return (
    <Modal title={`🎰 ${round.title}`} onClose={onClose}>
      <div className="space-y-3 py-6 text-center">
        <AvatarRace runners={runners} winners={winners}>
          <p className="text-sm text-stock-ink3">당첨을 축하해요!</p>
          {names.map((n, i) => <p key={winners[i]} className="text-2xl font-black text-brand-d">{n}</p>)}
          <p className="text-sm font-bold">상금 {won(round.prize)}씩 국고에서 지급했어요.</p>
        </AvatarRace>
      </div>
    </Modal>
  )
}
