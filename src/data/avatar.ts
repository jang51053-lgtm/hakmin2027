type AvatarOption = { id: string; label: string; color?: string; premium?: boolean }

export const AVATAR_SLOTS = {
  face: { label: '얼굴형', options: [{ id: 'round', label: '둥근형' }, { id: 'oval', label: '달걀형' }] },
  skin: { label: '피부색', options: [{ id: 'peach', label: '복숭아', color: '#f7c6a4' }, { id: 'sand', label: '모래', color: '#d99d70' }, { id: 'umber', label: '밤빛', color: '#a1694b' }] },
  hair: { label: '머리', options: [{ id: 'short', label: '짧은 머리' }, { id: 'bob', label: '단발' }, { id: 'ponytail', label: '묶은 머리' }] },
  hairColor: { label: '머리색', options: [{ id: 'chestnut', label: '갈색', color: '#56372d' }, { id: 'ink', label: '흑색', color: '#29303d' }, { id: 'copper', label: '구리빛', color: '#a75438' }] },
  eyes: { label: '눈', options: [{ id: 'cocoa', label: '포근한 갈색', color: '#8e5846' }, { id: 'moss', label: '포근한 초록', color: '#56816c' }, { id: 'sky', label: '포근한 파랑', color: '#57789b' }, { id: 'dreamy', label: '나른한 눈', color: '#88748d' }, { id: 'happy', label: '웃는 눈' }] },
  nose: { label: '코', options: [{ id: 'dot', label: '동그란 코' }, { id: 'curve', label: '곡선 코' }] },
  mouth: { label: '입', options: [{ id: 'smile', label: '미소' }, { id: 'grin', label: '활짝' }, { id: 'ooh', label: '동그랗게' }, { id: 'cat', label: '고양이 입' }] },
  blush: { label: '볼터치', options: [{ id: 'none', label: '없음' }, { id: 'rose', label: '분홍' }, { id: 'peach', label: '살구' }] },
  top: { label: '상의', options: [{ id: 'white', label: '흰 티', color: '#fffaf2' }, { id: 'mint', label: '민트 티', color: '#78c9b2' }, { id: 'blue', label: '파란 티', color: '#82a8df' }] },
  bottom: { label: '하의', options: [{ id: 'black', label: '검은 반바지', color: '#262830' }, { id: 'navy', label: '남색 반바지', color: '#3b517e' }] },
  accessory: { label: '장식', options: [{ id: 'none', label: '없음' }, { id: 'clip', label: '별 머리핀' }, { id: 'party-hat', label: '별 모자', premium: true }] },
} as const satisfies Record<string, { label: string; options: readonly AvatarOption[] }>

export type AvatarSlot = keyof typeof AVATAR_SLOTS
export type AvatarAppearance = { [K in AvatarSlot]: (typeof AVATAR_SLOTS)[K]['options'][number]['id'] }

export const AVATAR_SLOT_KEYS = Object.keys(AVATAR_SLOTS) as AvatarSlot[]
export const DEFAULT_AVATAR: AvatarAppearance = {
  face: 'round', skin: 'peach', hair: 'short', hairColor: 'chestnut', eyes: 'cocoa', nose: 'dot',
  mouth: 'smile', blush: 'none', top: 'white', bottom: 'black', accessory: 'none',
}

export const PREMIUM_AVATAR_PARTS: readonly AvatarOption[] = AVATAR_SLOTS.accessory.options.filter((option) => 'premium' in option)

export function avatarOption(slot: AvatarSlot, value: unknown): AvatarOption | undefined {
  const options: readonly AvatarOption[] = AVATAR_SLOTS[slot].options
  return options.find((option) => option.id === value)
}

export function resolveAvatar(value: unknown, owned?: readonly string[]): AvatarAppearance {
  const parts = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const entries = AVATAR_SLOT_KEYS.map((slot) => {
    const option = avatarOption(slot, parts[slot])
    return [slot, option && (!option.premium || !owned || owned.includes(option.id)) ? option.id : DEFAULT_AVATAR[slot]]
  })
  return Object.fromEntries(entries) as AvatarAppearance
}

export function avatarPartForProduct(item: { id: string; kind: string; avatarPartId?: string }) {
  if (item.kind !== 'avatar') return undefined
  const part = item.avatarPartId ?? (item.id === 'i-hat' ? 'party-hat' : undefined)
  return PREMIUM_AVATAR_PARTS.find((option) => option.id === part)
}
