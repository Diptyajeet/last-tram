import type { GameEvent, Input, State } from '@last-tram/sim'
import { advance, cloneState, DT, IDLE, TICKS_PER_SECOND } from '@last-tram/sim'
import type { Snapshot } from './messages'
import { LIMITS } from './messages'
import type { Flat } from './snapshot'
import { unflatten } from './snapshot'

/** What one frame shows: the others a moment in the past, and yourself right now. */
export interface Frame {
  /** Tram, passengers and other players, blended between two snapshots. */
  state: State
  /** The same run as your own browser expects it at this moment. */
  own: State
}

const same = (a: Input, b: Input) => a.mx === b.mx && a.mz === b.mz && a.buttons === b.buttons

/**
 * The browser's side of a live match. It has no sockets and no clock of its own,
 * so tests can drive it with any delay.
 *
 * Your own character: every input is used here at once, on a copy of the newest
 * state. When the room answers, that copy is thrown away, and the inputs the room
 * has not seen yet are played again on top of its answer.
 */
export class MatchClient {
  private newest: { number: number; flat: Flat; state: State } | null = null
  private readonly past: { at: number; state: State }[] = []
  /** One entry for each local step: the input, and the number it was sent with. */
  private readonly steps: { seq: number; input: Input }[] = []
  private predicted: State | null = null
  private seq = 0
  private current: Input = IDLE
  private allowance = 4
  private sinceSent = 0
  private leftover = 0
  /** Difference between the room's time and ours, in steps. */
  private offset: number | null = null
  private error = { x: 0, z: 0 }
  /** How far the last corrections moved us. Tests look at this. */
  readonly corrections: number[] = []

  constructor(private readonly me: number, private readonly send: (seq: number, input: Input) => void, private readonly onEvents: (events: GameEvent[], mine: boolean) => void) {}

  get base() { return this.newest }

  /** Takes a snapshot. now is in seconds, on any clock that keeps going. */
  receive(snapshot: Snapshot, now: number): void {
    const state = unflatten(snapshot.flat)
    this.newest = { number: snapshot.number, flat: snapshot.flat, state }
    const offset = state.tick - now * TICKS_PER_SECOND
    // A late message says little about the clock, so the offset follows early ones quickly and late ones slowly.
    if (this.offset === null || Math.abs(offset - this.offset) > 20) this.offset = offset
    else this.offset += (offset - this.offset) * (offset > this.offset ? 0.3 : 0.03)
    // A full copy means the room starts afresh with us. What it did not see before is lost.
    if (snapshot.full) this.past.length = this.steps.length = 0
    this.past.push({ at: state.tick, state })
    if (this.past.length > 12) this.past.shift()

    const before = this.predicted?.players[this.me]
    this.replay(state, snapshot.ack, snapshot.ackSteps)
    const after = this.predicted!.players[this.me]!
    if (before) {
      const dx = before.x - after.x, dz = before.z - after.z
      this.corrections.push(Math.sqrt(dx * dx + dz * dz))
      if (this.corrections.length > 200) this.corrections.shift()
      // Keep showing the old place and slide to the right one, unless it is far away.
      if (Math.abs(dx) < 2.5) { this.error.x += dx; this.error.z += dz } else this.error = { x: 0, z: 0 }
    }
    // Our own actions were heard when we pressed the button.
    const others = snapshot.events.filter((e) => e.player !== this.me || !isPredicted(e))
    if (others.length) this.onEvents(others, false)
  }

  private replay(state: State, ack: number, ackSteps: number): void {
    let used = this.steps.findIndex((s) => s.seq === ack)
    if (used >= 0) {
      // Skip the steps in which the room already used this input.
      while (used < this.steps.length && this.steps[used]!.seq === ack && ackSteps-- > 0) used++
      this.steps.splice(0, used)
    } else {
      const later = this.steps.findIndex((s) => s.seq > ack)
      this.steps.splice(0, later < 0 ? this.steps.length : later)
    }
    if (this.steps.length > 40) this.steps.splice(0, this.steps.length - 40)
    this.predicted = cloneState(state)
    for (const { input } of this.steps) this.stepOwn(input)
  }

  /** The others keep pressing what they pressed last. That is wrong at times, and the next snapshot repairs it. */
  private stepOwn(input: Input): GameEvent[] {
    const s = this.predicted!
    const inputs = s.players.map((p, i) => (i === this.me ? input : { mx: Math.sign(Math.round(p.vx)) * 8, mz: 0, buttons: p.held }))
    return advance(s, inputs)
  }

  /** Call once for each frame with the time since the last one and what is pressed now. */
  update(seconds: number, wanted: () => Input): void {
    this.leftover = Math.min(this.leftover + seconds, 0.25)
    while (this.leftover >= DT) {
      this.leftover -= DT
      this.localStep(wanted())
    }
    const keep = Math.max(0, 1 - seconds * 9)
    this.error.x *= keep
    this.error.z *= keep
  }

  private localStep(wanted: Input): void {
    this.allowance = Math.min(3, this.allowance + (LIMITS.inputsPerSecond - 1) / TICKS_PER_SECOND)
    this.sinceSent++
    const changed = !same(wanted, this.current)
    if ((changed && this.allowance >= 1) || this.sinceSent >= TICKS_PER_SECOND / 2) {
      // What is used here is always exactly what was sent, even when a change has to wait.
      if (this.allowance >= 1) this.current = wanted
      this.allowance--
      this.sinceSent = 0
      this.send(++this.seq, this.current)
    }
    this.steps.push({ seq: this.seq, input: this.current })
    if (!this.predicted || this.predicted.over) return
    const events = this.stepOwn(this.current).filter((e) => e.player === this.me && isPredicted(e))
    if (events.length) this.onEvents(events, true)
  }

  /** The room forgot our inputs, for example after a new connection. */
  restart(): void {
    this.steps.length = 0
    this.newest = null
    this.predicted = null
    this.offset = null
    this.past.length = 0
    this.sinceSent = TICKS_PER_SECOND
  }

  frame(now: number, delaySteps = 3): Frame | null {
    if (!this.newest || !this.predicted || this.offset === null) return null
    const at = now * TICKS_PER_SECOND + this.offset - delaySteps
    let b = this.past.findIndex((p) => p.at >= at)
    if (b < 0) b = this.past.length - 1
    const later = this.past[b]!
    const earlier = this.past[Math.max(0, b - 1)]!
    const span = later.at - earlier.at
    const state = blend(earlier.state, later.state, span > 0 ? Math.max(0, Math.min(1, (at - earlier.at) / span)) : 1)
    const own = cloneState(this.predicted)
    const mine = own.players[this.me]!
    // Between two steps the character keeps moving, so walking looks smooth on fast screens.
    mine.x += mine.vx * this.leftover + this.error.x
    mine.z += mine.vz * this.leftover + this.error.z
    return { state, own }
  }
}

/** Things we can be sure enough about to show before the room answers. */
const PREDICTED = new Set([1, 2, 5, 6, 7, 8, 10, 11, 13, 14, 15, 17, 18, 19])
const isPredicted = (e: GameEvent) => PREDICTED.has(e.type)

const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function blend(a: State, b: State, t: number): State {
  if (t >= 1 || a === b) return b
  const s = cloneState(b)
  for (const key of ['pos', 'speed', 'water', 'health', 'timeLeft', 'grip'] as const) s[key] = mix(a[key], b[key], t)
  // The pole swings to and fro, and its number starts again at 0.
  s.swing = b.swing < a.swing ? mix(a.swing, b.swing + 1, t) % 1 : mix(a.swing, b.swing, t)
  s.players.forEach((p, i) => { const from = a.players[i]!; if (from.on) { p.x = mix(from.x, p.x, t); p.z = mix(from.z, p.z, t); if (from.job === p.job && p.progress > from.progress) p.progress = mix(from.progress, p.progress, t) } })
  s.items.forEach((item, i) => { const from = a.items[i]!; if (from.kind === item.kind) { item.x = mix(from.x, item.x, t); item.y = mix(from.y, item.y, t); item.z = mix(from.z, item.z, t) } })
  if (a.gust.left > 0) { s.gust.x = mix(a.gust.x, b.gust.x, t); s.gust.z = mix(a.gust.z, b.gust.z, t) }
  if (a.ghost.phase) { s.ghost.x = mix(a.ghost.x, b.ghost.x, t); s.ghost.z = mix(a.ghost.z, b.ghost.z, t) }
  return s
}
