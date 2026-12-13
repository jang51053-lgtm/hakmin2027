import type {
  Position,
  PositionAssignment,
  Session,
  Student,
  TreasurySummary,
  WalletSummary,
  Permission,
} from './types'

/**
 * 데이터 창구 (마스터 플랜 v1.1 3장)
 *
 * 화면은 이 인터페이스만 사용한다. 지금은 가짜 데이터(mock)가 구현하고,
 * 나중에 Supabase 구현으로 교체한다. 돈의 이동과 권한 검사는 창구 안에서 한다
 * (Supabase에서는 RPC/RLS가 같은 일을 한다).
 */
export interface DataRepository {
  // 로그인 (D-006, D-025)
  getSession(): Promise<Session | null>
  signIn(loginIdOrEmail: string, password: string): Promise<Session>
  signOut(): Promise<void>

  // 사람과 직책 (D-003)
  listStudents(): Promise<Student[]>
  listPositions(): Promise<Position[]>
  listAssignments(): Promise<PositionAssignment[]>
  getMyPermissions(): Promise<Permission[]>

  // 지갑과 국고 (D-005, D-022, D-007: 필요한 만큼만 읽는다)
  getMyWallet(limit?: number): Promise<WalletSummary>
  getTreasury(): Promise<TreasurySummary>
}

/** 읽기 실패를 빈 데이터와 구분하기 위한 오류 (D-007) */
export class DataError extends Error {
  readonly code: 'network' | 'auth' | 'forbidden' | 'invalid'
  constructor(code: DataError['code'], message: string) {
    super(message)
    this.code = code
  }
}
