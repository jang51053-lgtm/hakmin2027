import type { ReactNode } from 'react'

/** 학민정부 카드 (v2026 정부 앱: 흰 카드, 남색 제목) */
export function GovCard({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-gray-100 bg-white p-5 shadow-sm ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="text-lg font-black text-gov-blue">{title}</h3>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function GovButton({
  children,
  onClick,
  tone = 'blue',
  disabled,
  small,
}: {
  children: ReactNode
  onClick?: () => void
  tone?: 'blue' | 'gold' | 'ghost' | 'red' | 'green'
  disabled?: boolean
  small?: boolean
}) {
  const cls = {
    blue: 'bg-gov-blue text-white',
    gold: 'bg-gov-gold text-gov-blue',
    ghost: 'bg-white text-gov-blue ring-1 ring-gray-200',
    red: 'bg-white text-up ring-1 ring-red-200',
    green: 'bg-emerald-600 text-white',
  }[tone]
  return (
    <button className={`btn ${small ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'} ${cls}`} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-gray-400">{children}</p>
