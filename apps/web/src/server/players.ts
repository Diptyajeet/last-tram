import { createHash, randomBytes } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { BODIES, isFree, itemOf, type ItemKind, START_LOOK } from '@/lib/catalog'
import type { Settings } from '@/lib/settings'
import type { Db } from './db/index'
import { t } from './db/index'
import type { Worn } from './db/schema'
import { AppError } from './errors'
import { limit } from './limit'
import { isNameAllowed } from './names'

export type Profile = typeof t.profile.$inferSelect

export const GUEST_COOKIE = 'last_tram_guest'
export const hashGuest = (value: string | null | undefined): string | null => (value && /^[\w-]{32}$/.test(value) ? createHash('sha256').update(value).digest('hex') : null)

const newLook = () => ({ ...START_LOOK, body: randomBytes(1)[0]! % BODIES })

/** Makes a guest and returns the secret for their cookie. */
export async function createGuest(db: Db): Promise<{ profile: Profile; cookie: string }> {
  const cookie = randomBytes(24).toString('base64url')
  const profile = await db.transaction(async (tx) => {
    const [row] = await tx.insert(t.profile).values({ worn: newLook() }).returning()
    await tx.insert(t.guest).values({ tokenHash: hashGuest(cookie)!, profileId: row!.id })
    return row!
  })
  return { profile, cookie }
}

export async function profileOfGuest(db: Db, tokenHash: string): Promise<Profile | null> {
  const [row] = await db.select({ profile: t.profile }).from(t.guest).innerJoin(t.profile, eq(t.profile.id, t.guest.profileId)).where(and(eq(t.guest.tokenHash, tokenHash), isNull(t.guest.claimedAt)))
  return row?.profile ?? null
}

export async function profileOfUser(db: Db, userId: string): Promise<Profile> {
  const [found] = await db.select().from(t.profile).where(eq(t.profile.userId, userId))
  if (found) return found
  await db.insert(t.profile).values({ userId, worn: newLook() }).onConflictDoNothing()
  return (await db.select().from(t.profile).where(eq(t.profile.userId, userId)))[0]!
}

/**
 * Moves the progress of a guest into the account they just signed in to. It works
 * once: the guest row is locked and then marked, so a second try finds nothing.
 */
export async function claimGuest(db: Db, userId: string, tokenHash: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [guest] = await tx.select().from(t.guest).where(and(eq(t.guest.tokenHash, tokenHash), isNull(t.guest.claimedAt))).for('update')
    if (!guest) return false
    await tx.update(t.guest).set({ claimedAt: new Date() }).where(eq(t.guest.tokenHash, tokenHash))
    const [mine] = await tx.select().from(t.profile).where(eq(t.profile.userId, userId)).for('update')
    if (!mine) {
      // A new account simply takes over everything.
      await tx.update(t.profile).set({ userId }).where(eq(t.profile.id, guest.profileId))
      return true
    }
    const [old] = await tx.select().from(t.profile).where(eq(t.profile.id, guest.profileId)).for('update')
    if (!old) return false
    // Coins move as one entry, so the balance is still the sum of its entries.
    if (old.coins > 0) await tx.insert(t.coinEntry).values({ profileId: mine.id, amount: old.coins, reason: 'guest', about: old.id })
    await tx.insert(t.inventory).select(tx.select({ profileId: sql<string>`${mine.id}`.as('profile_id'), item: t.inventory.item, createdAt: t.inventory.createdAt }).from(t.inventory).where(eq(t.inventory.profileId, old.id))).onConflictDoNothing()
    await tx.insert(t.achievement).select(tx.select({ profileId: sql<string>`${mine.id}`.as('profile_id'), name: t.achievement.name, createdAt: t.achievement.createdAt }).from(t.achievement).where(eq(t.achievement.profileId, old.id))).onConflictDoNothing()
    await tx.update(t.runPlayer).set({ profileId: mine.id }).where(eq(t.runPlayer.profileId, old.id))
    await tx.update(t.profile).set({ coins: mine.coins + old.coins, xp: mine.xp + old.xp, runs: mine.runs + old.runs, wins: mine.wins + old.wins, stats: addStats(mine.stats, old.stats) }).where(eq(t.profile.id, mine.id))
    await tx.delete(t.profile).where(eq(t.profile.id, old.id))
    return true
  })
}

export const addStats = (a: number[], b: number[]): number[] => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => Math.round(((a[i] ?? 0) + (b[i] ?? 0)) * 10) / 10)

export async function setUsername(db: Db, profile: Profile, name: string): Promise<void> {
  if (!profile.userId) throw new AppError('sign_in')
  if (!isNameAllowed(name)) throw new AppError('name_bad')
  await limit(db, `name:${profile.id}`, 8, 3600)
  // The database decides, because two people may ask for the same name at once.
  const taken = await db.update(t.profile).set({ username: name }).where(eq(t.profile.id, profile.id)).then(() => false, (error: unknown) => {
    if (isDuplicate(error)) return true
    throw error
  })
  if (taken) throw new AppError('name_taken')
}

export function isDuplicate(error: unknown): boolean {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) if (e.code === '23505') return true
  return false
}

export async function itemsOf(db: Db, profileId: string): Promise<string[]> {
  return (await db.select({ item: t.inventory.item }).from(t.inventory).where(eq(t.inventory.profileId, profileId))).map((r) => r.item)
}

export async function wear(db: Db, profile: Profile, worn: Worn): Promise<void> {
  const owned = await itemsOf(db, profile.id)
  for (const kind of ['coat', 'hat', 'paint', 'bell', 'horn'] satisfies ItemKind[]) {
    const item = itemOf(worn[kind])
    if (item?.kind !== kind) throw new AppError('invalid')
    if (!isFree(item.id) && !owned.includes(item.id)) throw new AppError('not_owned')
  }
  await db.update(t.profile).set({ worn }).where(eq(t.profile.id, profile.id))
}

export async function saveSettings(db: Db, profile: Profile, settings: Settings, hidden: boolean): Promise<void> {
  await db.update(t.profile).set({ settings, hidden }).where(eq(t.profile.id, profile.id))
}
