import { CloseCode } from '@last-tram/protocol'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { Player, startRun, waitFor } from './client'
import { cleanUp, inside, keep, stubOf, website } from './website'

beforeEach(() => website.open())
afterEach(cleanUp)

describe('reconnecting', () => {
  test('a dropped player gets the same character back, and a bot works in between', async () => {
    const [a, b] = keep(await startRun(2)) as [Player, Player]
    b.drop()
    await waitFor(() => expect(a.lobby!.members[1]!.here).toBe(false))
    const x = a.state!.players[1]!.x
    await waitFor(() => expect(Math.abs(a.state!.players[1]!.x - x)).toBeGreaterThan(0.5))
    await b.connect()
    await waitFor(() => expect(a.lobby!.members[1]!.here).toBe(true))
    expect(b.lobby!.you).toBe(1)
    await waitFor(() => expect(b.match?.base).toBeTruthy())
    b.say({ type: 'input', seq: 1, input: { mx: -8, mz: 0, buttons: 0 } })
    await waitFor(() => expect(b.state!.players[1]!.vx).toBeLessThan(-1))
  })

  test('a stranger cannot walk into a run', async () => {
    const [a] = keep(await startRun(2)) as [Player]
    const late = await Player.join(a.room, 'late')
    await waitFor(() => expect(late.closed).toBe(CloseCode.Started))
  })

  test('a restarted room carries on with the run', async () => {
    const [a, b] = keep(await startRun(2)) as [Player, Player]
    await waitFor(() => expect(a.state!.tick).toBeGreaterThan(30))
    const saved = await inside(a.room, (r) => { r.saveRun(); return r.run!.state.tick })
    a.drop(); b.drop()
    // The object dies on the spot, as it does when Cloudflare moves it.
    await runInDurableObject(stubOf(a.room), (_, state) => state.abort("test")).catch(() => {})
    await a.connect()
    await waitFor(() => expect(a.match?.base?.state.tick ?? 0).toBeGreaterThan(saved))
    expect(a.lobby).toMatchObject({ phase: 'run', you: 0 })
    expect(a.state!.tick).toBeLessThan(saved + 400)
  })
})

