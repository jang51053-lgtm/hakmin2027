import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'

/** 상단 바 오른쪽: 공간 이동 + 사용자 + 로그아웃 */
export function UserChip({ tone }: { tone: 'gov' | 'stock' | 'wood' | 'admin' }) {
  const { session, signOut } = useAuth()
  const navigate = useNavigate()
  if (!session) return null
  const dark = tone === 'gov' || tone === 'wood' || tone === 'admin'
  const chip = dark
    ? 'bg-white/10 text-white border-white/25 hover:bg-white/20'
    : 'bg-stock-sub2 text-stock-ink2 border-stock-line hover:bg-stock-line'
  return (
    <div className="flex items-center gap-2">
      <Link to="/" className={`btn border px-3 py-1.5 text-xs ${chip}`}>
        🏠 공간 선택
      </Link>
      {session.role === 'student' ? (
        <Link to="/me" title="내 정보 (비밀번호·PIN·직책)" className={`btn border px-3 py-1.5 text-xs ${chip}`}>
          🙂 {session.name}
          <span className="hidden opacity-70 sm:inline">({session.loginId})</span>
        </Link>
      ) : (
        <span className={`hidden rounded-lg border px-3 py-1.5 text-xs font-bold sm:inline-block ${chip}`}>👩‍🏫 {session.name}</span>
      )}
      <button
        className={`btn border px-3 py-1.5 text-xs ${chip}`}
        onClick={async () => {
          await signOut()
          navigate('/login')
        }}
      >
        로그아웃
      </button>
    </div>
  )
}
