import { useRef } from 'react'
import { DataView } from '../../components/DataView'
import { LedgerList } from '../../components/Ledger'
import { ErrorText, SectionTitle, Toast } from '../../components/ui'
import { repo } from '../../data'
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

  const download = () =>
    run(
      () => repo.exportData(),
      (json) => {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `hakmin2027-backup-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        URL.revokeObjectURL(url)
        toast.show('백업 파일을 내려받았어요')
      },
    )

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
                  <p className="mt-1 text-sm font-black">이 브라우저 (가짜 데이터)</p>
                  <p className="text-[11px] text-stock-ink4">Supabase 연결 전이라 기기마다 따로예요.</p>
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
              </div>
              <div className="mt-2">
                <ErrorText>{error}</ErrorText>
              </div>
              <p className="mt-3 text-xs text-stock-ink4">학년도 종료·새 학년도 시작(템플릿 불러오기)은 Supabase를 붙일 때 함께 만들어요.</p>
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
