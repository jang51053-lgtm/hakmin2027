import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { USING_MOCK } from '../data'
import { needsFirstTeacher } from '../data/supabase/supabaseRepository'
import { FirstSetup } from './FirstSetup'

/** 로그인 (v2026 증권 앱 로그인 화면 형식, D-006·D-025) */
export function LoginPage() {
  const { session, signIn } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'student' | 'teacher'>('student')
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // 선생님 계정이 하나도 없으면 로그인 대신 처음 설정 화면
  const [firstSetup, setFirstSetup] = useState(false)

  useEffect(() => {
    if (USING_MOCK) return
    needsFirstTeacher().then(setFirstSetup, () => setFirstSetup(false))
  }, [])

  if (session) return <Navigate to="/" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !pw) return setError(mode === 'student' ? '아이디와 비밀번호를 입력하세요.' : '이메일과 비밀번호를 입력하세요.')
    setBusy(true)
    setError('')
    try {
      await signIn(id, pw)
      navigate('/')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="flex min-h-dvh items-center justify-center p-6"
      style={{ background: 'linear-gradient(160deg, #002244 0%, #0b3a63 44%, #f2f4f6 44.1%)' }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-white">
          <div className="mb-2 text-5xl">🏛️</div>
          <h1 className="text-2xl font-black">학민 2027</h1>
          <p className="text-xs font-bold text-gov-gold">학민정부 · 학민증권 · 성장</p>
        </div>

        {firstSetup ? (
          <FirstSetup
            onCreated={async (email, password) => {
              await signIn(email, password)
              navigate('/')
            }}
          />
        ) : (
        <form className="card space-y-3 p-6" onSubmit={submit}>
          <div className="mb-1 grid grid-cols-2 gap-1 rounded-xl bg-stock-sub2 p-1 text-sm font-bold">
            {(['student', 'teacher'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m)
                  setError('')
                }}
                className={`rounded-lg py-2 transition ${mode === m ? 'bg-white text-gov-blue shadow-sm' : 'text-stock-ink3'}`}
              >
                {m === 'student' ? '🙂 학생' : '👩‍🏫 선생님'}
              </button>
            ))}
          </div>

          <input
            className="field"
            inputMode={mode === 'student' ? 'numeric' : 'email'}
            autoComplete="username"
            placeholder={mode === 'student' ? '아이디 (예: 2701)' : '이메일'}
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            placeholder="비밀번호"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          {error && <p className="text-sm font-bold text-up">{error}</p>}
          <button type="submit" disabled={busy} className="btn w-full bg-gov-blue py-3.5 text-base text-white">
            {busy ? '확인 중…' : '로그인'}
          </button>
          <p className="pt-1 text-center text-[11px] text-stock-ink4">
            이 태블릿에서는 로그인 상태가 유지돼요. 친구 태블릿에서는 꼭 로그아웃하세요.
          </p>
        </form>
        )}

        <p className="mt-4 text-center text-[11px] text-stock-ink4">
          학민의 돈(원)은 수업용 가상화폐예요. 실제 돈으로 바꿀 수 없어요.
        </p>
      </div>
    </div>
  )
}
