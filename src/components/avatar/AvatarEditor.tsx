import { useState } from 'react'
import { Link } from 'react-router-dom'
import { repo } from '../../data'
import { AVATAR_SLOTS, AVATAR_SLOT_KEYS, PREMIUM_AVATAR_PARTS, avatarOption, type AvatarAppearance } from '../../data/avatar'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { DataView } from '../DataView'
import { ErrorText } from '../ui'
import { AvatarMotionPreview } from './AvatarMotionPreview'

export function AvatarEditor({ studentId }: { studentId: string }) {
  const { state, reload } = useData(() => repo.getMyAvatar(), [studentId])

  return (
    <DataView state={state} onRetry={reload}>
      {(avatar) => <DressingRoom key={studentId} initial={avatar.appearance} owned={avatar.owned} />}
    </DataView>
  )
}

function DressingRoom({ initial, owned }: { initial: AvatarAppearance; owned: string[] }) {
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [notice, setNotice] = useState('')
  const { run, busy, error, setError } = useAction()
  const changed = AVATAR_SLOT_KEYS.some((slot) => draft[slot] !== saved[slot])

  return (
    <div className="space-y-3">
      <AvatarMotionPreview appearance={draft} />
      <section className="card space-y-4 p-5" aria-labelledby="avatar-editor-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="avatar-editor-title" className="text-lg font-black text-gov-blue">아바타 꾸미기</h2>
          {PREMIUM_AVATAR_PARTS.some((part) => !owned.includes(part.id)) && (
            <Link to="/stock/shop" className="text-sm font-bold text-gov-blue underline underline-offset-4">유료 파츠 보러 가기</Link>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {AVATAR_SLOT_KEYS.map((slot) => {
            const current = avatarOption(slot, draft[slot])
            return (
              <label key={slot} className="min-w-0 space-y-1">
                <span className="flex items-center gap-1.5 text-sm font-bold text-stock-ink2">
                  {current?.color && <span aria-hidden="true" style={{ backgroundColor: current.color }} className="size-3 rounded-full border border-black/15" />}
                  {AVATAR_SLOTS[slot].label}
                </span>
                <select
                  className="field w-full text-sm"
                  value={draft[slot]}
                  disabled={busy}
                  onChange={(event) => {
                    const option = avatarOption(slot, event.target.value)
                    if (!option || (option.premium && !owned.includes(option.id))) return
                    setDraft({ ...draft, [slot]: option.id })
                    setNotice('')
                    setError('')
                  }}
                >
                  {AVATAR_SLOTS[slot].options.map((option) => {
                    const locked = 'premium' in option && !owned.includes(option.id)
                    return <option key={option.id} value={option.id} disabled={locked}>{option.label}{locked ? ' · 상점 구매' : ''}</option>
                  })}
                </select>
              </label>
            )
          })}
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || !changed}
            className="btn bg-gov-blue px-4 py-2.5 text-sm text-white"
            onClick={() => void run(() => repo.saveMyAvatar(draft), (appearance) => {
              setSaved(appearance)
              setDraft(appearance)
              setNotice('저장했어요. 성장 카드에 이 모습이 보여요.')
            })}
          >
            {busy ? '저장 중…' : '꾸미기 저장'}
          </button>
          {changed && <button type="button" disabled={busy} className="text-sm font-bold text-stock-ink3" onClick={() => { setDraft(saved); setError('') }}>되돌리기</button>}
          {notice && <p role="status" className="text-sm font-bold text-brand-d">{notice}</p>}
        </div>
      </section>
    </div>
  )
}
