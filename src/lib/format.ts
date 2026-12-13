/** 정수 원 표시 (예: 12,500원) */
export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 부호 있는 금액 (예: +2,000원 / -1,500원) */
export const signedWon = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ko-KR')}원`

export const shortDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
