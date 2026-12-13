import type { ReactNode } from 'react'
import type { DataState } from '../lib/useData'

/**
 * 읽기 상태 표시 (D-007 원칙 4)
 * 실패했을 때 빈 화면이나 0원을 보여 주지 않고 "연결 확인 중"으로 알린다.
 */
export function DataView<T>({
  state,
  onRetry,
  children,
  tone = 'light',
}: {
  state: DataState<T>
  onRetry?: () => void
  children: (data: T) => ReactNode
  tone?: 'light' | 'dark'
}) {
  if (state.status === 'loading') {
    return (
      <div className="flex items-center justify-center gap-3 py-10" role="status">
        <span className="h-6 w-6 animate-spin rounded-full border-4 border-current border-t-transparent opacity-60" />
        <span className={`text-sm font-bold ${tone === 'dark' ? 'text-white/80' : 'text-stock-ink3'}`}>불러오는 중…</span>
      </div>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center" role="alert">
        <p className="font-bold text-amber-800">연결을 확인하고 있어요</p>
        <p className="mt-1 text-sm text-amber-700">
          정보를 불러오지 못했어요. 내 계좌와 기록은 그대로 있으니 걱정하지 마세요.
        </p>
        <p className="mt-1 text-xs text-amber-600">{state.error.message}</p>
        {onRetry && (
          <button className="btn mt-3 bg-amber-500 px-4 py-2 text-sm text-white" onClick={onRetry}>
            다시 불러오기
          </button>
        )}
      </div>
    )
  }
  return <>{children(state.data)}</>
}
