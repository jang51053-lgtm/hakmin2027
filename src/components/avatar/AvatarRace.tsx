import { useEffect, useState, type ReactNode } from 'react'
import type { AvatarAppearance } from '../../data/avatar'
import { AvatarRig } from './AvatarRig'

export type RaceRunner = { id: string; name: string; avatar?: AvatarAppearance }

const duration = 2600

export function AvatarRace({ runners, winners, children }: { runners: RaceRunner[]; winners: string[]; children: ReactNode }) {
  const [elapsed, setElapsed] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? duration : 0)

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    if (preference.matches) return
    let frame = 0
    let started: number | undefined
    let lastUpdate = -50

    function animate(time: number) {
      started ??= time
      const elapsed = Math.min(time - started, duration)
      if (elapsed - lastUpdate >= 50 || elapsed === duration) {
        lastUpdate = elapsed
        setElapsed(elapsed)
      }
      if (elapsed < duration) frame = requestAnimationFrame(animate)
    }

    function reduceMotion() {
      if (!preference.matches) return
      cancelAnimationFrame(frame)
      setElapsed(duration)
    }

    frame = requestAnimationFrame(animate)
    preference.addEventListener('change', reduceMotion)
    return () => {
      cancelAnimationFrame(frame)
      preference.removeEventListener('change', reduceMotion)
    }
  }, [])

  return (
    <>
      <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl bg-[#f6eede] p-2" aria-label="참가 아바타 달리기">
        {runners.map((runner, index) => {
        const winner = winners.includes(runner.id)
        const finish = winner ? 2100 : 2850 + (index % 5) * 105
        const progress = Math.min(elapsed / finish, 1)
        const running = elapsed > 0 && elapsed < duration && progress < 1
        return (
          <div key={runner.id} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2 text-xs sm:grid-cols-[100px_minmax(0,1fr)]">
            <span className="truncate text-left font-bold" title={runner.name}>{runner.name}{winner && elapsed === duration ? ' 🏅' : ''}</span>
            <div className="relative h-15 overflow-hidden rounded-md border-b border-dashed border-[#bba58b] bg-[#eaddc8]">
              <span className="absolute top-0 right-1 bottom-0 border-r-2 border-dashed border-[#83634d]" aria-hidden="true" />
              <div className="absolute inset-y-0 right-1 left-0">
                <div className="absolute top-0 bottom-0 w-15" style={{ left: `calc(${progress * 100}% - ${progress * 60}px)` }}>
                  <AvatarRig appearance={runner.avatar} phase={running ? (elapsed / 780) * 2 * Math.PI : null} track={false} />
                </div>
              </div>
            </div>
          </div>
        )
        })}
      </div>
      {elapsed === duration ? <div role="status">{children}</div> : <p className="text-sm text-stock-ink3">아바타가 달리는 중이에요.</p>}
    </>
  )
}
