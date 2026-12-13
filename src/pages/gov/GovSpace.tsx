import { NavLink, Navigate, useParams } from 'react-router-dom'
import { DataView } from '../../components/DataView'
import { LawCard } from '../../components/LawView'
import { LedgerList } from '../../components/Ledger'
import { Planned } from '../../components/Planned'
import { UserChip } from '../../components/UserChip'
import { DutyPanel } from './DutyPanel'
import { repo } from '../../data'
import { won } from '../../lib/format'
import { useData } from '../../lib/useData'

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
  const { tab } = useParams()
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/gov/executive" replace />

  return (
    <div className="min-h-dvh bg-gov-light text-gray-800">
      <header className="sticky top-0 z-20 bg-gov-blue text-white shadow-lg">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-white/10 p-2 text-xl">🏛️</div>
            <div>
              <h1 className="text-2xl font-black tracking-tight">학민정부</h1>
              <p className="text-xs font-medium text-gov-gold">2027 학급 자치 대시보드</p>
            </div>
            <span className="ml-2 hidden rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold sm:block">현재 회기: 3월</span>
          </div>
          <UserChip tone="gov" />
        </div>
      </header>

      <nav className="sticky top-[76px] z-10 border-b border-gray-200 bg-white shadow-sm">
        <div className="scrollbar-hide mx-auto flex max-w-7xl gap-6 overflow-x-auto whitespace-nowrap px-4 sm:px-6 lg:px-8">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/gov/${t.id}`}
              className={({ isActive }) =>
                `flex items-center gap-1.5 border-b-4 px-2 py-4 text-base font-bold transition-colors sm:text-lg ${
                  isActive ? 'border-gov-blue text-gov-blue' : 'border-transparent text-gray-500 hover:text-gov-blue'
                }`
              }
            >
              <span aria-hidden>{t.icon}</span>
              {t.name}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <GovTab tab={tab as TabId} />
      </main>
    </div>
  )
}

function GovTab({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'executive':
      return (
        <>
          <Planned
            tone="gov"
            refs="D-018"
            title="📢 부처별 주간 활동 보고"
            items={['대통령, 환경부·체육부·급식부·교육부 장관, 은행 총재가 자기 부처 보고를 씀', '대통령은 모든 부처 보고를 열람']}
          />
          <Planned
            tone="gov"
            refs="D-018"
            title="📣 행정명령"
            items={['대통령이 바로 발령, 모든 학생 계정에 공통 공지', '근거 법 조항 필수, 기간이 끝나면 자동 만료', '의회 표결로 해제, 교사가 헌법에 따라 무효화']}
          />
          <Planned
            tone="gov"
            refs="D-018"
            title="📬 민원"
            items={['대통령에게 바란다 / 학급 민원', '전체 공개, 작성자 이름은 교사만 확인']}
          />
          <DutyPanel />
          <TreasuryPanel />
          <Planned tone="gov" refs="D-020" title="💰 예산안" items={['은행 총재 제출 → 국회 의결 → 교사 실물 구매 → 국고 지출 기록']} />
        </>
      )
    case 'party':
      return (
        <Planned
          tone="gov"
          refs="D-017, D-020"
          title="🚩 정당"
          items={['창당(권한), 가입·탈퇴 승인, 대표·핵심 멤버', '당대표: 1인 발의, 당원 발의 동의, 회기당 당론 채택 1회', '정당 보조금: 법으로 정한 기준대로 국고에서 지급']}
        />
      )
    case 'legislative':
      return (
        <>
          <LawCode />
          <Planned
            tone="gov"
            refs="D-015, D-017"
            title="🗳️ 법안과 표결"
            items={[
              '제정·개정·폐지·정책 값 변경',
              '가결 → 교사 허가(반려) → 대통령 공포 → 당일 시행, 공포 기한 지나면 자동 공포',
              '진행 중 집계 비공개, 마감 후 이름 카드 색 공개 (초록 찬성 · 빨강 반대 · 회색 기권)',
              '월별 정기회 + 임시회, 계류 법안 이월, 회의록',
            ]}
          />
        </>
      )
    case 'judicial':
      return (
        <Planned
          tone="gov"
          refs="D-019"
          title="⚖️ 사법부"
          items={[
            '장관 위반 기록 → 검사 2명 검사·상신 → 교사 일괄 결재 → 벌금(국고)',
            '헌법재판: 법안 반려, 행정명령 무효화 기록',
          ]}
        />
      )
    case 'poll':
      return <Planned tone="gov" refs="D-020" title="📊 여론조사" items={['v2026 여론조사 기능 유지']} />
  }
}

/** 법전: 헌법 + 일반 법률. 조항 속 정책 값이 곧 시스템 설정 (D-016) */
function LawCode() {
  const { state, reload } = useData(async () => {
    const [laws, policies] = await Promise.all([repo.listLaws(), repo.getPolicies()])
    return { laws, policies }
  })
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-xl font-black text-gov-blue">📖 학민국 법전</h2>
        <p className="text-xs text-gray-500">
          <mark className="rounded bg-gov-gold/20 px-1 font-bold text-gov-blue">금색 숫자</mark>는 법으로 정한 값이에요. 법을 바꾸면 학민 전체가 바로 바뀌어요.
        </p>
      </div>
      <DataView state={state} onRetry={reload}>
        {({ laws, policies }) => (
          <div className="space-y-3">
            {[...laws]
              .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'constitution' ? -1 : 1))
              .map((law) => (
                <LawCard key={law.id} law={law} policies={policies} />
              ))}
          </div>
        )}
      </DataView>
    </section>
  )
}

/** 국고 현황: 잔액은 모두에게, 거래 내역은 국고 관리 권한(은행 총재)과 교사에게 (D-020, D-022) */
function TreasuryPanel() {
  const { state, reload } = useData(() => repo.getTreasury())
  return (
    <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <h3 className="text-lg font-black text-gov-blue">🏦 국고</h3>
      <DataView state={state} onRetry={reload}>
        {(t) => (
          <div className="mt-3 grid gap-5 lg:grid-cols-[18rem_1fr]">
            <div className="rounded-2xl bg-gov-blue p-5 text-white">
              <p className="text-xs font-bold text-gov-gold">국고 잔액</p>
              <p className="mt-1 text-3xl font-black">{won(t.balance)}</p>
              <p className="mt-2 text-sm text-white/80">실물 예산 약 {won(Math.floor(t.balance / t.ratio))}</p>
              <p className="mt-1 text-[11px] text-white/60">
                국고 {t.ratio} : 실물 1 · 기본금 {won(t.base)}
              </p>
            </div>
            <div>
              {t.recent ? (
                <>
                  <h4 className="mb-1 text-sm font-black text-gray-600">최근 국고 거래 (은행 총재·교사만 보여요)</h4>
                  <LedgerList items={t.recent.slice(0, 10)} perspective={{ kind: 'treasury' }} />
                </>
              ) : (
                <p className="rounded-xl bg-gov-light p-4 text-sm text-gray-500">
                  세금·벌금·상점 매출·수수료가 국고로 들어오고, 월급·이자·의뢰 보상이 국고에서 나가요. 자세한 내역은 은행 총재가 관리해요.
                </p>
              )}
            </div>
          </div>
        )}
      </DataView>
    </section>
  )
}
