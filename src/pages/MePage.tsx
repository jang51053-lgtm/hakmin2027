import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { DataView } from '../components/DataView'
import { AvatarEditor } from '../components/avatar/AvatarEditor'
import { UserChip } from '../components/UserChip'
import { ErrorText, Label, Pill, Toast } from '../components/ui'
import { repo } from '../data'
import { formatPolicy } from '../data/policies'
import { PERMISSIONS } from '../data/types'
import { shortDate } from '../lib/format'
import { useAction } from '../lib/useAction'
import { useData } from '../lib/useData'
import { useToast } from '../lib/useToast'

/** 내 정보: 직책·권한 확인, 비밀번호·결제 PIN 바꾸기 (D-006, D-009, D-025) */
export function MePage() {
  const { session } = useAuth()
  const { state, reload } = useData(async () => {
    const [account, policies] = await Promise.all([repo.getMyAccount(), repo.getPolicies()])
    return { account, policies }
  })
  const toast = useToast()
  if (session?.role !== 'student') return <Navigate to="/" replace />

  return (
    <div className="min-h-dvh bg-gov-light">
      <header className="bg-gov-blue text-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-xl font-black">🙂 내 정보</h1>
            <p className="text-xs font-medium text-gov-gold">
              {session.name} · {session.loginId}
            </p>
          </div>
          <UserChip tone="gov" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <AvatarEditor key={session.studentId} studentId={session.studentId} />
        <DataView state={state} onRetry={reload}>
          {({ account, policies }) => (
            <>
              {(account.mustChangePassword || account.pinIsDefault) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-800">
                  {account.mustChangePassword && <p>🔐 선생님이 준 처음 비밀번호를 쓰고 있어요. 나만 아는 비밀번호로 바꿔 주세요.</p>}
                  {account.pinIsDefault && <p>🔑 결제 PIN이 아직 0000이에요. 결제하기 전에 바꿔 주세요.</p>}
                </div>
              )}

              <section className="card p-5">
                <h2 className="mb-3 text-lg font-black text-gov-blue">내 직책</h2>
                <div className="flex flex-wrap gap-2">
                  {account.student.noVote ? <Pill tone="gold">투표권 없음</Pill> : !account.assignments.some((a) => a.position.id === 'president') && <Pill>국회의원</Pill>}
                  {account.assignments.map(({ assignment, position }) => (
                    <Pill key={assignment.id} tone="blue">
                      {position.name}
                      {assignment.scope && ` (${assignment.scope})`} · {shortDate(assignment.startedAt)}부터
                      {position.salaryPolicy && ` · 월급 ${formatPolicy(position.salaryPolicy, policies[position.salaryPolicy])}`}
                    </Pill>
                  ))}
                </div>
                <h3 className="mt-4 mb-2 text-sm font-black text-stock-ink2">내가 할 수 있는 일</h3>
                {account.permissions.length === 0 ? (
                  <p className="text-sm text-stock-ink4">직책을 맡으면 여기에 할 수 있는 일이 생겨요.</p>
                ) : (
                  <ul className="grid gap-1 text-sm text-stock-ink2 sm:grid-cols-2">
                    {account.permissions.map((p) => (
                      <li key={p}>✔️ {PERMISSIONS[p]}</li>
                    ))}
                  </ul>
                )}
              </section>

              <PasswordForm
                onDone={() => {
                  toast.show('비밀번호를 바꿨어요')
                  reload()
                }}
              />
              <PinForm
                pinLocked={account.pinLocked}
                onDone={() => {
                  toast.show('결제 PIN을 바꿨어요')
                  reload()
                }}
              />
            </>
          )}
        </DataView>
      </main>
      <Toast text={toast.text} />
    </div>
  )
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const { run, busy, error, setError } = useAction()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (next !== again) return setError('새 비밀번호 두 번이 서로 달라요.')
    void run(() => repo.changeMyPassword(current, next), () => {
      setCurrent('')
      setNext('')
      setAgain('')
      onDone()
    })
  }

  return (
    <form className="card space-y-3 p-5" onSubmit={submit}>
      <h2 className="text-lg font-black text-gov-blue">로그인 비밀번호 바꾸기</h2>
      <Label text="지금 비밀번호">
        <input className="field" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label text="새 비밀번호 (6자 이상)">
          <input className="field" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Label>
        <Label text="새 비밀번호 한 번 더">
          <input className="field" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Label>
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full bg-gov-blue py-3 text-white" disabled={busy || !current || !next}>
        {busy ? '바꾸는 중…' : '비밀번호 바꾸기'}
      </button>
    </form>
  )
}

function PinForm({ pinLocked, onDone }: { pinLocked: boolean; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [pin, setPin] = useState('')
  const { run, busy, error } = useAction()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    void run(() => repo.changeMyPin(password, pin), () => {
      setPassword('')
      setPin('')
      onDone()
    })
  }

  return (
    <form className="card space-y-3 p-5" onSubmit={submit}>
      <h2 className="text-lg font-black text-brand-d">결제 PIN 바꾸기</h2>
      <p className="text-xs text-stock-ink3">PIN은 상점에서 결제할 때 쓰는 숫자 4자리예요. 잊어버리면 선생님이 0000으로 초기화해 줘요.</p>
      {pinLocked && <p className="text-sm font-bold text-up">PIN을 5번 틀려서 잠겼어요. 선생님께 잠금 해제를 부탁하세요.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Label text="로그인 비밀번호 (본인 확인)">
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Label>
        <Label text="새 PIN (숫자 4자리)">
          <input
            className="field tracking-[0.5em]"
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ''))}
          />
        </Label>
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full bg-brand py-3 text-white" disabled={busy || !password || pin.length !== 4}>
        {busy ? '바꾸는 중…' : 'PIN 바꾸기'}
      </button>
    </form>
  )
}
