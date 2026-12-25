import { isSigned } from '@last-tram/protocol'
import { Over } from '@last-tram/sim'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import type { Player} from './client';
import { SECRET, startRun, waitFor } from './client'
import { cleanUp, inside, keep, website } from './website'

beforeEach(() => website.open())
afterEach(cleanUp)

describe('a whole run', () => {
  test('four players with 150 ms delay, jitter and short drops stay in step and finish', async () => {
    const crew = keep(await startRun(4, { delay: 150, jitter: 30 }))
    crew.forEach((p) => p.play())
    const hiccup = setInterval(() => crew[Math.floor(Math.random() * 4)]!.stick(400), 2500)
    await waitFor(() => crew.forEach((p) => expect(p.result).not.toBeNull()), 85_000).catch((error) => { console.log(JSON.stringify({ ...crew[0]!.state, seats: 0, items: 0 })); throw error })
    clearInterval(hiccup)
    expect(new Set(crew.map((p) => JSON.stringify(p.result))).size).toBe(1)
    expect(crew[0]!.result!.over).toBe(Over.Arrived)
    const seconds = crew[0]!.state!.tick / 20
    for (const p of crew) {
      // Everybody ends with the same picture of the run.
      expect(p.state).toEqual(crew[0]!.state)
      const sorted = [...p.match!.corrections].sort((x, y) => x - y)
      console.log(p.id, 'correction, middle:', sorted[Math.floor(sorted.length / 2)]!.toFixed(3), 'm, 95%:', sorted[Math.floor(sorted.length * 0.95)]!.toFixed(2), 'm;', Math.round(p.bytes / seconds), 'bytes/s in;', (p.sent / seconds).toFixed(1), 'messages/s out')
      expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(0.05)
      expect(p.sent / seconds).toBeLessThanOrEqual(15)
    }
    await waitFor(() => expect(website.reports).toHaveLength(1))
    expect(await isSigned('result', website.reports[0]!.body, website.reports[0]!.signature, SECRET)).toBe(true)
    expect(JSON.parse(website.reports[0]!.body)).toMatchObject({ route: 'test', players: [{ id: 'player0' }, { id: 'player1' }, { id: 'player2' }, { id: 'player3' }] })
  })

  test('the result waits when the website is away, and arrives later', async () => {
    website.works = false
    const [a] = keep(await startRun(2)) as [Player]
    await inside(a.room, (r) => { r.run!.state.pos = 61.99; r.run!.state.stop = 3; r.run!.state.speed = 3 })
    await waitFor(() => expect(a.result).not.toBeNull())
    await waitFor(async () => expect(await inside(a.room, (r) => r.parcels())).toMatchObject([{ tries: 1 }]))
    website.works = true
    // The alarm is five seconds away.
    await waitFor(() => expect(website.reports.length).toBe(1), 12_000)
    await waitFor(async () => expect(await inside(a.room, (r) => r.parcels())).toEqual([]))
    a.say({ type: 'again' })
    await waitFor(() => expect(a.lobby!.phase).toBe('lobby'))
  })
})
