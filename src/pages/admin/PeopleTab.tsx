import { useMemo, useState } from 'react'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, Label, Modal, Pill, SectionTitle, Toast } from '../../components/ui'
import { repo } from '../../data'
import { POLICY_DEFS, SALARY_POLICY_KEYS, formatPolicy, type Policies, type SalaryPolicyKey } from '../../data/policies'
import {
  PERMISSIONS,
  PERMISSION_GROUPS,
  TALENTS,
  type Permission,
  type Position,
  type PositionAssignment,
  type Student,
  type Talent,
} from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { useToast } from '../../lib/useToast'

type ModalState =
  | { kind: 'add' }
  | { kind: 'positions' }
  | { kind: 'assign'; student: Student }
  | { kind: 'money'; student: Student }
  | { kind: 'student'; student: Student }
  | null

/** 교사 관리 › 학생과 직책 (D-003, D-006, D-009, D-010, D-025) */
export function PeopleTab() {
  const { state, reload } = useData(async () => {
    const [students, positions, assignments, balances, policies, settings] = await Promise.all([
      repo.listStudents(),
      repo.listPositions(),
      repo.listAssignments({ includeEnded: true }),
      repo.listBalances(),
      repo.getPolicies(),
      repo.getSettings(),
    ])
    return { students, positions, assignments, balances, policies, settings }
  })
  const [modal, setModal] = useState<ModalState>(null)
  const toast = useToast()
  const { run, error } = useAction()

  const done = (msg: string) => {
    setModal(null)
    toast.show(msg)
    reload()
  }

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ students, positions, assignments, balances, policies, settings }) => {
          const posById = new Map(positions.map((p) => [p.id, p]))
          const active = assignments.filter((a) => !a.endedAt)
          const ended = assignments.filter((a) => a.endedAt).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))
          const nameOf = new Map(students.map((s) => [s.id, s.name]))
          return (
            <div className="space-y-6">
              <section className="card p-5">
                <SectionTitle
                  right={
                    <div className="flex gap-2">
                      <button className="btn bg-stock-sub2 px-3 py-2 text-sm text-stock-ink2" onClick={() => setModal({ kind: 'positions' })}>
                        🎖️ 직업·청소구역 ({positions.length})
                      </button>
                      <button className="btn bg-gov-blue px-3 py-2 text-sm text-white" onClick={() => setModal({ kind: 'add' })}>
                        + 학생 추가
                      </button>
                    </div>
                  }
                >
                  학생 {students.length}명
                </SectionTitle>
                <ErrorText>{error}</ErrorText>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="border-b border-stock-line text-left text-xs text-stock-ink4">
                        <th className="py-2 pr-2">아이디</th>
                        <th className="pr-2">이름</th>
                        <th className="pr-2">직책 (국회의원은 기본)</th>
                        <th className="pr-2 text-right">잔액</th>
                        <th className="w-36" />
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((s) => {
                        const mine = active.filter((a) => a.studentId === s.id)
                        const bal = balances[s.id] ?? 0
                        return (
                          <tr key={s.id} className="border-b border-stock-sub2 align-middle">
                            <td className="py-3 pr-2 font-bold">{s.loginId}</td>
                            <td className="pr-2">
                              <span className="font-bold">{s.name}</span>
                              <span className="ml-1 inline-flex gap-1">
                                {s.talent && <Pill>{s.talent}</Pill>}
                                {s.noVote && <Pill tone="gold">투표권 없음</Pill>}
                              </span>
                            </td>
                            <td className="pr-2">
                              <div className="flex flex-wrap items-center gap-1">
                                {mine.map((a) => (
                                  <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pr-1 pl-2.5 text-xs font-bold text-gov-blue">
                                    {posById.get(a.positionId)?.name ?? '?'}
                                    {a.scope && <span className="opacity-60">({a.scope})</span>}
                                    <button
                                      className="h-5 w-5 rounded-full text-gov-blue/60 hover:bg-white hover:text-up"
                                      title="직책 회수"
                                      aria-label={`${posById.get(a.positionId)?.name} 회수`}
                                      onClick={() =>
                                        confirm(`${s.name}의 ${posById.get(a.positionId)?.name} 직책을 회수할까요? (이력은 남아요)`) &&
                                        run(() => repo.endAssignment(a.id), () => done('직책을 회수했어요'))
                                      }
                                    >
                                      ✕
                                    </button>
                                  </span>
                                ))}
                                <button
                                  className="rounded-full border border-dashed border-stock-line px-2 py-0.5 text-xs font-bold text-stock-ink3 hover:border-gov-blue hover:text-gov-blue"
                                  onClick={() => setModal({ kind: 'assign', student: s })}
                                >
                                  + 직책
                                </button>
                              </div>
                            </td>
                            <td className={`pr-2 text-right font-black ${bal < 0 ? 'text-up' : ''}`}>
                              {won(bal)}
                              {bal < 0 && <span className="block text-[10px]">체납</span>}
                            </td>
                            <td>
                              <div className="flex justify-end gap-1">
                                <button className="btn bg-brand-t px-2.5 py-1.5 text-xs text-brand-d" onClick={() => setModal({ kind: 'money', student: s })}>
                                  💰 돈
                                </button>
                                <button className="btn bg-stock-sub2 px-2.5 py-1.5 text-xs text-stock-ink2" onClick={() => setModal({ kind: 'student', student: s })}>
                                  ⚙️ 계정
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-stock-ink4">
                  대통령을 뺀 모든 학생이 국회의원이에요. 장관 임명은 오프라인(대통령 구성·서명) 후 여기서 직책을 주세요. 마이너스 한도는 -
                  {settings.minusLimit.toLocaleString('ko-KR')}원이에요.
                </p>
              </section>

              {ended.length > 0 && (
                <section className="card p-5">
                  <SectionTitle>지난 임기 이력</SectionTitle>
                  <ul className="space-y-1 text-sm text-stock-ink2">
                    {ended.slice(0, 30).map((a) => (
                      <li key={a.id}>
                        <b>{nameOf.get(a.studentId) ?? '학생'}</b> · {posById.get(a.positionId)?.name ?? '지운 직책'}
                        {a.scope && ` (${a.scope})`} · {shortDate(a.startedAt)} ~ {shortDate(a.endedAt!)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {modal?.kind === 'add' && (
                <AddStudentsModal prefix={settings.loginPrefix} onClose={() => setModal(null)} onDone={(n) => done(`학생 ${n}명을 추가했어요`)} />
              )}
              {modal?.kind === 'positions' && (
                <PositionsModal positions={positions} active={active} policies={policies} onClose={() => setModal(null)} onChanged={reload} />
              )}
              {modal?.kind === 'assign' && (
                <AssignModal
                  student={modal.student}
                  positions={positions}
                  held={active.filter((a) => a.studentId === modal.student.id).map((a) => a.positionId)}
                  onClose={() => setModal(null)}
                  onDone={() => done('직책을 줬어요')}
                />
              )}
              {modal?.kind === 'money' && (
                <MoneyModal student={modal.student} balance={balances[modal.student.id] ?? 0} onClose={() => setModal(null)} onDone={done} />
              )}
              {modal?.kind === 'student' && <StudentModal student={modal.student} onClose={() => setModal(null)} onDone={done} />}
            </div>
          )
        }}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

/** 학생 일괄 추가: 한 줄에 "번호 이름" */
function AddStudentsModal({ prefix, onClose, onDone }: { prefix: string; onClose: () => void; onDone: (n: number) => void }) {
  const [text, setText] = useState('')
  const [password, setPassword] = useState('')
  const { run, busy, error, setError } = useAction()

  const rows = useMemo(
    () =>
      text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const m = l.match(/^(\d+)[\s.,)]+(.+)$/)
          return m ? { number: Number(m[1]), name: m[2].trim() } : { number: NaN, name: l }
        }),
    [text],
  )

  const submit = async () => {
    if (rows.some((r) => Number.isNaN(r.number))) return setError('"번호 이름" 모양이 아닌 줄이 있어요.')
    await run(() => repo.createStudents(rows, password), (r) => onDone(r.length))
  }

  return (
    <Modal title="학생 추가" onClose={onClose}>
      <div className="space-y-3">
        <Label text="한 줄에 한 명씩: 번호 이름" hint={`아이디는 학년도+번호로 만들어져요 (예: 4번 → ${prefix}04).`}>
          <textarea className="field h-40 font-mono" placeholder={'4 가상학생4\n5 가상학생5'} value={text} onChange={(e) => setText(e.target.value)} />
        </Label>
        <Label text="초기 비밀번호 (6자 이상, 선생님이 나눠 줄 것)" hint="학생은 처음 로그인한 뒤 직접 바꾸라는 안내를 받아요.">
          <input className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
        </Label>
        {rows.length > 0 && (
          <p className="text-xs text-stock-ink3">
            미리보기:{' '}
            {rows
              .slice(0, 6)
              .map((r) => (Number.isNaN(r.number) ? `⚠️ ${r.name}` : `${prefix}${String(r.number).padStart(2, '0')} ${r.name}`))
              .join(', ')}
            {rows.length > 6 && ` 외 ${rows.length - 6}명`}
          </p>
        )}
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-gov-blue py-3 text-white" disabled={busy || rows.length === 0} onClick={submit}>
          {busy ? '추가하는 중…' : `${rows.length}명 추가`}
        </button>
      </div>
    </Modal>
  )
}

function AssignModal({
  student,
  positions,
  held,
  onClose,
  onDone,
}: {
  student: Student
  positions: Position[]
  held: string[]
  onClose: () => void
  onDone: () => void
}) {
  const options = positions.filter((p) => !held.includes(p.id))
  const [positionId, setPositionId] = useState(options[0]?.id ?? '')
  const [scope, setScope] = useState('')
  const { run, busy, error } = useAction()
  const pos = positions.find((p) => p.id === positionId)

  return (
    <Modal title={`${student.name}에게 직책 주기`} onClose={onClose}>
      {options.length === 0 ? (
        <p className="text-sm text-stock-ink3">줄 수 있는 직책이 없어요. '직업·청소구역'에서 새로 만드세요.</p>
      ) : (
        <div className="space-y-3">
          <Label text="직책">
            <select className="field" value={positionId} onChange={(e) => setPositionId(e.target.value)}>
              {[
                { label: '💼 직업', list: options.filter((p) => !p.isDuty) },
                { label: '🧹 청소구역', list: options.filter((p) => p.isDuty) },
              ]
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.list.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.alias ? ` (${p.alias})` : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </Label>
          {pos && (
            <div className="flex flex-wrap gap-1">
              {pos.permissions.map((k) => (
                <Pill key={k} tone="blue">
                  {PERMISSIONS[k]}
                </Pill>
              ))}
              {pos.permissions.length === 0 && <span className="text-xs text-stock-ink4">권한 없음</span>}
            </div>
          )}
          <Label text="범위 (선택)" hint="예: 정당 대표라면 정당 이름">
            <input className="field" value={scope} onChange={(e) => setScope(e.target.value)} />
          </Label>
          <ErrorText>{error}</ErrorText>
          <button
            className="btn w-full bg-gov-blue py-3 text-white"
            disabled={busy || !positionId}
            onClick={() => run(() => repo.assignPosition(student.id, positionId, scope), onDone)}
          >
            {busy ? '처리 중…' : '직책 주기'}
          </button>
        </div>
      )}
    </Modal>
  )
}

/** 교사 수동 지급·회수 (D-010): 사유 필수, 같은 요청은 한 번만 */
function MoneyModal({
  student,
  balance,
  onClose,
  onDone,
}: {
  student: Student
  balance: number
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [direction, setDirection] = useState<'give' | 'take'>('give')
  const [source, setSource] = useState<'treasury' | 'issuance'>('treasury')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const { run, busy, error } = useAction()
  const ledger = useData(() => repo.getStudentLedger(student.id, 10), [student.id])
  const n = Number(amount)

  const submit = () =>
    run(
      () => repo.adjustBalance({ requestId, studentId: student.id, direction, source, amount: n, reason }),
      () => onDone(`${student.name}에게 ${direction === 'give' ? '지급' : '회수'}했어요`),
    )

  return (
    <Modal title={`${student.name} 지갑`} onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <p className="rounded-xl bg-stock-sub p-3 text-sm">
            지금 잔액 <b className={balance < 0 ? 'text-up' : ''}>{won(balance)}</b>
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stock-sub2 p-1 text-sm font-bold">
            {(['give', 'take'] as const).map((d) => (
              <button
                key={d}
                className={`rounded-lg py-2 ${direction === d ? 'bg-white shadow-sm' : 'text-stock-ink3'}`}
                onClick={() => setDirection(d)}
              >
                {d === 'give' ? '➕ 지급' : '➖ 회수'}
              </button>
            ))}
          </div>
          {direction === 'give' ? (
            <Label text="돈이 나오는 곳" hint="새 돈은 원래 성장 보상에서만 생겨요. 특별한 경우에만 '새로 발행'을 쓰세요.">
              <select className="field" value={source} onChange={(e) => setSource(e.target.value as 'treasury' | 'issuance')}>
                <option value="treasury">국고에서</option>
                <option value="issuance">새로 발행 (보상)</option>
              </select>
            </Label>
          ) : (
            <p className="text-xs text-stock-ink3">회수한 돈은 국고로 들어가요. 정부 부과라 마이너스(체납)가 될 수 있어요.</p>
          )}
          <Label text="금액 (원)">
            <input className="field" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} />
          </Label>
          <Label text="사유 (꼭 적기, 학생에게 보여요)">
            <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 학급 행사 진행 수고비" />
          </Label>
          <ErrorText>{error}</ErrorText>
          <button
            className={`btn w-full py-3 text-white ${direction === 'give' ? 'bg-brand' : 'bg-up'}`}
            disabled={busy || !n || !reason.trim()}
            onClick={submit}
          >
            {busy ? '처리 중…' : `${n ? won(n) : ''} ${direction === 'give' ? '지급' : '회수'}`}
          </button>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-black text-brand-d">최근 거래</h3>
          <DataView state={ledger.state} onRetry={ledger.reload}>
            {(w) => <LedgerList items={w.recent} perspective={{ kind: 'student', studentId: student.id }} />}
          </DataView>
        </div>
      </div>
    </Modal>
  )
}

function StudentModal({ student, onClose, onDone }: { student: Student; onClose: () => void; onDone: (msg: string) => void }) {
  const [name, setName] = useState(student.name)
  const [talent, setTalent] = useState<Talent | ''>(student.talent ?? '')
  const [noVote, setNoVote] = useState(!!student.noVote)
  const [newPw, setNewPw] = useState('')
  const { run, busy, error } = useAction()

  return (
    <Modal title={`${student.loginId} 계정`} onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-3">
          <Label text="이름">
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </Label>
          <Label text="재능 (성장 카드)">
            <select className="field" value={talent} onChange={(e) => setTalent(e.target.value as Talent | '')}>
              <option value="">아직 안 정함</option>
              {TALENTS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Label>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={noVote} onChange={(e) => setNoVote(e.target.checked)} className="h-4 w-4" />
            투표권 없음 (재적에서 빼기)
          </label>
          <button
            className="btn w-full bg-gov-blue py-2.5 text-white"
            disabled={busy}
            onClick={() => run(() => repo.updateStudent(student.id, { name, talent: talent || undefined, noVote }), () => onDone('저장했어요'))}
          >
            저장
          </button>
        </div>
        <div className="space-y-2 border-t border-stock-line pt-4">
          <Label text="비밀번호 재발급" hint="새 초기 비밀번호(6자 이상)를 정해 학생에게 알려 주세요. 학생은 다시 바꾸라는 안내를 받아요.">
            <div className="flex gap-2">
              <input className="field" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="off" />
              <button
                className="btn shrink-0 bg-stock-ink px-4 text-white"
                disabled={busy || !newPw}
                onClick={() => run(() => repo.resetStudentPassword(student.id, newPw), () => onDone('비밀번호를 재발급했어요'))}
              >
                재발급
              </button>
            </div>
          </Label>
          <button
            className="btn w-full border border-stock-line bg-white py-2.5 text-stock-ink2"
            disabled={busy}
            onClick={() =>
              confirm(`${student.name}의 결제 PIN을 0000으로 되돌리고 잠금을 풀까요?`) &&
              run(() => repo.resetStudentPin(student.id), () => onDone('PIN을 0000으로 초기화했어요'))
            }
          >
            🔑 결제 PIN 초기화 (0000) · 잠금 해제
          </button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  )
}

/** 직업·청소구역 편집. 직업: 이름, 원래 이름, 월급(법의 정책 값), 권한 묶음. 청소구역: 이름만 (월급은 시민의무 수당) */
function PositionsModal({
  positions,
  active,
  policies,
  onClose,
  onChanged,
}: {
  positions: Position[]
  active: PositionAssignment[]
  policies: Policies
  onClose: () => void
  onChanged: () => void
}) {
  const [editing, setEditing] = useState<(Omit<Position, 'id'> & { id?: string }) | null>(null)
  const [newDuty, setNewDuty] = useState('')
  const { run, busy, error } = useAction()
  const jobs = positions.filter((p) => !p.isDuty)
  const duties = positions.filter((p) => p.isDuty)
  const holdersOf = (id: string) => active.filter((a) => a.positionId === id).length

  const addDuty = () => {
    const name = newDuty.trim()
    if (!name) return
    void run(
      () => repo.savePosition({ name, permissions: [], isDuty: true, salaryPolicy: 'salary.duty' }),
      () => {
        setNewDuty('')
        onChanged()
      },
    )
  }
  const remove = (p: Position) =>
    confirm(`${p.name}${p.isDuty ? ' 청소구역' : ' 직업'}을 지울까요?`) && run(() => repo.deletePosition(p.id), () => onChanged())

  const save = () =>
    editing &&
    run(
      () => repo.savePosition(editing),
      () => {
        setEditing(null)
        onChanged()
      },
    )

  const toggle = (k: Permission) =>
    editing &&
    setEditing({ ...editing, permissions: editing.permissions.includes(k) ? editing.permissions.filter((x) => x !== k) : [...editing.permissions, k] })

  return (
    <Modal title={editing ? (editing.isDuty ? '청소구역 고치기' : editing.id ? '직업 고치기' : '새 직업') : '직업·청소구역'} onClose={onClose} wide>
      {editing ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text={editing.isDuty ? '청소구역 이름' : '직업 이름'}>
              <input className="field" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Label>
            {!editing.isDuty && (
              <Label text="원래 부르던 이름 (선택)">
                <input className="field" value={editing.alias ?? ''} onChange={(e) => setEditing({ ...editing, alias: e.target.value })} />
              </Label>
            )}
          </div>
          {!editing.isDuty && (
          <Label text="월급" hint="월급 금액은 공무원 보수법의 정책 값이에요. 법전에서 바꿀 수 있어요.">
            <select
              className="field"
              value={editing.salaryPolicy ?? ''}
              onChange={(e) => setEditing({ ...editing, salaryPolicy: (e.target.value || undefined) as SalaryPolicyKey | undefined })}
            >
              <option value="">월급 없음</option>
              {SALARY_POLICY_KEYS.map((k) => (
                <option key={k} value={k}>
                  {POLICY_DEFS[k].label} — {formatPolicy(k, policies[k])}
                </option>
              ))}
            </select>
          </Label>
          )}
          {!editing.isDuty && (
          <div className="space-y-3">
            {PERMISSION_GROUPS.map((g) => (
              <fieldset key={g.name}>
                <legend className="mb-1 text-xs font-black text-stock-ink3">{g.name}</legend>
                <div className="grid gap-1 sm:grid-cols-2">
                  {g.keys.map((k) => (
                    <label key={k} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-stock-sub">
                      <input type="checkbox" className="h-4 w-4" checked={editing.permissions.includes(k)} onChange={() => toggle(k)} />
                      {PERMISSIONS[k]}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <button className="btn flex-1 bg-stock-sub2 py-3 text-stock-ink2" onClick={() => setEditing(null)}>
              취소
            </button>
            <button className="btn flex-[2] bg-gov-blue py-3 text-white" disabled={busy} onClick={save}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <ErrorText>{error}</ErrorText>
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="font-black text-gov-blue">💼 직업 ({jobs.length})</h4>
              <button className="btn bg-gov-blue px-3 py-1.5 text-sm text-white" onClick={() => setEditing({ name: '', permissions: [] })}>
                + 새 직업
              </button>
            </div>
            <p className="mb-2 text-xs text-stock-ink4">대통령, 장관, 은행 총재처럼 권한과 월급이 있는 일이에요.</p>
            <ul className="space-y-2">
              {jobs.map((p) => (
                <li key={p.id} className="rounded-xl bg-stock-sub p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      {p.name}
                      {p.alias && <span className="ml-1 text-xs text-stock-ink4">({p.alias})</span>}
                      <span className="ml-2 text-xs font-bold text-stock-ink3">
                        월급 {p.salaryPolicy ? formatPolicy(p.salaryPolicy, policies[p.salaryPolicy]) : '없음'} · {holdersOf(p.id)}명
                      </span>
                    </span>
                    <span className="flex gap-1">
                      <button className="btn bg-white px-3 py-1 text-xs text-stock-ink2" onClick={() => setEditing(p)}>
                        고치기
                      </button>
                      <button className="btn bg-white px-3 py-1 text-xs text-up" disabled={busy} onClick={() => remove(p)}>
                        지우기
                      </button>
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stock-ink3">{p.permissions.map((k) => PERMISSIONS[k]).join(' · ') || '권한 없음'}</p>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h4 className="mb-1 font-black text-gov-blue">🧹 청소구역 ({duties.length})</h4>
            <p className="mb-2 text-xs text-stock-ink4">
              시민의무예요. 맡은 학생은 월급에 시민의무 수당({formatPolicy('salary.duty', policies['salary.duty'])})이 더해지고, 환경부 장관이 배정할 수 있어요.
            </p>
            <div className="mb-2 flex gap-2">
              <input
                className="field"
                placeholder="새 청소구역 이름 (예: 창문, 신발장)"
                value={newDuty}
                onChange={(e) => setNewDuty(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addDuty()}
              />
              <button className="btn shrink-0 bg-gov-blue px-4 text-sm text-white" disabled={busy || !newDuty.trim()} onClick={addDuty}>
                추가
              </button>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {duties.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-stock-sub px-3 py-2">
                  <span className="font-bold">
                    {p.name}
                    <span className="ml-2 text-xs font-bold text-stock-ink3">{holdersOf(p.id)}명</span>
                  </span>
                  <span className="flex gap-1">
                    <button className="btn bg-white px-3 py-1 text-xs text-stock-ink2" onClick={() => setEditing(p)}>
                      이름 바꾸기
                    </button>
                    <button className="btn bg-white px-3 py-1 text-xs text-up" disabled={busy} onClick={() => remove(p)}>
                      지우기
                    </button>
                  </span>
                </li>
              ))}
              {duties.length === 0 && <li className="text-sm text-stock-ink4">아직 청소구역이 없어요.</li>}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  )
}
