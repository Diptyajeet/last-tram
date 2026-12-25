import { z } from 'zod'

const isDeployed = process.env.NODE_ENV === 'production' && process.env.LOCAL_PRODUCTION !== '1'
/** Known to everybody on purpose. They only protect a copy on your own computer. */
const secret = (name: string) => {
  const value = z.string().min(32, 'needs at least 32 characters')
  return isDeployed ? value : value.default(`local-only-${name}-never-use-this-on-a-server`)
}

const schema = z.object({
  SITE_URL: isDeployed ? z.url() : z.url().default('http://localhost:3000'),
  ROOMS_URL: isDeployed ? z.url() : z.url().default('http://localhost:8787'),
  AUTH_SECRET: secret('auth'),
  ROOM_SECRET: secret('room'),
  DATABASE_URL: isDeployed ? z.string().startsWith('postgres') : z.string().startsWith('postgres').optional(),
  /** Folder of the local database, or "memory". */
  LOCAL_DB: z.string().default('.data/db'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Lets automated tests sign in without Google. */
  TEST_LOGIN: z.enum(['0', '1']).default('0'),
})

/** Exported for the test that proves the production build refuses to start. */
export function readEnv(source: Record<string, string | undefined>, isProduction = process.env.NODE_ENV === 'production') {
  const filled = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''))
  const parsed = schema.safeParse(filled)
  if (!parsed.success) throw new Error(`Settings are missing or wrong:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`)
  if (isProduction && parsed.data.TEST_LOGIN === '1') throw new Error('TEST_LOGIN is on. A production build never starts with it, because anybody could sign in as anybody.')
  return { ...parsed.data, testLogin: parsed.data.TEST_LOGIN === '1', hasGoogle: Boolean(parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET) }
}

let cached: ReturnType<typeof readEnv> | undefined
export const env = () => (cached ??= readEnv(process.env))
