import { levelFor } from '@last-tram/sim'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { BODIES } from '@/lib/catalog'
import { DEFAULT_SETTINGS } from '@/lib/settings'
import { deleteAccount, exportData } from './account'
import type { Db } from './db/index'
import { t } from './db/index'
import { env } from './env'
import { AppError } from './errors'
import * as friends from './friends'
import { displayName } from './names'
import type { Profile } from './players'
import { itemsOf, saveSettings, setUsername, wear } from './players'
import { history, leaderboard } from './runs'
import { settingsSchema } from './settings-check'
import { buy } from './shop'
import { ticketFor } from './tickets'

export interface Asker { db: Db; me: Profile | null; address: string }
interface Needed { db: Db; me: Profile; address: string }

/** The view of yourself. The Google name and address are not in it, because no page needs them. */
export async function viewOf(db: Db, me: Profile | null) {
  const signIn = { google: env().hasGoogle, test: env().testLogin }
  if (!me) return { player: null, signIn }
  const [items, achievements] = await Promise.all([itemsOf(db, me.id), db.select({ name: t.achievement.name }).from(t.achievement).where(eq(t.achievement.profileId, me.id))])
  return {
    signIn,
    player: {
      id: me.id, name: displayName(me), username: me.username, isSignedIn: me.userId !== null, coins: me.coins, ...levelFor(me.xp), worn: me.worn, items, hidden: me.hidden,
      /** null until something was saved, so that signing in does not undo the choices made in this browser. */
      settings: Object.keys(me.settings).length ? { ...DEFAULT_SETTINGS, ...me.settings } : null, runs: me.runs, wins: me.wins, stats: me.stats, achievements: achievements.map((a) => a.name),
    },
  }
}
export type Me = Awaited<ReturnType<typeof viewOf>>
export type PlayerView = NonNullable<Me['player']>

const name = z.object({ name: z.string().min(1).max(24) })
const none = z.object({})
const worn = z.object({ body: z.int().min(0).max(BODIES - 1), hat: z.string().max(32), coat: z.string().max(32), paint: z.string().max(32), bell: z.string().max(32), horn: z.string().max(32) })

/** open: everybody. guest: makes a guest when needed. player: a guest or an account. */
type Access = 'open' | 'guest' | 'player'
function call<I extends z.ZodType, O>(access: 'open', input: I, run: (ask: Asker, input: z.output<I>) => Promise<O>): { access: Access; input: I; run: (ask: Asker, input: z.output<I>) => Promise<O> }
function call<I extends z.ZodType, O>(access: 'guest' | 'player', input: I, run: (ask: Needed, input: z.output<I>) => Promise<O>): { access: Access; input: I; run: (ask: Needed, input: z.output<I>) => Promise<O> }
function call(access: Access, input: z.ZodType, run: unknown) { return { access, input, run } as never }

/** Every question a page can ask. Each has a check on its input, and says who may ask. */
export const calls = {
  me: call('open', none, ({ db, me }) => viewOf(db, me)),
  board: call('open', z.object({ route: z.string().max(32), difficulty: z.int().min(0).max(2), who: z.enum(['friends', 'everyone']) }), ({ db, me }, input) => leaderboard(db, me, input)),
  ticket: call('guest', z.object({ room: z.string().max(16).optional(), version: z.int() }), ({ db, me, address }, input) => ticketFor(db, me, address, input)),
  wear: call('guest', worn, ({ db, me }, input) => wear(db, me, input)),
  settings: call('player', z.object({ settings: settingsSchema, hidden: z.boolean() }), ({ db, me }, input) => saveSettings(db, me, input.settings, input.hidden)),
  username: call('player', name, ({ db, me }, input) => setUsername(db, me, input.name)),
  buy: call('player', z.object({ item: z.string().max(32) }), ({ db, me }, input) => buy(db, me.id, input.item)),
  history: call('player', none, ({ db, me }) => history(db, me.id)),
  friends: call('player', none, ({ db, me }) => friends.listFriends(db, me)),
  askFriend: call('player', name, ({ db, me }, input) => friends.askFriend(db, me, input.name)),
  answerFriend: call('player', name.extend({ yes: z.boolean() }), ({ db, me }, input) => friends.answerFriend(db, me, input.name, input.yes)),
  removeFriend: call('player', name, ({ db, me }, input) => friends.removeFriend(db, me, input.name)),
  block: call('player', name.extend({ on: z.boolean() }), ({ db, me }, input) => friends.setBlock(db, me, input.name, input.on)),
  invite: call('player', name.extend({ room: z.string().max(16) }), ({ db, me }, input) => friends.sendInvite(db, me, input.name, input.room)),
  inbox: call('player', none, ({ db, me }) => friends.inbox(db, me)),
  dropInvite: call('player', z.object({ room: z.string().max(16) }), ({ db, me }, input) => friends.dropInvite(db, me, input.room)),
  exportData: call('player', none, ({ db, me }) => exportData(db, me)),
  deleteAccount: call('player', z.object({ sure: z.literal(true) }), ({ db, me }) => deleteAccount(db, me)),
}
export type Calls = typeof calls
export type CallName = keyof Calls
export type InputOf<N extends CallName> = z.input<Calls[N]['input']>
export type OutputOf<N extends CallName> = Awaited<ReturnType<Calls[N]['run']>>

export async function answer(callName: string, ask: Asker, input: unknown, makeGuest: () => Promise<Profile>): Promise<unknown> {
  if (!Object.hasOwn(calls, callName)) throw new AppError('not_found')
  const { access, input: schema, run } = calls[callName as CallName] as { access: Access; input: z.ZodType; run: (ask: Asker, input: unknown) => Promise<unknown> }
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new AppError('invalid')
  const me = ask.me ?? (access === 'guest' ? await makeGuest() : null)
  if (!me && access !== 'open') throw new AppError('sign_in')
  return run({ ...ask, me }, parsed.data)
}
