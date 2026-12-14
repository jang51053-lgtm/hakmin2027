import { useState } from 'react'
import { createFirstTeacher } from '../data/supabase/supabaseRepository'

/** 처음 설정: 선생님 계정이 하나도 없을 때만 로그인 화면 대신 나온다 */
export function FirstSetup({ onCreated }: { onCreated: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.includes('@')) return setError('이메일 주소를 입력해 주세요.')
    if (pw.length < 8) return setError('비밀번호는 8자 이상으로 정해 주세요.')
    if (pw !== pw2) return setError('비밀번호 두 칸이 서로 달라요.')
    setBusy(true)
    setError('')
    try {
      await createFirstTeacher(email.trim(), pw)
      await onCreated(email.trim(), pw)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="card space-y-3 p-6" onSubmit={submit}>
      <div>
        <h2 className="text-lg font-black text-gov-blue">👩‍🏫 처음 설정</h2>
        <p className="mt-1 text-xs leading-relaxed text-stock-ink3">
          아직 선생님 계정이 없어요. 여기서 만든 계정이 이 반의 선생님 계정이 돼요.
          <br />
          만들고 나면 이 화면은 다시 나오지 않아요.
        </p>
      </div>
      <input
        className="field"
        type="email"
        inputMode="email"
        autoComplete="username"
        placeholder="선생님 이메일 (로그인 아이디로 써요)"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        className="field"
        type="password"
        autoComplete="new-password"
        placeholder="비밀번호 (8자 이상)"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
      />
      <input
        className="field"
        type="password"
        autoComplete="new-password"
        placeholder="비밀번호 한 번 더"
        value={pw2}
        onChange={(e) => setPw2(e.target.value)}
      />
      {error && <p className="text-sm font-bold text-up">{error}</p>}
      <button type="submit" disabled={busy} className="btn w-full bg-gov-blue py-3.5 text-base text-white">
        {busy ? '만드는 중…' : '선생님 계정 만들기'}
      </button>
      <p className="text-center text-[11px] text-stock-ink4">확인 메일은 보내지 않아요. 비밀번호는 잘 기억해 두세요.</p>
    </form>
  )
}
