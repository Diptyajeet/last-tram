import { Bot } from '@last-tram/bots'
import { encodeSnapshot, flatten, STEPS_PER_SNAPSHOT, type Flat } from '@last-tram/protocol'
import type { GameEvent, Input, State } from '@last-tram/sim'
import { advance, IDLE, MAX_PLAYERS } from '@last-tram/sim'

interface Hands {
  queue: { seq: number; input: Input }[]
  input: Input
  seq: number
  steps: number
}

/** One run while it is live: the rules, everybody's inputs, and what was sent to whom. */
export class LiveRun {
  private readonly hands: Hands[] = Array.from({ length: MAX_PLAYERS }, () => ({ queue: [], input: IDLE, seq: 0, steps: 0 }))
  private readonly bots = Array.from({ length: MAX_PLAYERS }, (_, i) => new Bot({ seed: i * 7919 + 1, skill: 0.6 }))
  /** The last snapshot. Everybody who has it only needs the changes. */
  private last: Flat | null = null
  private number = 0
  private events: GameEvent[] = []
  private readonly upToDate = new Set<number>()

  constructor(readonly id: string, readonly state: State) {}

  take(slot: number, seq: number, input: Input): void {
    const hands = this.hands[slot]!
    // Old or repeated numbers are ignored. The network keeps the order, so only a cheat sends them.
    if (seq <= (hands.queue.at(-1)?.seq ?? hands.seq)) return
    hands.queue.push({ seq, input })
    // After a delay many inputs arrive together. Walk through them faster, but keep every press.
    while (hands.queue.length > 4) {
      const dropped = hands.queue.shift()!
      const next = hands.queue[0]!
      next.input = { ...next.input, buttons: next.input.buttons | (dropped.input.buttons & ~hands.input.buttons) }
    }
  }

  /** A player who connects again starts counting from one, and needs a full copy. */
  welcome(slot: number): void {
    Object.assign(this.hands[slot]!, { queue: [], input: IDLE, seq: 0, steps: 0 })
    this.upToDate.delete(slot)
  }
  resend(slot: number): void { this.upToDate.delete(slot) }

  /** isHere says who is connected. A bot does the work of everybody else. */
  step(isHere: (slot: number) => boolean): void {
    const inputs = this.hands.map((hands, slot) => {
      if (!this.state.players[slot]!.on) return IDLE
      if (!isHere(slot)) return this.bots[slot]!.play(this.state, slot)
      const next = hands.queue.shift()
      if (next) Object.assign(hands, { input: next.input, seq: next.seq, steps: 0 })
      hands.steps++
      return hands.input
    })
    this.events.push(...advance(this.state, inputs))
  }

  /** Calls send for each connected player when it is time for a snapshot. */
  share(slots: number[], send: (slot: number, data: Uint8Array) => void, now = false): void {
    if (!now && this.state.tick % STEPS_PER_SNAPSHOT && !this.state.over) return
    const next = flatten(this.state)
    this.number++
    for (const slot of slots) {
      const { seq, steps } = this.hands[slot]!
      send(slot, encodeSnapshot(next, this.upToDate.has(slot) ? this.last : null, { number: this.number, ack: seq, ackSteps: steps, events: this.events }))
    }
    this.upToDate.clear()
    slots.forEach((slot) => this.upToDate.add(slot))
    this.last = next
    this.events = []
  }
}
