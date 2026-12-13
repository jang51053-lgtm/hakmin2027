import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import { FINE_POLICY_KEYS, POLICY_DEFS, formatPolicy, type FinePolicyKey } from '../../data/policies'
import type { Violation } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { Empty, GovButton, GovCard } from './govUi'

const STATUS: Record<Violation['status'], { label: string; tone: 'gray' | 'gold' | 'blue' | 'green' | 'red' }> = {
  recorded: { label: '기록됨 · 검사 전', tone: 'gold' },
  submitted: { label: '상신 · 결재 대기', tone: 'blue' },
  approved: { label: '벌금 부과', tone: 'red' },
  dismissed: { label: '기각', tone: 'gray' },
}

/** 사법부: 위반 기록 → 검사 상신 → 교사 일괄 결재, 헌법재판 기록 — D-019 */
export function JudicialTab() {
  const { can, isTeacher } = usePermissions()
  const { state, reload } = useData(async () => {
    const [violations, students, policies, assembly, orders] = await Promise.all([
      repo.listViolations(),
      repo.listStudents(),
      repo.getPolicies(),
      repo.getAssembly(),
      repo.listOrders(),
    ])
    return { violations, students, policies, assembly, orders }
  })
  const toast = useToast()
  const done = (msg: string) => {
    toast.show(msg)
    reload()
  }

  return (
    <>
      <GovCard title="⚖️ 사법부">
        <ol className="grid gap-2 text-sm sm:grid-cols-3">
          <Step n={1} title="장관이 위반 기록" text="근거 조항을 고르면 벌금액은 법에서 정해져요." />
          <Step n={2} title="검사가 검사·상신" text="체크리스트를 확인하고 선생님께 올려요." />
          <Step n={3} title="선생님 일괄 결재" text="결재하면 벌금이 국고로 가요. 모자라면 체납이에요." />
        </ol>
        <p className="mt-2 text-xs text-gray-500">이의 제기는 선생님께 직접 말해요. 이의가 인정되면 결재에서 빼요(기각).</p>
      </GovCard>
      <DataView state={state} onRetry={reload}>
        {(d) => (
          <>
            {can('violation.record') && !isTeacher && <RecordForm students={d.students} policies={d.policies} onDone={done} />}
            <ViolationList list={d.violations} canReview={can('violation.review') && !isTeacher} isTeacher={isTeacher} onDone={done} />
            <CourtRecords d={d} />
          </>
        )}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="rounded-xl bg-gov-light p-3">
      <p className="text-xs font-black text-gov-gold">STEP {n}</p>
      <p className="font-black text-gov-blue">{title}</p>
      <p className="text-xs text-gray-500">{text}</p>
    </li>
  )
}

function RecordForm({ students, policies, onDone }: { students: { id: string; name: string; number: number }[]; policies: Record<string, number>; onDone: (m: string) => void }) {
  const [d, setD] = useState<{ studentId: string; fineKey: FinePolicyKey; note: string }>({ studentId: '', fineKey: 'fine.duty', note: '' })
  const { run, busy, error } = useAction()
  return (
    <GovCard title="✍️ 위반 기록 (장관)">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
        <Label text="학생">
          <select className="field" value={d.studentId} onChange={(e) => setD({ ...d, studentId: e.target.value })}>
            <option value="">고르기</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.number}번 {s.name}
              </option>
            ))}
          </select>
        </Label>
        <Label text="위반 (벌금)">
          <select className="field" value={d.fineKey} onChange={(e) => setD({ ...d, fineKey: e.target.value as FinePolicyKey })}>
            {FINE_POLICY_KEYS.map((k) => (
              <option key={k} value={k}>
                {POLICY_DEFS[k].label.replace('벌금: ', '')} · {formatPolicy(k, policies[k])}
              </option>
            ))}
          </select>
        </Label>
        <Label text="내용">
          <input className="field" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} placeholder="예: 복도 청소 안 함" />
        </Label>
        <GovButton
          disabled={busy || !d.studentId}
          onClick={() =>
            run(() => repo.recordViolation(d), () => {
              setD({ ...d, studentId: '', note: '' })
              onDone('기록했어요. 검사가 확인해요')
            })
          }
        >
          기록
        </GovButton>
      </div>
      <ErrorText>{error}</ErrorText>
      <p className="mt-2 text-xs text-gray-500">장관은 기록만 해요. 돈은 선생님 결재로만 빠져요.</p>
    </GovCard>
  )
}

function ViolationList({ list, canReview, isTeacher, onDone }: { list: Violation[]; canReview: boolean; isTeacher: boolean; onDone: (m: string) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const { run, busy, error } = useAction()
  const actionable = (v: Violation) => (canReview && v.status === 'recorded') || (isTeacher && (v.status === 'submitted' || v.status === 'recorded'))
  const open = list.filter((v) => v.status === 'recorded' || v.status === 'submitted').sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  const closed = list.filter((v) => v.status === 'approved' || v.status === 'dismissed').sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))
  const selectable = open.filter(actionable)
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
  const total = list.filter((v) => picked.includes(v.id)).reduce((s, v) => s + v.amount, 0)
  const clear = (msg: string) => {
    setPicked([])
    onDone(msg)
  }

  return (
    <GovCard title={isTeacher ? '📂 벌금 결재함' : canReview ? '🔎 위반 체크리스트 검사' : '📂 위반 기록'}>
      {selectable.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-gov-light p-3">
          <button className="text-xs font-bold text-gov-blue underline" onClick={() => setPicked(picked.length === selectable.length ? [] : selectable.map((v) => v.id))}>
            {picked.length === selectable.length ? '모두 풀기' : '모두 고르기'}
          </button>
          <span className="text-xs text-gray-500">
            {picked.length}건 · {won(total)}
          </span>
          {canReview && (
            <>
              <GovButton small disabled={busy || picked.length === 0} onClick={() => run(() => repo.reviewViolations(picked, true), () => clear('선생님께 상신했어요'))}>
                상신
              </GovButton>
              <GovButton
                small
                tone="red"
                disabled={busy || picked.length === 0}
                onClick={() => {
                  const r = prompt('빼는 사유 (기록 오류 등)')
                  if (r) run(() => repo.reviewViolations(picked, false, r), () => clear('뺐어요'))
                }}
              >
                기록 오류로 빼기
              </GovButton>
            </>
          )}
          {isTeacher && (
            <>
              <GovButton
                small
                tone="gold"
                disabled={busy || picked.length === 0}
                onClick={() =>
                  confirm(`${picked.length}건, ${won(total)}의 벌금을 부과할까요?`) &&
                  run(
                    () => repo.decideViolations(picked, true),
                    (r) => clear(r.skipped.length ? `${r.charged}건 부과 · 마이너스 한도 때문에 못 한 사람: ${r.skipped.join(', ')}` : `${r.charged}건 부과했어요`),
                  )
                }
              >
                ⚖️ 일괄 결재
              </GovButton>
              <GovButton
                small
                tone="red"
                disabled={busy || picked.length === 0}
                onClick={() => {
                  const r = prompt('기각 사유 (이의 인정 등)')
                  if (r) run(() => repo.decideViolations(picked, false, r), () => clear('기각했어요'))
                }}
              >
                기각
              </GovButton>
            </>
          )}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {open.length === 0 ? (
        <Empty>처리할 위반 기록이 없어요.</Empty>
      ) : (
        <ul className="space-y-2">
          {open.map((v) => (
            <ViolationRow key={v.id} v={v} checked={picked.includes(v.id)} onToggle={actionable(v) ? () => toggle(v.id) : undefined} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold text-gov-blue">처리된 기록 {closed.length}건</summary>
          <ul className="mt-2 space-y-2">
            {closed.map((v) => (
              <ViolationRow key={v.id} v={v} />
            ))}
          </ul>
        </details>
      )}
    </GovCard>
  )
}

function ViolationRow({ v, checked, onToggle }: { v: Violation; checked?: boolean; onToggle?: () => void }) {
  return (
    <li className={`flex items-start gap-3 rounded-xl border p-3 ${checked ? 'border-gov-blue bg-blue-50/50' : 'border-gray-100'}`}>
      {onToggle && <input type="checkbox" className="mt-1 h-4 w-4" checked={checked} onChange={onToggle} aria-label={`${v.studentName} 고르기`} />}
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <b>{v.studentName}</b>
          <Pill tone={STATUS[v.status].tone}>{STATUS[v.status].label}</Pill>
          <span className="font-black text-up">{won(v.amount)}</span>
        </div>
        <p className="text-gray-700">
          {v.lawLabel}
          {v.note && ` · ${v.note}`}
        </p>
        <p className="text-xs text-gray-400">
          기록 {v.recordedBy} {shortDate(v.recordedAt)}
          {v.reviewedBy && ` · 검사 ${v.reviewedBy}`}
          {v.decidedAt && ` · 처리 ${shortDate(v.decidedAt)}`}
        </p>
        {v.dismissReason && <p className="text-xs text-gray-500">사유: {v.dismissReason}</p>}
      </div>
    </li>
  )
}

/** 헌법재판 기록: 법안 반려, 행정명령 무효화, 벌금 결재 */
function CourtRecords({
  d,
}: {
  d: { assembly: Awaited<ReturnType<typeof repo.getAssembly>>; orders: Awaited<ReturnType<typeof repo.listOrders>>; violations: Violation[] }
}) {
  const returned = d.assembly.bills.filter((b) => b.status === 'returned')
  const revoked = d.orders.filter((o) => o.revoked?.by === 'court')
  const approved = d.violations.filter((v) => v.status === 'approved')
  return (
    <GovCard title="🏛️ 헌법재판·결재 기록">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <h4 className="mb-1 text-sm font-black text-gray-600">반려된 법안</h4>
          {returned.length === 0 ? (
            <p className="text-xs text-gray-400">없음</p>
          ) : (
            returned.map((b) => (
              <p key={b.id} className="mb-1 text-sm">
                제{b.no}호 {b.title} <span className="block text-xs text-up">{b.returnReason}</span>
              </p>
            ))
          )}
        </div>
        <div>
          <h4 className="mb-1 text-sm font-black text-gray-600">무효화된 행정명령</h4>
          {revoked.length === 0 ? (
            <p className="text-xs text-gray-400">없음</p>
          ) : (
            revoked.map((o) => (
              <p key={o.id} className="mb-1 text-sm">
                제{o.no}호 {o.title} <span className="block text-xs text-up">{o.revoked?.reason}</span>
              </p>
            ))
          )}
        </div>
        <div>
          <h4 className="mb-1 text-sm font-black text-gray-600">벌금 결재</h4>
          <p className="text-sm">
            {approved.length}건 · {won(approved.reduce((s, v) => s + v.amount, 0))}
          </p>
          <p className="text-xs text-gray-400">개인별 내역은 본인과 선생님만 봐요.</p>
        </div>
      </div>
    </GovCard>
  )
}
