import { Link } from 'react-router-dom'
import { repo } from '../data'
import { useData } from '../lib/useData'

/** 시행 중인 행정명령 = 모든 학생 계정의 공통 공지 (D-018) */
export function OrderNotice() {
  const { state } = useData(() => repo.listOrders())
  if (state.status !== 'ok') return null
  const active = state.data.filter((o) => o.status === 'active')
  if (active.length === 0) return null
  return (
    <div className="space-y-2">
      {active.map((o) => (
        <Link key={o.id} to="/gov/executive/orders" className="block rounded-xl border-l-4 border-gov-gold bg-white px-4 py-3 shadow-sm hover:bg-amber-50/50">
          <p className="text-xs font-black text-amber-700">
            📣 행정명령 제{o.no}호 · {o.until.slice(5).replace('-', '/')}까지
          </p>
          <p className="font-black text-gov-blue">{o.title}</p>
          <p className="line-clamp-1 text-sm text-gray-600">{o.body}</p>
        </Link>
      ))}
    </div>
  )
}
