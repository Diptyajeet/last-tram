import * as fc from 'fast-check'
import { Bot } from '@last-tram/bots'
import { advance, createRun, hashState, IDLE } from '@last-tram/sim'
import { describe, expect, test } from 'vitest'
import { decodeClient, decodeServer, encodeClient, encodeSnapshot, flatten, isRoomCode, newRoomCode, openTicket, signTicket, unflatten, type Flat, type Ticket } from '../src/index'

const playing = (steps: number, each: (s: ReturnType<typeof createRun>, k: number) => void) => {
  const s = createRun({ seed: 42, players: 4, difficulty: 2 })
  const bots = [0, 1, 2, 3].map((i) => new Bot({ seed: i }))
  for (let k = 0; k < steps && !s.over; k++) { advance(s, bots.map((b, i) => b.play(s, i))); each(s, k) }
}

describe('snapshots', () => {
  test('changes rebuild the same state, and stay small', () => {
    let sent: Flat | null = null
    let have: { number: number; flat: Flat } | null = null
    let bytes = 0, count = 0
    playing(4000, (s, k) => {
      if (k % 2) return
      const next = flatten(s)
      const data = encodeSnapshot(next, sent, { number: count, ack: k, ackSteps: 1, events: [] })
      const message = decodeServer(data, have)
      if (message.type !== 'snapshot') throw new Error(message.type)
      expect(message.snapshot.flat).toEqual(next)
      have = message.snapshot
      sent = next
      if (count++) bytes += data.length
    })
    expect(bytes / count).toBeLessThan(160)
  })

  test('the surprises never leave the room', () => {
    const s = createRun({ seed: 987654321, players: 2 })
    s.track[0] = { kind: 1, at: 80, length: 30, deep: 1, progress: 0, leaving: 0, age: 0 }
    const seen = unflatten(flatten(s))
    expect(seen.rng).toBe(0)
    expect(seen.track[0]!.deep).toBe(0)
    expect(seen.nextEvent).toBeGreaterThan(1e6)
  })

  test('a missing snapshot is noticed', () => {
    const flat = flatten(createRun({ seed: 1, players: 1 }))
    const data = encodeSnapshot(flat, flat, { number: 5, ack: 0, ackSteps: 0, events: [] })
    expect(decodeServer(data, { number: 3, flat }).type).toBe('gap')
  })

  test('a state from the wire can be played on', () => {
    playing(300, (s, k) => {
      if (k !== 299) return
      const copy = unflatten(flatten(s))
      for (let i = 0; i < 40; i++) advance(copy, [IDLE])
      expect(hashState(copy)).toMatch(/^[0-9a-f]{8}$/)
    })
  })
})

describe('messages from browsers', () => {
  test('come back as they were', () => {
    for (const m of [{ type: 'input', seq: 70000, input: { mx: -8, mz: 3, buttons: 3 } }, { type: 'setup', route: 2, difficulty: 1 }, { type: 'start' }, { type: 'say', phrase: 7 }] as const) expect(decodeClient(encodeClient(m))).toEqual(m)
  })
  test('random bytes are refused or are a valid message, and nothing else happens', () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 80 }), (bytes) => {
      let message
      try { message = decodeClient(bytes) } catch { return }
      if (message.type === 'input') {
        expect(Math.abs(message.input.mx)).toBeLessThanOrEqual(8)
        expect(message.input.buttons).toBeLessThanOrEqual(3)
      }
      expect(decodeClient(encodeClient(message))).toEqual(message)
    }), { numRuns: 5000 })
  })
})

describe('tickets', () => {
  const ticket: Ticket = { id: 'a', once: 'b', room: 'abcdefgh', opens: true, name: 'Mitu', level: 1, look: { body: 0, hat: '', coat: '' }, tram: { paint: '', bell: '', horn: '' }, blocked: [], version: 1, until: 2000 }
  test('open once signed, and not when changed, late or signed by someone else', async () => {
    const text = await signTicket(ticket, 'secret')
    expect(await openTicket(text, 'secret', 1000)).toEqual(ticket)
    expect(await openTicket(text, 'other', 1000)).toBeNull()
    expect(await openTicket(text, 'secret', 2001)).toBeNull()
    expect(await openTicket(`x${text}`, 'secret', 1000)).toBeNull()
    expect(await openTicket('nonsense', 'secret', 1000)).toBeNull()
  })
  test('room codes are well formed', () => { for (let i = 0; i < 200; i++) expect(isRoomCode(newRoomCode())).toBe(true) })
})
