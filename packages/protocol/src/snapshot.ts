import type { State } from '@last-tram/sim'
import { createRun, STAT_COUNT } from '@last-tram/sim'
import type { Reader, Writer } from './bytes'

/**
 * Turns the state into a list of whole numbers and back. The number after each
 * name is how many parts one unit is split into, so 100 keeps centimetres.
 * The seed, the time of the next event and the statistics are never sent.
 */
type Fields = readonly (readonly [string, number])[]

const RUN: Fields = [['tick', 1], ['route', 1], ['difficulty', 1], ['slow', 1], ['crew', 1], ['over', 1], ['timeLeft', 20], ['pos', 100],
  ['speed', 100], ['notch', 1], ['brake', 1], ['doors', 1], ['grip', 200], ['pole', 1], ['swing', 1000], ['fuse', 1], ['water', 50], ['health', 50],
  ['dip', 20], ['overload', 20], ['stall', 20], ['pushed', 200], ['fares', 1], ['mood', 100], ['stop', 1], ['waiting', 1], ['doorTimer', 20], ['standing', 1]]
const PLAYER: Fields = [['on', 1], ['x', 200], ['z', 200], ['vx', 100], ['vz', 100], ['face', 1], ['stun', 20], ['item', 1], ['held', 1], ['job', 1], ['jobAt', 1], ['progress', 200], ['lock', 1], ['pause', 20]]
const ITEM: Fields = [['kind', 1], ['x', 100], ['y', 100], ['z', 100], ['vx', 100], ['vy', 100], ['vz', 100], ['holder', 1], ['fill', 100], ['thrower', 1], ['age', 5]]
const SEAT: Fields = [['on', 1], ['look', 1], ['dest', 1], ['paid', 1], ['wet', 1], ['mood', 2]]
const TRACK: Fields = [['kind', 1], ['at', 50], ['length', 10], ['deep', 1], ['progress', 200], ['leaving', 20], ['age', 5]]
const LEAK: Fields = [['left', 5], ['x', 50], ['z', 50]]
const GUST: Fields = [['left', 5], ['x', 50], ['z', 50], ['vx', 50], ['vz', 50], ['cool', 20]]
const GHOST: Fields = [['phase', 1], ['x', 50], ['z', 50], ['leader', 1], ['age', 5]]

type Row = Record<string, number>
function rowsOf(s: State): [Row, Fields][] {
  const as = (value: object) => value as unknown as Row
  return [
    [as(s), RUN],
    ...s.players.map((p): [Row, Fields] => [as(p), PLAYER]),
    ...s.items.map((i): [Row, Fields] => [as(i), ITEM]),
    ...s.seats.map((p): [Row, Fields] => [as(p), SEAT]),
    ...s.track.map((t): [Row, Fields] => [as(t), TRACK]),
    ...s.leaks.map((l): [Row, Fields] => [as(l), LEAK]),
    [as(s.gust), GUST],
    [as(s.ghost), GHOST],
  ]
}

const template = createRun({ seed: 0, players: 1 })
export const FIELD_COUNT = rowsOf(template).reduce((sum, [, fields]) => sum + fields.length, 0)

export type Flat = Int32Array<ArrayBuffer>

export function flatten(s: State): Flat {
  const flat = new Int32Array(FIELD_COUNT)
  let k = 0
  for (const [row, fields] of rowsOf(s)) for (const [name, scale] of fields) flat[k++] = Math.round(row[name]! * scale)
  // Whether a deep flood will stop the motor is a surprise. Players only see water.
  let at = RUN.length + s.players.length * PLAYER.length + s.items.length * ITEM.length + s.seats.length * SEAT.length + 3
  for (let i = 0; i < s.track.length; i++, at += TRACK.length) flat[at] = 0
  return flat
}

export function unflatten(flat: Flat): State {
  const s = createRun({ seed: 0, players: 1 })
  let k = 0
  for (const [row, fields] of rowsOf(s)) for (const [name, scale] of fields) row[name] = flat[k++]! / scale
  // The browser runs the rules a moment ahead, but it must never invent trouble.
  s.rng = 0
  s.nextEvent = 1e9
  s.stats = s.players.map(() => new Array<number>(STAT_COUNT).fill(0))
  return s
}

/** Writes what changed since the last snapshot, or everything when there is none. */
export function writeFlat(w: Writer, next: Flat, base: Flat | null): void {
  let gap = 0
  for (let i = 0; i < FIELD_COUNT; i++) {
    const change = (next[i]! - (base ? base[i]! : 0)) | 0
    if (change === 0) { gap++; continue }
    w.uint(gap + 1).int(change)
    gap = 0
  }
  w.uint(0)
}

export function readFlat(r: Reader, base: Flat | null): Flat {
  const flat: Flat = base ? base.slice() : new Int32Array(FIELD_COUNT)
  let i = -1
  for (let skip = r.uint(); skip !== 0; skip = r.uint()) {
    i += skip
    if (i >= FIELD_COUNT) throw new Error('A field is out of range')
    flat[i] = flat[i]! + r.int()
  }
  return flat
}
