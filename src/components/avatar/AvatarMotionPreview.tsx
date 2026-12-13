import { useEffect, useState } from 'react'
import { AvatarRig } from './AvatarRig'

const strideDuration = 780
const sampleStride = Math.PI / 2
const jumpDuration = 650

export function AvatarMotionPreview() {
  const [running, setRunning] = useState(false)
  const [jumping, setJumping] = useState(false)
  const [joints, setJoints] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    function updateMotion() {
      setReducedMotion(preference.matches)
    }
    preference.addEventListener('change', updateMotion)
    return () => preference.removeEventListener('change', updateMotion)
  }, [])

  useEffect(() => {
    if (reducedMotion) {
      if (!jumping) return
      const timer = window.setTimeout(() => setJumping(false), jumpDuration)
      return () => window.clearTimeout(timer)
    }
    if (!running && !jumping) return

    let frame = 0
    let start: number | undefined

    function tick(now: number) {
      start ??= now
      const time = now - start
      if (jumping && time >= jumpDuration) {
        setElapsed(0)
        setJumping(false)
        return
      }
      setElapsed(time)
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [jumping, reducedMotion, running])

  const phase = reducedMotion ? sampleStride : sampleStride + (elapsed % strideDuration) / strideDuration * 2 * Math.PI
  const jumpProgress = reducedMotion ? 0.5 : elapsed / jumpDuration

  return (
    <section aria-labelledby="avatar-motion-title" className="card grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_220px]">
      <div className="h-56 overflow-hidden rounded-2xl border border-[#e9dfd0] bg-[#f1e9db] sm:h-64">
        <AvatarRig phase={running && !jumping ? phase : null} jumpProgress={jumping ? jumpProgress : null} joints={joints} />
      </div>
      <div className="flex flex-col justify-center gap-3">
        <h2 id="avatar-motion-title" className="text-lg font-black text-gov-blue">내 아바타</h2>
        <div role="group" aria-label="아바타 움직임" className="grid grid-cols-2 gap-2 text-sm">
          <button type="button" onClick={() => {
            setElapsed(0)
            setRunning(!running)
          }} disabled={jumping} className="btn min-h-11 bg-gov-blue px-2 text-white">
            {running ? '멈추기' : '달리기'}
          </button>
          <button type="button" onClick={() => {
            setElapsed(0)
            setJumping(true)
          }} disabled={jumping} className="btn min-h-11 bg-stock-sub2 px-2 text-gov-blue">
            점프
          </button>
        </div>
        {import.meta.env.DEV && (
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold text-wood-d">
            <input type="checkbox" checked={joints} onChange={(event) => setJoints(event.target.checked)} className="size-4 accent-[#715031]" />
            관절 표시
          </label>
        )}
      </div>
    </section>
  )
}
