import { and, eq, gt, lt, or, sql } from 'drizzle-orm'
import { isRoomCode } from '@last-tram/protocol'
import { levelFor } from '@last-tram/sim'
import type { Db } from './db/index'
import { t } from './db/index'
import { AppError } from './errors'
import { limit } from './limit'
import { displayName } from './names'
import type { Profile } from './players'

const pair = (a: string, b: string) => (a < b ? { low: a, high: b } : { low: b, high: a })
const isPair = (a: string, b: string) => { const { low, high } = pair(a, b); return and(eq(t.friendship.low, low), eq(t.friendship.high, high)) }
const MAX_FRIENDS = 100

async function byName(db: Db, name: string): Promise<Profile> {
  const [found] = await db.select().from(t.profile).where(sql`lower(${t.profile.username}) = ${name.toLowerCase()}`)
  if (!found) throw new AppError('not_found')
  return found
}

export async function friendIds(db: Db, me: string): Promise<string[]> {
  const rows = await db.select().from(t.friendship).where(and(eq(t.friendship.isAccepted, true), or(eq(t.friendship.low, me), eq(t.friendship.high, me))))
  return rows.map((r) => (r.low === me ? r.high : r.low))
}

/** Everybody who may not meet this player, whoever of the two pressed "block". */
export async function blockedIds(db: Db, me: string): Promise<string[]> {
  const rows = await db.select().from(t.block).where(or(eq(t.block.profileId, me), eq(t.block.blockedId, me))).limit(200)
  return rows.map((r) => (r.profileId === me ? r.blockedId : r.profileId))
}

export async function askFriend(db: Db, me: Profile, name: string): Promise<void> {
  if (!me.userId) throw new AppError('sign_in')
  if (!me.username) throw new AppError('name_missing')
  await limit(db, `friend:${me.id}`, 20, 3600)
  const other = await byName(db, name)
  if (other.id === me.id) throw new AppError('yourself')
  // Somebody who blocked you looks the same as somebody who does not exist.
  if ((await blockedIds(db, me.id)).includes(other.id)) throw new AppError('not_found')
  if ((await friendIds(db, me.id)).length >= MAX_FRIENDS) throw new AppError('full')
  const [row] = await db.select().from(t.friendship).where(isPair(me.id, other.id))
  if (row?.isAccepted) throw new AppError('already_friends')
  // Both asked each other: that is a yes.
  if (row && row.askedBy !== me.id) await db.update(t.friendship).set({ isAccepted: true }).where(isPair(me.id, other.id))
  else await db.insert(t.friendship).values({ ...pair(me.id, other.id), askedBy: me.id }).onConflictDoNothing()
}

export async function answerFriend(db: Db, me: Profile, name: string, isYes: boolean): Promise<void> {
  const other = await byName(db, name)
  const asked = and(isPair(me.id, other.id), eq(t.friendship.askedBy, other.id), eq(t.friendship.isAccepted, false))
  const done = isYes ? await db.update(t.friendship).set({ isAccepted: true }).where(asked).returning() : await db.delete(t.friendship).where(asked).returning()
  if (!done.length) throw new AppError('not_found')
}

export async function removeFriend(db: Db, me: Profile, name: string): Promise<void> {
  await db.delete(t.friendship).where(isPair(me.id, (await byName(db, name)).id))
}

export async function setBlock(db: Db, me: Profile, name: string, isOn: boolean): Promise<void> {
  if (!me.userId) throw new AppError('sign_in')
  const other = await byName(db, name)
  if (other.id === me.id) throw new AppError('yourself')
  if (!isOn) return void (await db.delete(t.block).where(and(eq(t.block.profileId, me.id), eq(t.block.blockedId, other.id))))
  await db.transaction(async (tx) => {
    await tx.insert(t.block).values({ profileId: me.id, blockedId: other.id }).onConflictDoNothing()
    await tx.delete(t.friendship).where(isPair(me.id, other.id))
    await tx.delete(t.invite).where(or(and(eq(t.invite.fromId, me.id), eq(t.invite.toId, other.id)), and(eq(t.invite.fromId, other.id), eq(t.invite.toId, me.id))))
  })
}

const MENU_SECONDS = 90
const RUN_SECONDS = 15 * 60
type Status = 'menu' | 'riding' | 'away'
/** Nothing is written during a run, so a run counts as online for as long as one can last. */
function statusOf(p: Pick<Profile, 'hidden' | 'seenAt' | 'isRiding'>): Status {
  if (p.hidden) return 'away'
  const age = (Date.now() - p.seenAt.getTime()) / 1000
  return p.isRiding && age < RUN_SECONDS ? 'riding' : age < MENU_SECONDS ? 'menu' : 'away'
}

export async function listFriends(db: Db, me: Profile) {
  const rows = await db.select({ friendship: t.friendship, other: t.profile }).from(t.friendship)
    .innerJoin(t.profile, sql`${t.profile.id} = case when ${t.friendship.low} = ${me.id} then ${t.friendship.high} else ${t.friendship.low} end`)
    .where(or(eq(t.friendship.low, me.id), eq(t.friendship.high, me.id)))
  const blocked = await db.select({ other: t.profile }).from(t.block).innerJoin(t.profile, eq(t.profile.id, t.block.blockedId)).where(eq(t.block.profileId, me.id))
  const order: Status[] = ['menu', 'riding', 'away']
  return {
    friends: rows.filter((r) => r.friendship.isAccepted).map(({ other }) => ({ name: displayName(other), level: levelFor(other.xp).level, status: statusOf(other) }))
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name)),
    asking: rows.filter((r) => !r.friendship.isAccepted && r.friendship.askedBy !== me.id).map(({ other }) => displayName(other)),
    asked: rows.filter((r) => !r.friendship.isAccepted && r.friendship.askedBy === me.id).map(({ other }) => displayName(other)),
    blocked: blocked.map(({ other }) => displayName(other)),
  }
}

export async function sendInvite(db: Db, me: Profile, name: string, room: string): Promise<void> {
  if (!isRoomCode(room)) throw new AppError('invalid')
  await limit(db, `invite:${me.id}`, 30, 600)
  const other = await byName(db, name)
  if (!(await friendIds(db, me.id)).includes(other.id)) throw new AppError('not_friends')
  await db.insert(t.invite).values({ fromId: me.id, toId: other.id, room }).onConflictDoUpdate({ target: [t.invite.fromId, t.invite.toId], set: { room, createdAt: new Date() } })
}

const INVITE_MINUTES = 15

/** Called now and then by open menus. It says "I am here" and brings the invites. */
export async function inbox(db: Db, me: Profile) {
  await db.update(t.profile).set({ seenAt: new Date(), isRiding: false }).where(eq(t.profile.id, me.id))
  if (!me.userId) return { invites: [], asking: 0 }
  const since = new Date(Date.now() - INVITE_MINUTES * 60_000)
  const [invites, asking] = await Promise.all([
    db.select({ room: t.invite.room, id: t.profile.id, username: t.profile.username }).from(t.invite).innerJoin(t.profile, eq(t.profile.id, t.invite.fromId)).where(and(eq(t.invite.toId, me.id), gt(t.invite.createdAt, since))),
    db.$count(t.friendship, and(eq(t.friendship.isAccepted, false), sql`${t.friendship.askedBy} <> ${me.id}`, or(eq(t.friendship.low, me.id), eq(t.friendship.high, me.id)))),
  ])
  return { invites: invites.map((i) => ({ room: i.room, from: displayName(i) })), asking }
}

export async function dropInvite(db: Db, me: Profile, room: string): Promise<void> {
  await db.delete(t.invite).where(and(eq(t.invite.toId, me.id), or(eq(t.invite.room, room), lt(t.invite.createdAt, new Date(Date.now() - INVITE_MINUTES * 60_000)))))
}
