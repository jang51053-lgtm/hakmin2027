import { useAuth } from '../auth/useAuth'
import { repo } from '../data'
import type { Permission } from '../data/types'
import { useData } from './useData'

/** 지금 사용자가 할 수 있는 일. 교사는 모두. 화면의 버튼 숨김용 (진짜 검사는 데이터 창구에서) */
export function usePermissions() {
  const { session } = useAuth()
  const { state } = useData(() => repo.getMyPermissions(), [session?.role === 'student' ? session.studentId : session?.role])
  const perms = state.status === 'ok' ? state.data : []
  return {
    isTeacher: session?.role === 'teacher',
    studentId: session?.role === 'student' ? session.studentId : undefined,
    can: (p: Permission) => session?.role === 'teacher' || perms.includes(p),
    ready: state.status === 'ok',
  }
}
