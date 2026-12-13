import { useEffect, type ReactNode } from 'react'

/** 가운데 뜨는 창. 바깥을 누르거나 Esc로 닫는다. */
export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-3 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card max-h-[90dvh] w-full overflow-y-auto p-5 ${wide ? 'max-w-3xl' : 'max-w-md'}`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-black">{title}</h2>
          <button className="btn h-9 w-9 bg-stock-sub2 text-stock-ink3" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-up">
      {children}
    </p>
  )
}

export function Label({ text, children, hint }: { text: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold text-stock-ink3">{text}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-stock-ink4">{hint}</span>}
    </label>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-black text-gov-blue">{children}</h2>
      {right}
    </div>
  )
}

/** 작은 알약 모양 표시 */
export function Pill({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'blue' | 'gold' | 'red' }) {
  const cls = {
    gray: 'bg-stock-sub2 text-stock-ink2',
    green: 'bg-brand-t text-brand-d',
    blue: 'bg-blue-50 text-gov-blue',
    gold: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-up',
  }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${cls}`}>{children}</span>
}

/** 바로 사라지는 짧은 안내 */
export function Toast({ text }: { text: string }) {
  if (!text) return null
  return (
    <div role="status" className="fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-stock-ink px-5 py-2.5 text-sm font-bold text-white shadow-lg">
      {text}
    </div>
  )
}
