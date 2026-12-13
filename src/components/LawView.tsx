import { useState } from 'react'
import { POLICY_DEFS, formatPolicy, splitLawText, type Policies } from '../data/policies'
import type { Law } from '../data/types'
import { shortDate } from '../lib/format'

/** 조항 본문: {정책키} 자리에 현재 값을 강조해서 보여 준다 */
export function LawText({ text, policies }: { text: string; policies: Policies }) {
  return (
    <>
      {splitLawText(text).map((p, i) =>
        p.kind === 'text' ? (
          <span key={i}>{p.text}</span>
        ) : (
          <mark
            key={i}
            title={`정책 값: ${POLICY_DEFS[p.key].label}`}
            className="mx-0.5 rounded-md bg-gov-gold/20 px-1.5 py-0.5 font-black text-gov-blue"
          >
            {formatPolicy(p.key, policies[p.key])}
          </mark>
        ),
      )}
    </>
  )
}

/** 법 한 개: 조항 + 개정 이력 */
export function LawCard({ law, policies, actions }: { law: Law; policies: Policies; actions?: React.ReactNode }) {
  const [showHistory, setShowHistory] = useState(false)
  const isConst = law.kind === 'constitution'
  return (
    <article className={`rounded-xl border bg-white p-5 shadow-sm ${isConst ? 'border-gov-gold/60' : 'border-gray-100'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-black text-gov-blue">
          {isConst ? '📜 ' : '📘 '}
          {law.title}
        </h3>
        <div className="flex items-center gap-2">
          {actions}
          <button className="text-xs font-bold text-stock-ink3 underline" onClick={() => setShowHistory((v) => !v)}>
            개정 이력 {law.revisions.length}
          </button>
        </div>
      </div>
      <ol className="mt-3 space-y-2">
        {law.articles.map((a) => (
          <li key={a.id} className="text-[15px] leading-7 text-gray-700">
            <b className="mr-1 text-gray-900">{a.title}</b>
            <LawText text={a.text} policies={policies} />
          </li>
        ))}
      </ol>
      {law.teacherNote && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">🔒 교사 메모 (학생에게 안 보임): {law.teacherNote}</p>
      )}
      {showHistory && (
        <ul className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-xs text-stock-ink3">
          {[...law.revisions].reverse().map((r, i) => (
            <li key={i}>
              <span className="font-bold">{shortDate(r.at)}</span> · {r.by} · {r.summary}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
