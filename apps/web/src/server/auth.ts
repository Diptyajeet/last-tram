import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { getDb, t, type Db } from './db/index'
import { env } from './env'
import { claimGuest, GUEST_COOKIE, hashGuest, profileOfGuest, profileOfUser, type Profile } from './players'

export const readCookie = (header: string | null | undefined, name: string) => header?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)

function create(db: Db) {
  const e = env()
  return betterAuth({
    appName: 'Last Tram',
    baseURL: e.SITE_URL,
    secret: e.AUTH_SECRET,
    trustedOrigins: [new URL(e.SITE_URL).origin],
    database: drizzleAdapter(db, { provider: 'pg', schema: { user: t.user, session: t.session, account: t.account, verification: t.verification, rateLimit: t.authRateLimit } }),
    socialProviders: e.hasGoogle ? { google: { clientId: e.GOOGLE_CLIENT_ID!, clientSecret: e.GOOGLE_CLIENT_SECRET!, prompt: 'select_account' } } : {},
    // Only for automated tests. env() refuses to start a production build with it.
    emailAndPassword: { enabled: e.testLogin },
    session: { expiresIn: 60 * 24 * 3600, updateAge: 24 * 3600, cookieCache: { enabled: true, maxAge: 300 } },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: e.testLogin ? 500 : 30, customRules: { '/get-session': false } },
    databaseHooks: {
      session: {
        create: {
          after: async (session, context) => {
            // Whatever a guest collected on this browser moves into the account.
            const guest = hashGuest(readCookie(context?.request?.headers.get('cookie') ?? context?.headers?.get('cookie'), GUEST_COOKIE))
            if (guest) await claimGuest(db, session.userId, guest)
          },
        },
      },
    },
    advanced: { disableOriginCheck: false, disableCSRFCheck: false, cookiePrefix: 'last_tram', database: { generateId: () => crypto.randomUUID() } },
    telemetry: { enabled: false },
  })
}

const holder = globalThis as unknown as { lastTramAuth?: { db: Db; auth: ReturnType<typeof create> } }
export function authFor(db: Db) {
  if (holder.lastTramAuth?.db !== db) holder.lastTramAuth = { db, auth: create(db) }
  return holder.lastTramAuth.auth
}
export const getAuth = async () => authFor(await getDb())

/** Works out who is asking. Nobody at all is a normal answer. */
export async function whoIs(db: Db, headers: Headers): Promise<Profile | null> {
  const found = await authFor(db).api.getSession({ headers })
  if (found) return profileOfUser(db, found.user.id)
  const guest = hashGuest(readCookie(headers.get('cookie'), GUEST_COOKIE))
  return guest ? profileOfGuest(db, guest) : null
}
