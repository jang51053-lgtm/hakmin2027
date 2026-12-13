import { MockRepository } from './mock/mockRepository'
import type { DataRepository } from './repository'

/**
 * 앱 전체가 쓰는 데이터 창구.
 * Supabase를 붙일 때는 여기서 SupabaseRepository로 바꾼다.
 */
export const repo: DataRepository = new MockRepository()

export { DataError } from './repository'
export type { DataRepository } from './repository'
