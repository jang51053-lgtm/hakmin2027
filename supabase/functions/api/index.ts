// 학민 2027 서버 창구 (Supabase Edge Function)
// 1) Supabase 로그인 확인 → 2) 학급 데이터 읽기 → 3) 규칙 코드 실행(handler.js) → 4) 바뀌었으면 저장 → 5) 학생 로그인 계정 맞추기
// handler.js는 v2027/src/server/handler.ts를 묶은 파일이다 (npm run build:server → public/server/, 커밋 후 jsDelivr로 가져옴).
// 배포할 때 __VERSION__을 커밋 번호로 바꿔서 그 버전을 쓴다.
import { createClient, type User } from 'npm:@supabase/supabase-js@2'
import postgres from 'npm:postgres@3.4.5'
import { isServerMethod, PASSWORD_CHECKED, runMethod, studentEmail } from 'https://cdn.jsdelivr.net/gh/jang51053-lgtm/hakmin2027@__VERSION__/public/server/handler.js'

type Identity = { role: 'teacher'; email: string } | { role: 'student'; studentId: string }

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 5 })
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

const ALLOWED_ORIGINS = ['https://jang51053-lgtm.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const reply = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })
const fail = (req: Request, code: string, message: string, status = 200) => reply(req, { ok: false, code, message }, status)

function identityOf(user: User): Identity | null {
  const meta = user.app_metadata ?? {}
  if (meta.role === 'teacher') return { role: 'teacher', email: user.email ?? '' }
  if (meta.role === 'student' && typeof meta.studentId === 'string') return { role: 'student', studentId: meta.studentId }
  return null
}

/** 현재 비밀번호 확인 (로그인을 한 번 더 해 본다) */
async function passwordOk(email: string, password: string) {
  const c = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInWithPassword({ email, password })
  return !error
}

/** 학생 로그인 계정 목록 (studentId → 계정) */
async function studentUsers() {
  const map = new Map<string, User>()
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    for (const u of data.users) if (u.app_metadata?.role === 'student') map.set(u.app_metadata.studentId, u)
    if (data.users.length < 1000) break
  }
  return map
}

/** 데이터에서 바뀐 학생 명단·비밀번호를 로그인 계정에 반영한다 */
async function syncAuth(passwords: { studentId: string; loginId: string; password: string }[], students?: { id: string; loginId: string }[]) {
  if (passwords.length === 0 && !students) return
  const users = await studentUsers()
  const problems: string[] = []
  for (const p of passwords) {
    const u = users.get(p.studentId)
    const email = studentEmail(p.loginId)
    const { error } = u
      ? await admin.auth.admin.updateUserById(u.id, { email, password: p.password, email_confirm: true })
      : await admin.auth.admin.createUser({ email, password: p.password, email_confirm: true, app_metadata: { role: 'student', studentId: p.studentId } })
    if (error) problems.push(`${p.loginId}: ${error.message}`)
  }
  if (students) {
    const keep = new Map(students.map((s) => [s.id, s.loginId]))
    for (const [studentId, u] of users) {
      const loginId = keep.get(studentId)
      if (!loginId) await admin.auth.admin.deleteUser(u.id)
      else if (u.email !== studentEmail(loginId) && !passwords.some((p) => p.studentId === studentId)) {
        await admin.auth.admin.updateUserById(u.id, { email: studentEmail(loginId), email_confirm: true })
      }
    }
  }
  if (problems.length) throw new Error(problems.join(', '))
}

/** 한 시간에 한 번 이전 상태를 남긴다 (최근 72개) */
async function snapshot(tx: postgres.TransactionSql) {
  const [last] = await tx`select saved_at from private.app_state_history order by id desc limit 1`
  if (last && Date.now() - new Date(last.saved_at).getTime() < 3_600_000) return
  await tx`insert into private.app_state_history (version, data) select version, data from private.app_state where id = 1`
  await tx`delete from private.app_state_history where id not in (select id from private.app_state_history order by id desc limit 72)`
}

/** 교사 계정이 하나라도 있는지 */
async function hasTeacher() {
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    if (data.users.some((u) => u.app_metadata?.role === 'teacher')) return true
    if (data.users.length < 1000) return false
  }
  return true
}

/**
 * 교사 계정 만들기.
 * - 교사 계정이 하나도 없을 때: 사이트의 "처음 설정" 화면에서 바로 만든다 (첫 사람만).
 * - 이미 있을 때: DB에서 만든 일회용 코드가 있어야 한다 (선생님을 더 추가하거나 잃어버렸을 때).
 */
async function bootstrapTeacher(req: Request, body: { token?: string; email?: string; password?: string }) {
  const { token, email, password } = body
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(req, 'invalid', '이메일 주소를 확인해 주세요.')
  if (!password || password.length < 8) return fail(req, 'invalid', '비밀번호는 8자 이상이어야 해요.')
  if (email.toLowerCase().endsWith('@students.hakmin2027.invalid')) return fail(req, 'invalid', '학생용 주소는 쓸 수 없어요.')
  // 동시에 두 명이 만들지 못하게 잠그고 확인한다
  return await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(2027)`
    if (await hasTeacher()) {
      if (!token) return fail(req, 'forbidden', '선생님 계정이 이미 있어요. 그 계정으로 로그인해 주세요.')
      const [row] = await tx`delete from private.setup_tokens where token = ${token} and expires_at > now() returning token`
      if (!row) return fail(req, 'forbidden', '설정 코드가 맞지 않거나 만료됐어요.')
    }
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: 'teacher' } })
    if (error) return fail(req, 'invalid', `선생님 계정을 만들지 못했어요: ${error.message}`)
    return reply(req, { ok: true, result: null })
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return fail(req, 'invalid', 'POST만 받아요.', 405)

  let body: { method?: unknown; args?: unknown; token?: string; email?: string; password?: string }
  try {
    body = await req.json()
  } catch {
    return fail(req, 'invalid', '요청을 읽을 수 없어요.', 400)
  }
  if (body.method === 'bootstrapTeacher') return bootstrapTeacher(req, body)
  if (body.method === 'setupStatus') return reply(req, { ok: true, result: { needsTeacher: !(await hasTeacher()) } })

  // 1) 로그인 확인
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth, error: authError } = await admin.auth.getUser(jwt)
  if (authError || !auth.user) return fail(req, 'auth', '로그인이 필요해요.')
  const identity = identityOf(auth.user)
  if (!identity) return fail(req, 'auth', '이 계정은 학민 2027에 등록되지 않았어요.')

  const method = body.method
  const args = Array.isArray(body.args) ? body.args : []
  if (!isServerMethod(method)) return fail(req, 'invalid', '알 수 없는 기능이에요.', 400)

  // 비밀번호를 확인하는 기능은 Supabase 로그인으로 현재 비밀번호를 먼저 확인한다
  let verified: string | undefined
  const pwIndex = PASSWORD_CHECKED[method]
  if (pwIndex !== undefined) {
    const pw = String(args[pwIndex] ?? '')
    if (!(await passwordOk(auth.user.email ?? '', pw))) {
      return fail(req, 'invalid', method === 'changeMyPassword' ? '지금 비밀번호가 맞지 않아요.' : '로그인 비밀번호가 맞지 않아요.')
    }
    verified = pw
  }

  // 2) 먼저 잠그지 않고 읽어서 실행해 본다. 읽기만 하는 기능(대부분)은 여기서 끝난다.
  const [peek] = await sql`select data::text as data from private.app_state where id = 1`
  const first = await runMethod(method, args, identity, peek?.data ?? null, verified)
  if (!first.data) return reply(req, first.ok ? { ok: true, result: first.result } : { ok: false, ...first.error })

  // 3)~4) 바꾸는 기능은 줄을 잠그고 최신 데이터로 다시 실행해서 저장한다.
  //    여럿이 동시에 표결해도 한 명씩 차례로 처리되어 아무도 실패하지 않는다.
  const out = await sql.begin(async (tx) => {
    const [row] = await tx`select version, data::text as data from private.app_state where id = 1 for update`
    const o = await runMethod(method, args, identity, row?.data ?? null, verified)
    if (!o.data) return o
    if (row) {
      await snapshot(tx)
      await tx`update private.app_state set data = ${o.data}::text::jsonb, version = version + 1, updated_at = now() where id = 1`
    } else {
      const r = await tx`insert into private.app_state (id, version, data) values (1, 1, ${o.data}::text::jsonb) on conflict (id) do nothing returning version`
      if (r.length === 0) throw new Error('동시에 처음 만들기')
    }
    return o
  })

  // 5) 학생 로그인 계정 맞추기 (저장한 뒤에)
  if (out.data) {
    try {
      await syncAuth(out.passwords, out.students)
    } catch (e) {
      console.error('syncAuth', e)
      return fail(req, 'invalid', '저장은 됐지만 학생 로그인 계정을 맞추지 못했어요. 비밀번호 재발급으로 다시 시도해 주세요.')
    }
  }
  return reply(req, out.ok ? { ok: true, result: out.result } : { ok: false, ...out.error })
})
