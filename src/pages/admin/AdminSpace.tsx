import { NavLink, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { UserChip } from '../../components/UserChip'
import { DataTab } from './DataTab'
import { LawTab } from './LawTab'
import { PeopleTab } from './PeopleTab'

/** 교사 관리 (D-025) — 교사만 */
const TABS = [
  { id: 'people', name: '학생과 직책' },
  { id: 'law', name: '법과 설정' },
  { id: 'year', name: '학년도와 데이터' },
] as const

type TabId = (typeof TABS)[number]['id']

export function AdminSpace() {
  const { session } = useAuth()
  const { tab } = useParams()
  if (session?.role !== 'teacher') return <Navigate to="/" replace />
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/admin/people" replace />

  return (
    <div className="min-h-dvh bg-gov-light">
      <header className="bg-stock-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-xl font-black">👩‍🏫 교사 관리</h1>
            <p className="text-xs text-white/60">선생님만 보이는 화면이에요</p>
          </div>
          <UserChip tone="admin" />
        </div>
        <div className="scrollbar-hide mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/admin/${t.id}`}
              className={({ isActive }) =>
                `rounded-lg px-4 py-2 text-sm font-bold whitespace-nowrap ${isActive ? 'bg-white text-stock-ink' : 'text-white/70 hover:bg-white/10'}`
              }
            >
              {t.name}
            </NavLink>
          ))}
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <AdminTab tab={tab as TabId} />
      </main>
    </div>
  )
}

function AdminTab({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'people':
      return <PeopleTab />
    case 'law':
      return <LawTab />
    case 'year':
      return <DataTab />
  }
}
