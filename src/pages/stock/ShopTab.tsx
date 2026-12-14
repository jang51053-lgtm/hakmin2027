import { useState } from 'react'
import { DataView } from '../../components/DataView'
import { ErrorText, Label, Modal, Pill, Toast } from '../../components/ui'
import { repo } from '../../data'
import { PREMIUM_AVATAR_PARTS, avatarPartForProduct } from '../../data/avatar'
import type { InventoryItem, ShopItem } from '../../data/types'
import { shortDate, won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { useToast } from '../../lib/useToast'

/** 교사 상점 + 보관함 (D-009, D-012). 판매 대금은 국고로 */
export function ShopTab() {
  const { isTeacher, studentId } = usePermissions()
  const { state, reload } = useData(async () => {
    const [items, inventory, taxes] = await Promise.all([repo.listShopItems(), studentId ? repo.listMyInventory() : Promise.resolve([] as InventoryItem[]), repo.getExtraTaxes()])
    return { items, inventory, taxRate: taxes?.rates['tax.consumption'] ?? 0 }
  }, [studentId])
  const [buying, setBuying] = useState<ShopItem | null>(null)
  const [editing, setEditing] = useState<(Omit<ShopItem, 'id'> & { id?: string }) | null>(null)
  const [used, setUsed] = useState<InventoryItem | null>(null)
  const [purchased, setPurchased] = useState<InventoryItem | null>(null)
  const toast = useToast()
  const { run, error } = useAction()

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ items, inventory, taxRate }) => (
          <div className="space-y-5">
            <section className="card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-black text-brand-d">🛒 선생님 상점</h3>
                {isTeacher && (
                  <button className="btn bg-brand px-4 py-2 text-sm text-white" onClick={() => setEditing({ name: '', icon: '🎁', price: 1000, kind: 'ticket', stock: null, active: true })}>
                    + 물건 추가
                  </button>
                )}
              </div>
              <p className="mb-3 text-xs text-stock-ink3">산 돈은 국고로 들어가 월급과 학급 예산이 돼요. 현장 결제(QR·RFID)는 7단계에서 붙여요.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((it) => {
                  const part = avatarPartForProduct(it)
                  const owned = part && inventory.some((inv) => !inv.usedAt && !inv.liquidatedAt && avatarPartForProduct({ ...inv, id: inv.itemId })?.id === part.id)
                  return (
                  <div key={it.id} className={`rounded-2xl border p-4 ${it.active ? 'border-stock-line bg-white' : 'border-dashed border-stock-line bg-stock-sub opacity-70'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-3xl">{it.icon}</span>
                      <span className="flex flex-wrap justify-end gap-1">
                        <Pill tone={it.kind === 'ticket' ? 'green' : 'blue'}>{it.kind === 'ticket' ? '사용권' : '캐릭터'}</Pill>
                        {!it.active && <Pill>판매 중지</Pill>}
                      </span>
                    </div>
                    <p className="mt-2 font-black">{it.name}</p>
                    {it.desc && <p className="text-xs text-stock-ink3">{it.desc}</p>}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-black text-brand-d">{won(it.price)}</span>
                      <span className="text-[11px] text-stock-ink4">{it.stock === null ? '수량 무제한' : `남은 수량 ${it.stock}`}</span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      {studentId && (
                        <button className="btn flex-1 bg-brand py-2 text-sm text-white" disabled={owned || it.stock === 0} onClick={() => setBuying(it)}>
                          {owned ? '보유 중' : it.stock === 0 ? '품절' : '사기'}
                        </button>
                      )}
                      {isTeacher && (
                        <button className="btn flex-1 bg-stock-sub2 py-2 text-sm text-stock-ink2" onClick={() => setEditing(it)}>
                          고치기
                        </button>
                      )}
                    </div>
                  </div>
                  )
                })}
              </div>
            </section>

            {studentId && (
              <section className="card p-5">
                <h3 className="mb-3 text-lg font-black text-brand-d">🎒 내 보관함</h3>
                <ErrorText>{error}</ErrorText>
                {inventory.length === 0 ? (
                  <p className="py-4 text-center text-sm text-stock-ink4">아직 산 물건이 없어요.</p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {inventory.map((inv) => (
                      <li key={inv.id} className="flex items-center justify-between gap-2 rounded-xl bg-stock-sub p-3">
                        <span className="text-sm font-bold">
                          {inv.icon} {inv.name}
                          <span className="ml-1 text-[11px] font-normal text-stock-ink4">{shortDate(inv.boughtAt)} 구매</span>
                        </span>
                        {inv.liquidatedAt ? (
                          <Pill tone="red">체납 청산</Pill>
                        ) : inv.usedAt ? (
                          <Pill>사용함 {shortDate(inv.usedAt)}</Pill>
                        ) : inv.kind === 'ticket' ? (
                          <button
                            className="btn bg-brand px-3 py-1.5 text-xs text-white"
                            onClick={() =>
                              confirm(`${inv.name}을(를) 지금 쓸까요? 쓰면 되돌릴 수 없어요.`) &&
                              run(() => repo.useItem(inv.id), () => {
                                setUsed(inv)
                                reload()
                              })
                            }
                          >
                            사용하기
                          </button>
                        ) : (
                          <Pill tone="blue">{avatarPartForProduct({ ...inv, id: inv.itemId }) ? '내 정보에서 장착' : '캐릭터 아이템'}</Pill>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {buying && (
              <BuyModal
                item={buying}
                taxRate={taxRate}
                onClose={() => setBuying(null)}
                onDone={(receipt) => {
                  setBuying(null)
                  setPurchased(receipt)
                  toast.show('보관함에 넣었어요')
                  reload()
                }}
              />
            )}
            {editing && (
              <ItemEditor
                item={editing}
                onClose={() => setEditing(null)}
                onDone={() => {
                  setEditing(null)
                  toast.show('저장했어요')
                  reload()
                }}
              />
            )}
            {used && (
              <Modal title="사용 완료" onClose={() => setUsed(null)}>
                <div className="space-y-2 py-4 text-center">
                  <p className="text-6xl">{used.icon}</p>
                  <p className="text-xl font-black">{used.name}</p>
                  <p className="text-sm text-stock-ink3">이 화면을 선생님께 보여 주세요.</p>
                  <p className="text-xs text-stock-ink4">{new Date().toLocaleString('ko-KR')}</p>
                </div>
              </Modal>
            )}
          </div>
        )}
      </DataView>
      {purchased && (
        <Modal title="구매 영수증" onClose={() => setPurchased(null)}>
          <Receipt name={purchased.name} price={purchased.price} tax={purchased.taxPaid ?? 0} />
        </Modal>
      )}
      <Toast text={toast.text} />
    </>
  )
}

function Receipt({ name, price, tax }: { name: string; price: number; tax: number }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-black">{name}</p>
      <p>상품 금액 {won(price)}</p>
      {tax > 0 && <p>소비세 {won(tax)}</p>}
      <p className="border-t border-stock-line pt-2 text-base font-black text-brand-d">합계 {won(price + tax)}</p>
    </div>
  )
}

function BuyModal({ item, taxRate, onClose, onDone }: { item: ShopItem; taxRate: number; onClose: () => void; onDone: (receipt: InventoryItem) => void }) {
  const [requestId] = useState(() => crypto.randomUUID())
  const { run, busy, error } = useAction()
  return (
    <Modal title="구매 확인" onClose={onClose}>
      <div className="space-y-3 text-center">
        <p className="text-5xl">{item.icon}</p>
        <Receipt name={item.name} price={item.price} tax={Math.floor(item.price * taxRate / 100)} />
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy} onClick={() => run(() => repo.buyItem(requestId, item.id), onDone)}>
          {busy ? '결제 중…' : '사기'}
        </button>
      </div>
    </Modal>
  )
}

function ItemEditor({ item, onClose, onDone }: { item: Omit<ShopItem, 'id'> & { id?: string }; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState(item)
  const { run, busy, error } = useAction()
  return (
    <Modal title={item.id ? '물건 고치기' : '물건 추가'} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <Label text="아이콘">
            <input className="field text-center" value={d.icon} onChange={(e) => setD({ ...d, icon: e.target.value })} />
          </Label>
          <Label text="이름">
            <input className="field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Label>
        </div>
        <Label text="설명 (선택)">
          <input className="field" value={d.desc ?? ''} onChange={(e) => setD({ ...d, desc: e.target.value })} />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Label text="가격 (원)">
            <input className="field" inputMode="numeric" value={d.price} onChange={(e) => setD({ ...d, price: Number(e.target.value.replace(/[^\d]/g, '')) || 0 })} />
          </Label>
          <Label text="수량 (비우면 무제한)">
            <input
              className="field"
              inputMode="numeric"
              value={d.stock ?? ''}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, '')
                setD({ ...d, stock: v === '' ? null : Number(v) })
              }}
            />
          </Label>
        </div>
        <Label text="종류" hint="사용권은 체납되면 판매가로 청산돼요. 캐릭터 아이템은 청산하지 않아요.">
          <select className="field" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as ShopItem['kind'], avatarPartId: undefined })}>
            <option value="ticket">사용권</option>
            <option value="avatar">캐릭터 아이템</option>
          </select>
        </Label>
        {d.kind === 'avatar' && (
          <Label text="장착 파츠">
            <select className="field" value={d.avatarPartId ?? avatarPartForProduct({ ...d, id: d.id ?? '' })?.id ?? ''} onChange={(e) => setD({ ...d, avatarPartId: e.target.value })}>
              <option value="">선택 안 함</option>
              {PREMIUM_AVATAR_PARTS.map((part) => <option key={part.id} value={part.id}>{part.label}</option>)}
            </select>
          </Label>
        )}
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-4 w-4" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} />
          판매 중
        </label>
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full bg-brand py-3 text-white" disabled={busy} onClick={() => run(() => repo.saveShopItem(d), onDone)}>
          저장
        </button>
      </div>
    </Modal>
  )
}
