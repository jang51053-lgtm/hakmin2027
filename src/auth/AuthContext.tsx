import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { repo } from '../data'
import type { Session } from '../data/types'
import { AUTH_EXPIRED } from '../lib/useData'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    // 로그인 유지 (D-006): 저장된 로그인 상태를 불러온다
    repo.getSession().then(setSession, () => setSession(null))
  }, [])

  // 데이터 초기화·다른 탭 로그아웃 등으로 로그인이 끊기면 로그인 화면으로
  useEffect(() => {
    const onExpired = () => setSession(null)
    window.addEventListener(AUTH_EXPIRED, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED, onExpired)
  }, [])

  const signIn = useCallback(async (id: string, password: string) => {
    setSession(await repo.signIn(id, password))
  }, [])

  const signOut = useCallback(async () => {
    await repo.signOut()
    setSession(null)
  }, [])

  return <AuthContext.Provider value={{ session, signIn, signOut }}>{children}</AuthContext.Provider>
}
