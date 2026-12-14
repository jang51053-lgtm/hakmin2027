import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Toast } from '../../components/ui'
import { repo } from '../../data'
import { formatPolicy } from '../../data/policies'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'

/** 시민의무(청소구역) 현황과 배정 — D-014. 배정은 환경부 장관 등 duty.assign 권한자 */
export function DutyPanel() {
  const { can } = usePermissions()
  const { state, reload } = useData(async () => {
    const [positions, assignments, students, policies] = await Promise.all([repo.listPositions(), repo.listAssignments(), repo.listStudents(), repo.getPolicies()])
    return { duties: positions.filter((p) => p.isDuty), assignments, students, policies }
  })
  const [pick, setPick] = useState<Record<string, string>>({})
  const toast = useToast()
  const { run, busy, error } = useAction()
  const manage = can('duty.assign')
  const [editMode, setEditMode] = useState(false)

  return (
    <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-black text-gov-blue">🧹 시민의무 (청소구역)</h3>
        {manage && (
          <button className="btn bg-gov-light px-3 py-1.5 text-sm text-gov-blue" onClick={() => setEditMode(!editMode)}>
            {editMode ? '완료' : '배정 바꾸기'}
          </button>
        )}
      </div>
      <DataView state={state} onRetry={reload}>
        {({ duties, assignments, students, policies }) => {
          const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? '학생'
          return (
            <>
              <p className="mt-1 text-xs text-gray-500">
                시민의무를 맡으면 월급에 {formatPolicy('salary.duty', policies['salary.duty'])}이 더해져요 (공무원 보수법). {manage ? '배정과 해제 이력은 남아요.' : '배정은 환경부 장관이 해요.'}
              </p>
              <ErrorText>{error}</ErrorText>
              {!editMode && (
                <ul className="mt-3 divide-y divide-gray-100">
                  {duties.map((d) => {
                    const names = assignments.filter((a) => a.positionId === d.id).map((a) => nameOf(a.studentId))
                    return (
                      <li key={d.id} className="flex items-baseline gap-2 py-2.5">
                        <span className="w-28 shrink-0 font-bold text-gov-blue sm:w-36">{d.name}</span>
                        <span className="text-gray-300" aria-hidden>
                          ›
                        </span>
                        <span className={names.length ? 'font-bold text-gray-700' : 'text-sm text-gray-400'}>{names.length ? names.join(', ') : '비어 있음'}</span>
                      </li>
                    )
                  })}
                  {duties.length === 0 && <li className="py-3 text-sm text-gray-400">청소구역이 아직 없어요. 선생님이 교사 관리에서 만들어요.</li>}
                </ul>
              )}
              {editMode && (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {duties.map((d) => {
                  const holders = assignments.filter((a) => a.positionId === d.id)
                  return (
                    <li key={d.id} className="rounded-xl bg-gov-light p-3">
                      <p className="font-bold">{d.name}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {holders.length === 0 && <span className="text-xs text-gray-400">비어 있음</span>}
                        {holders.map((a) => (
                          <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-gov-blue">
                            {nameOf(a.studentId)}
                            {manage && (
                              <button
                                className="text-gray-400 hover:text-up"
                                aria-label={`${nameOf(a.studentId)} 해제`}
                                disabled={busy}
                                onClick={() =>
                                  run(() => repo.endAssignment(a.id), () => {
                                    toast.show('해제했어요')
                                    reload()
                                  })
                                }
                              >
                                ✕
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                      {manage && (
                        <div className="mt-2 flex gap-1">
                          <select className="field py-1.5 text-xs" value={pick[d.id] ?? ''} onChange={(e) => setPick({ ...pick, [d.id]: e.target.value })}>
                            <option value="">학생 고르기</option>
                            {students
                              .filter((s) => !holders.some((h) => h.studentId === s.id))
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.number}번 {s.name}
                                </option>
                              ))}
                          </select>
                          <button
                            className="btn shrink-0 bg-gov-blue px-3 text-xs text-white"
                            disabled={busy || !pick[d.id]}
                            onClick={() =>
                              run(() => repo.assignPosition(pick[d.id], d.id), () => {
                                setPick({ ...pick, [d.id]: '' })
                                toast.show('배정했어요')
                                reload()
                              })
                            }
                          >
                            배정
                          </button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              )}
            </>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </section>
  )
}
