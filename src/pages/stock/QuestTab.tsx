import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { Quest, QuestEntry, QuestEntryStatus, Student } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'

const STATUS: Record<QuestEntryStatus, { label: string; tone: 'gray' | 'green' | 'blue' | 'gold' | 'red' }> = {
  joined: { label: '참여 중', tone: 'blue' },
  waiting: { label: '대기', tone: 'gold' },
  submitted: { label: '확인 대기', tone: 'gold' },
  done: { label: '완료·지급', tone: 'green' },
  failed: { label: '미완료', tone: 'red' },
  removed: { label: '제외', tone: 'red' },
  cancelled: { label: '취소', tone: 'gray' },
}

/** 의뢰사무소 — D-011 (상시 과제 + 모집 의뢰, 대기 명단, 개인별 완료 확인) */
export function QuestTab() {
  const { can, isTeacher, studentId } = usePermissions()
  const { state, reload } = useData(async () => {
    const [quests, students] = await Promise.all([repo.listQuests(), repo.listStudents()])
    return { quests, students: new Map(students.map((s) => [s.id, s])) }
  })
  const [creating, setCreating] = useState(false)
  const [submitting, setSubmitting] = useState<Quest | null>(null)
  const toast = useToast()
  const { run, error } = useAction()
  const act = (fn: () => Promise<unknown>, msg: string) =>
    run(fn, () => {
      toast.show(msg)
      reload()
    })

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ quests, students }) => (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-sm text-stock-ink3">
                <b className="text-stock-ink">상시 과제</b>는 신청 없이 해 오고 확인받으면 보상, <b className="text-stock-ink">모집 의뢰</b>는 정원만큼 신청해서 해요. 체납 중에도 참여할 수 있어요.
              </p>
              {can('quest.post') && (
                <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => setCreating(true)}>
                  + 의뢰 올리기
                </button>
              )}
            </div>
            <ErrorText>{error}</ErrorText>
            {quests.map((q) => {
              const manage = isTeacher || can('quest.confirm') || (q.poster.kind === 'student' && q.poster.studentId === studentId)
              const mine = q.entries.filter((e) => e.studentId === studentId)
              const myActive = mine.find((e) => ['joined', 'waiting', 'submitted'].includes(e.status))
              const filled = q.entries.filter((e) => ['joined', 'submitted', 'done'].includes(e.status)).length
              const waiting = q.entries.filter((e) => e.status === 'waiting').length
              return (
                <article key={q.id} className={`card p-5 ${q.closed ? 'opacity-60' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1">
                        <Pill tone={q.kind === 'standing' ? 'green' : 'blue'}>{q.kind === 'standing' ? '상시 과제' : `모집 ${filled}/${q.capacity}`}</Pill>
                        {waiting > 0 && <Pill tone="gold">대기 {waiting}</Pill>}
                        {q.deadline && <Pill>~{q.deadline.slice(5)}</Pill>}
                        {q.closed && <Pill>마감</Pill>}
                      </div>
                      <h3 className="mt-2 text-lg font-black">{q.title}</h3>
                      <p className="text-sm text-stock-ink3">{q.desc}</p>
                      <p className="mt-1 text-xs text-stock-ink4">
                        올린 사람 {q.poster.kind === 'teacher' ? '선생님 (보상: 국고)' : `${q.poster.name} (보상: 보관금)`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-black text-brand-d">{won(q.reward)}</p>
                    </div>
                  </div>

                  {studentId && !q.closed && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {mine.length > 0 && (
                        <span className="text-xs text-stock-ink3">
                          내 기록:{' '}
                          {mine.slice(-3).map((e) => (
                            <Pill key={e.id} tone={STATUS[e.status].tone}>
                              {STATUS[e.status].label}
                            </Pill>
                          ))}
                        </span>
                      )}
                      {q.kind === 'standing' && !myActive && (
                        <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => setSubmitting(q)}>
                          다 했어요 (제출)
                        </button>
                      )}
                      {q.kind === 'recruit' && !myActive && !(q.poster.kind === 'student' && q.poster.studentId === studentId) && !mine.some((e) => e.status === 'done') && (
                        <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => act(() => repo.joinQuest(q.id), filled < (q.capacity ?? 0) ? '참여했어요' : '대기 명단에 올렸어요')}>
                          {filled < (q.capacity ?? 0) ? '참여하기' : '대기 신청'}
                        </button>
                      )}
                      {q.kind === 'recruit' && myActive?.status === 'joined' && (
                        <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => setSubmitting(q)}>
                          다 했어요 (완료 알리기)
                        </button>
                      )}
                      {myActive && (
                        <button
                          className="btn bg-stock-sub2 px-4 py-2 text-sm text-stock-ink2"
                          onClick={() => confirm('신청을 취소할까요?') && act(() => repo.cancelQuestEntry(q.id), '취소했어요')}
                        >
                          {myActive.status === 'submitted' ? '제출 취소' : '신청 취소'}
                        </button>
                      )}
                    </div>
                  )}

                  {manage && <EntryManager q={q} students={students} onAct={act} />}
                </article>
              )
            })}
            {creating && (
              <QuestEditor
                isTeacher={isTeacher}
                onClose={() => setCreating(false)}
                onDone={() => {
                  setCreating(false)
                  toast.show('의뢰를 올렸어요')
                  reload()
                }}
              />
            )}
            {submitting && (
              <SubmitModal
                q={submitting}
                onClose={() => setSubmitting(null)}
                onDone={() => {
                  setSubmitting(null)
                  toast.show('제출했어요. 확인을 기다려요')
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

function EntryManager({ q, students, onAct }: { q: Quest; students: Map<string, Student>; onAct: (fn: () => Promise<unknown>, msg: string) => void }) {
  const shown = q.entries.filter((e) => e.status !== 'cancelled').slice(-20)
  const name = (e: QuestEntry) => students.get(e.studentId)?.name ?? '학생'
  return (
    <div className="mt-4 rounded-xl bg-stock-sub p-3">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-xs font-black text-stock-ink3">참여 관리</h4>
        {!q.closed && (
          <button className="text-xs font-bold text-up underline" onClick={() => confirm('이 의뢰를 마감할까요? 대기·참여 중인 사람은 빠지고, 학생 의뢰면 남은 보관금이 돌아가요.') && onAct(() => repo.closeQuest(q.id), '마감했어요')}>
            의뢰 마감
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-stock-ink4">아직 참여한 사람이 없어요.</p>
      ) : (
        <ul className="space-y-1">
          {shown.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
              <span>
                <b>{name(e)}</b> <Pill tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Pill>
                {e.note && <span className="ml-1 text-xs text-stock-ink3">“{e.note}”</span>}
                {e.reason && <span className="ml-1 text-xs text-stock-ink4">({e.reason})</span>}
                <span className="ml-1 text-[11px] text-stock-ink4">{shortDate(e.at)}</span>
              </span>
              {!q.closed && (
                <span className="flex gap-1">
                  {(e.status === 'submitted' || e.status === 'joined') && (
                    <>
                      <button className="btn bg-brand px-2.5 py-1 text-xs text-white" onClick={() => onAct(() => repo.judgeQuestEntry(q.id, e.id, 'done'), `${name(e)}에게 ${won(q.reward)} 지급`)}>
                        완료·지급
                      </button>
                      <button
                        className="btn bg-white px-2.5 py-1 text-xs text-up ring-1 ring-stock-line"
                        onClick={() => {
                          const r = prompt('미완료 사유 (학생에게 보여요)', '미완료')
                          if (r !== null) onAct(() => repo.judgeQuestEntry(q.id, e.id, 'failed', r), '미완료로 표시했어요')
                        }}
                      >
                        미완료
                      </button>
                    </>
                  )}
                  {['joined', 'waiting', 'submitted'].includes(e.status) && q.kind === 'recruit' && (
                    <button
                      className="btn bg-white px-2.5 py-1 text-xs text-stock-ink3 ring-1 ring-stock-line"
                      onClick={() => {
                        const r = prompt('빼는 사유 (꼭 적기)')
                        if (r) onAct(() => repo.removeQuestEntry(q.id, e.id, r), '뺐어요. 대기 1번이 들어가요')
                      }}
                    >
                      빼기
                    </button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SubmitModal({ q, onClose, onDone }: { q: Quest; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const { run, busy, error } = useAction()
  return (
    <Modal title={q.title} onClose={onClose}>
      <div className="space-y-3">
        <Label text="한 줄 메모 (선택)" hint="무엇을 했는지 적어 두면 확인이 빨라요.">
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 심화 32쪽 다 풀었어요" />
        </Label>
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy} onClick={() => run(() => repo.submitQuest(q.id, note), onDone)}>
          제출하기
        </button>
      </div>
    </Modal>
  )
}

function QuestEditor({ isTeacher, onClose, onDone }: { isTeacher: boolean; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState({ title: '', desc: '', reward: 1000, kind: (isTeacher ? 'standing' : 'recruit') as Quest['kind'], capacity: 2, deadline: '' })
  const { run, busy, error } = useAction()
  return (
    <Modal title="의뢰 올리기" onClose={onClose}>
      <div className="space-y-3">
        {isTeacher && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stock-sub2 p-1 text-sm font-bold">
            {(['standing', 'recruit'] as const).map((k) => (
              <button key={k} className={`rounded-lg py-2 ${d.kind === k ? 'bg-white shadow-sm' : 'text-stock-ink3'}`} onClick={() => setD({ ...d, kind: k })}>
                {k === 'standing' ? '상시 과제' : '모집 의뢰'}
              </button>
            ))}
          </div>
        )}
        <Label text="제목">
          <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </Label>
        <Label text="설명">
          <textarea className="field h-20" value={d.desc} onChange={(e) => setD({ ...d, desc: e.target.value })} />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Label text="보상 (1명당, 원)">
            <input className="field" inputMode="numeric" value={d.reward} onChange={(e) => setD({ ...d, reward: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} />
          </Label>
          {d.kind === 'recruit' && (
            <Label text="모집 인원">
              <input className="field" inputMode="numeric" value={d.capacity} onChange={(e) => setD({ ...d, capacity: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} />
            </Label>
          )}
        </div>
        <Label text="마감일 (선택)" hint="지나면 완료 확인을 못 받은 사람은 자동으로 빠져요.">
          <input className="field" type="date" value={d.deadline} onChange={(e) => setD({ ...d, deadline: e.target.value })} />
        </Label>
        {!isTeacher && <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">보상 {won(d.reward * d.capacity)}이 내 계좌에서 보관금으로 먼저 빠져요. 다 못 주면 마감할 때 돌려받아요.</p>}
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy} onClick={() => run(() => repo.saveQuest({ ...d, deadline: d.deadline || undefined }), onDone)}>
          올리기
        </button>
      </div>
    </Modal>
  )
}
