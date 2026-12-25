import { answer } from '@/server/api'
import { whoIs } from '@/server/auth'
import { getDb } from '@/server/db/index'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { limit } from '@/server/limit'
import { createGuest, GUEST_COOKIE } from '@/server/players'

const reply = (body: unknown, status = 200) => Response.json(body ?? null, { status, headers: { 'Cache-Control': 'private, no-store' } })
const STATUS: Partial<Record<string, number>> = { sign_in: 401, not_found: 404, too_many: 429 }

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  // Other websites cannot make a visitor's browser do things here.
  if (request.headers.get('origin') !== new URL(env().SITE_URL).origin) return reply({ error: 'invalid' }, 403)
  let cookie: string | null = null
  try {
    const text = await request.text()
    if (text.length > 4000) throw new AppError('invalid')
    const db = await getDb()
    const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
    const result = await answer((await params).name, { db, me: await whoIs(db, request.headers), address }, parse(text), async () => {
      await limit(db, `guest:${address}`, 30, 3600)
      const made = await createGuest(db)
      cookie = made.cookie
      return made.profile
    })
    const response = reply(result)
    const secure = env().SITE_URL.startsWith('https:') ? '; Secure' : ''
    if (cookie) response.headers.append('Set-Cookie', `${GUEST_COOKIE}=${cookie}; Path=/; Max-Age=${365 * 24 * 3600}; HttpOnly; SameSite=Lax${secure}`)
    return response
  } catch (error) {
    if (error instanceof AppError) return reply({ error: error.code }, STATUS[error.code] ?? 400)
    console.error(error)
    return reply({ error: 'broken' }, 500)
  }
}

function parse(text: string): unknown {
  try { return text ? JSON.parse(text) : {} } catch { throw new AppError('invalid') }
}
