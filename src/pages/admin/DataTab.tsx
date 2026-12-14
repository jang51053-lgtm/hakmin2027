import { useRef } from 'react'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, SectionTitle, Toast } from '../../components/ui'
import { repo, USING_MOCK } from '../../data'
import { won } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { useData } from '../../lib/useData'
import { useToast } from '../../lib/useToast'

/** 교사 관리 › 학년도와 데이터 (D-004) */
export function DataTab() {
  const { state, reload } = useData(async () => {
    const [settings, students, ledger, treasury] = await Promise.all([repo.getSettings(), repo.listStudents(), repo.listLedger(100), repo.getTreasury()])
    return { settings, students, ledger, treasury }
  })
  const { run, busy, error } = useAction()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const saveFile = (json: string, label = 'backup') => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `hakmin2027-${label}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const download = () =>
    run(
      () => repo.exportData(),
      (json) => {
        saveFile(json)
        toast.show('백업 파일을 내려받았어요')
      },
    )

  /** 학생과 기록을 모두 지운다. 지우기 전에 백업 파일을 먼저 내려받는다. */
  const clearClass = (count: number) => {
    const typed = prompt(
      `학생 ${count}명과 그동안의 거래·법안·성장 기록을 모두 지우고 빈 반으로 시작해요.\n` +
        '학생 로그인 계정도 함께 지워져요. 법·정책·직책·상점·주식 설정은 그대로 남아요.\n' +
        '지우기 전에 백업 파일을 자동으로 내려받아요.\n\n계속하려면 "지우기"라고 입력하세요.',
    )
    if (typed?.trim() !== '지우기') return
    void run(
      async () => {
        saveFile(await repo.exportData(), 'before-clear')
        await repo.clearClass()
      },
      () => {
        toast.show('빈 반으로 시작했어요. 학생 관리에서 우리 반 학생을 추가하세요.')
        reload()
      },
    )
  }

  const upload = async (file: File) => {
    const text = await file.text()
    if (!confirm('지금 데이터를 이 파일 내용으로 바꿀까요? 지금 데이터는 사라져요. 먼저 백업을 내려받으세요.')) return
    await run(() => repo.importData(text), () => {
      toast.show('불러왔어요')
      reload()
    })
  }

  return (
    <>
      <DataView state={state} onRetry={reload}>
        {({ settings, students, ledger, treasury }) => (
          <div className="space-y-6">
            <section className="card p-5">
              <SectionTitle>🗓️ {settings.yearName}</SectionTitle>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-stock-sub p-4">
                  <p className="text-xs font-bold text-stock-ink3">학생</p>
                  <p className="mt-1 text-xl font-black">{students.length}명</p>
                </div>
                <div className="rounded-2xl bg-stock-sub p-4">
                  <p className="text-xs font-bold text-stock-ink3">국고</p>
                  <p className="mt-1 text-xl font-black">{won(treasury.balance)}</p>
                </div>
                <div className="rounded-2xl bg-stock-sub p-4">
                  <p className="text-xs font-bold text-stock-ink3">저장 위치</p>
                  <p className="mt-1 text-sm font-black">{USING_MOCK ? '이 브라우저 (가짜 데이터)' : '학교 서버 (Supabase)'}</p>
                  <p className="text-[11px] text-stock-ink4">{USING_MOCK ? '개발용이라 기기마다 따로예요.' : '모든 태블릿이 같은 데이터를 봐요.'}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn bg-gov-blue px-4 py-2.5 text-sm text-white" disabled={busy} onClick={download}>
                  ⬇️ 백업 내려받기
                </button>
                <button className="btn border border-stock-line bg-white px-4 py-2.5 text-sm text-stock-ink2" disabled={busy} onClick={() => fileRef.current?.click()}>
                  ⬆️ 백업 불러오기
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void upload(f)
                  }}
                />
                {USING_MOCK && (
                <button
                  className="btn bg-red-50 px-4 py-2.5 text-sm text-up"
                  disabled={busy}
                  onClick={() =>
                    confirm('가짜 데이터를 처음 상태로 되돌릴까요? 지금까지 바꾼 내용이 모두 사라져요.') &&
                    run(() => repo.resetData(), () => {
                      toast.show('처음 상태로 되돌렸어요')
                      reload()
                    })
                  }
                >
                  ↺ 가짜 데이터 초기화
                </button>
                )}
              </div>
              <div className="mt-2">
                <ErrorText>{error}</ErrorText>
              </div>
            </section>

            <section className="card border border-red-100 p-5">
              <SectionTitle>🧹 빈 반으로 시작</SectionTitle>
              <p className="text-sm text-stock-ink2">
                테스트 학생이나 지난 학년 학생을 한 번에 지워요. 학생 {students.length}명, 로그인 계정, 거래·법안·정당·성장 기록이 모두 지워지고
                법·정책·직책·상점·주식 설정은 남아요.
              </p>
              <p className="mt-1 text-xs text-stock-ink4">지우기 직전에 백업 파일을 자동으로 내려받아요. 잘못 지웠으면 '백업 불러오기'로 되돌릴 수 있어요.</p>
              <button className="btn mt-3 bg-up px-4 py-2.5 text-sm text-white" disabled={busy || students.length === 0} onClick={() => clearClass(students.length)}>
                {students.length === 0 ? '이미 빈 반이에요' : `학생 ${students.length}명과 기록 모두 지우기`}
              </button>
            </section>

            <section className="card p-5">
              <SectionTitle>📒 전체 원장 (최근 100건)</SectionTitle>
              <p className="mb-2 text-xs text-stock-ink4">원장은 더하기만 해요. 고치거나 지우지 않고, 잘못된 거래는 반대 거래로 바로잡아요.</p>
              <LedgerList items={ledger} students={new Map(students.map((s) => [s.id, s]))} />
            </section>
          </div>
        )}
      </DataView>
      <Toast text={toast.text} />
    </>
  )
}
