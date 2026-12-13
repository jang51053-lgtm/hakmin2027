import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { OrderNotice } from '../components/OrderNotice'
import { UserChip } from '../components/UserChip'
import { DataView } from '../components/DataView'
import { repo } from '../data'
import { won } from '../lib/format'
import { useData } from '../lib/useData'

/** 로그인 후 공간 선택 (D-002, D-023, D-025) */
export function HubPage() {
  const { session } = useAuth()
  const isTeacher = session?.role === 'teacher'

  const spaces = [
    {
      to: '/gov',
      icon: '🏛️',
      title: '학민정부',
      desc: '법전 · 의회 · 행정부 · 사법부',
      cls: 'bg-gov-blue text-white',
      sub: 'text-gov-gold',
    },
    {
      to: '/stock',
      icon: '📈',
      title: '학민증권',
      desc: '내 계좌 · 주식 · 상점 · 의뢰',
      cls: 'bg-gradient-to-br from-brand to-[#00c27a] text-white',
      sub: 'text-white/85',
    },
    {
      to: '/growth',
      icon: '🌱',
      title: '성장',
      desc: '성장 카드 · 캐릭터 · 칭찬',
      cls: 'bg-wood text-white',
      sub: 'text-wood-t/90',
    },
  ]

  return (
    <div className="min-h-dvh bg-gov-light">
      <header className="bg-gov-blue text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-xl font-black">학민 2027</h1>
            <p className="text-xs font-medium text-gov-gold">어디로 갈까요?</p>
          </div>
          <UserChip tone="gov" />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="grid gap-4 sm:grid-cols-3">
          {spaces.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className={`group rounded-3xl p-6 shadow-lg transition hover:-translate-y-1 hover:shadow-xl ${s.cls}`}
            >
              <div className="text-4xl">{s.icon}</div>
              <h2 className="mt-4 text-2xl font-black">{s.title}</h2>
              <p className={`mt-1 text-sm font-medium ${s.sub}`}>{s.desc}</p>
              <p className="mt-6 text-sm font-bold opacity-80 transition group-hover:opacity-100">들어가기 →</p>
            </Link>
          ))}
        </div>

        {session?.role === 'student' && <AccountNotice />}
        <OrderNotice />

        {isTeacher && (
          <Link
            to="/admin"
            className="flex items-center justify-between rounded-2xl border border-stock-line bg-white px-5 py-4 font-bold text-stock-ink shadow-sm transition hover:border-gov-blue"
          >
            <span>👩‍🏫 교사 관리 — 학생과 직책 · 법과 설정 · 학년도와 데이터</span>
            <span aria-hidden>→</span>
          </Link>
        )}

        <ClassGoals />
      </main>
    </div>
  )
}

/** 학급 공동 목표 (가볍게, D-012·D-020). 개인은 드러나지 않는 합계만 */
function ClassGoals() {
  const { state, reload } = useData(() => repo.getClassGoals())
  return (
    <section className="card p-5">
      <h3 className="text-sm font-black text-gov-blue">우리 반 공동 목표</h3>
      <DataView state={state} onRetry={reload}>
        {(g) => (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Stat label="국고 잔액" value={won(g.treasury)} hint={`실물 예산 약 ${won(Math.floor(g.treasury / g.ratio))}`} />
            <Stat label="학급 총 저축액" value={won(g.totalSavings)} hint="정기예금 합계" />
            <Stat label="학급 전체 체납액" value={won(g.totalArrears)} hint={g.totalArrears > 0 ? '함께 줄여 봐요' : '체납 없음 👍'} />
          </div>
        )}
      </DataView>
    </section>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl bg-stock-sub p-4">
      <p className="text-xs font-bold text-stock-ink3">{label}</p>
      <p className="mt-1 text-xl font-black text-stock-ink">{value}</p>
      <p className="mt-1 text-[11px] text-stock-ink4">{hint}</p>
    </div>
  )
}

/** 처음 비밀번호·PIN 0000을 쓰는 학생에게만 보이는 안내 */
function AccountNotice() {
  const { state } = useData(() => repo.getMyAccount())
  if (state.status !== 'ok') return null
  const { mustChangePassword, pinIsDefault } = state.data
  if (!mustChangePassword && !pinIsDefault) return null
  return (
    <Link to="/me" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
      <span>
        {mustChangePassword ? '🔐 처음 받은 비밀번호를 나만 아는 것으로 바꿔 주세요.' : '🔑 결제 PIN이 아직 0000이에요. 바꿔 두세요.'}
      </span>
      <span aria-hidden>내 정보 →</span>
    </Link>
  )
}
