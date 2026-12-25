import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { RunReport } from '@last-tram/protocol'
import { Over, rewardFor, ROUTES, Stat, STAT_COUNT } from '@last-tram/sim'
import { z } from 'zod'
import type { ACHIEVEMENTS } from '@/lib/catalog'
import type { Db } from './db/index'
import { t } from './db/index'
import { friendIds } from './friends'
import { displayName } from './names'
import { addStats, type Profile } from './players'

export const reportSchema: z.ZodType<RunReport> = z.object({
  runId: z.uuid(), room: z.string().max(16), route: z.string().max(32), difficulty: z.int().min(0).max(2), over: z.int().min(1).max(3),
  score: z.int().min(0).max(100_000), lanterns: z.int().min(0).max(3), health: z.int().min(0).max(100), seconds: z.int().min(0).max(3600),
  players: z.array(z.object({ id: z.string().max(64), name: z.string().max(32), award: z.string().max(32), stats: z.array(z.number()).length(STAT_COUNT) })).max(4),
})

/**
 * Books a finished run: the run, coins, experience and achievements, all or nothing.
 * The room may send the same run again and again, and only the first one counts.
 */
export async function recordRun(db: Db, report: RunReport): Promise<'new' | 'known'> {
  const won = report.over === Over.Arrived
  const reward = rewardFor({ total: report.score, lanterns: report.lanterns }, report.difficulty, won)
  return db.transaction(async (tx) => {
    // The id is the primary key. Whoever comes second waits here, and then finds that the row exists.
    const added = await tx.insert(t.run).values({
      id: report.runId, route: report.route, difficulty: report.difficulty, over: report.over, score: report.score, lanterns: report.lanterns, health: report.health, seconds: report.seconds,
    }).onConflictDoNothing().returning()
    if (!added.length) return 'known'
    const ids = report.players.map((p) => p.id)
    // Always in the same order, so two runs with the same people cannot lock each other out.
    const profiles = ids.length ? await tx.select().from(t.profile).where(inArray(t.profile.id, ids)).orderBy(t.profile.id).for('update') : []
    for (const [slot, player] of report.players.entries()) {
      const profile = profiles.find((p) => p.id === player.id)
      await tx.insert(t.runPlayer).values({ runId: report.runId, slot, profileId: profile?.id ?? null, award: player.award, stats: player.stats, coins: reward.coins, xp: reward.xp })
      if (!profile) continue
      const stats = addStats(profile.stats, player.stats)
      const runs = profile.runs + 1
      await tx.insert(t.coinEntry).values({ profileId: profile.id, amount: reward.coins, reason: 'run', about: report.runId })
      await tx.update(t.profile).set({ coins: profile.coins + reward.coins, xp: profile.xp + reward.xp, runs, wins: profile.wins + (won ? 1 : 0), stats, isRiding: false }).where(eq(t.profile.id, profile.id))
      const names = achievementsFor(report, won, runs, stats)
      if (names.length) await tx.insert(t.achievement).values(names.map((name) => ({ profileId: profile.id, name }))).onConflictDoNothing()
    }
    return 'new'
  })
}

function achievementsFor(report: RunReport, won: boolean, runs: number, stats: number[]): string[] {
  const rules: Record<(typeof ACHIEVEMENTS)[number], boolean> = {
    'first-ride': true, 'first-depot': won, 'three-lanterns': report.lanterns === 3, monsoon: won && report.difficulty === 1, kalbaishakhi: won && report.difficulty === 2,
    'full-crew': won && report.players.length === 4, spotless: won && report.health === 100, 'cow-whisperer': stats[Stat.Cows]! >= 10, 'ghost-host': stats[Stat.Ghosts]! >= 5,
    'bucket-brigade': stats[Stat.Bailed]! >= 2000, 'ten-runs': runs >= 10, 'fifty-runs': runs >= 50,
  }
  return Object.entries(rules).flatMap(([name, isDone]) => (isDone ? [name] : []))
}

export async function history(db: Db, profileId: string, count = 20) {
  const mine = await db.select({ run: t.run, award: t.runPlayer.award, coins: t.runPlayer.coins }).from(t.runPlayer).innerJoin(t.run, eq(t.run.id, t.runPlayer.runId))
    .where(eq(t.runPlayer.profileId, profileId)).orderBy(desc(t.run.createdAt)).limit(count)
  if (!mine.length) return []
  const crews = await db.select({ runId: t.runPlayer.runId, playerId: t.runPlayer.profileId, id: t.profile.id, username: t.profile.username }).from(t.runPlayer)
    .leftJoin(t.profile, eq(t.profile.id, t.runPlayer.profileId)).where(inArray(t.runPlayer.runId, mine.map((m) => m.run.id)))
  return mine.map(({ run, award, coins }) => ({
    ...run, createdAt: run.createdAt.toISOString(), award, coins,
    /** null stands for somebody who deleted their account. */
    crew: crews.filter((c) => c.runId === run.id && c.playerId !== profileId).map((c) => (c.id ? displayName({ id: c.id, username: c.username }) : null)),
  }))
}

export interface BoardRow { place: number; name: string; score: number; lanterns: number; isYou: boolean }

/** The best run of each signed-in player. */
export async function leaderboard(db: Db, me: Profile | null, input: { route: string; difficulty: number; who: 'friends' | 'everyone' }): Promise<BoardRow[]> {
  if (!ROUTES.some((r) => r.id === input.route)) return []
  const only = input.who === 'friends' ? (me ? [me.id, ...(await friendIds(db, me.id))] : []) : null
  if (only?.length === 0) return []
  const best = db.selectDistinctOn([t.profile.id], { id: t.profile.id, name: t.profile.username, score: t.run.score, lanterns: t.run.lanterns }).from(t.runPlayer)
    .innerJoin(t.run, eq(t.run.id, t.runPlayer.runId)).innerJoin(t.profile, eq(t.profile.id, t.runPlayer.profileId))
    .where(and(eq(t.run.route, input.route), eq(t.run.difficulty, input.difficulty), isNotNull(t.profile.userId), isNotNull(t.profile.username), only ? inArray(t.profile.id, only) : undefined))
    .orderBy(t.profile.id, desc(t.run.score)).as('best')
  const rows = await db.select().from(best).orderBy(desc(best.score), sql`${best.name}`).limit(50)
  return rows.map((r, i) => ({ place: i + 1, name: r.name!, score: r.score, lanterns: r.lanterns, isYou: r.id === me?.id }))
}
