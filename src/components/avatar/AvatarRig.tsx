type Point = { x: number; y: number }

type Limb = {
  root: Point
  joint: Point
  tip: Point
}

export const AVATAR_FLOOR = 430

const restingNeck = { x: 255, y: 257 }
const armLength = [39, 34] as const
const legLength = [43, 42] as const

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
    headTilt: running ? 5 + 4 * stride : -2,
    farLeg, nearLeg, farArm, nearArm,
    verticalOffset: AVATAR_FLOOR - lowestSole - lift,
  }
}

function LimbShape({ part, kind, far = false }: { part: Limb; kind: 'arm' | 'leg'; far?: boolean }) {
  const isLeg = kind === 'leg'
  const thickness = isLeg ? 29 : 24
  const outline = far ? '#596067' : '#3d464d'
  const fill = far ? '#9da6aa' : '#c7cdd0'
  const path = `M ${part.root.x} ${part.root.y} L ${part.joint.x} ${part.joint.y} L ${part.tip.x} ${part.tip.y}`

  return (
    <g stroke={outline}>
      <path d={path} fill="none" strokeWidth={thickness} strokeLinecap="round" strokeLinejoin="round" />
      <path d={path} fill="none" stroke={fill} strokeWidth={thickness - 6} strokeLinecap="round" strokeLinejoin="round" />
      {isLeg ? (
        <ellipse cx={part.tip.x + 9} cy={part.tip.y + 2} rx="20" ry="10" strokeWidth="2" fill={fill} />
      ) : (
        <circle cx={part.tip.x} cy={part.tip.y} r="11" strokeWidth="2" fill={fill} />
      )}
    </g>
  )
}

function Head({ neck, tilt }: { neck: Point; tilt: number }) {
  return (
    <g transform={`translate(${neck.x} ${neck.y}) rotate(${tilt})`} stroke="#3d464d" strokeWidth="3" strokeLinejoin="round">
      <rect x="-15" y="-20" width="30" height="31" rx="10" fill="#acb5b9" />
      <ellipse cx="-74" cy="-62" rx="18" ry="23" fill="#b7bfc3" />
      <ellipse cx="77" cy="-64" rx="12" ry="19" fill="#b7bfc3" />
      <path d="M -76 -65 C -86 -128 -59 -165 -7 -167 C 57 -170 87 -128 86 -76 C 86 -32 66 -7 22 -4 C -27 1 -67 -14 -76 -65 Z" fill="#cbd1d4" />
      <path d="M -66 -69 C -59 -34 -31 -15 12 -15 C 36 -15 55 -23 68 -35 C 56 -13 32 -7 12 -7 C -33 -6 -60 -24 -66 -69 Z" fill="#b8c0c4" stroke="none" />
      <path d="M -57 -117 C -47 -139 -27 -151 -4 -152" fill="none" stroke="#e7e9ea" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="-23" cy="-79" rx="7" ry="10" fill="#465158" stroke="none" />
      <ellipse cx="42" cy="-79" rx="6" ry="9" fill="#465158" stroke="none" />
      <path d="M 9 -50 Q 19 -42 29 -50" fill="none" stroke="#596369" strokeLinecap="round" />
    </g>
  )
}

function JointGuide({ part }: { part: Limb }) {
  const { root, joint, tip } = part
  return (
    <g>
      <path d={`M ${root.x} ${root.y} L ${joint.x} ${joint.y} L ${tip.x} ${tip.y}`} stroke="#6b4b2d" strokeWidth="2" fill="none" />
      {[root, joint, tip].map(({ x, y }) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#ffe8ad" stroke="#6b4b2d" strokeWidth="2" />)}
    </g>
  )
}

export function AvatarRig({ phase = null, jumpProgress = null, joints = false, portrait = false }: {
  phase?: number | null
  jumpProgress?: number | null
  joints?: boolean
  portrait?: boolean
}) {
  const { neck, headTilt, farLeg, nearLeg, farArm, nearArm, verticalOffset } = pose(phase, jumpProgress)
  const shoulderShift = neck.x - restingNeck.x
  const poseLabel = jumpProgress !== null ? '점프' : phase !== null ? '달리기' : '서기'

  return (
    <svg
      viewBox={portrait ? '149 75 216 175' : '0 0 512 461'}
      className="block h-full w-full"
      role="img"
      aria-label={portrait ? '회색 아바타 얼굴' : `회색 아바타 ${poseLabel} 자세`}
    >
      {!portrait && (
        <g>
          <line x1="47" x2="465" y1={AVATAR_FLOOR} y2={AVATAR_FLOOR} stroke="#baab97" strokeWidth="1.5" strokeDasharray="5 6" />
          <ellipse cx="255" cy={AVATAR_FLOOR + 2} rx="71" ry="9" fill="#715947" opacity=".11" />
        </g>
      )}
      <g transform={`translate(0 ${verticalOffset})`}>
        <LimbShape part={farLeg} kind="leg" far />
        <LimbShape part={farArm} kind="arm" far />
        <path d={`M ${224 + shoulderShift} 265 Q ${252 + shoulderShift} 250 ${282 + shoulderShift} 262 Q ${295 + shoulderShift} 275 278 326 Q 269 344 234 338 Q 220 337 220 320 Q ${208 + shoulderShift} 283 ${224 + shoulderShift} 265 Z`} fill="#afb8bd" stroke="#3d464d" strokeWidth="3" />
        <LimbShape part={nearLeg} kind="leg" />
        <LimbShape part={nearArm} kind="arm" />
        <Head neck={neck} tilt={headTilt} />
        {joints && (
          <g>
            <path d={`M ${neck.x} ${neck.y} L 253 328`} fill="none" stroke="#6b4b2d" strokeWidth="2" />
            <JointGuide part={farLeg} />
            <JointGuide part={farArm} />
            <JointGuide part={nearLeg} />
            <JointGuide part={nearArm} />
            <circle cx={neck.x} cy={neck.y} r="5" fill="#ffe8ad" stroke="#6b4b2d" strokeWidth="2" />
          </g>
        )}
      </g>
    </svg>
  )
}
