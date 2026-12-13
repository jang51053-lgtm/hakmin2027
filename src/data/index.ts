import type { DataRepository } from './repository'
import { createSupabaseRepository } from './supabase/supabaseRepository'

/**
 * 앱 전체가 쓰는 데이터 창구.
 * - 기본: 실제 서버(Supabase). 규칙은 서버에서 같은 코드로 지킨다.
 * - `npm run dev:mock`: 인터넷 없이 브라우저 안의 가짜 데이터로 개발·테스트 (seed.ts의 테스트 계정)
 */
export const USING_MOCK = import.meta.env.MODE === 'mock'

/** 가짜 데이터는 테스트 모드에서만 불러온다 (실제 사이트에는 들어가지 않게) */
function lazyMock(): DataRepository {
  const ready = import('./mock/mockRepository').then((m) => new m.MockRepository())
  return new Proxy({} as DataRepository, {
    get: (_, prop: string) =>
      prop === 'then' ? undefined : (...args: unknown[]) => ready.then((r) => (r as unknown as Record<string, (...a: unknown[]) => unknown>)[prop](...args)),
  })
}

export const repo: DataRepository = USING_MOCK ? lazyMock() : createSupabaseRepository()

export { DataError } from './repository'
export type { DataRepository } from './repository'
