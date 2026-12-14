import { NavLink, Navigate, useParams } from 'react-router-dom'
import { OrderNotice } from '../../components/OrderNotice'
import { UserChip } from '../../components/UserChip'
import { repo } from '../../data'
import { won } from '../../lib/format'
import { useAutoRefresh, useData } from '../../lib/useData'
import { ExecutiveTab } from './ExecutiveTab'
import { JudicialTab } from './JudicialTab'
import { LegislativeTab } from './LegislativeTab'
import { PartyTab } from './PartyTab'
import { PollTab } from './PollTab'

/** 학민정부 (v2026 정부 앱 디자인 유지: 남색 머리, 금색 포인트, 밑줄 탭) */
const TABS = [
  { id: 'executive', name: '행정부', icon: '📢' },
  { id: 'party', name: '정당', icon: '🚩' },
  { id: 'legislative', name: '입법부', icon: '📜' },
  { id: 'judicial', name: '사법부', icon: '⚖️' },
  { id: 'poll', name: '여론조사', icon: '📊' },
] as const

type TabId = (typeof TABS)[number]['id']

export function GovSpace() {
  const { tab, sub } = useParams()
  const assembly = useData(() => repo.getAssembly())
  const treasury = useData(() => repo.getTreasury())
  // 머리(국고·표결 수)는 30초마다 조용히 맞춘다
  useAutoRefresh(treasury.refresh, 30_000)
  useAutoRefresh(assembly.refresh, 30_000)
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/gov/executive" replace />
  const current = assembly.state.status === 'ok' ? assembly.state.data.current : undefined
  const voting = assembly.state.status === 'ok' ? assembly.state.data.bills.filter((b) => b.status === 'voting').length : 0

  return (
    <div className="min-h-dvh bg-gov-light text-gray-800">
      <div className="sticky top-0 z-20 shadow-lg">
      <header className="bg-gov-blue text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:px-6 sm:py-4 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-white/10 p-2 text-xl">🏛️</div>
            <div>
              <h1 className="text-2xl font-black tracking-tight">학민정부</h1>
              <p className="text-xs font-medium text-gov-gold">2027 학급 자치 대시보드</p>
            </div>
            <span className="ml-2 hidden rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold sm:block">현재 회기: {current?.title ?? '없음'}</span>
          </div>
          <div className="flex items-center gap-2">
            {treasury.state.status === 'ok' && (
              <div className="rounded-lg bg-white/10 px-3 py-1.5 text-right leading-tight" title={`실물 예산 약 ${won(Math.floor(treasury.state.data.balance / treasury.state.data.ratio))}`}>
                <p className="text-[10px] font-bold text-gov-gold">🏦 국고</p>
                <p className="text-base font-black sm:text-lg">{won(treasury.state.data.balance)}</p>
              </div>
            )}
            <UserChip tone="gov" />
          </div>
        </div>
      </header>

      <nav className="border-b border-gray-200 bg-white">
        <div className="scrollbar-hide mx-auto flex max-w-7xl gap-6 overflow-x-auto whitespace-nowrap px-4 sm:px-6 lg:px-8">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/gov/${t.id}`}
              className={({ isActive }) =>
                `flex items-center gap-1.5 border-b-4 px-2 py-3 text-base font-bold sm:py-4 transition-colors sm:text-lg ${
                  isActive ? 'border-gov-blue text-gov-blue' : 'border-transparent text-gray-500 hover:text-gov-blue'
                }`
              }
            >
              <span aria-hidden>{t.icon}</span>
              {t.name}
              {t.id === 'legislative' && voting > 0 && <span className="rounded-full bg-up px-2 py-0.5 text-[11px] text-white">표결 {voting}</span>}
            </NavLink>
          ))}
        </div>
      </nav>
      </div>

      <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <OrderNotice />
        <GovTab
          tab={tab as TabId}
          sub={sub}
          onChange={() => {
            assembly.reload()
            treasury.refresh()
          }}
        />
      </main>
    </div>
  )
}

function GovTab({ tab, sub, onChange }: { tab: TabId; sub?: string; onChange: () => void }) {
  switch (tab) {
    case 'executive':
      return <ExecutiveTab sub={sub} onChange={onChange} />
    case 'party':
      return <PartyTab />
    case 'legislative':
      return <LegislativeTab sub={sub} onChange={onChange} />
    case 'judicial':
      return <JudicialTab />
    case 'poll':
      return <PollTab />
  }
}
