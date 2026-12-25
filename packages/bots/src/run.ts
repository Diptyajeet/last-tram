import type { Difficulty, GameEvent, State } from '@last-tram/sim'
import { advance, createRun, Happened, IDLE, MAX_PLAYERS, scoreOf, STAT_COUNT } from '@last-tram/sim'
import { Bot } from './bot'

export interface BotRun { seed: number; players: number; difficulty: Difficulty; skill?: number; route?: number; slow?: boolean }
export interface BotResult { state: State; score: ReturnType<typeof scoreOf>; stats: number[]; events: Record<number, number>; minutes: number; darkSeconds: number }

/** Plays one whole run with bots only. */
export function playRun({ seed, players, difficulty, skill = 0.7, route = 0, slow = false }: BotRun): BotResult {
  const state = createRun({ seed, players, difficulty, route, slow })
  const bots = Array.from({ length: players }, (_, i) => new Bot({ seed: seed * 31 + i * 7919 + 1, skill }))
  const events: Record<number, number> = {}
  let dark = 0
  while (!state.over) {
    const inputs = Array.from({ length: MAX_PLAYERS }, (_, i) => bots[i]?.play(state, i) ?? IDLE)
    advance(state, inputs).forEach((e: GameEvent) => { events[e.type] = (events[e.type] ?? 0) + 1 })
    if (!state.pole || !state.fuse) dark++
  }
  events[Happened.Over] = 1
  const stats = Array.from({ length: STAT_COUNT }, (_, k) => state.stats.reduce((sum, row) => sum + row[k]!, 0))
  return { state, score: scoreOf(state), stats, events, minutes: state.tick / 1200, darkSeconds: dark / 20 }
}
