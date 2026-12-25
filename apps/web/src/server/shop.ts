import { eq } from 'drizzle-orm'
import { levelFor } from '@last-tram/sim'
import { itemOf } from '@/lib/catalog'
import type { Db } from './db/index'
import { t } from './db/index'
import { AppError } from './errors'

/** Buys one item. The price and the level come from the server's own list, never from the browser. */
export async function buy(db: Db, profileId: string, itemId: string): Promise<number> {
  const item = itemOf(itemId)
  if (!item || item.price === 0) throw new AppError('not_found')
  return db.transaction(async (tx) => {
    // The lock makes two purchases by one player wait for each other.
    const [me] = await tx.select().from(t.profile).where(eq(t.profile.id, profileId)).for('update')
    if (!me) throw new AppError('not_found')
    if (levelFor(me.xp).level < item.level) throw new AppError('level_too_low')
    const added = await tx.insert(t.inventory).values({ profileId, item: item.id }).onConflictDoNothing().returning()
    if (!added.length) throw new AppError('already_owned')
    if (me.coins < item.price) throw new AppError('not_enough_coins')
    await tx.insert(t.coinEntry).values({ profileId, amount: -item.price, reason: 'shop', about: item.id })
    await tx.update(t.profile).set({ coins: me.coins - item.price }).where(eq(t.profile.id, profileId))
    return me.coins - item.price
  })
}
