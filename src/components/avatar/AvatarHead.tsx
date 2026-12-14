import { avatarOption, type AvatarAppearance } from '../../data/avatar'
import blinkEyes from './assets/eyes-blink.svg?raw'
import dreamyEyes from './assets/eyes-dreamy.svg?raw'
import happyEyes from './assets/eyes-happy.svg?raw'
import softEyes from './assets/eyes-soft.svg?raw'
import catMouth from './assets/mouth-cat.svg?raw'
import grinMouth from './assets/mouth-grin.svg?raw'
import smileMouth from './assets/mouth-smile.svg?raw'
import surpriseMouth from './assets/mouth-surprise.svg?raw'

const outline = '#443037'
const faces = {
  round: 'M0-170C-54-170-82-145-84-101C-86-82-87-65-82-47C-76-20-46-6 0-6C46-6 76-20 82-47C87-65 86-82 84-101C82-145 54-170 0-170Z',
  oval: 'M0-172C-51-172-79-146-82-105C-84-85-83-66-78-47C-72-24-40-6-14-3Q0 0 14-3C40-6 72-24 78-47C83-66 84-85 82-105C79-146 51-172 0-172Z',
}

const bangs = {
  short: 'M-80-63c-18-19-19-40-15-59-8 1-12-1-15-6 10 0 14-7 20-18 13-27 43-43 70-43-5-7-4-14-1-19 5 10 13 14 24 16 38-4 73 16 83 49 13 14 14 43 0 71 1-19-10-28-18-40-14-2-24-10-33-24-7 10-20 20-39 23 3-7 4-14 2-19-12 18-35 26-55 27 3 14-6 25-13 42Z',
  bob: 'M-83-68c-15-12-18-39-13-57 4-25 22-49 47-57 24-14 57-9 79-6 36 5 64 32 67 66 5 19-2 43-13 57-2-21-8-37-16-50-7-8-11-17-12-24-20 21-46 25-68 24-8 0-13 6-18 11-2-7-2-12 0-18-11 10-23 17-37 17-2 10-5 28-16 37Z',
  ponytail: 'M-81-63c-14-19-17-42-12-61 9-34 39-60 74-64 28-8 61-3 82 12 20 11 32 37 32 62 1 12-3 33-13 46-4-19-14-24-15-43-9-10-13-22-16-33-13 20-38 37-61 41 6-7 9-11 12-18-15 12-33 18-55 22-8 11-17 27-28 36Z',
}

const strands = {
  short: 'M-72-138q24-31 58-32m-26 41q28-7 40-29m18-16q33 3 47 31m-32 8q20 17 34 17',
  bob: 'M-73-126q13-33 43-41m-27 54q20-6 34-25m14-21q30-10 56 8m15 5q17 19 15 33',
  ponytail: 'M-71-135q24-36 59-38m-40 57q25-8 46-27m-16 32q35-6 54-36m5-20q28 6 40 31',
}

const mouths = { smile: smileMouth, grin: grinMouth, ooh: surpriseMouth, cat: catMouth }

export function AvatarBackHair({ appearance, transform, sway }: { appearance: AvatarAppearance; transform: string; sway: number }) {
  if (appearance.hair === 'short') return null
  const color = avatarOption('hairColor', appearance.hairColor)?.color
  return (
    <g transform={transform} fill={color} stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
      {appearance.hair === 'bob' ? (
        <path d="M-94-103Q-109-35-82-5-59 9-39-9L65-10Q92 4 102-21L93-108Z" />
      ) : (
        <g transform={`rotate(${sway} 62 -139)`}>
          <path d="M56-145C108-177 150-132 136-82 126-44 153-24 137-3 104-18 97-49 103-79 107-102 96-116 71-114Z" />
          <path d="M68-146Q91-148 94-124L82-116Q81-132 68-135Z" fill="#eaa961" />
        </g>
      )}
    </g>
  )
}

export function AvatarHead({ appearance, transform }: { appearance: AvatarAppearance; transform: string }) {
  const skin = avatarOption('skin', appearance.skin)?.color
  const hair = avatarOption('hairColor', appearance.hairColor)?.color
  const iris = avatarOption('eyes', appearance.eyes)?.color ?? '#8e5846'
  const eyes = appearance.eyes === 'happy' ? happyEyes : appearance.eyes === 'dreamy' ? dreamyEyes : softEyes
  return (
    <g transform={transform} stroke={outline} strokeWidth="3" strokeLinejoin="round">
      <g fill={skin}>
        <path d="M-13-21H13l1 25Q0 12-14 4Z" strokeWidth="2.5" />
        <path d="M-79-74C-102-89-106-53-87-49Q-79-47-76-54Z M79-74C102-89 106-53 87-49Q79-47 76-54Z" strokeWidth="2.7" />
        <path d="M-94-68q8-4 11 6m177-6q-8-4-11 6" fill="none" stroke="#995d57" strokeWidth="1.5" strokeLinecap="round" opacity=".72" />
        <path d={faces[appearance.face]} />
        <path d="M-78-53C-63-21-35-13 0-13s63-8 78-40C71-22 42-8 0-8s-71-14-78-45Z" fill="#87434e" opacity=".12" stroke="none" />
      </g>
      <path d="M-59-99Q-42-111-25-103M25-103Q42-111 59-99" fill="none" stroke={hair} strokeWidth="3.2" strokeLinecap="round" />
      <g transform="translate(-82 -112)" color={iris} aria-hidden="true">
        {/* These SVG strings are source assets bundled at build time. Appearance IDs only select a file. */}
        <g className={appearance.eyes === 'happy' ? undefined : 'avatar-open-eyes'} dangerouslySetInnerHTML={{ __html: eyes }} />
        {appearance.eyes !== 'happy' && <g className="avatar-closed-eyes" dangerouslySetInnerHTML={{ __html: blinkEyes }} />}
      </g>
      {appearance.blush !== 'none' && (
        <g fill={appearance.blush === 'rose' ? '#da6280' : '#d47761'} opacity=".54" stroke="none">
          <path d="M-74-51c6-7 20-9 29-5 7 6-3 14-15 14-11 1-19-3-14-9Zm148 0c-6-7-20-9-29-5-7 6 3 14 15 14 11 1 19-3 14-9Z" />
        </g>
      )}
      {appearance.nose === 'dot' ? <circle cx="0" cy="-53" r="1.5" fill="#865453" stroke="none" /> :
        <path d="M-3-54q3 4 6 0" fill="none" stroke="#865453" strokeWidth="1.7" strokeLinecap="round" />}
      <g transform="translate(-27 -56)" aria-hidden="true" dangerouslySetInnerHTML={{ __html: mouths[appearance.mouth] }} />
      <path d={bangs[appearance.hair]} fill={hair} strokeWidth="3.5" />
      <path d={strands[appearance.hair]} fill="none" stroke="#fff0dc" strokeWidth="2.5" opacity=".29" strokeLinecap="round" />
      {appearance.accessory === 'clip' && <path d="M64-137l4 9 10 2-8 7 2 10-9-5-9 5 2-10-8-7 10-2Z" fill="#ffd378" strokeWidth="2.4" />}
      {appearance.accessory === 'party-hat' && (
        <g transform="rotate(12 48 -170)">
          <path d="M12-162L43-223 77-164Z" fill="#8b6bc4" />
          <path d="M13-169Q43-157 76-170L80-160Q49-145 9-159Z" fill="#f9c76a" />
          <path d="M41-199l4 7 8 1-6 5 2 8-8-4-7 4 1-8-6-5 8-1Z" fill="#fff3a5" stroke="none" />
          <circle cx="43" cy="-220" r="8" fill="#ffd77b" />
        </g>
      )}
    </g>
  )
}
