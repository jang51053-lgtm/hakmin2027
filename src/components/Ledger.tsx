import { CATEGORY_LABEL, type AccountRef, type LedgerTransaction, type Student } from '../data/types'
import { shortDate, signedWon, won } from '../lib/format'

function accountLabel(ref: AccountRef, students?: Map<string, Student>) {
  if (ref.kind === 'treasury') return '국고'
  if (ref.kind === 'issuance') return '새로 발행'
  if (ref.kind === 'market') return '주식시장'
  if (ref.kind === 'deposit') return '정기예금'
  if (ref.kind === 'escrow') return '의뢰 보관금'
  if (ref.kind === 'party') return '정당 계정'
  const st = students?.get(ref.studentId)
  return st ? `${st.name}(${st.loginId})` : '학생'
}

/**
 * 거래 목록
 * - perspective가 있으면 그 계좌 기준으로 +/-를 보여 준다 (학생 지갑, 국고)
 * - 없으면 "보낸 곳 → 받은 곳"과 금액을 보여 준다 (전체 원장)
 */
export function LedgerList({
  items,
  perspective,
  students,
  empty = '아직 거래가 없어요.',
}: {
  items: LedgerTransaction[]
  perspective?: AccountRef
  students?: Map<string, Student>
  empty?: string
}) {
  if (items.length === 0) return <p className="py-8 text-center text-sm text-stock-ink4">{empty}</p>
  return (
    <ul>
      {items.map((t) => {
        const incoming =
          perspective &&
          t.to.kind === perspective.kind &&
          (t.to.kind !== 'student' || (perspective.kind === 'student' && t.to.studentId === perspective.studentId)) &&
          (t.to.kind !== 'party' || (perspective.kind === 'party' && t.to.partyId === perspective.partyId))
        const amount = perspective ? (incoming ? t.amount : -t.amount) : t.amount
        return (
          <li key={t.id} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 border-b border-stock-sub2 py-3 last:border-0">
            <span className="text-xs font-bold text-stock-ink4">{shortDate(t.at)}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-stock-ink2">{t.reason}</span>
              <span className="block truncate text-[11px] text-stock-ink4">
                {CATEGORY_LABEL[t.category]}
                {!perspective && ` · ${accountLabel(t.from, students)} → ${accountLabel(t.to, students)}`}
                {perspective && !incoming && t.to.kind !== 'student' && ` · ${withRo(accountLabel(t.to, students))}`}
                {perspective && incoming && t.from.kind !== 'student' && ` · ${accountLabel(t.from, students)}에서`}
                {t.by && ` · 처리 ${t.by}`}
              </span>
            </span>
            <span className={`text-sm font-black ${!perspective ? 'text-stock-ink' : amount >= 0 ? 'text-brand-d' : 'text-stock-ink'}`}>
              {perspective ? signedWon(amount) : won(amount)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** '국고로' / '주식시장으로' — 받침이 있으면(ㄹ 받침 제외) '으로' */
function withRo(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  if (code < 0 || code > 11171) return `${word}로`
  const jong = code % 28
  return jong === 0 || jong === 8 ? `${word}로` : `${word}으로`
}
