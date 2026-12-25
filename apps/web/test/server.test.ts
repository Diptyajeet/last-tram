import { randomUUID } from 'node:crypto'
import { openTicket } from '@last-tram/protocol'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { START_LOOK } from '@/lib/catalog'
import { deleteAccount, exportData } from '@/server/account'
import { answer, viewOf } from '@/server/api'
import { t, type Db } from '@/server/db/index'
import { env, readEnv } from '@/server/env'
import { answerFriend, askFriend, inbox, listFriends, sendInvite, setBlock } from '@/server/friends'
import { limit } from '@/server/limit'
import { displayName, isNameAllowed } from '@/server/names'
import { claimGuest, createGuest, hashGuest, profileOfGuest, setUsername, wear } from '@/server/players'
import { history, leaderboard, recordRun, reportSchema } from '@/server/runs'
import { buy } from '@/server/shop'
import { ticketFor } from '@/server/tickets'
import { fresh, give, person, report, sumOf, testDb } from './helpers'

let db: Db
let close: () => Promise<void>
beforeAll(async () => { ({ db, close } = await testDb()) })
afterAll(() => close())
const together = <T>(count: number, run: (i: number) => Promise<T>) => Promise.allSettled(Array.from({ length: count }, (_, i) => run(i)))
const worked = (results: PromiseSettledResult<unknown>[]) => results.filter((r) => r.status === 'fulfilled').length

describe('money', () => {
  test('the same result sent 20 times at once pays once', async () => {
    const [a, b] = [await person(db), await person(db)]
    const same = report([a.id, b.id])
    const results = await together(20, () => recordRun(db, same))
    expect(worked(results)).toBe(20)
    expect(results.filter((r) => r.status === 'fulfilled' && r.value === 'new')).toHaveLength(1)
    for (const p of [a, b]) {
      const now = await fresh(db, p.id)
      expect(now.coins).toBeGreaterThan(0)
      expect(now.coins).toBe(await sumOf(db, p.id))
      expect(now.runs).toBe(1)
      expect(await history(db, p.id)).toMatchObject([{ coins: now.coins }])
    }
  })

  test('two clicks at once buy one item', async () => {
    const a = await person(db)
    await give(db, a.id, 1000, 5000)
    expect(worked(await together(8, () => buy(db, a.id, 'coat-navy')))).toBe(1)
    expect((await fresh(db, a.id)).coins).toBe(920)
    expect(await sumOf(db, a.id)).toBe(920)
  })

  test('two purchases at once cannot overspend', async () => {
    const a = await person(db)
    await give(db, a.id, 200, 5000)
    const items = ['paint-red', 'coat-raincoat', 'hat-tokri', 'bell-temple', 'horn-bulb']
    expect(worked(await together(items.length, (i) => buy(db, a.id, items[i]!)))).toBe(1)
    const { coins } = await fresh(db, a.id)
    expect(coins).toBeGreaterThanOrEqual(0)
    expect(coins).toBe(await sumOf(db, a.id))
    // What was refused is not in the wardrobe either.
    expect(await db.$count(t.inventory, eq(t.inventory.profileId, a.id))).toBe(1)
  })

  test('runs and purchases at the same time keep the balance right', async () => {
    const a = await person(db)
    await give(db, a.id, 300, 5000)
    await together<unknown>(12, (i) => (i % 2 ? recordRun(db, report([a.id])) : buy(db, a.id, ['hat-gamchha', 'coat-navy', 'bell-bicycle'][i % 3]!)))
    expect((await fresh(db, a.id)).coins).toBe(await sumOf(db, a.id))
  })

  test('the database itself refuses a negative balance, and levels lock items', async () => {
    const a = await person(db)
    await expect(db.update(t.profile).set({ coins: -1 }).where(eq(t.profile.id, a.id))).rejects.toThrow()
    await give(db, a.id, 5000)
    await expect(buy(db, a.id, 'paint-durga')).rejects.toThrow('level_too_low')
    await expect(buy(db, a.id, 'nothing')).rejects.toThrow('not_found')
  })

  test('only owned things can be worn', async () => {
    const a = await person(db)
    await expect(wear(db, a, { ...START_LOOK, hat: 'hat-pot' })).rejects.toThrow('not_owned')
    await expect(wear(db, a, { ...START_LOOK, hat: 'coat-khaki' })).rejects.toThrow('invalid')
    await wear(db, a, { ...START_LOOK, body: 3 })
    expect((await fresh(db, a.id)).worn.body).toBe(3)
  })

  test('strange results are refused', () => {
    expect(reportSchema.safeParse(report(['a'])).success).toBe(true)
    expect(reportSchema.safeParse(report(['a'], { score: 1e9 })).success).toBe(false)
    expect(reportSchema.safeParse(report(['a', 'b', 'c', 'd', 'e'])).success).toBe(false)
  })
})

describe('guests', () => {
  const newUser = async () => (await db.insert(t.user).values({ name: 'N', email: `${randomUUID()}@example.test` }).returning())[0]!.id

  test('progress moves into a new account once, also when asked many times at once', async () => {
    const { profile, cookie } = await createGuest(db)
    await recordRun(db, report([profile.id]))
    const { coins } = await fresh(db, profile.id)
    const [one, two] = [await newUser(), await newUser()]
    const results = await together(10, (i) => claimGuest(db, i % 2 ? one : two, hashGuest(cookie)!))
    expect(results.filter((r) => r.status === 'fulfilled' && r.value)).toHaveLength(1)
    const owners = await db.select().from(t.profile).where(eq(t.profile.id, profile.id))
    expect([one, two]).toContain(owners[0]!.userId)
    expect(owners[0]!.coins).toBe(coins)
    expect(await profileOfGuest(db, hashGuest(cookie)!)).toBeNull()
  })

  test('an account that exists already gets the progress added', async () => {
    const mine = await person(db)
    await recordRun(db, report([mine.id]))
    await give(db, mine.id, 500, 5000)
    await buy(db, mine.id, 'coat-navy')
    const before = await fresh(db, mine.id)
    const { profile, cookie } = await createGuest(db)
    await recordRun(db, report([profile.id]))
    await give(db, profile.id, 500, 5000)
    await buy(db, profile.id, 'coat-navy')
    await buy(db, profile.id, 'hat-gamchha')
    const guest = await fresh(db, profile.id)
    expect(await claimGuest(db, mine.userId, hashGuest(cookie)!)).toBe(true)
    expect(await claimGuest(db, mine.userId, hashGuest(cookie)!)).toBe(false)
    const after = await fresh(db, mine.id)
    expect(after).toMatchObject({ coins: before.coins + guest.coins, xp: before.xp + guest.xp, runs: 2 })
    expect(await sumOf(db, mine.id)).toBe(after.coins)
    expect(await history(db, mine.id)).toHaveLength(2)
    expect((await viewOf(db, after)).player!.items.sort()).toEqual(['coat-navy', 'hat-gamchha'])
    expect(await fresh(db, profile.id)).toBeUndefined()
  })
})

describe('accounts', () => {
  test('names are checked, unique in any case, and never the Google name', async () => {
    const [a, b] = [await person(db, null), await person(db, null)]
    expect(displayName(a)).toMatch(/^Guest \d{4}$/)
    await setUsername(db, a, 'Mitu_99')
    await expect(setUsername(db, b, 'mitu_99')).rejects.toThrow('name_taken')
    for (const bad of ['ab', 'a'.repeat(17), 'hello there', 'admin', 'Sh1thead', 'মিতু', 'f_u_c_k']) expect(isNameAllowed(bad), bad).toBe(false)
    for (const good of ['Mitu', 'tram_driver_7', 'ABC']) expect(isNameAllowed(good), good).toBe(true)
    const seen = JSON.stringify([await viewOf(db, a), await listFriends(db, b)])
    expect(seen).not.toContain('Real Name')
    expect(seen).not.toContain('example.test')
  })

  test('deleting an account removes personal data and keeps the run', async () => {
    const [a, b] = [await person(db), await person(db)]
    const same = report([a.id, b.id])
    await recordRun(db, same)
    await askFriend(db, a, b.username!)
    await answerFriend(db, b, a.username!, true)
    await deleteAccount(db, a)
    expect(await fresh(db, a.id)).toBeUndefined()
    expect(await db.$count(t.user, eq(t.user.id, a.userId))).toBe(0)
    for (const table of [t.coinEntry, t.inventory, t.achievement]) expect(await db.$count(table, eq(table.profileId, a.id))).toBe(0)
    expect((await listFriends(db, b)).friends).toEqual([])
    expect((await history(db, b.id))[0]!.crew).toEqual([null])
    // A result that arrives late changes nothing.
    await expect(recordRun(db, report([a.id, b.id]))).resolves.toBe('new')
  })

  test('the download holds my data and nobody else’s secrets', async () => {
    const [a, b] = [await person(db), await person(db)]
    await recordRun(db, report([a.id, b.id]))
    const data = JSON.stringify(await exportData(db, a))
    const [other] = await db.select().from(t.user).where(eq(t.user.id, b.userId))
    expect(data).toContain('"runs":[{')
    expect(data).not.toContain(other!.email)
    expect(data).not.toContain(b.id)
  })

  test('every call checks who is asking', async () => {
    const nobody = { db, me: null, address: 'x' }
    const noGuest = async () => { throw new Error('a guest was made') }
    for (const name of ['username', 'buy', 'history', 'friends', 'askFriend', 'answerFriend', 'removeFriend', 'block', 'invite', 'inbox', 'dropInvite', 'exportData', 'deleteAccount', 'settings']) {
      const error = await answer(name, nobody, {}, noGuest).catch((e: Error) => e.message)
      expect(['sign_in', 'invalid'], name).toContain(error)
    }
    await expect(answer('constructor', nobody, {}, noGuest)).rejects.toThrow('not_found')
    await expect(answer('toString', nobody, {}, noGuest)).rejects.toThrow('not_found')
  })

  test('the test sign-in stops a production build', () => {
    const settings = { SITE_URL: 'https://x.test', ROOMS_URL: 'https://r.test', AUTH_SECRET: 'a'.repeat(32), ROOM_SECRET: 'b'.repeat(32), DATABASE_URL: 'postgres://x' }
    expect(() => readEnv({ ...settings, TEST_LOGIN: '1' }, true)).toThrow('TEST_LOGIN')
    expect(readEnv(settings, true).testLogin).toBe(false)
  })
})

describe('friends', () => {
  test('ask, accept, invite, and block', async () => {
    const [a, b] = [await person(db), await person(db)]
    await askFriend(db, a, b.username!.toUpperCase())
    expect((await listFriends(db, b)).asking).toEqual([a.username])
    // Nobody can say yes to their own question.
    await expect(answerFriend(db, a, b.username!, true)).rejects.toThrow('not_found')
    await expect(sendInvite(db, a, b.username!, 'abcdefgh')).rejects.toThrow('not_friends')
    await answerFriend(db, b, a.username!, true)
    await sendInvite(db, a, b.username!, 'abcdefgh')
    expect((await inbox(db, b)).invites).toEqual([{ room: 'abcdefgh', from: a.username }])
    await setBlock(db, b, a.username!, true)
    expect((await inbox(db, b)).invites).toEqual([])
    await expect(askFriend(db, a, b.username!)).rejects.toThrow('not_found')
    await expect(sendInvite(db, a, b.username!, 'abcdefgh')).rejects.toThrow('not_friends')
    // The ticket tells the room about it, in both directions.
    const { ticket } = await ticketFor(db, a, 'test', { version: 1 })
    expect((await openTicket(ticket, env().ROOM_SECRET, Date.now()))!.blocked).toEqual([b.id])
  })

  test('a hidden player looks away', async () => {
    const [a, b] = [await person(db), await person(db)]
    await askFriend(db, a, b.username!)
    await askFriend(db, b, a.username!)
    await inbox(db, b)
    expect((await listFriends(db, a)).friends).toMatchObject([{ status: 'menu' }])
    await db.update(t.profile).set({ hidden: true }).where(eq(t.profile.id, b.id))
    expect((await listFriends(db, a)).friends).toMatchObject([{ status: 'away' }])
  })
})

describe('leaderboards and limits', () => {
  test('show the best run of each signed-in player', async () => {
    const [a, b] = [await person(db), await person(db)]
    const { profile: guest } = await createGuest(db)
    const on = { route: 'river-line', difficulty: 2 } as const
    await recordRun(db, report([a.id, guest.id], { ...on, score: 300 }))
    await recordRun(db, report([a.id], { ...on, score: 700 }))
    await recordRun(db, report([b.id], { ...on, score: 500 }))
    expect(await leaderboard(db, b, { ...on, who: 'everyone' })).toMatchObject([{ place: 1, name: a.username, score: 700 }, { place: 2, name: b.username, score: 500, isYou: true }])
    expect(await leaderboard(db, b, { ...on, who: 'friends' })).toHaveLength(1)
    expect(await leaderboard(db, null, { ...on, who: 'friends' })).toEqual([])
  })

  test('hold when many requests arrive at once', async () => {
    expect(worked(await together(30, () => limit(db, 'many', 10, 60)))).toBe(10)
  })
})
