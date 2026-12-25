import { sql } from 'drizzle-orm'
import type { Db } from './db/index'
import { t } from './db/index'
import { AppError } from './errors'

/** Counts in one statement, so requests that arrive together cannot slip through. */
export async function limit(db: Db, key: string, max: number, seconds: number): Promise<void> {
  const [row] = await db.insert(t.rateLimit).values({ key, count: 1, resetAt: new Date(Date.now() + seconds * 1000) }).onConflictDoUpdate({
    target: t.rateLimit.key,
    set: {
      count: sql`case when ${t.rateLimit.resetAt} < now() then 1 else ${t.rateLimit.count} + 1 end`,
      resetAt: sql`case when ${t.rateLimit.resetAt} < now() then excluded.reset_at else ${t.rateLimit.resetAt} end`,
    },
  }).returning()
  if (row!.count > max) throw new AppError('too_many')
}
