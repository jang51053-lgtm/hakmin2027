import { useCallback, useState } from 'react'

/**
 * 버튼으로 하는 쓰기 작업 (저장, 지급 등)
 * 처리 중에는 busy가 true라 버튼을 막을 수 있고, 실패하면 error에 이유가 남는다.
 * 성공하면 onOk가 결과값과 함께 불린다.
 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = useCallback(async <T,>(fn: () => Promise<T>, onOk?: (value: T) => void): Promise<boolean> => {
    setBusy(true)
    setError('')
    try {
      const value = await fn()
      onOk?.(value)
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  return { busy, error, setError, run }
}
