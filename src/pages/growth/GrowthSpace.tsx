import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DataView } from '../../components/DataView'
import { UserChip } from '../../components/UserChip'
import { ErrorText, Label, Modal, Toast } from '../../components/ui'
import { repo } from '../../data'
import { STAMP_LABEL, TALENTS, type GrowthBoard, type StampResult, type Talent } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'
import { GrowthCardView } from './GrowthCardView'

/** 성장 (D-023, D-024) — 가볍게. 오프라인 환경판의 나무 카드 형식을 따른다. */
export function GrowthSpace() {
  const { can, isTeacher, studentId } = usePermissions()
  const { state, reload } = useData(() => repo.getGrowthBoard())
  const [tool, setTool] = useState<'attendance' | 'homework' | 'mission' | null>(null)
  const [party, setParty] = useState<StampResult['levelUps'] | null>(null)
  const [history, setHistory] = useState<{ id: string; name: string } | null>(null)
  const toast = useToast()
  const done = (r: StampResult) => {
    setTool(null)
    toast.show(`${r.stamped}칸을 채웠어요`)
    if (r.levelUps.length) setParty(r.levelUps)
    reload()
  }

  return (
    <div className="min-h-dvh bg-wood-t">
      <header className="bg-wood text-white shadow-lg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-white/10 p-2 text-xl">🌱</div>
            <div>
              <h1 className="text-2xl font-black">성장</h1>
              <p className="text-xs font-medium text-wood-t/80">12칸을 채우면 레벨업!</p>
            </div>
          </div>
          <UserChip tone="wood" />
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <DataView state={state} onRetry={reload}>
          {(b) => (
            <>
              {(isTeacher || can('growth.homework')) && (
                <WoodBox>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-wood-d">
                      <b>칸 채우기</b> · 출석 1칸 · 과제 1칸 · 수업 미션은 그때그때. 레벨업 보상 {won(b.levelUpReward)}
                      {b.levelUpBonus.map((t) => ` · ${t.fromLevel}레벨부터 ×${t.multiplier}`).join('')} (새로 발행)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {isTeacher && <WoodButton onClick={() => setTool('attendance')}>✅ 오늘 출석 체크</WoodButton>}
                      {can('growth.homework') && <WoodButton onClick={() => setTool('homework')}>📒 과제 확인</WoodButton>}
                      {isTeacher && <WoodButton onClick={() => setTool('mission')}>⭐ 수업 미션</WoodButton>}
                    </div>
                  </div>
                </WoodBox>
              )}
              {studentId && <MyCard b={b} studentId={studentId} onDone={reload} />}
              <section>
                <h2 className="mb-3 text-lg font-black text-wood-d">🪵 우리 반 성장판</h2>
                {isTeacher && <p className="-mt-2 mb-3 text-xs text-wood/70">카드를 누르면 칸 기록을 보고 잘못 채운 칸을 되돌릴 수 있어요.</p>}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {b.cards.map((c) => (
                    isTeacher ? (
                      <button key={c.studentId} className="text-left transition hover:-translate-y-0.5" onClick={() => setHistory({ id: c.studentId, name: c.name })} title="칸 기록 보기">
                        <GrowthCardView card={c} slots={b.slots} />
                      </button>
                    ) : (
                      <GrowthCardView key={c.studentId} card={c} slots={b.slots} />
                    )
                  ))}
                </div>
              </section>
              <PraiseBoard students={b.cards.map((c) => ({ id: c.studentId, name: c.name }))} />
              {history && <HistoryModal student={history} onClose={() => setHistory(null)} onChange={reload} />}
              {tool && <StampModal kind={tool} b={b} onClose={() => setTool(null)} onDone={done} />}
            </>
          )}
        </DataView>
      </main>
      {party && <LevelUpModal ups={party} onClose={() => setParty(null)} />}
      <Toast text={toast.text} />
    </div>
  )
}

function WoodBox({ children }: { children: ReactNode }) {
  return <section className="rounded-2xl border border-wood/20 bg-white p-5 shadow-sm">{children}</section>
}

function WoodButton({ children, onClick, disabled, ghost }: { children: ReactNode; onClick?: () => void; disabled?: boolean; ghost?: boolean }) {
  return (
    <button className={`btn px-4 py-2 text-sm ${ghost ? 'bg-wood-t text-wood-d' : 'bg-wood text-white'}`} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

function MyCard({ b, studentId, onDone }: { b: GrowthBoard; studentId: string; onDone: () => void }) {
  const card = b.cards.find((c) => c.studentId === studentId)
  const { run, busy, error } = useAction()
  if (!card) return null
  const nextReward = (() => {
    const lvl = card.level + 1
    const mult = [...b.levelUpBonus].sort((x, y) => x.fromLevel - y.fromLevel).filter((t) => lvl >= t.fromLevel).at(-1)?.multiplier ?? 1
    return b.levelUpReward * mult
  })()
  return (
    <section className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <GrowthCardView
        card={card}
        slots={b.slots}
        big
        footer={(
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#f3e6cf]">
            <p>{b.slots - card.filled}칸 더 채우면 {card.level + 1}레벨 · 보상 {won(nextReward)}</p>
            <Link to="/me" className="underline underline-offset-4">내 아바타 꾸미기</Link>
          </div>
        )}
      />
      <WoodBox>
        {!card.talent && (
          <div className="mb-4">
            <p className="mb-2 text-sm font-black text-wood-d">내 주요 재능을 골라 주세요 (한 번만)</p>
            <div className="grid grid-cols-2 gap-2">
              {TALENTS.map((t) => (
                <WoodButton key={t} ghost disabled={busy} onClick={() => confirm(`재능을 '${t}'(으)로 정할까요? 나중엔 선생님만 바꿀 수 있어요.`) && run(() => repo.setTalent(studentId, t as Talent), onDone)}>
                  {t}
                </WoodButton>
              ))}
            </div>
            <ErrorText>{error}</ErrorText>
          </div>
        )}
        <h3 className="mb-2 text-sm font-black text-wood-d">최근 채운 칸</h3>
        {b.myStamps.length === 0 ? (
          <p className="text-sm text-gray-400">아직 기록이 없어요.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
            {b.myStamps.map((s) => (
              <li key={s.id} className="flex justify-between gap-2 rounded-lg bg-wood-t px-3 py-1.5">
                <span>
                  {STAMP_LABEL[s.kind]}
                  {s.note && <span className="text-xs text-gray-500"> · {s.note}</span>}
                  {s.levelUp && <b className="ml-1 text-amber-700">🎉 {s.levelUp}레벨!</b>}
                </span>
                <span className="text-xs text-gray-400">{shortDate(s.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </WoodBox>
    </section>
  )
}

const TOOL_TEXT = {
  attendance: { title: '오늘 출석 체크', hint: '모두 출석으로 체크돼 있어요. 결석한 학생만 풀어 주세요. 오늘 이미 체크한 학생은 건너뛰어요.', button: '출석 칸 채우기' },
  homework: { title: '과제 확인', hint: '오늘 과제를 낸 학생을 골라 주세요. 하루 한 칸이에요.', button: '과제 칸 채우기' },
  mission: { title: '수업 미션', hint: '미션을 잘한 학생을 골라 주세요. 여러 번 줄 수 있어요.', button: '미션 칸 채우기' },
} as const

function StampModal({ kind, b, onClose, onDone }: { kind: 'attendance' | 'homework' | 'mission'; b: GrowthBoard; onClose: () => void; onDone: (r: StampResult) => void }) {
  const doneToday = (id: string) => {
    const c = b.cards.find((x) => x.studentId === id)
    return kind === 'attendance' ? c?.attendedToday : kind === 'homework' ? c?.homeworkToday : false
  }
  const [picked, setPicked] = useState<string[]>(() => (kind === 'attendance' ? b.cards.filter((c) => !c.attendedToday).map((c) => c.studentId) : []))
  const [note, setNote] = useState('')
  const { run, busy, error } = useAction()
  const t = TOOL_TEXT[kind]
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
  const submit = () => {
    if (kind === 'attendance') {
      const absent = b.cards.filter((c) => !picked.includes(c.studentId)).map((c) => c.studentId)
      return run(() => repo.checkAttendance(absent), onDone)
    }
    if (kind === 'homework') return run(() => repo.checkHomework(picked), onDone)
    return run(() => repo.giveMission(picked, note), onDone)
  }
  return (
    <Modal title={t.title} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-xs text-gray-500">{t.hint}</p>
        <div className="grid max-h-72 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">
          {b.cards.map((c) => {
            const already = doneToday(c.studentId)
            return (
              <label key={c.studentId} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${already ? 'text-gray-400' : picked.includes(c.studentId) ? 'bg-wood-t font-bold' : ''}`}>
                <input type="checkbox" disabled={already} checked={!!already || picked.includes(c.studentId)} onChange={() => toggle(c.studentId)} />
                {c.number}. {c.name}
                {already && <span className="text-[10px]">(완료)</span>}
              </label>
            )
          })}
        </div>
        {kind === 'mission' && (
          <Label text="무엇을 잘했나요? (선택)">
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 모둠 발표를 잘함" />
          </Label>
        )}
        <ErrorText>{error}</ErrorText>
        <WoodButton disabled={busy || (kind !== 'attendance' && picked.length === 0)} onClick={submit}>
          {t.button} ({kind === 'attendance' ? `${picked.length}명 출석` : `${picked.length}명`})
        </WoodButton>
      </div>
    </Modal>
  )
}

function LevelUpModal({ ups, onClose }: { ups: StampResult['levelUps']; onClose: () => void }) {
  return (
    <Modal title="🎉 레벨업!" onClose={onClose}>
      <div className="space-y-2 py-2 text-center">
        <p className="text-5xl">🎉</p>
        {ups.map((u, i) => (
          <p key={i} className="text-lg font-black text-wood-d">
            {u.name} {u.level}레벨 달성! <span className="text-sm text-amber-700">+{won(u.reward)}</span>
          </p>
        ))}
        <p className="text-xs text-gray-500">보상은 새로 발행되는 돈이에요.</p>
      </div>
    </Modal>
  )
}

/** 칭찬 게시판 — D-020, D-023 */
function PraiseBoard({ students }: { students: { id: string; name: string }[] }) {
  const { isTeacher, studentId } = usePermissions()
  const { state, reload } = useData(() => repo.listPraise())
  const [toId, setToId] = useState('')
  const [text, setText] = useState('')
  const toast = useToast()
  const { run, busy, error } = useAction()
  return (
    <WoodBox>
      <h2 className="mb-3 text-lg font-black text-wood-d">💌 칭찬 게시판</h2>
      {studentId && (
        <div className="mb-4 grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <select className="field" value={toId} onChange={(e) => setToId(e.target.value)} aria-label="칭찬할 친구">
            <option value="">친구 고르기</option>
            {students
              .filter((s) => s.id !== studentId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <input className="field" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="친구의 멋진 점을 적어 주세요" />
          <WoodButton
            disabled={busy || !toId}
            onClick={() =>
              run(() => repo.postPraise(toId, text), () => {
                setText('')
                toast.show('칭찬을 남겼어요')
                reload()
              })
            }
          >
            칭찬하기
          </WoodButton>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      <DataView state={state} onRetry={reload}>
        {(list) =>
          list.length === 0 ? (
            <p className="py-4 text-center text-sm text-gray-400">아직 칭찬이 없어요.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {list.map((p) => (
                <li key={p.id} className="rounded-xl bg-amber-50 p-3 text-sm">
                  <p>
                    <b className="text-wood-d">{p.toName}</b>에게 · <span className="text-gray-500">{p.fromName}</span>
                  </p>
                  <p className="mt-1">{p.text}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-gray-400">
                    <span>{shortDate(p.at)}</span>
                    {(isTeacher || p.mine) && (
                      <button
                        className="underline"
                        onClick={() =>
                          confirm('지울까요?') &&
                          run(() => repo.deletePraise(p.id), () => {
                            toast.show('지웠어요')
                            reload()
                          })
                        }
                      >
                        지우기
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </DataView>
      <Toast text={toast.text} />
    </WoodBox>
  )
}

/** 교사: 한 학생의 칸 기록과 되돌리기 */
function HistoryModal({ student, onClose, onChange }: { student: { id: string; name: string }; onClose: () => void; onChange: () => void }) {
  const { state, reload } = useData(() => repo.listStamps(student.id), [student.id])
  const { run, busy, error } = useAction()
  return (
    <Modal title={`${student.name} 칸 기록`} onClose={onClose}>
      <p className="mb-2 text-xs text-gray-500">마지막 레벨업 뒤에 채운 칸만 되돌릴 수 있어요. 이미 나간 레벨업 보상은 그대로예요.</p>
      <ErrorText>{error}</ErrorText>
      <DataView state={state} onRetry={reload}>
        {(list) =>
          list.length === 0 ? (
            <p className="py-4 text-center text-sm text-gray-400">기록이 없어요.</p>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
              {list.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-wood-t px-3 py-1.5">
                  <span>
                    {STAMP_LABEL[s.kind]}
                    {s.note && <span className="text-xs text-gray-500"> · {s.note}</span>}
                    {s.levelUp && <b className="ml-1 text-amber-700">🎉 {s.levelUp}레벨</b>}
                    <span className="ml-1 text-xs text-gray-400">
                      {shortDate(s.at)} · {s.by}
                    </span>
                  </span>
                  {!s.levelUp && (
                    <button
                      className="shrink-0 text-xs text-red-600 underline disabled:opacity-40"
                      disabled={busy}
                      onClick={() =>
                        confirm(`${STAMP_LABEL[s.kind]} 칸을 되돌릴까요?`) &&
                        run(() => repo.undoStamp(s.id), () => {
                          reload()
                          onChange()
                        })
                      }
                    >
                      되돌리기
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </DataView>
    </Modal>
  )
}
