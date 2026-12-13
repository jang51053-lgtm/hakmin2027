import { createContext, useContext } from 'react'
import type { Session } from '../data/types'

export interface AuthValue {
  /** undefined = 아직 확인 중 */
  session: Session | null | undefined
  signIn: (id: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth() {
  const v = useContext(AuthContext)
  if (!v) throw new Error('AuthProvider 안에서만 쓸 수 있어요.')
  return v
}
