/**
 * 실제 서버(Supabase)용 데이터 창구.
 * 로그인은 Supabase Auth, 나머지 기능은 모두 서버 함수(api)에 "이 기능을 이 값으로 실행해 줘"라고 보낸다.
 * 규칙은 서버에서 같은 코드(MockRepository)가 지킨다. 브라우저는 결과만 받는다.
 */
import { createClient } from '@supabase/supabase-js'
import { DataError, type DataRepository } from '../repository'
import type { Session } from '../types'

// 공개해도 되는 값 (브라우저용 publishable key). 비밀 키는 여기에 두지 않는다.
export const SUPABASE_URL = 'https://irkvncskxynbgusxqtmm.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_7Zi5X5LMrKrIU4GSzR3abg_QDrABpFd'
/** 학생 로그인 계정 주소 (서버 src/server/handler.ts와 같아야 한다) */
const STUDENT_EMAIL_DOMAIN = 'students.hakmin2027.invalid'

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'hakmin2027.auth' },
})

const CODES = new Set(['network', 'auth', 'forbidden', 'invalid'])

async function call(method: string, args: unknown[]): Promise<unknown> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new DataError('auth', '로그인이 필요해요.')
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ method, args }),
    })
  } catch {
    throw new DataError('network', '인터넷 연결을 확인해 주세요.')
  }
  const body = (await res.json().catch(() => null)) as { ok: boolean; result?: unknown; code?: string; message?: string } | null
  if (!body) throw new DataError('network', `서버 응답을 읽지 못했어요 (${res.status}).`)
  if (!body.ok) {
    const code = (CODES.has(body.code ?? '') ? body.code : 'network') as DataError['code']
    throw new DataError(code, body.message ?? '알 수 없는 오류예요.')
  }
  return body.result
}

const toEmail = (id: string) => (id.includes('@') ? id : `${id}@${STUDENT_EMAIL_DOMAIN}`)

const auth = {
  async getSession(): Promise<Session | null> {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return null
    try {
      return (await call('getSession', [])) as Session
    } catch (e) {
      // 계정이 지워졌거나 명단에서 빠졌으면 로그아웃
      if (e instanceof DataError && e.code === 'auth') {
        await supabase.auth.signOut()
        return null
      }
      throw e
    }
  },
  async signIn(loginIdOrEmail: string, password: string): Promise<Session> {
    const { error } = await supabase.auth.signInWithPassword({ email: toEmail(loginIdOrEmail.trim()), password })
    if (error) {
      if (error.status === 429) throw new DataError('network', '로그인 시도가 너무 많아요. 잠시 뒤 다시 해 주세요.')
      if (error.status === 400 || error.status === 401) throw new DataError('auth', '아이디 또는 비밀번호가 맞지 않아요.')
      throw new DataError('network', '로그인 서버에 연결하지 못했어요.')
    }
    try {
      return (await call('getSession', [])) as Session
    } catch (e) {
      await supabase.auth.signOut()
      throw e
    }
  },
  async signOut() {
    await supabase.auth.signOut()
  },
}

/** 로그인 없이 부르는 처음 설정용 요청 */
async function publicCall(body: Record<string, unknown>): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify(body),
    })
  } catch {
    throw new DataError('network', '인터넷 연결을 확인해 주세요.')
  }
  const j = (await res.json().catch(() => null)) as { ok: boolean; result?: unknown; code?: string; message?: string } | null
  if (!j) throw new DataError('network', `서버 응답을 읽지 못했어요 (${res.status}).`)
  if (!j.ok) throw new DataError((CODES.has(j.code ?? '') ? j.code : 'network') as DataError['code'], j.message ?? '알 수 없는 오류예요.')
  return j.result
}

/** 아직 선생님 계정이 하나도 없는지 (처음 설정 화면을 보여 줄지) */
export async function needsFirstTeacher(): Promise<boolean> {
  const r = (await publicCall({ method: 'setupStatus' })) as { needsTeacher: boolean }
  return r.needsTeacher
}

/** 첫 선생님 계정 만들기 (선생님 계정이 없을 때만 서버가 받아 준다) */
export async function createFirstTeacher(email: string, password: string): Promise<void> {
  await publicCall({ method: 'bootstrapTeacher', email, password })
}

/** 로그인 세 가지는 직접, 나머지 기능은 모두 서버로 보낸다 */
export function createSupabaseRepository(): DataRepository {
  return new Proxy(auth as unknown as DataRepository, {
    get(target, prop: string) {
      if (prop in target) return (target as unknown as Record<string, unknown>)[prop]
      if (prop === 'then') return undefined
      return (...args: unknown[]) => call(prop, args)
    },
  })
}
