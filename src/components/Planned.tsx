/** 아직 만들지 않은 기능 자리. 어떤 결정(D-xxx)에 따라 만들지 적어 둔다. */
export function Planned({
  title,
  items,
  refs,
  tone = 'stock',
}: {
  title: string
  items: string[]
  refs: string
  tone?: 'gov' | 'stock' | 'wood'
}) {
  const accent =
    tone === 'gov' ? 'border-gov-gold/60 text-gov-blue' : tone === 'wood' ? 'border-wood/40 text-wood-d' : 'border-brand-line text-brand-d'
  return (
    <section className={`rounded-2xl border-2 border-dashed bg-white/70 p-5 ${accent}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-black">{title}</h3>
        <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[11px] font-bold text-stock-ink3">준비 중 · {refs}</span>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-stock-ink2">
        {items.map((it) => (
          <li key={it} className="flex gap-2">
            <span aria-hidden>•</span>
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
