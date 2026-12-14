import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import { EXTRA_TAX_KEYS, POLICY_DEFS, formatPolicy } from '../../data/policies'
import type { Complaint, ExecutiveOrder, Law } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { DutyPanel } from './DutyPanel'
import { Empty, GovButton, GovCard } from './govUi'

/** 행정부 메뉴: 왼쪽 목차 카드를 누르면 그 기능만 오른쪽에 열린다 (주소 /gov/executive/:sub) */
const SECTIONS = [
  { id: 'orders', icon: '📣', name: '행정명령', hint: '대통령이 내린 교실 공지' },
  { id: 'complaints', icon: '📬', name: '민원', hint: '대통령에게 바란다 · 학급 민원' },
  { id: 'reports', icon: '📋', name: '부처별 주간 보고', hint: '장관의 이번 주 보고' },
  { id: 'duty', icon: '🧹', name: '시민의무', hint: '청소구역 현황과 배정' },
  { id: 'treasury', icon: '🏦', name: '국고', hint: '국고 잔액과 거래' },
  { id: 'tax', icon: '🧾', name: '추가 세금', hint: '보유세 · 정액세 징수' },
  { id: 'budget', icon: '💰', name: '예산안', hint: '국고로 살 것과 집행' },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

/** 행정부: 행정명령, 민원, 부처별 주간 보고, 시민의무, 국고, 예산안 — D-018, D-020 */
export function ExecutiveTab({ sub, onChange }: { sub?: string; onChange?: () => void }) {
  const current: SectionId = SECTIONS.some((x) => x.id === sub) ? (sub as SectionId) : 'orders'
  const badges = useExecutiveBadges(current)
  const section = SECTIONS.find((x) => x.id === current)!

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-[14.5rem_minmax(0,1fr)] md:gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <nav aria-label="행정부 메뉴" className="min-w-0 md:sticky md:top-40">
        <p className="mb-2 hidden px-1 text-xs font-black tracking-wide text-gray-400 md:block">행정부 메뉴</p>
        <ul className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
          {SECTIONS.map((x) => {
            const active = x.id === current
            const badge = badges[x.id]
            return (
              <li key={x.id} className="shrink-0 md:shrink">
                <Link
                  to={`/gov/executive/${x.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={`group relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 transition md:py-3 ${
                    active
                      ? 'border-gov-blue bg-gov-blue text-white shadow-md'
                      : 'border-gray-100 bg-white text-gray-700 shadow-sm hover:-translate-y-0.5 hover:border-gov-gold/60 hover:shadow'
                  }`}
                >
                  {active && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-gov-gold" />}
                  <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lg ${active ? 'bg-white/15' : 'bg-gov-light'}`}>
                    {x.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={`whitespace-nowrap text-sm font-black ${active ? 'text-white' : 'text-gov-blue'}`}>{x.name}</span>
                      {badge && (
                        <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black ${active ? 'bg-gov-gold text-gov-blue' : badge.tone}`}>{badge.text}</span>
                      )}
                    </span>
                    <span className={`hidden truncate text-[11px] md:block ${active ? 'text-white/70' : 'text-gray-400'}`}>{x.hint}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold text-gray-400">
          <span>행정부</span>
          <span aria-hidden>›</span>
          <span className="text-gov-blue">
            {section.icon} {section.name}
          </span>
        </div>
        <ExecutiveSection id={current} onChange={onChange} />
      </div>
    </div>
  )
}

function ExecutiveSection({ id, onChange }: { id: SectionId; onChange?: () => void }) {
  switch (id) {
    case 'orders':
      return <OrdersPanel onChange={onChange} />
    case 'complaints':
      return <ComplaintsPanel />
    case 'reports':
      return <ReportsPanel />
    case 'duty':
      return <DutyPanel />
    case 'treasury':
      return <TreasuryPanel />
    case 'tax':
      return <ExtraTaxPanel />
    case 'budget':
      return <BudgetPanel />
  }
}

type Badge = { text: string; tone: string }

/** 목차 카드의 작은 알림 (시행 중 행정명령, 답변 대기 민원). 메뉴를 옮길 때마다 새로 읽는다. 실패하면 조용히 비운다. */
function useExecutiveBadges(current: SectionId): Partial<Record<SectionId, Badge>> {
  const { state } = useData(async () => {
    const [orders, complaints] = await Promise.allSettled([repo.listOrders(), repo.listComplaints()])
    return {
      activeOrders: orders.status === 'fulfilled' ? orders.value.filter((o) => o.status === 'active').length : 0,
      waiting: complaints.status === 'fulfilled' ? complaints.value.filter((c) => !c.answer).length : 0,
    }
  }, [current])
  if (state.status !== 'ok') return {}
  const out: Partial<Record<SectionId, Badge>> = {}
  if (state.data.activeOrders > 0) out.orders = { text: `시행 ${state.data.activeOrders}`, tone: 'bg-amber-100 text-amber-800' }
  if (state.data.waiting > 0) out.complaints = { text: `대기 ${state.data.waiting}`, tone: 'bg-red-50 text-up' }
  return out
}

function ExtraTaxPanel() {
  const { state, reload } = useData(() => repo.getExtraTaxes())
  if (state.status !== 'ok' || !state.data) {
    return (
      <GovCard title="🧾 추가 세금">
        <DataView state={state} onRetry={reload}>
          {() => <Empty>아직 정한 추가 세금이 없어요. 법으로 보유세나 정액세를 정하면 여기에 보여요.</Empty>}
        </DataView>
      </GovCard>
    )
  }
  const { rates, runs, monthlyDay, month } = state.data

  return (
    <GovCard title="🧾 추가 세금">
      <dl className="grid gap-2 sm:grid-cols-2">
        {EXTRA_TAX_KEYS.map((key) => (
          <div key={key} className="flex items-center justify-between gap-2 rounded-lg bg-gov-light px-3 py-2 text-sm">
            <dt>{POLICY_DEFS[key].label}</dt>
            <dd className="font-bold">{rates[key] > 0 ? formatPolicy(key, rates[key]) : '미징수'}</dd>
          </div>
        ))}
      </dl>
      {(rates['tax.holdings'] > 0 || rates['tax.flat'] > 0) && (
        <p className="mt-3 text-sm text-gray-700">보유세와 정액세는 매월 {monthlyDay}일에 자동으로 걷어요.</p>
      )}
      {runs.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-gray-700" aria-label="이번 달 징수 내역">
          {runs.map((run) => (
            <li key={run.key}>
              {Number(month.slice(5))}월 {POLICY_DEFS[run.key].label} {run.paidCount}명 · {won(run.collected)} 징수
              {run.skipped.length > 0 && <p className="text-xs text-up">마이너스 한도 초과로 건너뛴 학생 {run.skipped.join(', ')}</p>}
            </li>
          ))}
        </ul>
      )}
    </GovCard>
  )
}

const ORDER_STATUS: Record<ExecutiveOrder['status'], { label: string; tone: 'green' | 'gray' | 'red' }> = {
  active: { label: '시행 중', tone: 'green' },
  expired: { label: '기간 만료', tone: 'gray' },
  revoked: { label: '해제', tone: 'red' },
}

function OrdersPanel({ onChange }: { onChange?: () => void }) {
  const { can, isTeacher } = usePermissions()
  const { state, reload } = useData(async () => {
    const [orders, laws] = await Promise.all([repo.listOrders(), repo.listLaws()])
    return { orders, laws }
  })
  const [issuing, setIssuing] = useState(false)
  const toast = useToast()
  const { run, busy, error } = useAction()
  const done = (msg: string) => {
    toast.show(msg)
    reload()
    onChange?.()
  }
  const revoke = (o: ExecutiveOrder, by: 'assembly' | 'court') => {
    const r = prompt(by === 'court' ? '무효화 사유 (헌법 위배 내용)' : '국회 해제 사유 (표결 결과 등)')
    if (r) run(() => repo.revokeOrder(o.id, by, r), () => done(by === 'court' ? '무효화했어요' : '해제했어요'))
  }
  return (
    <GovCard title="📣 행정명령" right={can('gov.executiveOrder') && !isTeacher && <GovButton onClick={() => setIssuing(true)}>+ 행정명령 발령</GovButton>}>
      <p className="mb-3 text-xs text-gray-500">대통령이 근거 법 조항을 골라 바로 발령해요. 모든 학생 화면에 공지로 보이고, 기간이 끝나면 저절로 만료돼요. 국회 표결로 해제하거나 선생님이 헌법에 따라 무효화할 수 있어요.</p>
      <ErrorText>{error}</ErrorText>
      <DataView state={state} onRetry={reload}>
        {({ orders, laws }) => (
          <>
            {orders.length === 0 ? (
              <Empty>아직 발령된 행정명령이 없어요.</Empty>
            ) : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li key={o.id} className={`rounded-xl border p-4 ${o.status === 'active' ? 'border-gov-gold/60 bg-amber-50/40' : 'border-gray-100 bg-gray-50'}`}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-black text-gray-400">제{o.no}호</span>
                      <Pill tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Pill>
                      <span className="text-xs text-gray-500">
                        {shortDate(o.issuedAt)} ~ {o.until.slice(5).replace('-', '/')} · {o.issuedBy}
                      </span>
                    </div>
                    <p className="mt-1 font-black text-gov-blue">{o.title}</p>
                    <p className="whitespace-pre-wrap text-sm text-gray-700">{o.body}</p>
                    <p className="mt-1 text-xs text-gray-500">근거: {o.lawRef.label}</p>
                    {o.revoked && (
                      <p className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-up">
                        {o.revoked.by === 'court' ? '⚖️ 헌법에 따라 무효화' : '🏛️ 국회 표결로 해제'}: {o.revoked.reason}
                      </p>
                    )}
                    {o.status === 'active' && (isTeacher || can('session.run')) && (
                      <div className="mt-2 flex gap-2">
                        {can('session.run') && (
                          <GovButton small tone="ghost" disabled={busy} onClick={() => revoke(o, 'assembly')}>
                            국회 해제 기록
                          </GovButton>
                        )}
                        {isTeacher && (
                          <GovButton small tone="red" disabled={busy} onClick={() => revoke(o, 'court')}>
                            헌법 위배 무효화
                          </GovButton>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {issuing && (
              <OrderEditor
                laws={laws}
                onClose={() => setIssuing(false)}
                onDone={() => {
                  setIssuing(false)
                  done('행정명령을 발령했어요')
                }}
              />
            )}
          </>
        )}
      </DataView>
      <Toast text={toast.text} />
    </GovCard>
  )
}

function OrderEditor({ laws, onClose, onDone }: { laws: Law[]; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState(() => {
    const week = new Date(Date.now() + 6 * 86_400_000)
    const until = `${week.getFullYear()}-${String(week.getMonth() + 1).padStart(2, '0')}-${String(week.getDate()).padStart(2, '0')}`
    return { title: '', body: '', ref: '', until }
  })
  const { run, busy, error } = useAction()
  const [lawId, articleId] = d.ref.split('|')
  return (
    <Modal title="행정명령 발령" onClose={onClose}>
      <div className="space-y-3">
        <Label text="제목">
          <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </Label>
        <Label text="내용">
          <textarea className="field h-24" value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
        </Label>
        <Label text="근거 법 조항 (꼭 고르기)">
          <select className="field" value={d.ref} onChange={(e) => setD({ ...d, ref: e.target.value })}>
            <option value="">고르기</option>
            {laws.map((l) => (
              <optgroup key={l.id} label={l.title}>
                {l.articles.map((a) => (
                  <option key={a.id} value={`${l.id}|${a.id}`}>
                    {l.title} {a.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Label>
        <Label text="끝나는 날">
          <input className="field" type="date" value={d.until} onChange={(e) => setD({ ...d, until: e.target.value })} />
        </Label>
        <p className="text-xs text-gray-500">행정명령은 교실에서 지키는 약속이에요. 돈이나 설정을 직접 바꾸지는 않아요.</p>
        <ErrorText>{error}</ErrorText>
        <GovButton disabled={busy} onClick={() => run(() => repo.issueOrder({ title: d.title, body: d.body, until: d.until, lawId: lawId ?? '', articleId: articleId ?? '' }), onDone)}>
          발령
        </GovButton>
      </div>
    </Modal>
  )
}

const BOARD: Record<Complaint['board'], string> = { president: '🙋 대통령에게 바란다', class: '🏫 학급 민원' }

function ComplaintsPanel() {
  const { can, studentId } = usePermissions()
  const { state, reload } = useData(() => repo.listComplaints())
  const [board, setBoard] = useState<Complaint['board']>('president')
  const [writing, setWriting] = useState(false)
  const toast = useToast()
  const { run, busy, error } = useAction()
  return (
    <GovCard title="📬 민원" right={studentId && <GovButton onClick={() => setWriting(true)}>+ 민원 쓰기</GovButton>}>
      <div className="mb-3 flex gap-1 rounded-xl bg-gov-light p-1 text-sm font-bold">
        {(['president', 'class'] as const).map((b) => (
          <button key={b} className={`flex-1 rounded-lg py-2 ${board === b ? 'bg-white text-gov-blue shadow-sm' : 'text-gray-500'}`} onClick={() => setBoard(b)}>
            {BOARD[b]}
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-gray-500">모두에게 공개되지만 쓴 사람 이름은 선생님만 볼 수 있어요.</p>
      <ErrorText>{error}</ErrorText>
      <DataView state={state} onRetry={reload}>
        {(list) => {
          const shown = list.filter((c) => c.board === board)
          return shown.length === 0 ? (
            <Empty>아직 민원이 없어요.</Empty>
          ) : (
            <ul className="space-y-2">
              {shown.map((c) => (
                <li key={c.id} className="rounded-xl border border-gray-100 p-4">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-400">
                    {shortDate(c.at)}
                    {c.mine && <Pill tone="blue">내 민원</Pill>}
                    {c.authorName && <Pill tone="gold">작성자 {c.authorName} (교사만)</Pill>}
                    <Pill tone={c.answer ? 'green' : 'gray'}>{c.answer ? '답변 완료' : '답변 대기'}</Pill>
                  </div>
                  <p className="mt-1 font-black text-gov-blue">{c.title}</p>
                  <p className="whitespace-pre-wrap text-sm text-gray-700">{c.body}</p>
                  {c.answer ? (
                    <div className="mt-2 rounded-lg bg-gov-light p-3 text-sm">
                      <p className="text-xs font-bold text-gov-blue">
                        ↳ {c.answer.by} · {shortDate(c.answer.at)}
                      </p>
                      <p className="whitespace-pre-wrap">{c.answer.text}</p>
                    </div>
                  ) : (
                    can('complaint.answer') && (
                      <GovButton
                        small
                        tone="ghost"
                        disabled={busy}
                        onClick={() => {
                          const t = prompt('답변')
                          if (t)
                            run(() => repo.answerComplaint(c.id, t), () => {
                              toast.show('답변했어요')
                              reload()
                            })
                        }}
                      >
                        답변하기
                      </GovButton>
                    )
                  )}
                </li>
              ))}
            </ul>
          )
        }}
      </DataView>
      {writing && (
        <ComplaintEditor
          board={board}
          onClose={() => setWriting(false)}
          onDone={(b) => {
            setWriting(false)
            setBoard(b)
            toast.show('민원을 올렸어요')
            reload()
          }}
        />
      )}
      <Toast text={toast.text} />
    </GovCard>
  )
}

function ComplaintEditor({ board, onClose, onDone }: { board: Complaint['board']; onClose: () => void; onDone: (b: Complaint['board']) => void }) {
  const [d, setD] = useState({ board, title: '', body: '' })
  const { run, busy, error } = useAction()
  return (
    <Modal title="민원 쓰기" onClose={onClose}>
      <div className="space-y-3">
        <Label text="어디에">
          <select className="field" value={d.board} onChange={(e) => setD({ ...d, board: e.target.value as Complaint['board'] })}>
            <option value="president">{BOARD.president}</option>
            <option value="class">{BOARD.class}</option>
          </select>
        </Label>
        <Label text="제목">
          <input className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </Label>
        <Label text="내용" hint="이름은 친구들에게 보이지 않지만 선생님은 볼 수 있어요. 바르게 써 주세요.">
          <textarea className="field h-28" value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
        </Label>
        <ErrorText>{error}</ErrorText>
        <GovButton disabled={busy} onClick={() => run(() => repo.postComplaint(d), () => onDone(d.board))}>
          올리기
        </GovButton>
      </div>
    </Modal>
  )
}

function ReportsPanel() {
  const { can } = usePermissions()
  const { state, reload } = useData(() => repo.listReports())
  const [writing, setWriting] = useState<{ id: string; name: string } | null>(null)
  const [text, setText] = useState('')
  const toast = useToast()
  const { run, busy, error } = useAction()
  return (
    <GovCard title="📋 부처별 주간 보고">
      <DataView state={state} onRetry={reload}>
        {({ reports, myPositions }) => {
          if (reports.length === 0 && myPositions.length === 0 && !can('gov.viewAllReports')) return <Empty>부처 보고는 장관과 대통령, 선생님이 볼 수 있어요.</Empty>
          return (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">장관은 이번 주 한 일을 보고해요. 대통령과 선생님은 모든 부처 보고를 볼 수 있어요.</p>
              {myPositions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {myPositions.map((p) => (
                    <GovButton
                      key={p.id}
                      small
                      onClick={() => {
                        setWriting(p)
                        setText('')
                      }}
                    >
                      ✍️ {p.name} 이번 주 보고
                    </GovButton>
                  ))}
                </div>
              )}
              {writing && (
                <div className="space-y-2 rounded-xl bg-gov-light p-3">
                  <textarea className="field h-24" value={text} onChange={(e) => setText(e.target.value)} placeholder={`${writing.name}: 이번 주에 한 일, 문제, 다음 주 계획`} />
                  <ErrorText>{error}</ErrorText>
                  <div className="flex gap-2">
                    <GovButton
                      small
                      disabled={busy}
                      onClick={() =>
                        run(() => repo.saveReport(writing.id, text), () => {
                          setWriting(null)
                          toast.show('보고를 올렸어요')
                          reload()
                        })
                      }
                    >
                      올리기
                    </GovButton>
                    <GovButton small tone="ghost" onClick={() => setWriting(null)}>
                      취소
                    </GovButton>
                  </div>
                </div>
              )}
              {reports.length === 0 ? (
                <Empty>아직 보고가 없어요.</Empty>
              ) : (
                <ul className="grid gap-2 md:grid-cols-2">
                  {reports.map((r) => (
                    <li key={r.id} className="rounded-xl border border-gray-100 p-3">
                      <p className="text-xs text-gray-400">
                        {r.weekStart.slice(5).replace('-', '/')} 주 · {r.by}
                      </p>
                      <p className="font-black text-gov-blue">{r.positionName}</p>
                      <p className="whitespace-pre-wrap text-sm text-gray-700">{r.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </GovCard>
  )
}

/** 국고 현황: 잔액은 모두에게, 거래 내역은 국고 관리 권한(은행 총재)과 교사에게 (D-020, D-022) */
function TreasuryPanel() {
  const { state, reload } = useData(() => repo.getTreasury())
  return (
    <GovCard title="🏦 국고">
      <DataView state={state} onRetry={reload}>
        {(t) => (
          <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
            <div className="rounded-2xl bg-gov-blue p-5 text-white">
              <p className="text-xs font-bold text-gov-gold">국고 잔액</p>
              <p className="mt-1 text-3xl font-black">{won(t.balance)}</p>
              <p className="mt-2 text-sm text-white/80">실물 예산 약 {won(Math.floor(t.balance / t.ratio))}</p>
              <p className="mt-1 text-[11px] text-white/60">
                국고 {t.ratio} : 실물 1 · 기본금 {won(t.base)}
              </p>
            </div>
            <div>
              {t.recent ? (
                <>
                  <h4 className="mb-1 text-sm font-black text-gray-600">최근 국고 거래 (은행 총재·교사만 보여요)</h4>
                  <LedgerList items={t.recent.slice(0, 10)} perspective={{ kind: 'treasury' }} />
                </>
              ) : (
                <p className="rounded-xl bg-gov-light p-4 text-sm text-gray-500">
                  세금·벌금·상점 매출·수수료가 국고로 들어오고, 월급·이자·의뢰 보상·예산이 국고에서 나가요. 자세한 내역은 은행 총재가 관리해요.
                </p>
              )}
            </div>
          </div>
        )}
      </DataView>
    </GovCard>
  )
}

/** 예산안: 은행 총재 제출 → 국회 의결 → 교사 실물 구매 → 국고 집행 (D-020) */
function BudgetPanel() {
  const { can } = usePermissions()
  const { state, reload } = useData(() => repo.getAssembly())
  return (
    <GovCard title="💰 예산안" right={can('treasury.manage') && <Link to="/gov/legislative" className="btn bg-gov-blue px-4 py-2 text-sm text-white">입법부에서 예산안 내기 →</Link>}>
      <p className="mb-3 text-xs text-gray-500">은행 총재가 국고로 살 것을 적어 내면 국회가 표결해요. 가결되면 선생님이 실제로 사고 국고에서 집행해요.</p>
      <DataView state={state} onRetry={reload}>
        {(a) => {
          const budgets = a.bills.filter((b) => b.change.kind === 'budget')
          return budgets.length === 0 ? (
            <Empty>아직 예산안이 없어요.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100">
              {budgets.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <b className="text-gov-blue">제{b.no}호 {b.title}</b>
                  </span>
                  <span className="flex items-center gap-2">
                    <b>{won(b.change.kind === 'budget' ? b.change.total : 0)}</b>
                    <Pill tone={b.status === 'executed' ? 'green' : b.status === 'failed' ? 'gray' : 'gold'}>
                      {{ executed: '집행 완료', failed: '부결', passed: '가결 · 구매 대기', voting: '표결 중', tabled: '안건', withdrawn: '철회' }[b.status as string] ?? b.status}
                    </Pill>
                  </span>
                </li>
              ))}
            </ul>
          )
        }}
      </DataView>
    </GovCard>
  )
}
