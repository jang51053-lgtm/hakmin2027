import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Modal, Toast } from '../../components/ui'
import { repo } from '../../data'
import type { Party, PartyFunding } from '../../data/types'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { shortDate, won } from '../../lib/format'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { Empty, GovButton, GovCard } from './govUi'

const COLORS = ['#1f6fe5', '#16a34a', '#e11d48', '#9333ea', '#ea580c', '#0891b2']

/** 정당 — D-017, D-020. 창당·당대표는 교사가 등록, 가입은 당대표가 승인 */
export function PartyTab() {
  const { isTeacher, studentId, can } = usePermissions()
  const { state, reload } = useData(async () => {
    const [assembly, students, funding] = await Promise.all([repo.getAssembly(), repo.listStudents(), repo.getPartyFunding()])
    return { assembly, students, funding }
  })
  const [editing, setEditing] = useState<Partial<Party> | null>(null)
  const toast = useToast()
  const { run, busy, error } = useAction()
  const act = (fn: () => Promise<unknown>, msg: string) =>
    run(fn, () => {
      toast.show(msg)
      reload()
    })

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ assembly: a, students, funding }) => {
          const name = (id: string) => students.find((s) => s.id === id)?.name ?? '학생'
          const myPartyId = a.parties.find((p) => studentId && p.members.includes(studentId))?.id
          const independents = a.voters.filter((id) => !a.parties.some((p) => p.members.includes(id)))
          return (
            <div className="space-y-5">
              <GovCard
                title="🚩 정당"
                right={
                  isTeacher && (
                    <GovButton onClick={() => setEditing({ name: '', color: COLORS[a.parties.length % COLORS.length], leaderId: '' })}>+ 정당 등록</GovButton>
                  )
                }
              >
                <ul className="space-y-1 text-sm text-gray-600">
                  <li>• 당대표는 혼자 법안을 낼 수 있고, 회기마다 한 번 당론을 채택할 수 있어요. 당론이 정해지면 당원은 같은 표를 던져요.</li>
                  <li>• 당원은 당대표가 동의하면 법안을 낼 수 있어요. 무소속은 여러 명이 모여야 해요.</li>
                  <li>• 대통령은 회의 진행자라 정당에 들어가지 않아요.</li>
                  <li>• {Number(funding.month.slice(5))}월 보조금은 기본 {won(funding.base)}에 당원 1명당 {won(funding.perMember)}을 더해 정당 계정에 지급해요.</li>
                </ul>
              </GovCard>
              <ErrorText>{error}</ErrorText>
              <div className="grid gap-4 md:grid-cols-2">
                {a.parties.map((p) => {
                  const leader = p.leaderId === studentId
                  const account = funding.parties[p.id]
                  return (
                    <article key={p.id} className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
                      <div className="h-2" style={{ background: p.color }} />
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xl font-black" style={{ color: p.color }}>
                            {p.name}
                          </h3>
                          <span className="text-xs font-bold text-gray-400">{p.members.length}명</span>
                        </div>
                        <p className="mt-1 text-sm">
                          ★ 당대표 <b>{name(p.leaderId)}</b>
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {p.members.map((m) => (
                            <span key={m} className="inline-flex items-center gap-1 rounded-lg bg-gov-light px-2.5 py-1 text-xs font-bold text-gray-700">
                              {name(m)}
                              {(leader || isTeacher) && m !== p.leaderId && (
                                <button className="text-gray-400 hover:text-up" aria-label={`${name(m)} 내보내기`} onClick={() => confirm(`${name(m)}을(를) 내보낼까요?`) && act(() => repo.leaveParty(p.id, m), '내보냈어요')}>
                                  ✕
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                        {p.pending.length > 0 && (leader || isTeacher) && (
                          <div className="mt-3 rounded-lg bg-amber-50 p-3">
                            <p className="mb-1 text-xs font-black text-amber-800">가입 신청</p>
                            {p.pending.map((id) => (
                              <div key={id} className="flex items-center justify-between gap-2 py-1 text-sm">
                                <span>{name(id)}</span>
                                <span className="flex gap-1">
                                  <GovButton small tone="green" disabled={busy} onClick={() => act(() => repo.decideJoin(p.id, id, true), '가입을 승인했어요')}>
                                    승인
                                  </GovButton>
                                  <GovButton small tone="red" disabled={busy} onClick={() => act(() => repo.decideJoin(p.id, id, false), '거절했어요')}>
                                    거절
                                  </GovButton>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {account && (
                          <PartyFundingPanel
                            account={account}
                            busy={busy}
                            onGrant={can('treasury.manage') ? () => {
                              if (confirm(`${p.name} 정당 계정에 보조금 ${won(account.amountThisMonth)}을 지급할까요?`)) {
                                void act(() => repo.grantPartySubsidy(p.id, funding.month), '정당 계정에 지급했어요')
                              }
                            } : undefined}
                            onDistribute={leader || isTeacher ? () => {
                              if (confirm(`${won(account.balance)}을 현재 당원들에게 나눠 줄까요?`)) {
                                const requestId = crypto.randomUUID()
                                void act(() => repo.distributePartySubsidy(p.id, requestId), '당원 계좌에 분배했어요')
                              }
                            } : undefined}
                          />
                        )}
                        <div className="mt-4 flex flex-wrap gap-2">
                          {studentId && a.voters.includes(studentId) && !myPartyId && !p.pending.includes(studentId) && (
                            <GovButton small disabled={busy} onClick={() => act(() => repo.requestJoinParty(p.id), '가입을 신청했어요. 당대표가 승인하면 들어가요')}>
                              가입 신청
                            </GovButton>
                          )}
                          {studentId && p.pending.includes(studentId) && <span className="text-xs font-bold text-amber-700">가입 승인 기다리는 중</span>}
                          {myPartyId === p.id && !leader && (
                            <GovButton small tone="red" disabled={busy} onClick={() => confirm('탈퇴할까요?') && act(() => repo.leaveParty(p.id), '탈퇴했어요')}>
                              탈퇴
                            </GovButton>
                          )}
                          {isTeacher && (
                            <>
                              <GovButton small tone="ghost" onClick={() => setEditing(p)}>
                                고치기
                              </GovButton>
                              <GovButton small tone="red" disabled={busy} onClick={() => confirm(`${p.name}을(를) 해산할까요? 남은 정당 보조금은 국고로 돌아가요.`) && act(() => repo.deleteParty(p.id), '해산했어요')}>
                                해산
                              </GovButton>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
              {a.parties.length === 0 && <GovCard><Empty>아직 정당이 없어요.</Empty></GovCard>}
              <GovCard title="무소속 의원">
                {independents.length === 0 ? (
                  <Empty>모두 정당에 들어가 있어요.</Empty>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {independents.map((id) => (
                      <span key={id} className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-600">
                        {name(id)}
                      </span>
                    ))}
                  </div>
                )}
              </GovCard>
              {editing && (
                <PartyEditor
                  party={editing}
                  candidates={students.filter((s) => a.voters.includes(s.id))}
                  onClose={() => setEditing(null)}
                  onDone={() => {
                    setEditing(null)
                    toast.show('저장했어요')
                    reload()
                  }}
                />
              )}
            </div>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function PartyFundingPanel({ account, busy, onGrant, onDistribute }: {
  account: PartyFunding
  busy: boolean
  onGrant?: () => void
  onDistribute?: () => void
}) {
  return (
    <section className="mt-4 space-y-2 rounded-xl bg-gov-light p-3 text-sm" aria-label="정당 보조금">
      <div className="flex flex-wrap justify-between gap-1">
        <h4 className="font-black text-gov-blue">정당 보조금 잔액</h4>
        <strong>{won(account.balance)}</strong>
      </div>
      <p className="text-xs text-gray-700">
        {account.paidThisMonth ? '이번 달 지급 완료' : `이번 달 지급 예정 ${won(account.amountThisMonth)}`}
      </p>
      {account.recentGrants.length > 0 && (
        <ul aria-label="최근 보조금 지급 내역" className="text-xs text-gray-700">
          {account.recentGrants.map((grant) => <li key={grant.id}>{shortDate(grant.at)} 국고에서 {won(grant.amount)} 지급</li>)}
        </ul>
      )}
      {(onGrant || onDistribute) && (
        <div className="flex flex-wrap gap-2">
          {onGrant && <GovButton small disabled={busy || account.paidThisMonth || account.amountThisMonth === 0} onClick={onGrant}>보조금 지급</GovButton>}
          {onDistribute && <GovButton small tone="green" disabled={busy || account.balance === 0} onClick={onDistribute}>당원에게 분배</GovButton>}
        </div>
      )}
    </section>
  )
}

function PartyEditor({ party, candidates, onClose, onDone }: { party: Partial<Party>; candidates: { id: string; name: string; number: number }[]; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState({ name: party.name ?? '', color: party.color ?? COLORS[0], leaderId: party.leaderId ?? '' })
  const { run, busy, error } = useAction()
  return (
    <Modal title={party.id ? '정당 고치기' : '정당 등록 (창당)'} onClose={onClose}>
      <div className="space-y-3">
        <Label text="정당 이름">
          <input className="field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Label>
        <Label text="당대표">
          <select className="field" value={d.leaderId} onChange={(e) => setD({ ...d, leaderId: e.target.value })}>
            <option value="">고르기</option>
            {candidates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.number}번 {s.name}
              </option>
            ))}
          </select>
        </Label>
        <div>
          <p className="mb-1 text-xs font-bold text-gray-500">색</p>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} aria-label={c} className={`h-8 w-8 rounded-full ${d.color === c ? 'ring-4 ring-gov-gold' : ''}`} style={{ background: c }} onClick={() => setD({ ...d, color: c })} />
            ))}
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <GovButton disabled={busy} onClick={() => run(() => repo.saveParty({ id: party.id, ...d }), onDone)}>
          저장
        </GovButton>
      </div>
    </Modal>
  )
}
