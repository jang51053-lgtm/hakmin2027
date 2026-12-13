import { useAuth } from '../../auth/useAuth'
import { Planned } from '../../components/Planned'
import { UserChip } from '../../components/UserChip'

/** 성장 (D-023, D-024) — 가볍게. 오프라인 환경판의 나무 카드 형식을 따른다. */
export function GrowthSpace() {
  const { session } = useAuth()
  const name = session?.name ?? ''

  return (
    <div className="min-h-dvh bg-wood-t">
      <header className="bg-wood text-white shadow-lg">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-white/10 p-2 text-xl">🌱</div>
            <div>
              <h1 className="text-2xl font-black">성장</h1>
              <p className="text-xs font-medium text-wood-t/80">12칸을 채우면 레벨업!</p>
            </div>
          </div>
          <UserChip tone="wood" />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {session?.role === 'student' && <GrowthCardPreview name={name} />}
        <Planned
          tone="wood"
          refs="D-024"
          title="🪵 성장 카드"
          items={[
            '캐릭터 · 이름 · 재능(미술·체육·학습·봉사) · 현재 레벨 · 12칸',
            '출석(교사 전원 체크) · 과제(교육부 장관 확인) · 수업 미션(교사 지급)',
            '레벨업 보상과 10레벨 보너스는 교사 설정, 새로 발행되는 돈',
          ]}
        />
        <Planned tone="wood" refs="D-023" title="💌 칭찬 게시판 · 2D 캐릭터" items={['2D 캐릭터 에셋은 별도 제작서로 나중에']} />
      </main>
    </div>
  )
}

/** 디자인 미리보기용 빈 카드 (데이터 연결 전) */
function GrowthCardPreview({ name }: { name: string }) {
  const filled = 0
  return (
    <section
      className="grid gap-4 rounded-3xl p-4 shadow-lg sm:grid-cols-[160px_1fr]"
      style={{ background: 'linear-gradient(135deg, #5a3d26, #7a5536)' }}
    >
      <div className="flex flex-col items-center justify-between rounded-2xl bg-[#f3e6cf] p-3">
        <div className="flex h-28 w-full items-center justify-center rounded-xl bg-white/60 text-5xl">🧑‍🎨</div>
        <span className="mt-2 rounded-full bg-[#e0b54a] px-4 py-1 text-sm font-black text-wood-d">{name}</span>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-[#c9a27a] bg-white text-wood-d">
            <span className="text-[10px] font-bold">LV</span>
            <span className="text-xl font-black leading-none">0</span>
          </div>
          <span className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-bold text-white">재능: 준비 중</span>
        </div>
        <div className="grid grid-cols-6 gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <div
              key={i}
              className={`h-9 rounded-lg border-2 ${
                i < filled ? 'border-[#e0b54a] bg-[#e0b54a]' : 'border-[#c9a27a]/60 bg-[#e9d6b8]/80'
              }`}
              aria-label={`${i + 1}번째 칸`}
            />
          ))}
        </div>
        <p className="text-xs font-bold text-white/80">{filled} / 12칸</p>
      </div>
    </section>
  )
}
