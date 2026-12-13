import type { VoteChoice } from '../../data/types'

/** 결과 공표 이름 카드 색 — D-017: 초록 찬성, 빨강 반대, 회색 기권 */
export const VOTE_CARD: Record<VoteChoice | 'none', string> = {
  yes: 'bg-emerald-500 text-white',
  no: 'bg-red-500 text-white',
  abstain: 'bg-gray-400 text-white',
  none: 'bg-white text-gray-400 ring-1 ring-gray-300',
}
