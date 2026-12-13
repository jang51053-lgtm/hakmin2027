import { NavLink, Navigate, useParams } from 'react-router-dom'
import { UserChip } from '../../components/UserChip'
import { repo } from '../../data'
import { useData } from '../../lib/useData'
import { usePermissions } from '../../lib/usePermissions'
import { AccountTab } from './AccountTab'
import { BankTab } from './BankTab'
import { LottoTab } from './LottoTab'
import { MarketTab, PhaseBadge } from './MarketTab'
import { QuestTab } from './QuestTab'
import { ShopTab } from './ShopTab'

/** 학민증권 (v2026 증권 앱 라이트 테마 유지: 녹색 브랜드, 상승 빨강 / 하락 파랑) */
const TABS = [
  { id: 'account', name: '💼 내 계좌' },
  { id: 'market', name: '📈 시황 중계' },
  { id: 'shop', name: '🛒 상점' },
  { id: 'quests', name: '👷 의뢰사무소' },
  { id: 'lotto', name: '🎰 로또' },
  { id: 'bank', name: '🏦 은행 업무', perm: 'treasury.manage' as const },
] as const

type TabId = (typeof TABS)[number]['id']

export function StockSpace() {
  const { tab } = useParams()
  const { can, ready } = usePermissions()
  const market = useData(() => repo.getMarket())
  const tabs = TABS.filter((t) => !('perm' in t) || can(t.perm))
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/stock/account" replace />
  if (ready && !tabs.some((t) => t.id === tab)) return <Navigate to="/stock/account" replace />

  return (
    <div className="min-h-dvh bg-stock-bg text-stock-ink">
      <nav className="sticky top-0 z-50 border-b border-stock-line bg-white/95 px-4 py-3 backdrop-blur-md md:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl md:text-3xl">📈</span>
            <h1 className="text-lg font-black leading-none whitespace-nowrap md:text-xl">
              학민증권 <span className="text-brand-d">2027</span>
            </h1>
            {market.state.status === 'ok' && (
              <span className="flex items-center gap-1">
                <span className="text-xs font-bold text-stock-ink3">제{market.state.data.state.day}일</span>
                <PhaseBadge phase={market.state.data.state.phase} />
              </span>
            )}
          </div>
          <UserChip tone="stock" />
        </div>
        <div className="scrollbar-hide mx-auto mt-3 flex max-w-7xl gap-2 overflow-x-auto text-sm font-bold">
          {tabs.map((t) => (
            <NavLink
              key={t.id}
              to={`/stock/${t.id}`}
              className={({ isActive }) =>
                `rounded-lg border px-4 py-2 whitespace-nowrap transition ${
                  isActive ? 'border-brand bg-brand-t text-brand-d' : 'border-transparent text-stock-ink3 hover:bg-stock-bg'
                }`
              }
            >
              {t.name}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-8">
        <StockTab tab={tab as TabId} onPhaseChange={market.reload} />
      </main>
    </div>
  )
}

function StockTab({ tab, onPhaseChange }: { tab: TabId; onPhaseChange: () => void }) {
  switch (tab) {
    case 'account':
      return <AccountTab />
    case 'market':
      return <MarketTab onPhaseChange={onPhaseChange} />
    case 'shop':
      return <ShopTab />
    case 'quests':
      return <QuestTab />
    case 'lotto':
      return <LottoTab />
    case 'bank':
      return <BankTab />
  }
}
