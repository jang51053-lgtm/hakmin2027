import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import { shortDate } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { Empty, GovButton, GovCard } from './govUi'

/** 여론조사 (v2026 유지 — D-020). 결과는 응답한 뒤나 마감 후에 보인다 */
export function PollTab() {
  const { can, studentId } = usePermissions()
  const { state, reload } = useData(() => repo.listPolls())
  const [creating, setCreating] = useState(false)
  const toast = useToast()
  const { run, busy, error } = useAction()
  const admin = can('gov.executiveOrder')
  const act = (fn: () => Promise<unknown>, msg: string) =>
    run(fn, () => {
      toast.show(msg)
      reload()
    })

  return (
    <>
      <GovCard title="📊 여론조사" right={admin && <GovButton onClick={() => setCreating(true)}>+ 새 여론조사</GovButton>}>
        <p className="text-sm text-gray-500">한 번만 응답할 수 있어요. 응답하면 지금까지의 결과가 보여요. 누가 무엇을 골랐는지는 보이지 않아요.</p>
      </GovCard>
      <ErrorText>{error}</ErrorText>
      <DataView state={state} onRetry={reload}>
        {(polls) =>
          polls.length === 0 ? (
            <GovCard>
              <Empty>아직 여론조사가 없어요.</Empty>
            </GovCard>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {polls.map((p) => {
                const max = Math.max(1, ...(p.counts ?? [0]))
                return (
                  <GovCard key={p.id}>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-black text-gov-blue">{p.question}</h3>
                      <Pill tone={p.closed ? 'gray' : 'green'}>{p.closed ? '마감' : '진행 중'}</Pill>
                    </div>
                    <p className="mb-3 text-xs text-gray-400">
                      {p.createdBy} · {shortDate(p.createdAt)} · {p.total}명 응답
                    </p>
                    <div className="space-y-2">
                      {p.options.map((o, i) =>
                        p.counts ? (
                          <div key={i}>
                            <div className="flex justify-between text-sm font-bold">
                              <span>
                                {o} {p.myVote === i && <span className="text-xs text-emerald-600">✓ 내 선택</span>}
                              </span>
                              <span>{p.counts[i]}표</span>
                            </div>
                            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-gov-light">
                              <div className={`h-full rounded-full ${p.counts[i] === max ? 'bg-gov-gold' : 'bg-gov-blue/50'}`} style={{ width: `${(p.counts[i] / max) * 100}%` }} />
                            </div>
                          </div>
                        ) : (
                          <button
                            key={i}
                            disabled={busy || !studentId || p.closed}
                            className="btn w-full justify-start bg-gov-light px-4 py-3 text-left text-sm text-gov-blue hover:bg-blue-100"
                            onClick={() => act(() => repo.votePoll(p.id, i), '응답했어요')}
                          >
                            {o}
                          </button>
                        ),
                      )}
                    </div>
                    {admin && !p.closed && (
                      <div className="mt-3">
                        <GovButton small tone="ghost" disabled={busy} onClick={() => confirm('마감할까요?') && act(() => repo.closePoll(p.id), '마감했어요')}>
                          마감
                        </GovButton>
                      </div>
                    )}
                  </GovCard>
                )
              })}
            </div>
          )
        }
      </DataView>
      {creating && (
        <PollEditor
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false)
            toast.show('여론조사를 열었어요')
            reload()
          }}
        />
      )}
      <Toast text={toast.text} />
    </>
  )
}

function PollEditor({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState(['', ''])
  const { run, busy, error } = useAction()
  return (
    <Modal title="새 여론조사" onClose={onClose}>
      <div className="space-y-3">
        <Label text="질문">
          <input className="field" value={q} onChange={(e) => setQ(e.target.value)} />
        </Label>
        {opts.map((o, i) => (
          <Label key={i} text={`보기 ${i + 1}`}>
            <input className="field" value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
          </Label>
        ))}
        {opts.length < 6 && (
          <button className="text-xs font-bold text-gov-blue underline" onClick={() => setOpts([...opts, ''])}>
            + 보기 추가
          </button>
        )}
        <ErrorText>{error}</ErrorText>
        <GovButton disabled={busy} onClick={() => run(() => repo.createPoll(q, opts), onDone)}>
          열기
        </GovButton>
      </div>
    </Modal>
  )
}
