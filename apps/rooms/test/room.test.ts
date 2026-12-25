import { CloseCode, encodeClient, newRoomCode, signTicket } from '@last-tram/protocol'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { knock, Player, SECRET, startRun, ticketFor, waitFor } from './client'
import { cleanUp, inside, keep, website } from './website'

beforeEach(() => website.open())
afterEach(cleanUp)

describe('entering', () => {
  test('needs a signed, fresh ticket for this room, from our own page', async () => {
    const room = newRoomCode()
    const good = ticketFor(room, 'a')
    expect((await knock(room, 'nonsense')).status).toBe(401)
    expect((await knock(room, await signTicket(good, 'wrong secret'))).status).toBe(401)
    expect((await knock(room, await signTicket({ ...good, room: newRoomCode() }, SECRET))).status).toBe(401)
    expect((await knock(room, await signTicket({ ...good, until: Date.now() - 1 }, SECRET))).status).toBe(401)
    expect((await knock(room, await signTicket(good, SECRET), 'https://evil.test')).status).toBe(403)
    expect((await knock('short', await signTicket(good, SECRET))).status).toBe(404)
  })

  test('a ticket works once', async () => {
    const room = newRoomCode()
    const first = await Player.join(room, 'a', undefined, { once: 'same' })
    await waitFor(() => expect(first.lobby).not.toBeNull())
    const second = await Player.join(room, 'b', undefined, { once: 'same' })
    await waitFor(() => expect(second.closed).toBe(CloseCode.Closed))
  })

  test('refuses a fifth player, a guessed code, an old page and a blocked player', async () => {
    const room = newRoomCode()
    for (const id of ['a', 'b', 'c', 'd']) await Player.join(room, id, undefined, { blocked: id === 'a' ? ['enemy'] : [] })
    const closes = async (player: Promise<Player>, code: number) => { const p = await player; await waitFor(() => expect(p.closed).toBe(code)) }
    await closes(Player.join(room, 'e'), CloseCode.Full)
    await closes(Player.join(room, 'enemy'), CloseCode.Blocked)
    await closes(Player.join(newRoomCode(), 'a', undefined, { opens: false }), CloseCode.NotFound)
    await closes(Player.join(newRoomCode(), 'a', undefined, { version: 0 }), CloseCode.Version)
  })

  test('the host can remove a player, and the next one becomes host when the host leaves', async () => {
    const room = newRoomCode()
    const [a, b, c] = [await Player.join(room, 'a'), await Player.join(room, 'b'), await Player.join(room, 'c')]
    await waitFor(() => expect(b.lobby?.members).toHaveLength(3))
    b.say({ type: 'remove', slot: 0 })
    a.say({ type: 'remove', slot: 2 })
    await waitFor(() => expect(c.closed).toBe(CloseCode.Removed))
    const again = await Player.join(room, 'c')
    await waitFor(() => expect(again.closed).toBe(CloseCode.Removed))
    expect(a.closed).toBeNull()
    a.say({ type: 'leave' })
    await waitFor(() => expect(b.lobby?.members).toMatchObject([{ name: 'b', host: true }]))
  })

  test('only the host sets the route, and closed routes stay closed', async () => {
    const room = newRoomCode()
    const [a, b] = [await Player.join(room, 'a'), await Player.join(room, 'b')]
    b.say({ type: 'setup', route: 0, difficulty: 2 })
    a.say({ type: 'setup', route: 2, difficulty: 1 })
    a.say({ type: 'setup', route: 0, difficulty: 1 })
    await waitFor(() => expect(a.lobby).toMatchObject({ route: 0, difficulty: 1 }))
  })
})

describe('cheating', () => {
  test('there is no message that says where you are or what you scored', async () => {
    const [a, b] = keep(await startRun(2)) as [Player, Player]
    const before = await inside(a.room, (r) => r.run!.state.players[1]!.x)
    // The largest inputs, and bytes that look like a position.
    b.raw(new Uint8Array([1, 1, 200, 200, 255]))
    b.say({ type: 'input', seq: 2, input: { mx: 8, mz: 8, buttons: 0 } })
    await new Promise((resolve) => setTimeout(resolve, 500))
    const after = await inside(a.room, (r) => r.run!.state.players[1]!.x)
    expect(Math.abs(after - before)).toBeLessThan(3)
  })

  test('floods, huge and broken messages end that connection and not the run', async () => {
    const [a, b, c, d] = keep(await startRun(4)) as [Player, Player, Player, Player]
    for (let i = 0; i < 400; i++) b.raw(encodeClient({ type: 'input', seq: i + 1, input: { mx: i % 8, mz: 0, buttons: 0 } }))
    c.raw(new Uint8Array(5000))
    for (let i = 0; i < 8; i++) d.raw(new Uint8Array([99, i]))
    await waitFor(() => expect([b.closed, c.closed, d.closed]).toEqual([CloseCode.TooFast, CloseCode.TooLarge, CloseCode.BadMessage]))
    const tick = a.state!.tick
    await waitFor(() => expect(a.state!.tick).toBeGreaterThan(tick + 10))
    expect(a.closed).toBeNull()
  })
})

