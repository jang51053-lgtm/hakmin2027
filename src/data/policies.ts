/**
 * 정책 값 (D-016: 법이 곧 설정)
 *
 * 정책 값은 법 조항 속 숫자다. 조항 본문에 {키} 로 적으면 현재 값이 그 자리에 보인다.
 * 예) "소득세는 월급의 {tax.income}로 한다." → "소득세는 월급의 10%로 한다."
 * 학기 중에는 개정 법안으로만 바뀐다 (4단계). 학기 초 템플릿 조정은 교사가 한다.
 * 임시값은 마스터 플랜 v1.1 10장.
 */

export type PolicyUnit = '원' | '%' | '일' | '명' | '비율'

export interface PolicyDef {
  label: string
  unit: PolicyUnit
  default: number
  min: number
  max: number
}

export const POLICY_DEFS = {
  'salary.president': { label: '대통령 월급', unit: '원', default: 10000, min: 0, max: 200000 },
  'salary.minister': { label: '장관·은행 총재·검사 월급', unit: '원', default: 5000, min: 0, max: 200000 },
  'salary.duty': { label: '시민의무 월급', unit: '원', default: 5000, min: 0, max: 200000 },
  payday: { label: '월급일 (매월)', unit: '일', default: 28, min: 1, max: 28 },
  'tax.income': { label: '소득세', unit: '%', default: 10, min: 0, max: 100 },
  'tax.stockSale': { label: '주식 거래세', unit: '%', default: 0, min: 0, max: 100 },
  'tax.consumption': { label: '소비세', unit: '%', default: 0, min: 0, max: 100 },
  'tax.holdings': { label: '보유세', unit: '%', default: 0, min: 0, max: 100 },
  'tax.flat': { label: '정액세', unit: '원', default: 0, min: 0, max: 200000 },
  'tax.monthlyDay': { label: '보유세·정액세 징수일 (매월)', unit: '일', default: 28, min: 1, max: 28 },
  'fee.stockSell': { label: '주식 매도 수수료', unit: '%', default: 5, min: 0, max: 100 },
  'interest.free': { label: '자유입출금 이자 (주)', unit: '%', default: 1, min: 0, max: 100 },
  'interest.term2w': { label: '정기예금 2주 이자', unit: '%', default: 3, min: 0, max: 100 },
  'interest.term4w': { label: '정기예금 4주 이자', unit: '%', default: 7, min: 0, max: 100 },
  'vote.passRate': { label: '법률 가결 기준 (출석 대비)', unit: '%', default: 60, min: 1, max: 100 },
  'vote.removalNumerator': { label: '탄핵·불신임 기준의 분자', unit: '비율', default: 2, min: 1, max: 30 },
  'vote.removalDenominator': { label: '탄핵·불신임 기준의 분모', unit: '비율', default: 3, min: 1, max: 30 },
  'bill.partyMembers': { label: '당원 공동발의 인원', unit: '명', default: 2, min: 1, max: 30 },
  'bill.independents': { label: '무소속 공동발의 인원', unit: '명', default: 3, min: 1, max: 30 },
  'party.subsidyBase': { label: '정당 보조금 기본액', unit: '원', default: 1000, min: 0, max: 200000 },
  'party.subsidyPerMember': { label: '정당 보조금 당원 1명당 금액', unit: '원', default: 500, min: 0, max: 200000 },
  'promulgation.days': { label: '공포 기한', unit: '일', default: 3, min: 1, max: 30 },
  'fine.duty': { label: '벌금: 시민의무 불이행', unit: '원', default: 1000, min: 0, max: 100000 },
  'fine.homework': { label: '벌금: 숙제 미제출', unit: '원', default: 1000, min: 0, max: 100000 },
  'fine.rule': { label: '벌금: 생활 규칙 위반', unit: '원', default: 2000, min: 0, max: 100000 },
} as const satisfies Record<string, PolicyDef>

export type PolicyKey = keyof typeof POLICY_DEFS
export type Policies = Record<PolicyKey, number>

export const POLICY_KEYS = Object.keys(POLICY_DEFS) as PolicyKey[]

export const EXTRA_TAX_KEYS = ['tax.stockSale', 'tax.consumption', 'tax.holdings', 'tax.flat'] as const
export type ExtraTaxKey = (typeof EXTRA_TAX_KEYS)[number]
export type MonthlyTaxKey = Extract<ExtraTaxKey, 'tax.holdings' | 'tax.flat'>

export function hasExtraTaxLaw(laws: readonly { articles: readonly { text: string }[] }[], key: ExtraTaxKey) {
  return laws.some((law) => law.articles.some((article) => article.text.includes(`{${key}}`)))
}

/** 직책 월급으로 고를 수 있는 정책 값 */
export const SALARY_POLICY_KEYS = ['salary.president', 'salary.minister', 'salary.duty'] as const
export type SalaryPolicyKey = (typeof SALARY_POLICY_KEYS)[number]

export const defaultPolicies = (): Policies =>
  Object.fromEntries(POLICY_KEYS.map((k) => [k, POLICY_DEFS[k].default])) as Policies

export const isPolicyKey = (k: string): k is PolicyKey => k in POLICY_DEFS

export function formatPolicy(key: PolicyKey, value: number) {
  const unit = POLICY_DEFS[key].unit
  if (unit === '비율') return String(value)
  return unit === '원' ? `${value.toLocaleString('ko-KR')}원` : `${value}${unit}`
}

/** 조항 본문을 [글, 정책 값, 글, ...] 조각으로 나눈다 */
export type LawTextPart = { kind: 'text'; text: string } | { kind: 'policy'; key: PolicyKey }

export function splitLawText(text: string): LawTextPart[] {
  const parts: LawTextPart[] = []
  const re = /\{([a-zA-Z0-9.]+)\}/g
  let last = 0
  for (const m of text.matchAll(re)) {
    const key = m[1]
    if (!isPolicyKey(key)) continue
    if (m.index > last) parts.push({ kind: 'text', text: text.slice(last, m.index) })
    parts.push({ kind: 'policy', key })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

/** 벌금 종류 = 정책 값 (D-019: 근거 조항을 고르면 벌금액은 법에서 정해진다) */
export const FINE_POLICY_KEYS = ['fine.duty', 'fine.homework', 'fine.rule'] as const
export type FinePolicyKey = (typeof FINE_POLICY_KEYS)[number]
