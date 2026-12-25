import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { isRoomCode, newRoomCode, signTicket, TICKET_SECONDS } from '@last-tram/protocol'
import { levelFor } from '@last-tram/sim'
import type { Db } from './db/index'
import { t } from './db/index'
import { env } from './env'
import { AppError } from './errors'
import { blockedIds } from './friends'
import { limit } from './limit'
import { displayName } from './names'
import type { Profile } from './players'

/** Without a code this opens a new room. address is the visitor's, and limits people who guess codes. */
export async function ticketFor(db: Db, me: Profile, address: string, input: { room?: string; version: number }): Promise<{ room: string; ticket: string; url: string }> {
  const { room } = input
  if (room === undefined) await limit(db, `open:${me.id}`, 10, 600)
  else {
    if (!isRoomCode(room)) throw new AppError('not_found')
    await limit(db, `join:${me.id}`, 40, 600)
  }
  await limit(db, `ticket:${address}`, 120, 600)
  const code = room ?? newRoomCode()
  await db.update(t.profile).set({ seenAt: new Date(), isRiding: true }).where(eq(t.profile.id, me.id))
  const { body, hat, coat, paint, bell, horn } = me.worn
  const ticket = await signTicket({
    id: me.id, once: randomUUID(), room: code, opens: room === undefined, name: displayName(me), level: levelFor(me.xp).level, look: { body, hat, coat }, tram: { paint, bell, horn },
    blocked: await blockedIds(db, me.id), version: input.version, until: Date.now() + TICKET_SECONDS * 1000,
  }, env().ROOM_SECRET)
  return { room: code, ticket, url: env().ROOMS_URL }
}
