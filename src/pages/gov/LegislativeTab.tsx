import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataView } from '../../components/DataView'
import { LawCard, LawText } from '../../components/LawView'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import { POLICY_DEFS, POLICY_KEYS, formatPolicy, type Policies, type PolicyKey } from '../../data/policies'
import { BILL_KIND_LABEL, REMOVAL_LABEL, VOTE_LABEL, type AssemblyView, type BillChange, type BillStatus, type BillView, type Law, type Student, type VoteChoice } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useAutoRefresh, useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { Empty, GovButton, GovCard } from './govUi'
import { VOTE_CARD } from './govStyle'

const STATUS: Record<BillStatus, { label: string; tone: 'gray' | 'green' | 'blue' | 'gold' | 'red' }> = {
  gathering: { label: '공동발의 모으는 중', tone: 'gold' },
  tabled: { label: '안건', tone: 'blue' },
  voting: { label: '표결 중', tone: 'red' },
  passed: { label: '가결', tone: 'green' },
  failed: { label: '부결', tone: 'gray' },
  approved: { label: '공포 대기', tone: 'gold' },
  returned: { label: '반려', tone: 'red' },
  promulgated: { label: '공포·시행', tone: 'green' },
  vetoed: { label: '거부권 행사', tone: 'red' },
  executed: { label: '예산 집행', tone: 'green' },
  officeEnded: { label: '임기 종료', tone: 'green' },
  withdrawn: { label: '철회', tone: 'gray' },
}

const PASSED_LATER: BillStatus[] = ['passed', 'approved', 'promulgated', 'executed', 'officeEnded', 'returned', 'vetoed']

/** 입법부: 회기, 상정 법안·이번 달 가결 법 요약, 법안·표결·당론·공포, 회의록. 법전은 따로 (/gov/legislative/code) — D-015, D-017, D-020 */
export function LegislativeTab({ sub, onChange }: { sub?: string; onChange?: () => void }) {
  const { state, reload } = useData(async () => {
    const [assembly, students, laws, policies] = await Promise.all([repo.getAssembly(), repo.listStudents(), repo.listLaws(), repo.getPolicies()])
    return { assembly, students, laws, policies }
  })
  // 회의 중(회기가 열렸거나 표결 중)에는 법안·표결 상황만 4초마다 새로 읽어 모두의 화면을 맞춘다.
  // 회기가 없을 때는 15초마다 확인해서, 선생님이 회기를 열면 새로고침 없이 발의 버튼이 나타난다
  const live = useData(() => repo.getAssembly())
  const liveNow =
    live.state.status === 'ok' && (!!live.state.data.current || live.state.data.bills.some((b) => b.status === 'voting'))
  useAutoRefresh(live.refresh, liveNow ? 4_000 : 15_000)
  const view: typeof state =
    state.status === 'ok' && live.state.status === 'ok' ? { status: 'ok', data: { ...state.data, assembly: live.state.data } } : state
  const [proposing, setProposing] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const toast = useToast()
  const refresh = (msg?: string) => {
    if (msg) toast.show(msg)
    reload()
    live.refresh()
    onChange?.()
  }

  if (sub === 'code') {
    return (
      <DataView state={view} onRetry={reload}>
        {(d) => <LawCode laws={d.laws} policies={d.policies} />}
      </DataView>
    )
  }

  return (
    <>
      <DataView state={view} onRetry={reload}>
        {(d) => {
          const opened = d.assembly.bills.find((b) => b.id === openId)
          const editing = d.assembly.bills.find((b) => b.id === editingId)
          return (
            <div className="space-y-6">
              <SessionBar a={d.assembly} lawCount={d.laws.length} onDone={refresh} onPropose={() => setProposing(true)} />
              <BillBoard d={d} onDone={refresh} onEdit={setEditingId} onOpen={setOpenId} />
              <MinutesBox key={d.assembly.current?.id ?? 'none'} a={d.assembly} onDone={refresh} />
              {opened && (
                <Modal title={`제${opened.no}호 법안`} onClose={() => setOpenId(null)} wide>
                  <BillCard b={opened} d={d} onDone={refresh} />
                </Modal>
              )}
              {(proposing || editing) && (
                <ProposeModal
                  d={d}
                  editing={editing}
                  onClose={() => {
                    setProposing(false)
                    setEditingId(null)
                  }}
                  onDone={() => {
                    setProposing(false)
                    setEditingId(null)
                    refresh(editing ? '법안을 고쳤어요' : '법안을 올렸어요')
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

type Data = { assembly: AssemblyView; students: Student[]; laws: Law[]; policies: Policies }

function SessionBar({ a, lawCount, onDone, onPropose }: { a: AssemblyView; lawCount: number; onDone: (m?: string) => void; onPropose: () => void }) {
  const { can, studentId } = usePermissions()
  const { run, busy, error } = useAction()
  // 대통령과 투표권 없는 학생을 뺀 모두가 의원이다 (D-017). 따로 주는 권한이 아니다
  const isMember = !!studentId && a.voters.includes(studentId)
  const canPropose = isMember && !!a.current
  const notice = a.current
    ? studentId && !isMember
      ? '대통령이나 투표권이 없는 학생은 법안을 발의하거나 투표하지 않아요.'
      : null
    : can('session.run')
      ? '회기를 열어야 학생들이 법안을 발의할 수 있어요. 「새 정기회」를 눌러 시작하세요.'
      : '아직 회기가 열리지 않아 법안을 발의할 수 없어요. 선생님이 회기를 열면 발의 버튼이 켜져요.'
  const open = (kind: 'regular' | 'special') => {
    const month = new Date().getMonth() + 1
    const specials = a.sessions.filter((s) => s.kind === 'special').length
    const title = prompt(kind === 'regular' ? '새 정기회 이름' : '임시회 이름', kind === 'regular' ? `${month}월 정기회` : `제${specials + 1}차 임시회`)
    if (title) run(() => repo.openSession(kind, title), () => onDone(`${title}를 열었어요`))
  }
  return (
    <div className="rounded-xl bg-gov-blue p-5 text-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-gov-gold">현재 회기</p>
          <p className="text-2xl font-black">{a.current?.title ?? '열린 회기 없음'}</p>
          <p className="mt-1 text-xs text-white/70">
            {isMember && <span className="mr-1.5 rounded bg-gov-gold px-1.5 py-0.5 font-black text-gov-blue">나는 의원</span>}
            재적 {a.voters.length}명 (대통령은 회의 진행자라 투표하지 않아요) · 계류 법안은 다음 회기로 넘어가요
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/gov/legislative/code" className="btn border border-gov-gold/70 bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20">
            📖 법전 <span className="text-xs font-bold text-gov-gold">{lawCount}개 법</span>
          </Link>
          {!studentId && <span className="self-center text-xs text-white/70">✍️ 법안 발의 버튼은 의원(학생) 로그인에서 보여요</span>}
          {isMember && (
            <GovButton tone="gold" disabled={!canPropose} onClick={onPropose}>
              ✍️ 법안 발의
            </GovButton>
          )}
          {can('session.run') && (
            <>
              <GovButton tone={a.current ? 'ghost' : 'gold'} disabled={busy} onClick={() => open('regular')}>
                새 정기회
              </GovButton>
              <GovButton tone="ghost" disabled={busy} onClick={() => open('special')}>
                임시회 소집
              </GovButton>
            </>
          )}
        </div>
      </div>
      {notice && <p className="mt-3 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold">💡 {notice}</p>}
      {a.myParty && (
        <p className="mt-3 inline-block rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold">
          <span style={{ color: a.myParty.party.color }}>●</span> {a.myParty.party.name}
          {a.myParty.isLeader ? ` 당대표 · 이번 회기 당론 ${a.myParty.lineUsedThisSession ? '사용함' : '1회 남음'}` : ' 당원'}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** 3단: 가결된 법(왼쪽) · 표결 중과 안건(가운데) · 부결(오른쪽). 옆 칸은 안에서만 스크롤 */
function BillBoard({ d, onDone, onEdit, onOpen }: { d: Data; onDone: (m?: string) => void; onEdit: (id: string) => void; onOpen: (id: string) => void }) {
  const bills = d.assembly.bills
  const byNo = (x: BillView, y: BillView) => x.no - y.no
  const latest = (x: BillView, y: BillView) => ((y.result?.closedAt ?? y.createdAt) > (x.result?.closedAt ?? x.createdAt) ? 1 : -1)
  const voting = bills.filter((b) => b.status === 'voting').sort(byNo)
  // 가운데: 상정된 안건 먼저(먼저 올라온 것이 위), 그 아래 공동발의 모으는 법안
  const waiting = [...bills.filter((b) => b.status === 'tabled').sort(byNo), ...bills.filter((b) => b.status === 'gathering').sort(byNo)]
  const passed = bills.filter((b) => PASSED_LATER.includes(b.status)).sort(latest)
  const failed = bills.filter((b) => b.status === 'failed' || b.status === 'withdrawn').sort(latest)
  const card = (b: BillView) => <BillCard key={b.id} b={b} d={d} onDone={onDone} onEdit={() => onEdit(b.id)} />

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-2 lg:grid-cols-[16rem_minmax(0,1fr)_16rem]">
      <div className="space-y-4 md:col-span-2 lg:order-2 lg:col-span-1">
        {voting.length > 0 && (
          <section aria-label="표결 중" className="space-y-3">
            <h2 className="text-center text-lg font-black text-gov-blue">🗳️ 표결 중</h2>
            {voting.map(card)}
          </section>
        )}
        <section aria-label="안건" className="space-y-3">
          <h2 className="text-center text-lg font-black text-gov-blue">📋 안건 · 토론 중 {waiting.length}건</h2>
          {waiting.length === 0 ? (
            <GovCard>
              <Empty>토론을 기다리는 법안이 없어요.</Empty>
            </GovCard>
          ) : (
            waiting.map(card)
          )}
        </section>
      </div>
      <SideList title="✅ 가결된 법" tone="green" list={passed} empty="아직 가결된 법이 없어요." onOpen={onOpen} className="lg:order-1" />
      <SideList title="❌ 부결된 법" tone="gray" list={failed} empty="부결된 법이 없어요." onOpen={onOpen} className="lg:order-3" />
    </div>
  )
}

function SideList({ title, tone, list, empty, onOpen, className }: { title: string; tone: 'green' | 'gray'; list: BillView[]; empty: string; onOpen: (id: string) => void; className: string }) {
  return (
    <aside aria-label={title} className={`flex flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm lg:sticky lg:top-44 ${className}`}>
      <div className={`flex items-center justify-between gap-2 border-b-4 px-4 py-3 ${tone === 'green' ? 'border-emerald-500' : 'border-gray-300'}`}>
        <h2 className="font-black text-gov-blue">{title}</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${tone === 'green' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>{list.length}건</span>
      </div>
      {list.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="max-h-72 space-y-1.5 overflow-y-auto p-2 lg:max-h-[calc(100dvh-16rem)]">
          {list.map((b) => (
            <li key={b.id}>
              <button className="w-full rounded-lg border border-gray-100 px-3 py-2.5 text-left transition hover:border-gov-gold/60 hover:bg-gov-light" onClick={() => onOpen(b.id)}>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-black text-gray-400">제{b.no}호</span>
                  <Pill tone={STATUS[b.status].tone}>{STATUS[b.status].label}</Pill>
                </span>
                <span className="mt-1 block text-sm font-black leading-snug text-gov-blue">{b.title}</span>
                {b.result && (
                  <span className="mt-0.5 block text-[11px] font-bold text-gray-400">
                    {shortDate(b.result.closedAt)} · 찬 {b.result.yes} · 반 {b.result.no} · 기 {b.result.abstain}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}

function BillCard({ b, d, onDone, onEdit }: { b: BillView; d: Data; onDone: (m?: string) => void; onEdit?: () => void }) {
  const { can, isTeacher, studentId } = usePermissions()
  const { run, busy, error } = useAction()
  const a = d.assembly
  const name = (id: string) => d.students.find((s) => s.id === id)?.name ?? '학생'
  const act = (fn: () => Promise<unknown>, msg: string) => run(fn, () => onDone(msg))
  const myCosign = b.cosigners.find((c) => c.studentId === studentId)
  const target = b.change.kind === 'removeOfficial' ? b.change.target : undefined
  const voters = b.removalVote?.voters ?? a.voters
  const isVoter = !!studentId && voters.includes(studentId)
  const canManageVote = can('session.run') && (!target || studentId !== target.studentId)
  const leader = a.myParty?.isLeader
  const st = STATUS[b.status]

  return (
    <article
      className={`rounded-xl border bg-white p-5 shadow-sm ${b.status === 'voting' ? 'border-gov-gold ring-2 ring-gov-gold/40' : 'border-gray-100'}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-black text-gray-400">제{b.no}호</span>
        <Pill tone="blue">{target ? REMOVAL_LABEL[target.kind] : BILL_KIND_LABEL[b.change.kind]}</Pill>
        <Pill tone={st.tone}>{st.label}</Pill>
        {b.constitutional && <Pill tone="gold">헌법 개정 · 재적 전원 찬성</Pill>}
      </div>
      <h3 className="mt-2 text-xl font-black text-gov-blue">{b.title}</h3>
      <p className="mt-1 text-xs text-gray-500">
        발의 {name(b.proposerId)}
        {b.cosigners.length > 0 && (
          <>
            {' · 공동발의 '}
            {b.cosigners.map((c) => (
              <span key={c.studentId} className={`mr-1 ${c.status === 'agreed' ? 'font-bold text-emerald-700' : c.status === 'declined' ? 'text-red-400 line-through' : 'text-gray-400'}`}>
                {name(c.studentId)}
                {c.status === 'requested' && '(대기)'}
              </span>
            ))}
          </>
        )}
        {' · '}
        {shortDate(b.createdAt)}
        {b.editedAt && <span className="ml-1 font-bold text-amber-700">· {shortDate(b.editedAt)} 수정됨</span>}
      </p>

      {target ? (
        <p className="mt-3 text-sm text-gray-700">대상 {name(target.studentId)} · {target.positionName}</p>
      ) : <ChangeView change={b.change} laws={d.laws} policies={d.policies} />}
      {b.reason && (
        <p className="mt-3 rounded-lg bg-gov-light px-3 py-2 text-sm text-gray-700">
          <b className="text-gov-blue">제안 이유</b> {b.reason}
        </p>
      )}

      {/* 표결 중 */}
      {b.status === 'voting' && (
        <div className="mt-4 space-y-3 rounded-xl bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-bold text-gray-700">
              {b.votedCount} / {voters.length}명 투표 · 결과는 마감 후 공개
            </span>
            <span className="flex flex-wrap gap-1">
              {b.partyLines.map((l) => (
                <Pill key={l.partyId} tone="gold">
                  {l.partyName} 당론 채택{l.choice ? `: ${VOTE_LABEL[l.choice]}` : ''}
                </Pill>
              ))}
            </span>
          </div>
          {isVoter && (
            <div className="flex flex-wrap items-center gap-2">
              {(['yes', 'no', 'abstain'] as VoteChoice[]).map((c) => {
                const forced = b.myLine && b.myLine !== c
                return (
                  <button
                    key={c}
                    disabled={busy || !!forced}
                    onClick={() => act(() => repo.castVote(b.id, c), `${VOTE_LABEL[c]}에 투표했어요`)}
                    className={`btn min-w-20 px-5 py-3 text-base ${b.myVote === c ? VOTE_CARD[c] + ' ring-4 ring-gov-gold' : 'bg-white text-gray-700 ring-1 ring-gray-200'}`}
                  >
                    {VOTE_LABEL[c]}
                  </button>
                )
              })}
              {b.myVote && <span className="text-xs text-gray-500">내 표: {VOTE_LABEL[b.myVote]} (마감 전까지 바꿀 수 있어요)</span>}
              {b.myLine && <span className="text-xs font-bold text-amber-700">우리 당 당론: {VOTE_LABEL[b.myLine]}</span>}
            </div>
          )}
          {!target && leader && !a.myParty?.lineUsedThisSession && (
            <div className="flex flex-wrap items-center gap-2 border-t border-amber-200 pt-3">
              <span className="text-xs font-bold text-amber-800">당대표: 당론 채택 (이번 회기 1번)</span>
              {(['yes', 'no', 'abstain'] as VoteChoice[]).map((c) => (
                <GovButton
                  key={c}
                  small
                  tone="ghost"
                  disabled={busy}
                  onClick={() =>
                    confirm(`당론을 '${VOTE_LABEL[c]}'로 채택할까요? 당원 모두 같은 표를 던져야 하고, 이번 회기에는 다시 못 써요.`) &&
                    act(() => repo.adoptPartyLine(b.id, c), '당론을 채택했어요')
                  }
                >
                  {VOTE_LABEL[c]}
                </GovButton>
              ))}
            </div>
          )}
          {canManageVote && (
            <GovButton tone="blue" disabled={busy} onClick={() => confirm('표결을 마감하고 결과를 공표할까요?') && act(() => repo.closeVote(b.id), '표결을 마감했어요')}>
              🔔 표결 마감 · 결과 공표
            </GovButton>
          )}
        </div>
      )}

      {/* 결과 */}
      {b.result && <ResultView b={b} d={d} />}

      {b.returnReason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-up">⚖️ 교사 반려: {b.returnReason}</p>}
      {b.vetoReason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-up">🛑 대통령 거부권: {b.vetoReason}</p>}
      {b.status === 'approved' && b.dueAt && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
          교사 허가 완료 · 대통령 공포 기한 {shortDate(b.dueAt)} (지나면 자동 공포)
        </p>
      )}
      {b.status === 'promulgated' && (
        <p className="mt-3 text-sm font-bold text-emerald-700">
          ✅ {b.promulgatedAt && shortDate(b.promulgatedAt)} 공포 · {b.promulgatedBy} · 법전에 반영됐어요
        </p>
      )}
      {b.status === 'officeEnded' && b.executedAt && (
        <p className="mt-3 text-sm font-bold text-emerald-700">{shortDate(b.executedAt)} 교사 확인으로 해당 직책의 임기가 끝났어요.</p>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="mt-3 flex flex-wrap gap-2">
        {b.status === 'gathering' && myCosign?.status === 'requested' && (
          <>
            <GovButton tone="green" disabled={busy} onClick={() => act(() => repo.respondCosign(b.id, true), '공동발의에 동의했어요')}>
              공동발의 동의
            </GovButton>
            <GovButton tone="red" disabled={busy} onClick={() => act(() => repo.respondCosign(b.id, false), '거절했어요')}>
              거절
            </GovButton>
          </>
        )}
        {b.status === 'tabled' && canManageVote && (
          <GovButton tone="gold" disabled={busy} onClick={() => act(() => repo.startVote(b.id), '표결을 시작했어요')}>
            🗳️ 표결 시작
          </GovButton>
        )}
        {(b.status === 'gathering' || b.status === 'tabled') && (b.proposerId === studentId || isTeacher) && (
          <span className="ml-auto flex gap-2">
            {onEdit && b.change.kind !== 'removeOfficial' && (
              <GovButton tone="ghost" small disabled={busy} onClick={onEdit}>
                ✏️ 수정
              </GovButton>
            )}
            <GovButton tone="red" small disabled={busy} onClick={() => confirm(`'${b.title}' 법안을 삭제할까요? 되돌릴 수 없어요.`) && act(() => repo.deleteBill(b.id), '삭제했어요')}>
              🗑️ 삭제
            </GovButton>
          </span>
        )}
        {b.status === 'passed' && isTeacher && b.change.kind !== 'budget' && (
          <>
            <GovButton tone="green" disabled={busy} onClick={() => {
              if (target && !confirm(`${target.positionName} 임기를 종료할까요?`)) return
              void act(() => repo.reviewBill(b.id, true), target ? '공식 임기를 종료했어요' : '허가했어요. 대통령이 공포하면 시행돼요')
            }}>
              {target ? '확인 · 임기 종료' : '⚖️ 허가'}
            </GovButton>
            <GovButton
              tone="red"
              disabled={busy}
              onClick={() => {
                const r = prompt(target ? '반려 사유' : '반려 사유 (헌법 어느 부분에 어긋나는지)')
                if (r) act(() => repo.reviewBill(b.id, false, r), '반려했어요')
              }}
            >
              반려
            </GovButton>
          </>
        )}
        {b.status === 'passed' && isTeacher && b.change.kind === 'budget' && (
          <GovButton
            tone="gold"
            disabled={busy}
            onClick={() =>
              confirm(`실물 구매를 마쳤나요? 국고에서 ${won(b.change.kind === 'budget' ? b.change.total : 0)}을 집행해요.`) &&
              act(() => repo.executeBudget(crypto.randomUUID(), b.id), '예산을 집행했어요')
            }
          >
            🛒 구매 완료 · 국고 집행
          </GovButton>
        )}
        {b.status === 'approved' && can('law.promulgate') && (
          <GovButton tone="gold" disabled={busy} onClick={() => confirm('공포하면 오늘부터 바로 시행돼요. 공포할까요?') && act(() => repo.promulgateBill(b.id), '공포했어요. 법전에 반영됐어요')}>
            📣 공포
          </GovButton>
        )}
        {b.status === 'approved' && can('law.promulgate') && !isTeacher && <VetoButton billId={b.id} onDone={onDone} />}
      </div>
    </article>
  )
}

function VetoButton({ billId, onDone }: { billId: string; onDone: (m?: string) => void }) {
  const { state } = useData(() => repo.getSettings())
  const { run, busy } = useAction()
  if (state.status !== 'ok' || !state.data.unlocks.veto) return null
  return (
    <GovButton
      tone="red"
      disabled={busy}
      onClick={() => {
        const r = prompt('거부 사유')
        if (r) run(() => repo.vetoBill(billId, r), () => onDone('거부권을 행사했어요'))
      }}
    >
      거부권
    </GovButton>
  )
}

function ResultView({ b, d }: { b: BillView; d: Data }) {
  const r = b.result!
  const name = (id: string) => d.students.find((s) => s.id === id)?.name ?? '학생'
  const pct = (n: number) => (r.eligible ? (n / r.eligible) * 100 : 0)
  const requirement = r.requiredRemovalVotes !== undefined ? `${r.requiredRemovalVotes}명 이상 찬성 필요` + (b.removalVote ? `, 재적의 ${b.removalVote.denominator}분의 ${b.removalVote.numerator}` : '') :
    b.constitutional ? '재적 전원 찬성 필요' : `출석의 ${r.passRate}% 이상 찬성`
  return (
    <div className="mt-4 rounded-xl bg-gov-light p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`text-lg font-black ${r.passed ? 'text-emerald-700' : 'text-gray-500'}`}>{r.passed ? '가결' : '부결'}</p>
        <p className="text-sm font-bold text-gray-600">
          찬성 {r.yes} · 반대 {r.no} · 기권 {r.abstain} / 재적 {r.eligible}
          <span className="ml-1 text-xs text-gray-400">({requirement})</span>
        </p>
      </div>
      <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-white">
        <div className="bg-emerald-500" style={{ width: `${pct(r.yes)}%` }} />
        <div className="bg-red-500" style={{ width: `${pct(r.no)}%` }} />
        <div className="bg-gray-400" style={{ width: `${pct(r.abstain)}%` }} />
      </div>
      {b.votes && <div className="mt-3 flex flex-wrap gap-1.5">
        {d.assembly.voters.map((id) => {
          const v = b.votes?.[id]
          return (
            <span key={id} className={`rounded-lg px-2.5 py-1 text-xs font-bold ${VOTE_CARD[v ?? 'none']}`} title={v ? VOTE_LABEL[v] : '투표 안 함'}>
              {name(id)}
            </span>
          )
        })}
      </div>}
      {b.partyLines.length > 0 && (
        <p className="mt-2 text-xs text-gray-500">
          당론: {b.partyLines.map((l) => `${l.partyName} ${l.choice ? VOTE_LABEL[l.choice] : ''}`).join(' · ')}
        </p>
      )}
    </div>
  )
}

/** 법안 내용: 개정은 신구 조문 대비 — D-015 */
function ChangeView({ change: c, laws, policies }: { change: BillChange; laws: Law[]; policies: Policies }) {
  const lawTitle = (id?: string) => laws.find((l) => l.id === id)?.title
  const box = 'mt-3 rounded-lg border border-gray-100 p-3 text-sm leading-6'
  switch (c.kind) {
    case 'policy':
      return (
        <div className={`${box} bg-amber-50/50`}>
          <span className="font-bold">{POLICY_DEFS[c.key].label}</span>{' '}
          <span className="text-gray-400 line-through">{formatPolicy(c.key, c.from)}</span> →{' '}
          <mark className="rounded bg-gov-gold/30 px-1.5 font-black text-gov-blue">{formatPolicy(c.key, c.to)}</mark>
        </div>
      )
    case 'enact':
      return (
        <div className={box}>
          <p className="text-xs font-bold text-gray-500">{c.lawId ? `${lawTitle(c.lawId) ?? ''}에 새 조항` : `새 법률 「${c.newLawTitle}」`}</p>
          <p className="mt-1 font-bold text-gov-blue">{c.articleTitle}</p>
          <p>
            <LawText text={c.text} policies={policies} />
          </p>
        </div>
      )
    case 'amend':
      return (
        <div className="mt-3 grid gap-2 text-sm leading-6 sm:grid-cols-2">
          <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
            <p className="text-xs font-bold text-gray-400">현행 · {lawTitle(c.lawId)}</p>
            <p className="font-bold">{c.before.title}</p>
            <p className="text-gray-600">
              <LawText text={c.before.text} policies={policies} />
            </p>
          </div>
          <div className="rounded-lg border border-gov-gold/50 bg-amber-50/40 p-3">
            <p className="text-xs font-bold text-amber-700">개정안</p>
            <p className="font-bold text-gov-blue">{c.articleTitle}</p>
            <p>
              <LawText text={c.text} policies={policies} />
            </p>
          </div>
        </div>
      )
    case 'repeal':
      return (
        <div className={`${box} bg-red-50/40`}>
          <p className="text-xs font-bold text-up">{lawTitle(c.lawId)} 조항 삭제</p>
          <p className="font-bold text-gray-500 line-through">{c.before.title}</p>
          <p className="text-gray-500 line-through">{c.before.text}</p>
        </div>
      )
    case 'budget':
      return (
        <div className={box}>
          <ul className="space-y-1">
            {c.items.map((it, i) => (
              <li key={i} className="flex justify-between">
                <span>{it.name}</span>
                <span className="font-bold">{won(it.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-gray-100 pt-2 font-black text-gov-blue">
            <span>합계 (국고에서)</span>
            <span>{won(c.total)}</span>
          </p>
        </div>
      )
  }
}

type Kind = BillChange['kind']

function ProposeModal({ d, editing, onClose, onDone }: { d: Data; editing?: BillView; onClose: () => void; onDone: () => void }) {
  const { can, studentId } = usePermissions()
  const a = d.assembly
  const old = editing?.change
  const oldArticle = old?.kind === 'enact' || old?.kind === 'amend' ? old : undefined
  const [kind, setKind] = useState<Kind>(old?.kind ?? 'policy')
  const [title, setTitle] = useState(editing?.title ?? '')
  const [reason, setReason] = useState(editing?.reason ?? '')
  const [removalAssignmentId, setRemovalAssignmentId] = useState('')
  const [lawId, setLawId] = useState(
    old?.kind === 'enact' ? (old.lawId ?? '__new') : old?.kind === 'amend' || old?.kind === 'repeal' ? old.lawId : (d.laws.find((l) => l.kind === 'law')?.id ?? ''),
  )
  const [articleId, setArticleId] = useState(old?.kind === 'amend' || old?.kind === 'repeal' ? old.articleId : '')
  const [newLawTitle, setNewLawTitle] = useState(old?.kind === 'enact' ? (old.newLawTitle ?? '') : '')
  const [articleTitle, setArticleTitle] = useState(oldArticle?.articleTitle ?? '')
  const [text, setText] = useState(oldArticle?.text ?? '')
  const [policyKey, setPolicyKey] = useState<PolicyKey>(old?.kind === 'policy' ? old.key : 'interest.free')
  const [policyTo, setPolicyTo] = useState(String(old?.kind === 'policy' ? old.to : d.policies['interest.free']))
  const [items, setItems] = useState(old?.kind === 'budget' ? old.items.map((it) => ({ name: it.name, amount: String(it.amount) })) : [{ name: '', amount: '' }])
  const [cosigners, setCosigners] = useState<string[]>([])
  const { run, busy, error } = useAction()

  const removalTargets = a.removalTargets.filter((target) => target.studentId !== studentId)
  const removalTarget = kind === 'removeOfficial' ? removalTargets.find((target) => target.assignmentId === removalAssignmentId) : undefined
  const party = a.myParty?.party.leaderId === removalTarget?.studentId ? undefined : a.myParty
  const need = party ? (party.isLeader ? 1 : d.policies['bill.partyMembers']) : d.policies['bill.independents']
  const law = d.laws.find((l) => l.id === lawId)
  const article = law?.articles.find((x) => x.id === articleId)
  const kinds: Kind[] = ['policy', 'enact', 'amend', 'repeal']
  if (can('treasury.manage')) kinds.push('budget')
  if (removalTargets.length > 0) kinds.push('removeOfficial')
  // 수정할 때는 법안 종류를 바꾸지 않는다
  const tabs = editing ? [editing.change.kind] : kinds
  const availablePolicies = POLICY_KEYS.filter((key) => {
    if (key.startsWith('vote.removal')) return a.removalTargets.length > 0
    if (key.startsWith('tax.') && key !== 'tax.income') {
      return d.laws.some((law) => law.articles.some((article) => article.text.includes(`{${key}}`)))
    }
    return true
  })
  const others = d.students.filter((s) => s.id !== studentId && s.id !== removalTarget?.studentId && a.voters.includes(s.id))

  const pickArticle = (id: string) => {
    setArticleId(id)
    const art = law?.articles.find((x) => x.id === id)
    if (art) {
      setArticleTitle(art.title)
      setText(art.text)
    }
  }

  const build = (): BillChange => {
    switch (kind) {
      case 'policy':
        return { kind, key: policyKey, from: d.policies[policyKey], to: Number(policyTo) }
      case 'enact':
        return lawId === '__new' ? { kind, newLawTitle, articleTitle, text } : { kind, lawId, articleTitle, text }
      case 'amend':
        return { kind, lawId, articleId, articleTitle, text, before: { title: '', text: '' } }
      case 'repeal':
        return { kind, lawId, articleId, before: { title: '', text: '' } }
      case 'removeOfficial':
        if (!removalTarget) throw new Error('대상 직책을 골라 주세요.')
        return { kind, target: removalTarget }
      case 'budget': {
        const list = items.map((it) => ({ name: it.name, amount: Number(it.amount) || 0 }))
        return { kind, items: list, total: list.reduce((s, it) => s + it.amount, 0) }
      }
    }
  }

  return (
    <Modal title={editing ? `제${editing.no}호 법안 수정` : '법안 발의'} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1 rounded-xl bg-gov-light p-1 text-sm font-bold">
          {tabs.map((k) => (
            <button key={k} className={`flex-1 rounded-lg px-3 py-2 ${kind === k ? 'bg-white text-gov-blue shadow-sm' : 'text-gray-500'}`} onClick={() => setKind(k)}>
              {BILL_KIND_LABEL[k]}
            </button>
          ))}
        </div>

        {kind === 'removeOfficial' ? (
          <Label text="탄핵·불신임 대상">
            <select className="field" value={removalAssignmentId} onChange={(e) => setRemovalAssignmentId(e.target.value)}>
              <option value="">대상 직책 고르기</option>
              {removalTargets.map((target) => (
                <option key={target.assignmentId} value={target.assignmentId}>
                  {REMOVAL_LABEL[target.kind]} · {target.positionName} · {d.students.find((s) => s.id === target.studentId)?.name}
                </option>
              ))}
            </select>
          </Label>
        ) : (
          <Label text="법안 이름">
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 자유입출금 이자 올리기" />
          </Label>
        )}

        {kind === 'policy' && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Label text="바꿀 정책 값" hint={`지금 ${formatPolicy(policyKey, d.policies[policyKey])}`}>
              <select
                className="field"
                value={policyKey}
                onChange={(e) => {
                  const k = e.target.value as PolicyKey
                  setPolicyKey(k)
                  setPolicyTo(String(d.policies[k]))
                }}
              >
                {availablePolicies.map((k) => (
                  <option key={k} value={k}>
                    {POLICY_DEFS[k].label}
                  </option>
                ))}
              </select>
            </Label>
            <Label text={`새 값 (${POLICY_DEFS[policyKey].unit}, ${POLICY_DEFS[policyKey].min}~${POLICY_DEFS[policyKey].max})`}>
              <input className="field" inputMode="numeric" value={policyTo} onChange={(e) => setPolicyTo(e.target.value.replace(/[^\d]/g, ''))} />
            </Label>
          </div>
        )}

        {(kind === 'enact' || kind === 'amend' || kind === 'repeal') && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Label text="법률">
              <select
                className="field"
                value={lawId}
                onChange={(e) => {
                  setLawId(e.target.value)
                  setArticleId('')
                  setArticleTitle('')
                  setText('')
                }}
              >
                {d.laws.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                    {l.kind === 'constitution' ? ' (만장일치)' : ''}
                  </option>
                ))}
                {kind === 'enact' && <option value="__new">+ 새 법률 만들기</option>}
              </select>
            </Label>
            {kind === 'enact' && lawId === '__new' && (
              <Label text="새 법률 이름">
                <input className="field" value={newLawTitle} onChange={(e) => setNewLawTitle(e.target.value)} />
              </Label>
            )}
            {kind !== 'enact' && (
              <Label text="조항">
                <select className="field" value={articleId} onChange={(e) => pickArticle(e.target.value)}>
                  <option value="">조항 고르기</option>
                  {law?.articles.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
                </select>
              </Label>
            )}
          </div>
        )}
        {kind === 'repeal' && article && <p className="rounded-lg bg-red-50 p-3 text-sm text-gray-600 line-through">{article.text}</p>}
        {(kind === 'enact' || (kind === 'amend' && articleId)) && (
          <>
            <Label text="조항 제목">
              <input
                className="field"
                value={articleTitle}
                onChange={(e) => setArticleTitle(e.target.value)}
                placeholder={kind === 'enact' ? `예: 제${(law?.articles.length ?? 0) + 1}조 (지각)` : ''}
              />
            </Label>
            <Label text="조항 내용" hint="숫자를 법으로 정한 값과 연결하려면 {정책키}를 그대로 두세요. 예: {fine.rule}">
              <textarea className="field h-24" value={text} onChange={(e) => setText(e.target.value)} />
            </Label>
          </>
        )}

        {kind === 'budget' && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-gray-500">무엇을 살지 적어 주세요. 국회가 의결하면 선생님이 실제로 사고 국고에서 집행해요. (국고 10 : 실물 1)</p>
            {items.map((it, i) => (
              <div key={i} className="flex gap-2">
                <input className="field" placeholder="항목 (예: 학급 간식)" value={it.name} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input
                  className="field w-36"
                  inputMode="numeric"
                  placeholder="금액(원)"
                  value={it.amount}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d]/g, '') } : x)))}
                />
              </div>
            ))}
            <button className="text-xs font-bold text-gov-blue underline" onClick={() => setItems([...items, { name: '', amount: '' }])}>
              + 항목 추가
            </button>
          </div>
        )}

        <Label text="제안 이유" hint={kind === 'removeOfficial' ? '상세 사유는 대상 학생과 선생님에게만 공개돼요.' : undefined}>
          <textarea className="field h-20" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Label>

        {!editing && kind !== 'budget' && !party?.isLeader && (
          <div>
            <p className="mb-1 text-xs font-bold text-gray-500">
              공동발의 요청 — {party ? `${party.party.name} 당원: 당대표 동의 포함 본인과 ${need}명` : `무소속: 본인 포함 ${need}명`} (요청받은 사람이 동의해야 안건이 돼요)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {others.map((s) => {
                const on = cosigners.includes(s.id)
                const isLeader = party && s.id === party.party.leaderId
                return (
                  <button
                    key={s.id}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${on ? 'bg-gov-blue text-white' : 'bg-gov-light text-gray-600'}`}
                    onClick={() => setCosigners(on ? cosigners.filter((x) => x !== s.id) : [...cosigners, s.id])}
                  >
                    {s.name}
                    {isLeader && ' ★당대표'}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {!editing && party?.isLeader && kind !== 'budget' && <p className="text-xs font-bold text-emerald-700">당대표는 혼자 발의할 수 있어요. 바로 안건이 돼요.</p>}

        <ErrorText>{error}</ErrorText>
        <GovButton
          tone="blue"
          disabled={busy || (kind === 'removeOfficial' && !removalTarget)}
          onClick={() =>
            run(
              async () => {
                if (editing) await repo.updateBill(editing.id, { title, reason, change: build() })
                else await repo.proposeBill({ title, reason, change: build(), cosignerIds: cosigners.filter((id) => id !== removalTarget?.studentId) })
              },
              onDone,
            )
          }
        >
          {busy ? '저장하는 중…' : editing ? '수정 저장' : '발의하기'}
        </GovButton>
      </div>
    </Modal>
  )
}

function MinutesBox({ a, onDone }: { a: AssemblyView; onDone: (m?: string) => void }) {
  const { can } = usePermissions()
  const [pick, setPick] = useState(a.current?.id ?? a.sessions.at(-1)?.id ?? '')
  const sess = a.sessions.find((s) => s.id === pick)
  const [text, setText] = useState(sess?.minutes ?? '')
  const { run, busy, error } = useAction()
  if (!sess) return null
  const editable = can('minutes.write')
  return (
    <GovCard
      title="📝 회의록"
      right={
        <select
          className="field w-auto py-1.5 text-sm"
          value={pick}
          onChange={(e) => {
            setPick(e.target.value)
            setText(a.sessions.find((s) => s.id === e.target.value)?.minutes ?? '')
          }}
        >
          {[...a.sessions].reverse().map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      }
    >
      {editable ? (
        <div className="space-y-2">
          <textarea className="field h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder="회의에서 나온 이야기와 결정을 적어 주세요." />
          <ErrorText>{error}</ErrorText>
          <GovButton disabled={busy} onClick={() => run(() => repo.saveMinutes(sess.id, text), () => onDone('회의록을 저장했어요'))}>
            저장
          </GovButton>
        </div>
      ) : sess.minutes ? (
        <p className="whitespace-pre-wrap text-sm leading-6 text-gray-700">{sess.minutes}</p>
      ) : (
        <Empty>아직 회의록이 없어요. 회의록 기록자가 써요.</Empty>
      )}
      {sess.minutesBy && (
        <p className="mt-2 text-xs text-gray-400">
          {sess.minutesBy} · {sess.minutesAt && shortDate(sess.minutesAt)}
        </p>
      )}
    </GovCard>
  )
}

/** 법전: 헌법 + 일반 법률. 입법부의 '법전' 버튼으로 들어온다. 왼쪽에서 법을 고르면 오른쪽에 조문이 열린다. 조항 속 정책 값이 곧 시스템 설정 (D-016) */
function LawCode({ laws, policies }: { laws: Law[]; policies: Policies }) {
  const sorted = [...laws].sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'constitution' ? -1 : 1))
  const [pick, setPick] = useState(sorted[0]?.id ?? '')
  const law = sorted.find((l) => l.id === pick) ?? sorted[0]
  const articleCount = laws.reduce((n, l) => n + l.articles.length, 0)

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gov-blue px-5 py-4 text-white shadow-sm">
        <div className="flex items-center gap-3">
          <Link to="/gov/legislative" className="btn bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/20">
            ← 입법부
          </Link>
          <div>
            <p className="text-xs font-bold text-gov-gold">법률 현황</p>
            <h2 className="text-2xl font-black">📖 학민국 법전</h2>
          </div>
        </div>
        <p className="text-sm text-white/80">
          법 {laws.length}개 · 조항 {articleCount}개
        </p>
      </div>
      <p className="text-xs text-gray-500">
        <mark className="rounded bg-gov-gold/20 px-1 font-bold text-gov-blue">금색 숫자</mark>는 법으로 정한 값이에요. 법을 바꾸면 학민 전체가 바로 바뀌어요.
      </p>

      {!law ? (
        <GovCard>
          <Empty>아직 법전에 들어 있는 법이 없어요.</Empty>
        </GovCard>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-[14.5rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
          <nav aria-label="법 목록" className="min-w-0 md:sticky md:top-40">
            <ul className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:max-h-[calc(100dvh-12rem)] md:flex-col md:overflow-y-auto md:p-0.5">
              {sorted.map((l) => {
                const active = l.id === law.id
                const isConst = l.kind === 'constitution'
                return (
                  <li key={l.id} className="shrink-0 md:shrink">
                    <button
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setPick(l.id)}
                      className={`relative flex w-full items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-left transition md:py-3 ${
                        active ? 'border-gov-blue bg-gov-blue text-white shadow-md' : 'border-gray-100 bg-white text-gray-700 shadow-sm hover:border-gov-gold/60'
                      }`}
                    >
                      {active && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-gov-gold" />}
                      <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lg ${active ? 'bg-white/15' : isConst ? 'bg-amber-50' : 'bg-gov-light'}`}>
                        {isConst ? '📜' : '📘'}
                      </span>
                      <span className="min-w-0">
                        <span className={`block whitespace-nowrap text-sm font-black md:whitespace-normal ${active ? 'text-white' : 'text-gov-blue'}`}>{l.title}</span>
                        <span className={`hidden text-[11px] md:block ${active ? 'text-white/70' : 'text-gray-400'}`}>
                          {isConst ? '최고 규범 · ' : ''}조항 {l.articles.length}개
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
          <div className="min-w-0">
            <LawCard key={law.id} law={law} policies={policies} />
          </div>
        </div>
      )}
    </section>
  )
}
