import type { ReactNode } from 'react'
import { AvatarRig } from '../../components/avatar/AvatarRig'
import type { GrowthCard } from '../../data/types'

const TALENT_ICON: Record<string, string> = { 미술: '🎨', 체육: '⚽', 학습: '📚', 봉사: '🤝' }

/**
 * 성장 카드 (D-024): 캐릭터 · 이름 · 재능 · 레벨(동그란 액자) · 12칸.
 * 캐릭터 자리는 GPT 아바타 초안(AvatarRig)을 쓴다. 에셋이 나오면 avatar 슬롯만 바꾸면 된다.
 */
export function GrowthCardView({ card, slots, big, avatar, footer }: { card: GrowthCard; slots: number; big?: boolean; avatar?: ReactNode; footer?: ReactNode }) {
  return (
    <section
      className={`grid gap-3 rounded-3xl shadow-lg ${big ? 'p-5 sm:grid-cols-[180px_1fr]' : 'p-3 grid-cols-[88px_1fr]'}`}
      style={{ background: 'linear-gradient(135deg, #5a3d26, #7a5536)' }}
    >
      <div className={`flex flex-col items-center justify-between rounded-2xl bg-[#f3e6cf] ${big ? 'p-3' : 'p-1.5'}`}>
        <div className={`w-full overflow-hidden rounded-xl bg-white/60 ${big ? 'h-32' : 'h-16'}`}>{avatar ?? <AvatarRig portrait />}</div>
        <span className={`mt-1.5 max-w-full truncate rounded-full bg-[#e0b54a] font-black text-wood-d ${big ? 'px-4 py-1 text-sm' : 'px-2 py-0.5 text-[11px]'}`}>{card.name}</span>
      </div>
      <div className={`flex flex-col ${big ? 'gap-4' : 'gap-2'}`}>
        <div className="flex items-center gap-2">
          <div
            className={`flex shrink-0 flex-col items-center justify-center rounded-full border-4 border-[#c9a27a] bg-white text-wood-d ${big ? 'h-16 w-16' : 'h-11 w-11'}`}
            title={`${card.level}레벨`}
          >
            <span className={`font-bold ${big ? 'text-[10px]' : 'text-[8px]'}`}>LV</span>
            <span className={`font-black leading-none ${big ? 'text-xl' : 'text-sm'}`}>{card.level}</span>
          </div>
          <span className={`rounded-lg bg-white/15 font-bold text-white ${big ? 'px-3 py-1.5 text-sm' : 'px-2 py-1 text-[11px]'}`}>
            {card.talent ? `${TALENT_ICON[card.talent] ?? ''} ${card.talent}` : '재능 미정'}
          </span>
        </div>
        <div className={`grid grid-cols-6 ${big ? 'gap-2' : 'gap-1'}`}>
          {Array.from({ length: slots }, (_, i) => (
            <div
              key={i}
              className={`rounded-md border-2 ${big ? 'h-9' : 'h-4'} ${i < card.filled ? 'border-[#e0b54a] bg-[#e0b54a]' : 'border-[#c9a27a]/60 bg-[#e9d6b8]/80'}`}
              aria-label={`${i + 1}번째 칸 ${i < card.filled ? '채움' : '빈칸'}`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p className={`font-bold text-white/80 ${big ? 'text-xs' : 'text-[10px]'}`}>
            {card.filled} / {slots}칸
          </p>
          <span className="flex gap-1">
            {card.attendedToday && <Badge big={big}>출석</Badge>}
            {card.homeworkToday && <Badge big={big}>과제</Badge>}
          </span>
        </div>
        {footer}
      </div>
    </section>
  )
}

function Badge({ children, big }: { children: ReactNode; big?: boolean }) {
  return <span className={`rounded-full bg-[#e0b54a]/90 font-black text-wood-d ${big ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 text-[9px]'}`}>{children}</span>
}
