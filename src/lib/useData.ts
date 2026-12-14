import { useCallback, useEffect, useRef, useState } from 'react'
import { DataError } from '../data/repository'

/** 읽다가 로그인이 끊긴 것을 알게 되면 알린다 (AuthProvider가 로그인 화면으로 보낸다) */
export const AUTH_EXPIRED = 'hakmin:auth-expired'

export type DataState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ok'; data: T }

/**
 * 화면을 열 때 필요한 것만 한 번 읽는다 (D-007 원칙 1).
 * 태블릿을 덮었다가 다시 열면(화면이 다시 보이면) 한 번 새로 읽는다 (원칙 3).
 * 실패는 빈 데이터가 아니라 'error' 상태로 돌려준다 (원칙 4).
 */
export function useData<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<DataState<T>>({ status: 'loading' })
  const loadRef = useRef(load)
  const aliveRef = useRef(true)

  useEffect(() => {
    loadRef.current = load
  })

  const reload = useCallback(() => {
    loadRef
      .current()
      .then((data) => aliveRef.current && setState({ status: 'ok', data }))
      .catch((error: Error) => {
        if (error instanceof DataError && error.code === 'auth') window.dispatchEvent(new Event(AUTH_EXPIRED))
        if (aliveRef.current) setState({ status: 'error', error })
      })
  }, [])

  useEffect(() => {
    aliveRef.current = true
    reload()
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      aliveRef.current = false
      document.removeEventListener('visibilitychange', onVisible)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 호출하는 쪽이 넘긴 deps가 바뀔 때만 다시 읽는다
  }, deps)

  /** 화면을 유지한 채 새로 읽는다. 잠깐 실패해도 오류 화면으로 바꾸지 않는다 (자동 새로고침용) */
  const refresh = useCallback(() => {
    loadRef
      .current()
      .then((data) => aliveRef.current && setState({ status: 'ok', data }))
      .catch((error: Error) => {
        if (error instanceof DataError && error.code === 'auth') window.dispatchEvent(new Event(AUTH_EXPIRED))
      })
  }, [])

  return { state, reload, refresh }
}

/**
 * 화면이 보이는 동안 ms마다 조용히 새로 읽는다 (회의·표결처럼 여럿이 함께 보는 화면).
 * 태블릿을 덮어 두면 멈춘다.
 */
export function useAutoRefresh(refresh: () => void, ms: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, ms)
    return () => window.clearInterval(id)
  }, [refresh, ms, enabled])
}
