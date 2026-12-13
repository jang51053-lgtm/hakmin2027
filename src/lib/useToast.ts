import { useCallback, useEffect, useRef, useState } from 'react'

/** 2초 동안 보이는 짧은 안내 문구 */
export function useToast() {
  const [text, setText] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((t: string) => {
    window.clearTimeout(timer.current)
    setText(t)
    timer.current = window.setTimeout(() => setText(''), 2000)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { text, show }
}
