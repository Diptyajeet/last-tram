import { getAuth } from '@/server/auth'
import { env } from '@/server/env'

/** Signs in without Google, for automated tests and local work. It does not exist in production. */
export async function POST(request: Request): Promise<Response> {
  if (!env().testLogin) return new Response('Not found', { status: 404 })
  const { name } = (await request.json()) as { name: string }
  const who = { email: `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}@example.test`, password: 'only-for-local-tests' }
  const { api } = await getAuth()
  const known = await api.signInEmail({ body: who, headers: request.headers, asResponse: true })
  return known.ok ? known : api.signUpEmail({ body: { ...who, name }, headers: request.headers, asResponse: true })
}
