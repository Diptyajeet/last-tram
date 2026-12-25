import { desc, eq, or } from 'drizzle-orm'
import type { Db } from './db/index'
import { t } from './db/index'
import { AppError } from './errors'
import { listFriends } from './friends'
import { limit } from './limit'
import type { Profile } from './players'

/** Everything stored about a player, in one object. */
export async function exportData(db: Db, me: Profile) {
  await limit(db, `export:${me.id}`, 5, 3600)
  const { userId } = me
  const [user] = userId ? await db.select({ name: t.user.name, email: t.user.email, createdAt: t.user.createdAt }).from(t.user).where(eq(t.user.id, userId)) : []
  return {
    exportedAt: new Date().toISOString(),
    account: user ?? null,
    sessions: userId ? await db.select({ createdAt: t.session.createdAt, expiresAt: t.session.expiresAt, ipAddress: t.session.ipAddress, userAgent: t.session.userAgent }).from(t.session).where(eq(t.session.userId, userId)) : [],
    profile: me,
    items: await db.select({ item: t.inventory.item, createdAt: t.inventory.createdAt }).from(t.inventory).where(eq(t.inventory.profileId, me.id)),
    coins: await db.select({ amount: t.coinEntry.amount, reason: t.coinEntry.reason, about: t.coinEntry.about, createdAt: t.coinEntry.createdAt }).from(t.coinEntry).where(eq(t.coinEntry.profileId, me.id)).orderBy(desc(t.coinEntry.createdAt)),
    achievements: await db.select({ name: t.achievement.name, createdAt: t.achievement.createdAt }).from(t.achievement).where(eq(t.achievement.profileId, me.id)),
    runs: (await db.select({ run: t.run, mine: t.runPlayer }).from(t.runPlayer).innerJoin(t.run, eq(t.run.id, t.runPlayer.runId)).where(eq(t.runPlayer.profileId, me.id))).map(({ run, mine }) => ({ ...run, award: mine.award, stats: mine.stats, coins: mine.coins, xp: mine.xp })),
    people: await listFriends(db, me),
  }
}

/** Removes the account and everything personal. Runs stay, without a link to the person. */
export async function deleteAccount(db: Db, me: Profile): Promise<void> {
  const { userId } = me
  if (!userId) throw new AppError('sign_in')
  await db.transaction(async (tx) => {
    const [user] = await tx.select().from(t.user).where(eq(t.user.id, userId)).for('update')
    if (!user) throw new AppError('not_found')
    for (const what of ['name', 'friend', 'invite', 'open', 'join', 'export']) await tx.delete(t.rateLimit).where(eq(t.rateLimit.key, `${what}:${me.id}`))
    await tx.delete(t.verification).where(or(eq(t.verification.identifier, user.email), eq(t.verification.identifier, userId)))
    // The database removes sessions, the profile, items, coins, friends and blocks with it.
    await tx.delete(t.user).where(eq(t.user.id, userId))
  })
}
