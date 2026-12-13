import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { LawCard } from '../../components/LawView'
import { ErrorText, Label, Modal, SectionTitle, Toast } from '../../components/ui'
import { repo } from '../../data'
import { EXTRA_TAX_KEYS, POLICY_DEFS, POLICY_KEYS, hasExtraTaxLaw, type Policies, type PolicyKey } from '../../data/policies'
import type { Law, LawArticle, TeacherSettings } from '../../data/types'
import { won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { useToast } from '../../lib/useToast'

/** 교사 관리 › 법과 설정 (D-016, D-021, D-022) */
export function LawTab() {
  const { state, reload } = useData(async () => {
    const [settings, policies, laws] = await Promise.all([repo.getSettings(), repo.getPolicies(), repo.listLaws()])
    return { settings, policies, laws }
  })
  const toast = useToast()
  const [editing, setEditing] = useState<Omit<Law, 'revisions'> | null>(null)
  const changed = (msg: string) => {
    toast.show(msg)
    reload()
  }

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ settings, policies, laws }) => (
          <div className="space-y-6">
            <SettingsForm settings={settings} laws={laws} onSaved={() => changed('설정을 저장했어요')} />
            <PolicyForm policies={policies} onSaved={() => changed('정책 값을 바꿨어요. 법전에 바로 보여요')} />
            <section className="space-y-3">
              <SectionTitle
                right={
                  <button
                    className="btn bg-gov-blue px-3 py-2 text-sm text-white"
                    onClick={() => setEditing({ id: crypto.randomUUID(), kind: 'law', title: '', articles: [{ id: crypto.randomUUID(), title: '제1조', text: '' }] })}
                  >
                    + 새 법률
                  </button>
                }
              >
                📖 법전
              </SectionTitle>
              <p className="text-xs text-stock-ink3">
                헌법은 제헌국회(오프라인) 뒤 여기에 입력하세요. 일반 법률은 학생들이 읽고 검토·수정할 템플릿이에요. 학기 중 개정은 법안·표결(4단계)로 해요.
              </p>
              {[...laws]
                .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'constitution' ? -1 : 1))
                .map((law) => (
                  <LawCard
                    key={law.id}
                    law={law}
                    policies={policies}
                    actions={
                      <button className="btn bg-stock-sub2 px-3 py-1 text-xs text-stock-ink2" onClick={() => setEditing(law)}>
                        ✏️ 고치기
                      </button>
                    }
                  />
                ))}
            </section>
            {editing && (
              <LawEditor
                law={editing}
                isNew={!laws.some((l) => l.id === editing.id)}
                onClose={() => setEditing(null)}
                onSaved={(msg) => {
                  setEditing(null)
                  changed(msg)
                }}
              />
            )}
          </div>
        )}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}

function NumField({ label, value, onChange, hint }: { label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  return (
    <Label text={label} hint={hint}>
      <input className="field" inputMode="numeric" value={value} onChange={(e) => onChange(Number(e.target.value.replace(/[^\d]/g, '')) || 0)} />
    </Label>
  )
}

function SettingsForm({ settings, laws, onSaved }: { settings: TeacherSettings; laws: Law[]; onSaved: () => void }) {
  const [s, setS] = useState(settings)
  const { run, busy, error } = useAction()
  const set = <K extends keyof TeacherSettings>(k: K, v: TeacherSettings[K]) => setS({ ...s, [k]: v })
  const dirty = JSON.stringify(s) !== JSON.stringify(settings)

  return (
    <section className="card p-5">
      <SectionTitle>⚙️ 교사 설정 (법이 아닌 값)</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Label text="학년도 이름">
          <input className="field" value={s.yearName} onChange={(e) => set('yearName', e.target.value)} />
        </Label>
        <Label text="아이디 앞자리" hint="학년도 두 자리 (27 → 2701, 2702…)">
          <input className="field" value={s.loginPrefix} maxLength={2} onChange={(e) => set('loginPrefix', e.target.value.replace(/[^\d]/g, ''))} />
        </Label>
        <NumField label="국고 : 실물 비율" value={s.treasuryRatio} onChange={(n) => set('treasuryRatio', n)} hint={`${s.treasuryRatio}:1 → 국고 ${won(1_000_000)} = 실물 ${won(Math.floor(1_000_000 / Math.max(1, s.treasuryRatio)))}`} />
        <NumField label="국고 기본금 (원)" value={s.treasuryBase} onChange={(n) => set('treasuryBase', n)} hint="바꾸면 차이만큼 원장에 '기본금 조정'으로 남아요." />
        <NumField label="마이너스 한도 (원)" value={s.minusLimit} onChange={(n) => set('minusLimit', n)} hint={`-${s.minusLimit.toLocaleString('ko-KR')}원까지 체납 가능`} />
        <NumField label="RFID 1회 한도 (원)" value={s.rfidLimit} onChange={(n) => set('rfidLimit', n)} hint="넘으면 PIN을 물어요 (7단계)" />
        <NumField label="레벨업 보상 (원)" value={s.levelUpReward} onChange={(n) => set('levelUpReward', n)} hint="새로 발행되는 돈 (성장)" />
        {s.levelUpBonus.map((b, i) => (
          <NumField
            key={i}
            label={`${b.fromLevel}레벨부터 보상 배수`}
            value={b.multiplier}
            onChange={(n) => set('levelUpBonus', s.levelUpBonus.map((x, j) => (j === i ? { ...x, multiplier: n } : x)))}
            hint={`레벨업마다 ${won(s.levelUpReward * b.multiplier)}`}
          />
        ))}
        <Label text="학년도 시작일" hint="첫 월급 기간이 이날부터 계산돼요.">
          <input className="field" type="date" value={s.yearStart} onChange={(e) => set('yearStart', e.target.value)} />
        </Label>
        <label className="flex items-center gap-2 self-end rounded-xl border border-stock-line px-3 py-3 text-sm font-bold">
          <input type="checkbox" className="h-4 w-4" checked={s.paidLotto} onChange={(e) => set('paidLotto', e.target.checked)} />
          유료 로또 응모 허용 (응모비는 국고로)
        </label>
      </div>

      <h3 className="mt-5 mb-2 text-sm font-black text-stock-ink2">🔓 법으로 해금되는 제도</h3>
      <p className="mb-2 text-xs text-stock-ink4">처음엔 숨겨 두고, 학생들이 관련 법을 만들면 켜 주세요. 소득세는 기본으로 켜져 있어요.</p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['impeachment', '탄핵·불신임'],
            ['veto', '대통령 거부권'],
            ['extraTaxes', '추가 세금 (거래세·소비세·보유세·정액세)'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${s.unlocks[k] ? 'border-gov-gold bg-amber-50' : 'border-stock-line'}`}>
            <input type="checkbox" className="h-4 w-4" checked={s.unlocks[k]} onChange={(e) => set('unlocks', { ...s.unlocks, [k]: e.target.checked })} />
            {s.unlocks[k] ? '🔓' : '🔒'} {label}
          </label>
        ))}
      </div>

      {s.unlocks.extraTaxes && (
        <fieldset className="mt-4 space-y-2">
          <legend className="mb-2 text-sm font-black text-stock-ink2">시행할 추가 세금</legend>
          <div className="flex flex-wrap gap-3">
            {EXTRA_TAX_KEYS.map((key) => {
              const inLaw = hasExtraTaxLaw(laws, key)
              return (
                <label key={key} className="flex items-center gap-2 text-sm font-bold text-stock-ink2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={inLaw && !!s.extraTaxEnabled[key]}
                    disabled={!inLaw}
                    onChange={(e) => set('extraTaxEnabled', { ...s.extraTaxEnabled, [key]: e.target.checked })}
                  />
                  {POLICY_DEFS[key].label}{!inLaw && ' (법 조문 필요)'}
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      <div className="mt-4 flex items-center gap-3">
        <button className="btn bg-gov-blue px-5 py-2.5 text-white" disabled={busy || !dirty} onClick={() => run(() => repo.saveSettings(s), onSaved)}>
          {busy ? '저장 중…' : '설정 저장'}
        </button>
        {dirty && (
          <button className="text-sm font-bold text-stock-ink3 underline" onClick={() => setS(settings)}>
            되돌리기
          </button>
        )}
      </div>
      <div className="mt-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </section>
  )
}

function PolicyForm({ policies, onSaved }: { policies: Policies; onSaved: () => void }) {
  const [p, setP] = useState(policies)
  const { run, busy, error } = useAction()
  const changedKeys = POLICY_KEYS.filter((k) => p[k] !== policies[k])

  return (
    <section className="card p-5">
      <SectionTitle>⚖️ 정책 값 (법 조항 속 숫자)</SectionTitle>
      <p className="mb-3 text-xs text-stock-ink3">
        학기 초 템플릿을 맞출 때만 여기서 바꾸세요. 바꾸면 그 값을 쓰는 법에 개정 이력이 남아요. 학기 중에는 개정 법안으로 바꿔요.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {POLICY_KEYS.map((k: PolicyKey) => (
          <Label key={k} text={`${POLICY_DEFS[k].label} (${POLICY_DEFS[k].unit})`} hint={`{${k}}`}>
            <input
              className={`field ${p[k] !== policies[k] ? 'ring-2 ring-gov-gold' : ''}`}
              inputMode="numeric"
              value={p[k]}
              onChange={(e) => setP({ ...p, [k]: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })}
            />
          </Label>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          className="btn bg-gov-blue px-5 py-2.5 text-white"
          disabled={busy || changedKeys.length === 0}
          onClick={() => run(() => repo.setPolicies(Object.fromEntries(changedKeys.map((k) => [k, p[k]]))), onSaved)}
        >
          {busy ? '저장 중…' : `정책 값 ${changedKeys.length}개 바꾸기`}
        </button>
        {changedKeys.length > 0 && (
          <button className="text-sm font-bold text-stock-ink3 underline" onClick={() => setP(policies)}>
            되돌리기
          </button>
        )}
      </div>
      <div className="mt-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </section>
  )
}

function LawEditor({
  law,
  isNew,
  onClose,
  onSaved,
}: {
  law: Omit<Law, 'revisions'>
  isNew: boolean
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const [draft, setDraft] = useState(law)
  const [summary, setSummary] = useState('')
  const { run, busy, error } = useAction()
  const setArticle = (i: number, patch: Partial<LawArticle>) =>
    setDraft({ ...draft, articles: draft.articles.map((a, j) => (j === i ? { ...a, ...patch } : a)) })

  return (
    <Modal title={isNew ? '새 법률' : `${law.title} 고치기`} onClose={onClose} wide>
      <div className="space-y-4">
        <Label text="법 이름">
          <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </Label>
        <div className="space-y-3">
          {draft.articles.map((a, i) => (
            <div key={a.id} className="rounded-xl border border-stock-line p-3">
              <div className="mb-2 flex gap-2">
                <input className="field py-2 font-bold" value={a.title} onChange={(e) => setArticle(i, { title: e.target.value })} />
                <button
                  className="btn shrink-0 bg-stock-sub2 px-3 text-xs text-up"
                  disabled={draft.articles.length === 1}
                  onClick={() => setDraft({ ...draft, articles: draft.articles.filter((_, j) => j !== i) })}
                >
                  조항 삭제
                </button>
              </div>
              <textarea className="field h-24" value={a.text} onChange={(e) => setArticle(i, { text: e.target.value })} />
            </div>
          ))}
          <button
            className="btn w-full border-2 border-dashed border-stock-line py-2 text-sm text-stock-ink3"
            onClick={() => setDraft({ ...draft, articles: [...draft.articles, { id: crypto.randomUUID(), title: `제${draft.articles.length + 1}조`, text: '' }] })}
          >
            + 조항 추가
          </button>
        </div>
        <details className="rounded-xl bg-stock-sub p-3 text-xs text-stock-ink3">
          <summary className="cursor-pointer font-bold">정책 값 넣는 법</summary>
          <p className="mt-2">본문에 중괄호로 키를 적으면 그 자리에 현재 값이 보여요. 예: 월급의 {'{tax.income}'}</p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {POLICY_KEYS.map((k) => (
              <li key={k}>
                <code className="rounded bg-white px-1">{`{${k}}`}</code> {POLICY_DEFS[k].label}
              </li>
            ))}
          </ul>
        </details>
        <Label text="🔒 교사 메모 (학생에게 안 보임)" hint="일부러 파 둔 허점 등">
          <input className="field" value={draft.teacherNote ?? ''} onChange={(e) => setDraft({ ...draft, teacherNote: e.target.value })} />
        </Label>
        <Label text="고친 내용 한 줄 (개정 이력에 남아요)">
          <input className="field" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder={isNew ? '새 법 만들기' : '예: 제2조 문구 수정'} />
        </Label>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          {!isNew && law.kind === 'law' && (
            <button
              className="btn bg-red-50 px-4 py-3 text-up"
              disabled={busy}
              onClick={() => confirm(`${law.title}을(를) 지울까요?`) && run(() => repo.deleteLaw(law.id), () => onSaved('법을 지웠어요'))}
            >
              법 삭제
            </button>
          )}
          <button className="btn flex-1 bg-gov-blue py-3 text-white" disabled={busy} onClick={() => run(() => repo.saveLaw(draft, summary), () => onSaved('법을 저장했어요'))}>
            {busy ? '저장 중…' : '저장'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
