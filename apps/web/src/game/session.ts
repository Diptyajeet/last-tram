import { Bot } from '@last-tram/bots'
import { blend, type Frame } from '@last-tram/protocol'
import type { GameEvent, Input, State } from '@last-tram/sim'
import { advance, cloneState, createRun, DT, type RunOptions } from '@last-tram/sim'

/** What the game screen needs from a run, whether it is live or on this computer. */
export interface Session {
  readonly me: number
  update(seconds: number, wanted: () => Input): void
  frame(now: number): Frame | null
  say(phrase: number): void
  onEvents: ((events: GameEvent[]) => void) | null
  readonly canPause: boolean
}

/** A run in the browser, with a bot as the second player. It needs no server. */
export class PracticeSession implements Session {
  readonly me = 0
  readonly canPause = true
  readonly id = crypto.randomUUID()
  onEvents: ((events: GameEvent[]) => void) | null = null
  private before: State
  private now: State
  private leftover = 0
  private readonly helper: Bot

  constructor(options: Omit<RunOptions, 'players'>) {
    this.now = createRun({ ...options, players: 2 })
    this.before = this.now
    this.helper = new Bot({ seed: options.seed + 1, skill: 0.55 })
  }
  update(seconds: number, wanted: () => Input): void {
    this.leftover = Math.min(this.leftover + seconds, 0.25)
    while (this.leftover >= DT) {
      this.leftover -= DT
      this.before = cloneState(this.now)
      const events = advance(this.now, [wanted(), this.helper.play(this.now, 1)])
      if (events.length) this.onEvents?.(events)
    }
  }
  frame(): Frame {
    const state = blend(this.before, this.now, this.leftover / DT)
    const own = cloneState(this.now)
    const mine = own.players[0]!
    mine.x += mine.vx * this.leftover
    mine.z += mine.vz * this.leftover
    return { state, own }
  }
  say(): void {}
  get state(): State { return this.now }
}
