import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, bigint } from 'drizzle-orm/pg-core'
import type { Settings } from '@/lib/settings'

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID())
const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })
const created = () => at('created_at').notNull().defaultNow()

// --- Better Auth. The names are the library's own. -----------------------------------

export const user = pgTable('user', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: created(),
  updatedAt: at('updated_at').notNull().defaultNow(),
})
export const session = pgTable('session', {
  id: id(),
  token: text('token').notNull().unique(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: at('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: created(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.userId)])
export const account = pgTable('account', {
  id: id(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: at('access_token_expires_at'),
  refreshTokenExpiresAt: at('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: created(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.userId)])
export const verification = pgTable('verification', {
  id: id(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: created(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index().on(t.identifier)])
export const authRateLimit = pgTable('auth_rate_limit', {
  id: id(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})

// --- Players ---------------------------------------------------------------------------

export interface Worn { body: number; hat: string; coat: string; paint: string; bell: string; horn: string }

/** One player. A guest has no user yet, and gets one when they sign in. */
export const profile = pgTable('profile', {
  id: id(),
  userId: text('user_id').unique().references(() => user.id, { onDelete: 'cascade' }),
  username: text('username'),
  xp: integer('xp').notNull().default(0),
  /** Always the sum of this player's coin_entry rows. Both change in one transaction. */
  coins: integer('coins').notNull().default(0),
  worn: jsonb('worn').$type<Worn>().notNull(),
  settings: jsonb('settings').$type<Partial<Settings>>().notNull().default({}),
  stats: jsonb('stats').$type<number[]>().notNull().default([]),
  runs: integer('runs').notNull().default(0),
  wins: integer('wins').notNull().default(0),
  hidden: boolean('hidden').notNull().default(false),
  seenAt: at('seen_at').notNull().defaultNow(),
  isRiding: boolean('is_riding').notNull().default(false),
  createdAt: created(),
}, (t) => [uniqueIndex('profile_username').on(sql`lower(${t.username})`), check('coins_not_negative', sql`${t.coins} >= 0`)])

const player = (name: string) => text(name).notNull().references(() => profile.id, { onDelete: 'cascade' })

/** A guest is known by a random cookie. Only its hash is stored. */
export const guest = pgTable('guest', {
  tokenHash: text('token_hash').primaryKey(),
  profileId: player('profile_id'),
  claimedAt: at('claimed_at'),
  createdAt: created(),
}, (t) => [index().on(t.profileId)])

export const inventory = pgTable('inventory', {
  profileId: player('profile_id'),
  item: text('item').notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.profileId, t.item] })])

export const coinEntry = pgTable('coin_entry', {
  id: id(),
  profileId: player('profile_id'),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  /** What it was for, such as the run or the item. The same thing is never booked twice. */
  about: text('about').notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex('coin_entry_once').on(t.profileId, t.reason, t.about)])

export const achievement = pgTable('achievement', {
  profileId: player('profile_id'),
  name: text('name').notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.profileId, t.name] })])

// --- Runs ----------------------------------------------------------------------------------

export const run = pgTable('run', {
  id: text('id').primaryKey(),
  route: text('route').notNull(),
  difficulty: integer('difficulty').notNull(),
  over: integer('over').notNull(),
  score: integer('score').notNull(),
  lanterns: integer('lanterns').notNull(),
  health: integer('health').notNull(),
  seconds: integer('seconds').notNull(),
  createdAt: created(),
}, (t) => [index('run_board').on(t.route, t.difficulty, t.score)])

export const runPlayer = pgTable('run_player', {
  runId: text('run_id').notNull().references(() => run.id, { onDelete: 'cascade' }),
  slot: integer('slot').notNull(),
  /** Empty when the account was deleted. The page then says "Former crew member". */
  profileId: text('profile_id').references(() => profile.id, { onDelete: 'set null' }),
  award: text('award').notNull(),
  stats: jsonb('stats').$type<number[]>().notNull(),
  coins: integer('coins').notNull(),
  xp: integer('xp').notNull(),
}, (t) => [primaryKey({ columns: [t.runId, t.slot] }), index().on(t.profileId)])

// --- Friends ---------------------------------------------------------------------------------

export const friendship = pgTable('friendship', {
  /** The two ids in alphabetical order, so one pair can only have one row. */
  low: player('low'),
  high: player('high'),
  askedBy: text('asked_by').notNull(),
  isAccepted: boolean('is_accepted').notNull().default(false),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.low, t.high] }), index().on(t.high)])

export const block = pgTable('block', {
  profileId: player('profile_id'),
  blockedId: player('blocked_id'),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.profileId, t.blockedId] }), index().on(t.blockedId)])

export const invite = pgTable('invite', {
  fromId: player('from_id'),
  toId: player('to_id'),
  room: text('room').notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.fromId, t.toId] }), index().on(t.toId)])

export const rateLimit = pgTable('rate_limit', {
  key: text('key').primaryKey(),
  count: real('count').notNull(),
  resetAt: at('reset_at').notNull(),
})
