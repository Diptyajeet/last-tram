import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import type { Difficulty, Input, State } from '../src/index'
import { advance, awardsFor, Button, CONFIG, createRun, findTarget, Happened, hashState, IDLE, isSevere, ITEM_SLOTS, Job, Kind, levelFor, MAX_PLAYERS, Over, rewardFor, ROUTES, scoreOf, SPOTS, STAT_COUNT, step, Trouble } from '../src/index'

/** Inputs that hold for a while, like those of a person who has no idea what they are doing. */
function noise(seed: number): () => (Input | undefined)[] {
  let r = seed | 1
  const next = () => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (r >>> 0) / 2 ** 32 }
  const held: Input[] = Array.from({ length: MAX_PLAYERS }, () => IDLE)
  return () => held.map((_, i) => {
    if (next() < 0.12) held[i] = { mx: Math.round(next() * 16 - 8), mz: Math.round(next() * 16 - 8), buttons: Math.floor(next() * 4) }
    return held[i]
  })
}

function checkState(s: State) {
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error(`${path} is ${value} at ${s.tick}`) }
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`)
  }
  walk(s, 'state')
  expect(s.water).toBeGreaterThanOrEqual(0)
  expect(s.water).toBeLessThanOrEqual(100)
  expect(s.health).toBeGreaterThanOrEqual(0)
  expect(s.speed).toBeGreaterThanOrEqual(0)
  expect(s.items).toHaveLength(ITEM_SLOTS)
  // One item has one holder, and both sides agree about it.
  const held = s.players.flatMap((p) => (p.item >= 0 ? [p.item] : []))
  expect(new Set(held).size).toBe(held.length)
  s.players.forEach((p, i) => { if (p.item >= 0) { expect(s.items[p.item]!.holder).toBe(i); expect(s.items[p.item]!.kind).not.toBe(0) } })
  s.items.forEach((item, k) => { if (item.holder >= 0) expect(s.players[item.holder]!.item).toBe(k) })
  expect(s.track.filter((t) => isSevere(t.kind) && !t.leaving).length).toBeLessThanOrEqual(1)
  expect(s.items.filter((i) => i.kind === Kind.Bucket).length).toBe(s.crew > 2 ? 2 : 1)
}

describe('the rules', () => {
  test('the same seed and inputs always give the same run', () => {
    fc.assert(fc.property(fc.integer(), fc.integer({ min: 1, max: 4 }), fc.constantFrom<Difficulty>(0, 1, 2), (seed, players, difficulty) => {
      const play = () => {
        const s = createRun({ seed, players, difficulty })
        const inputs = noise(seed)
        for (let i = 0; i < 600; i++) advance(s, inputs())
        return hashState(s)
      }
      expect(play()).toBe(play())
    }), { numRuns: 60 })
  })

  test('step leaves the old state alone and agrees with advance', () => {
    const start = createRun({ seed: 5, players: 3, difficulty: 2 })
    const before = hashState(start)
    let pure = start
    const fast = createRun({ seed: 5, players: 3, difficulty: 2 })
    const a = noise(9), b = noise(9)
    for (let i = 0; i < 1500; i++) { pure = step(pure, a()).state; advance(fast, b()) }
    expect(hashState(start)).toBe(before)
    expect(hashState(pure)).toBe(hashState(fast))
  })

  test('two thousand careless runs never break the state', { timeout: 120_000 }, () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const s = createRun({ seed, players: 1 + (seed % 4), difficulty: (seed % 3) as Difficulty, route: seed % 3, slow: seed % 11 === 0 })
      const inputs = noise(seed * 77)
      // Start in different places, so that all parts of a route are seen.
      s.pos = ((seed * 13) % 17) * 100
      while (s.stop < 3 && ROUTES[s.route]!.at[s.stop]! < s.pos) s.stop++
      for (let i = 0; i < 900 && !s.over; i++) { advance(s, inputs()); if (i % 60 === 0) checkState(s) }
      checkState(s)
    }
  })

  test('wild inputs cannot make a player faster', () => {
    const s = createRun({ seed: 1, players: 1 })
    const from = s.players[0]!.x
    for (let i = 0; i < 20; i++) advance(s, [{ mx: 1e9, mz: 0, buttons: 0 }])
    expect(s.players[0]!.x - from).toBeLessThanOrEqual(CONFIG.player.speed)
  })
})

const at = (s: State, i: number, spot: { x: number; z: number }) => Object.assign(s.players[i]!, { x: spot.x, z: Math.max(-0.9, Math.min(1, spot.z)) })
const calm = (players = 2) => { const s = createRun({ seed: 3, players }); s.nextEvent = 1e6; return s }
const press = (buttons: number): Input => ({ mx: 0, mz: 0, buttons })
const hold = (s: State, steps: number, inputs: Input[]) => { const all = []; for (let i = 0; i < steps; i++) all.push(...advance(s, inputs)); return all }

describe('jobs', () => {
  test('one player wins when two grab the same thing, and the other is told', () => {
    const s = calm()
    Object.assign(s.items[0]!, { x: 0.5, z: 0.5 })
    at(s, 0, { x: 0.2, z: 0.5 }); at(s, 1, { x: 0.8, z: 0.5 })
    const events = hold(s, 1, [press(Button.Action), press(Button.Action)])
    expect(s.players.filter((p) => p.item === 0)).toHaveLength(1)
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining([Happened.Grab, Happened.Miss]))
  })

  test('a thrown fuse is caught by a friend', () => {
    const s = calm()
    at(s, 0, SPOTS.fuses); at(s, 1, { x: -2.6, z: -0.8 })
    hold(s, 1, [press(Button.Action)])
    expect(s.items[s.players[0]!.item]!.kind).toBe(Kind.Fuse)
    hold(s, 1, [IDLE])
    hold(s, 1, [{ mx: 8, mz: 0, buttons: Button.Alt }])
    hold(s, 20, [IDLE])
    expect(s.items[s.players[1]!.item]?.kind).toBe(Kind.Fuse)
  })

  test('without a fuse the tram coasts to a stop, and a new fuse brings it back', () => {
    const s = calm(1)
    s.notch = 2
    hold(s, 200, [])
    expect(s.speed).toBeGreaterThan(5)
    s.fuse = 0
    hold(s, 300, [])
    expect(s.speed).toBe(0)
    at(s, 0, SPOTS.fuses)
    hold(s, 1, [press(1)]); hold(s, 1, [IDLE])
    at(s, 0, SPOTS.fuseBox)
    hold(s, 30, [press(1)])
    expect(s.fuse).toBe(1)
  })

  test('a deep flood needs two people to push', () => {
    for (const pushers of [1, 2]) {
      const s = calm(2)
      s.pos = 300
      s.stall = 0.05
      at(s, 0, { x: -11, z: 0 }); at(s, 1, pushers === 2 ? { x: -11.3, z: 0.4 } : { x: 0, z: 0 })
      hold(s, 100, [press(1), pushers === 2 ? press(1) : IDLE])
      expect(s.stall === 0).toBe(pushers === 2)
    }
  })

  test('the bell moves a taxi but not a cow, and the cow wants a banana', () => {
    const s = calm(1)
    s.pos = 200
    const cow = { kind: Trouble.Cow, at: 204, length: 0, deep: 0, progress: 0, leaving: 0, age: 0 }
    s.track[0] = { ...cow, kind: Trouble.Taxi }
    s.track[1] = { ...cow, at: 206 }
    at(s, 0, SPOTS.bell)
    for (let i = 0; i < 3; i++) { hold(s, 1, [press(1)]); hold(s, 1, [IDLE]) }
    expect(s.track[0]!.leaving).toBeGreaterThan(0)
    expect(s.track[1]!.leaving).toBe(0)
    hold(s, 60, [IDLE])
    at(s, 0, SPOTS.bananas)
    hold(s, 1, [press(1)]); hold(s, 1, [IDLE])
    at(s, 0, { x: 15, z: 0 })
    expect(findTarget(s, 0)?.job).toBe(Job.Feed)
    hold(s, 1, [press(1)])
    expect(s.track[1]!.leaving).toBeGreaterThan(0)
  })

  test('a stop lets people off and on, and passing it upsets them', () => {
    const s = calm(2)
    s.pos = ROUTES[0]!.at[1]
    s.seats.forEach((seat) => { if (seat.on) seat.dest = 1 })
    s.doors = 1
    hold(s, 240, [])
    expect(s.waiting).toBe(0)
    expect(s.mood).toBeGreaterThan(1)
    const t = calm(2)
    t.pos = ROUTES[0]!.at[1] + CONFIG.stop.zone + 1
    t.seats.forEach((seat) => { if (seat.on) seat.dest = 1 })
    const events = hold(t, 1, [])
    expect(events.some((e) => e.type === Happened.MissedStop)).toBe(true)
  })

  test('hitting something fast costs health and knocks people over', () => {
    const s = calm(2)
    Object.assign(s, { pos: 200, speed: 6, notch: 2 })
    s.track[0] = { kind: Trouble.Taxi, at: 204, length: 0, deep: 0, progress: 0, leaving: 0, age: 0 }
    const events = hold(s, 20, [])
    expect(s.health).toBeLessThan(100)
    expect(events.some((e) => e.type === Happened.Knock)).toBe(true)
  })
})

describe('the end of a run', () => {
  test('arriving, breaking down and midnight all end it', () => {
    const run = (change: Partial<State>) => { const s = calm(); Object.assign(s, change); hold(s, 2, []); return s.over }
    expect(run({ pos: 1800, stop: 3 })).toBe(Over.Arrived)
    expect(run({ health: 0 })).toBe(Over.Broken)
    expect(run({ timeLeft: 0.01 })).toBe(Over.Midnight)
  })

  test('a lost run still earns something and a better one earns more', () => {
    const lost = calm(); lost.over = Over.Midnight
    const won = calm(); Object.assign(won, { over: Over.Arrived, fares: 300, mood: 12, timeLeft: 60 })
    expect(rewardFor(scoreOf(lost), 0, false).coins).toBeGreaterThan(0)
    expect(rewardFor(scoreOf(won), 0, true).coins).toBeGreaterThan(rewardFor(scoreOf(lost), 0, false).coins)
    expect(scoreOf(won).lanterns).toBeGreaterThan(1)
  })

  test('everybody gets a different award', () => {
    fc.assert(fc.property(fc.array(fc.array(fc.nat(50), { minLength: STAT_COUNT, maxLength: STAT_COUNT }), { minLength: 1, maxLength: 4 }), (stats) => {
      const awards = awardsFor(stats, stats.length)
      expect(awards.every(Boolean)).toBe(true)
      expect(new Set(awards).size).toBe(stats.length)
    }))
  })

  test('levels only go up', () => {
    let last = 1
    for (let xp = 0; xp < 20_000; xp += 37) { const { level } = levelFor(xp); expect(level).toBeGreaterThanOrEqual(last); last = level }
  })
})
