import { DEFAULT_AVATAR, avatarOption, type AvatarAppearance } from '../../data/avatar'
import { AvatarBackHair, AvatarHead } from './AvatarHead'

type Point = { x: number; y: number }

type Limb = {
  root: Point
  joint: Point
  tip: Point
}

export const AVATAR_FLOOR = 430

const restingNeck = { x: 255, y: 257 }
const armLength = [33, 27] as const
const legLength = [35, 36] as const
const ink = '#49343a'

function offset(point: Point, distance: number, degrees: number): Point {
  const angle = degrees * Math.PI / 180
  return { x: point.x + Math.sin(angle) * distance, y: point.y + Math.cos(angle) * distance }
}

function limb(root: Point, lengths: readonly [number, number], upper: number, bend: number): Limb {
  const joint = offset(root, lengths[0], upper)
  return { root, joint, tip: offset(joint, lengths[1], upper + bend) }
}

function pose(phase: number | null, jumpProgress: number | null) {
  const running = phase !== null
  const swing = running ? Math.sin(phase) : 0
  const stride = running ? Math.cos(phase) : 0
  const lean = running ? 12 : 0
  const jumpArc = jumpProgress === null ? 0 : 4 * jumpProgress * (1 - jumpProgress)
  const farKnee = running ? -19 - 48 * Math.max(0, stride) : -3 - 42 * jumpArc
  const nearKnee = running ? -19 - 48 * Math.max(0, -stride) : 3 - 54 * jumpArc
  const farLeg = limb({ x: 268, y: 331 }, legLength, 4 - 49 * swing + 18 * jumpArc, farKnee)
  const nearLeg = limb({ x: 239, y: 331 }, legLength, -4 + 49 * swing + 29 * jumpArc, nearKnee)
  const farArm = limb({ x: 287 + lean, y: 274 }, armLength, 9 + 49 * swing + 74 * jumpArc, running ? 63 : 32 * jumpArc)
  const nearArm = limb({ x: 224 + lean, y: 274 }, armLength, -11 - 49 * swing - 68 * jumpArc, running ? 63 : -36 * jumpArc)
  const lowestSole = Math.max(farLeg.tip.y, nearLeg.tip.y) + 13
  const lift = 12 * swing ** 2 + 61 * jumpArc

  return {
    neck: { x: restingNeck.x + lean, y: restingNeck.y },
    headTilt: running ? 2.5 * stride : 0,
    farLeg, nearLeg, farArm, nearArm,
    verticalOffset: AVATAR_FLOOR - lowestSole - lift,
  }
}

function between(a: Point, b: Point, amount: number): Point {
  return { x: a.x + (b.x - a.x) * amount, y: a.y + (b.y - a.y) * amount }
}

function normal(a: Point, b: Point): Point {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  return { x: dy / length, y: -dx / length }
}

function edge(p: Point, direction: Point, width: number) {
  return `${p.x + direction.x * width} ${p.y + direction.y * width}`
}

function LimbShape({ part, kind, skin, clothing, far = false }: { part: Limb; kind: 'arm' | 'leg'; skin: string; clothing: string; far?: boolean }) {
  const isLeg = kind === 'leg'
  const { root, joint, tip } = part
  const cut = between(root, joint, isLeg ? .79 : .52)
  const upperNormal = normal(root, joint)
  const lowerNormal = normal(joint, tip)
  const bendNormal = between(upperNormal, lowerNormal, .5)
  const end = between(joint, tip, isLeg ? 1.12 : 1.24)
  const hand = between(joint, tip, .87)
  const cuffWidth = isLeg ? 15 : 13
  const skinWidth = isLeg ? 10.5 : 8.5
  const tipWidth = isLeg ? 7.5 : 9
  const hem = `M ${edge(root, upperNormal, cuffWidth)}
    Q ${edge(between(root, cut, .55), upperNormal, cuffWidth + 2)} ${edge(cut, upperNormal, cuffWidth - 1)}
    Q ${edge(between(root, cut, 1.22), upperNormal, 0)} ${edge(cut, upperNormal, -cuffWidth + 1)}
    Q ${edge(between(root, cut, .55), upperNormal, -cuffWidth - 1)} ${edge(root, upperNormal, -cuffWidth)}`
  const fabric = `${hem} Q ${edge(between(root, cut, -.45), upperNormal, 0)} ${edge(root, upperNormal, cuffWidth)} Z`
  const silhouette = `M ${edge(between(root, cut, .5), upperNormal, skinWidth)}
    Q ${edge(joint, bendNormal, skinWidth + 2)} ${edge(hand, lowerNormal, tipWidth)}
    Q ${edge(end, lowerNormal, tipWidth + 2)} ${edge(end, lowerNormal, 0)}
    Q ${edge(end, lowerNormal, -tipWidth - 2)} ${edge(hand, lowerNormal, -tipWidth)}
    Q ${edge(joint, bendNormal, -skinWidth)} ${edge(between(root, cut, .5), upperNormal, -skinWidth)} Z`

  return (
    <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
      <path d={silhouette} fill={skin} />
      {far && <path d={silhouette} fill="#6c3943" stroke="none" opacity=".15" />}
      <path d={fabric} fill={clothing} stroke="none" />
      {far && <path d={fabric} fill="#49343a" stroke="none" opacity=".12" />}
      <path d={hem} fill="none" strokeWidth="2.2" strokeLinecap="round" />
      {isLeg && (
        <g transform={`translate(${tip.x} ${tip.y})`}>
          <path d="M-8-4q5 2 12 0c4 4 11 4 16 8 4 5 0 8-7 8H-2q-9 0-9-6 0-5 3-10Z" fill="#fff3e7" />
          <path d="M-8 7q9 2 24 0" fill="none" stroke="#b28c7d" strokeWidth="1.3" strokeLinecap="round" />
        </g>
      )}
    </g>
  )
}

function AvatarBust({ neck, shirt }: { neck: Point; shirt: string }) {
  return (
    <g transform={`translate(${neck.x} ${neck.y})`} data-avatar-bust="true">
      <path d="M-15 2C-27 8-43 8-54 17Q-66 28-69 49Q-66 58-55 62C-28 72 28 72 55 62Q66 58 69 49Q66 28 54 17C43 8 27 8 15 2Q0 13-15 2Z" fill={shirt} stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M-20 5Q-16 21 0 21T20 5M-49 43q3 7 2 16m96-16q-3 7-2 16" fill="none" stroke={ink} opacity=".48" strokeWidth="1.65" strokeLinecap="round" />
    </g>
  )
}

export function AvatarRig({ appearance = DEFAULT_AVATAR, phase = null, jumpProgress = null, portrait = false, track = true }: {
  appearance?: AvatarAppearance
  phase?: number | null
  jumpProgress?: number | null
  portrait?: boolean
  track?: boolean
}) {
  const { neck, headTilt, farLeg, nearLeg, farArm, nearArm, verticalOffset } = pose(phase, jumpProgress)
  const shoulderShift = neck.x - restingNeck.x
  const headTransform = `translate(${neck.x} ${neck.y}) rotate(${headTilt})`
  const skin = avatarOption('skin', appearance.skin)?.color ?? '#f7c6a4'
  const top = avatarOption('top', appearance.top)?.color ?? '#fffaf2'
  const bottom = avatarOption('bottom', appearance.bottom)?.color ?? '#262830'
  const poseLabel = jumpProgress !== null ? '점프' : phase !== null ? '달리기' : '서기'
  const portraitBox = appearance.accessory === 'party-hat' ? '116 28 278 322' : appearance.hair === 'ponytail' ? '118 56 285 294' : '131 56 248 294'

  return (
    <svg
      viewBox={portrait ? portraitBox : '0 -30 512 493'}
      className="block h-full w-full"
      role="img"
      aria-label={portrait ? '아바타 얼굴' : `아바타 ${poseLabel} 자세`}
    >
      {!portrait && track && (
        <g>
          <line x1="47" x2="465" y1={AVATAR_FLOOR} y2={AVATAR_FLOOR} stroke="#baab97" strokeWidth="1.5" strokeDasharray="5 6" />
          <ellipse cx="255" cy={AVATAR_FLOOR + 2} rx="71" ry="9" fill="#715947" opacity=".11" />
        </g>
      )}
      <g transform={`translate(0 ${verticalOffset})`}>
        <AvatarBackHair appearance={appearance} transform={headTransform} sway={phase === null ? (jumpProgress ?? 0) * 9 : 11 * Math.sin(phase)} />
        {portrait ? <AvatarBust neck={neck} shirt={top} /> : (
          <>
            <LimbShape part={farLeg} kind="leg" skin={skin} clothing={bottom} far />
            <LimbShape part={farArm} kind="arm" skin={skin} clothing={top} far />
            <LimbShape part={nearLeg} kind="leg" skin={skin} clothing={bottom} />
            <path d="M224 318Q249 312 280 320L278 339Q266 345 248 339 236 344 225 338Z" fill={bottom} />
            <path d={`M ${222 + shoulderShift} 269 C ${235 + shoulderShift} 254 ${266 + shoulderShift} 253 ${284 + shoulderShift} 266 Q ${296 + shoulderShift} 282 281 319 Q 258 333 220 320 Q ${208 + shoulderShift} 289 ${222 + shoulderShift} 269 Z`} fill={top} stroke={ink} strokeWidth="2.5" />
            <path d="M254 322q12-1 19-7m-43 1 5 3" fill="none" stroke={ink} strokeWidth="1.4" strokeLinecap="round" opacity=".32" />
            <LimbShape part={nearArm} kind="arm" skin={skin} clothing={top} />
          </>
        )}
        <AvatarHead appearance={appearance} transform={headTransform} />
      </g>
    </svg>
  )
}
