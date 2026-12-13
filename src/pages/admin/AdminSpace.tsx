import { NavLink, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { DataView } from '../../components/DataView'
import { Planned } from '../../components/Planned'
import { UserChip } from '../../components/UserChip'
import { repo } from '../../data'
import { PERMISSIONS } from '../../data/types'
import { won } from '../../lib/format'
import { useData } from '../../lib/useData'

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
      return (
        <>
          <PeopleOverview />
          <Planned
            refs="D-006, D-009, D-010, D-025"
            title="계정과 지갑 관리"
            items={[
              '학생 계정 일괄 발급(학년도+번호), 비밀번호 재발급, 로그인 끊기',
              '결제 PIN 초기화(0000)·잠금 해제, 투표권 없음 표시',
              '직책 만들기·부여·회수와 이력, 시민의무 목록과 배정',
              '수동 지급·회수(사유 필수), 익명 민원 작성자 확인',
            ]}
          />
        </>
      )
    case 'law':
      return (
        <Planned
          refs="D-016, D-021, D-022"
          title="법과 설정"
          items={[
            '헌법 직접 입력·수정, 일반 법률 템플릿(학생에게 안 보이는 메모 포함)',
            '법으로 해금되는 제도 잠금 해제: 탄핵·불신임, 거부권, 추가 세금',
            '교사 설정: 국고 비율(10:1), 국고 기본금, 마이너스 한도, RFID 한도, 유료 로또, 레벨업 보상, 주식 종목·변동성',
          ]}
        />
      )
    case 'year':
      return (
        <Planned
          refs="D-004"
          title="학년도와 데이터"
          items={['학년도 생성(교사 템플릿 불러오기), 종료, 내보내기 후 삭제', '백업 내려받기, 무료 사용량 확인']}
        />
      )
  }
}

/** 가짜 데이터로 학생·직책 목록이 읽히는지 보여 주는 표 */
function PeopleOverview() {
  const { state, reload } = useData(async () => {
    const [students, positions, assignments, treasury] = await Promise.all([
      repo.listStudents(),
      repo.listPositions(),
      repo.listAssignments(),
      repo.getTreasury(),
    ])
    return { students, positions, assignments, treasury }
  })

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black text-gov-blue">학생과 직책</h2>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">가짜 데이터 (가상 학생)</span>
      </div>
      <DataView state={state} onRetry={reload}>
        {({ students, positions, assignments, treasury }) => (
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-black text-stock-ink2">학생 {students.length}명</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stock-ink4">
                    <th className="py-1">아이디</th>
                    <th>이름</th>
                    <th>직책</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const mine = assignments
                      .filter((a) => a.studentId === s.id)
                      .map((a) => positions.find((p) => p.id === a.positionId)?.name)
                      .filter(Boolean)
                    return (
                      <tr key={s.id} className="border-t border-stock-sub2">
                        <td className="py-2 font-bold">{s.loginId}</td>
                        <td>{s.name}</td>
                        <td className="text-stock-ink3">{mine.length ? mine.join(', ') : '국회의원'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-stock-ink4">국고 {won(treasury.balance)} (실물 약 {won(Math.floor(treasury.balance / treasury.ratio))})</p>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-black text-stock-ink2">기본 직책 템플릿 {positions.length}개</h3>
              <ul className="space-y-2">
                {positions.map((p) => (
                  <li key={p.id} className="rounded-xl bg-stock-sub p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {p.name}
                        {p.alias && <span className="ml-1 text-xs text-stock-ink4">({p.alias})</span>}
                      </span>
                      <span className="text-xs font-bold text-stock-ink3">월급 {won(p.salary)}</span>
                    </div>
                    <p className="mt-1 text-xs text-stock-ink3">{p.permissions.map((k) => PERMISSIONS[k]).join(' · ')}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DataView>
    </section>
  )
}
