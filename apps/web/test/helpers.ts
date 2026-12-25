import { randomBytes, randomUUID } from 'node:crypto'
import type { RunReport } from '@last-tram/protocol'
import { STAT_COUNT } from '@last-tram/sim'
import { eq, sql } from 'drizzle-orm'
import { openLocal, openPostgres, t, type Db } from '@/server/db/index'
import { profileOfUser, type Profile } from '@/server/players'

/** An empty database: in memory, or a real Postgres when TEST_DATABASE_URL is set. */
export async function testDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const url = process.env.TEST_DATABASE_URL
  if (!url) {
    const local = await openLocal()
    await local.migrate()
    return local
  }
  const name = `t_${randomBytes(6).toString('hex')}`
  const admin = await openPostgres(url, 1)
  await admin.db.execute(sql.raw(`create database ${name}`))
  const own = await openPostgres(Object.assign(new URL(url), { pathname: `/${name}` }).toString(), 20)
  await own.migrate()
  return { db: own.db, close: async () => { await own.close(); await admin.db.execute(sql.raw(`drop database ${name} with (force)`)); await admin.close() } }
}

let n = 0
export async function person(db: Db, username: string | null = `player_${++n}`): Promise<Profile & { userId: string }> {
  const [user] = await db.insert(t.user).values({ name: 'Real Name', email: `${randomUUID()}@example.test` }).returning()
  const profile = await profileOfUser(db, user!.id)
  if (username) await db.update(t.profile).set({ username }).where(eq(t.profile.id, profile.id))
  return { ...profile, username, userId: user!.id }
}
export const fresh = async (db: Db, id: string): Promise<Profile> => (await db.select().from(t.profile).where(eq(t.profile.id, id)))[0]!

export async function give(db: Db, id: string, coins: number, xp = 0) {
  await db.insert(t.coinEntry).values({ profileId: id, amount: coins, reason: 'test', about: randomUUID() })
  await db.update(t.profile).set({ coins: sql`${t.profile.coins} + ${coins}`, xp: sql`${t.profile.xp} + ${xp}` }).where(eq(t.profile.id, id))
}
export async function sumOf(db: Db, id: string): Promise<number> {
  const [row] = await db.select({ sum: sql<number>`coalesce(sum(${t.coinEntry.amount}), 0)::int` }).from(t.coinEntry).where(eq(t.coinEntry.profileId, id))
  return row!.sum
}
export const report = (ids: string[], more: Partial<RunReport> = {}): RunReport => ({
  runId: randomUUID(), room: 'abcdefgh', route: 'last-line', difficulty: 1, over: 1, score: 400, lanterns: 2, health: 80, seconds: 420,
  players: ids.map((id) => ({ id, name: 'x', award: 'pump', stats: new Array<number>(STAT_COUNT).fill(1) })), ...more,
})
