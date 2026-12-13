import { NavLink, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { DataView } from '../../components/DataView'
import { Planned } from '../../components/Planned'
import { UserChip } from '../../components/UserChip'
import { repo } from '../../data'
import type { LedgerTransaction } from '../../data/types'
import { shortDate, signedWon, won } from '../../lib/format'
import { useData } from '../../lib/useData'

/** 학민증권 (v2026 증권 앱 라이트 테마 유지: 녹색 브랜드, 상승 빨강 / 하락 파랑) */
const TABS = [
  { id: 'account', name: '💼 내 계좌' },
  { id: 'market', name: '시황 중계' },
  { id: 'shop', name: '🛒 상점' },
  { id: 'quests', name: '👷 의뢰사무소' },
] as const

type TabId = (typeof TABS)[number]['id']

export function StockSpace() {
  const { tab } = useParams()
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/stock/account" replace />

  return (
    <div className="min-h-dvh bg-stock-bg text-stock-ink">
      <nav className="sticky top-0 z-50 border-b border-stock-line bg-white/95 px-4 py-3 backdrop-blur-md md:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl md:text-3xl">📈</span>
            <h1 className="text-lg font-black leading-none whitespace-nowrap md:text-xl">
              학민증권 <span className="text-brand-d">2027</span>
            </h1>
            <span className="ml-1 rounded-full bg-[#fff4e0] px-3 py-1 text-[10px] font-black text-[#c76e00]">장 대기 중</span>
          </div>
          <UserChip tone="stock" />
        </div>
        <div className="scrollbar-hide mx-auto mt-3 flex max-w-7xl gap-2 overflow-x-auto text-sm font-bold">
          {TABS.map((t) => (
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
        <StockTab tab={tab as TabId} />
      </main>
    </div>
  )
}

function StockTab({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'account':
      return <MyAccount />
    case 'market':
      return (
        <Planned
          refs="D-008, D-012"
          title="📊 시황 중계 (가상 주식)"
          items={['종목·차트·소문·뉴스·배당·거래 정지 (v2026 유지)', '장 진행은 서버 예약 작업, 매도 수수료는 국고로', '체납 중에는 매매 정지']}
        />
      )
    case 'shop':
      return (
        <Planned
          refs="D-009"
          title="🛒 교사 상점"
          items={['온라인 구매 → 보관함 (사용권, 캐릭터 아이템)', '현장 결제: POS → QR 스캔 / RFID 태그, 판매 대금은 국고로', '결제 PIN (초기 0000)']}
        />
      )
    case 'quests':
      return (
        <Planned
          refs="D-011"
          title="👷 의뢰사무소"
          items={['상시 과제: 정원 없이 결과 제출 → 확인받은 사람만 보상', '모집 의뢰: 참여자 제외, 대기 명단, 개인별 완료 확인, 기한, 스스로 취소', '체납 중에도 참여 가능']}
        />
      )
  }
}

/** 내 계좌: 잔액 + 최근 거래 20건 (D-007 원칙 1) */
function MyAccount() {
  const { session } = useAuth()
  if (session?.role !== 'student') {
    return (
      <div className="card p-6 text-center text-stock-ink3">
        선생님 계정에는 개인 지갑이 없어요. 국고와 학생 계좌 관리는 은행 기능에서 다룰 예정이에요.
      </div>
    )
  }
  return <StudentAccount studentId={session.studentId} name={session.name} />
}

function StudentAccount({ studentId, name }: { studentId: string; name: string }) {
  const { state, reload } = useData(() => repo.getMyWallet(20), [studentId])
  return (
    <section className="card p-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div className="acct-hero p-5">
            <p className="text-xs font-bold opacity-90">{name}님의 계좌 · 자유입출금</p>
            <DataView state={state} onRetry={reload} tone="dark">
              {(w) => <p className="mt-2 text-3xl font-black">{won(w.balance)}</p>}
            </DataView>
            <p className="mt-3 text-[11px] opacity-80">수업용 가상화폐예요. 실제 돈으로 바꿀 수 없어요.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-stock-sub p-3">
              <p className="text-[10px] font-bold text-stock-ink3">정기예금</p>
              <p className="text-sm font-black text-stock-ink4">준비 중</p>
            </div>
            <div className="rounded-xl bg-stock-sub p-3">
              <p className="text-[10px] font-bold text-stock-ink3">보유 주식</p>
              <p className="text-sm font-black text-stock-ink4">준비 중</p>
            </div>
          </div>
        </div>
        <div className="lg:col-span-7">
          <h3 className="mb-2 text-sm font-black text-brand-d">최근 거래</h3>
          <DataView state={state} onRetry={reload}>
            {(w) =>
              w.recent.length === 0 ? (
                <p className="py-8 text-center text-sm text-stock-ink4">아직 거래가 없어요.</p>
              ) : (
                <ul>
                  {w.recent.map((t) => (
                    <TxRow key={t.id} t={t} studentId={studentId} />
                  ))}
                </ul>
              )
            }
          </DataView>
        </div>
      </div>
    </section>
  )
}

function TxRow({ t, studentId }: { t: LedgerTransaction; studentId: string }) {
  const incoming = t.to.kind === 'student' && t.to.studentId === studentId
  const amount = incoming ? t.amount : -t.amount
  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-stock-sub2 py-3 last:border-0">
      <span className="w-10 text-xs font-bold text-stock-ink4">{shortDate(t.at)}</span>
      <span className="text-sm font-bold text-stock-ink2">{t.reason}</span>
      <span className={`text-sm font-black ${amount >= 0 ? 'text-brand-d' : 'text-stock-ink'}`}>{signedWon(amount)}</span>
    </li>
  )
}
