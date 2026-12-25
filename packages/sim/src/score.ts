import { CONFIG } from './config'
import type { State } from './state'
import { Over, Stat } from './state'

export interface Score { fares: number; mood: number; time: number; damage: number; total: number; lanterns: number }

export function scoreOf(s: State): Score {
  const won = s.over === Over.Arrived
  const fares = Math.round(s.fares)
  const mood = Math.round(s.mood * CONFIG.score.moodBonus)
  const time = won ? Math.round(s.timeLeft * CONFIG.score.perSecondLeft) : 0
  const damage = Math.round((100 - s.health) * CONFIG.score.perDamage)
  const total = Math.max(0, fares + mood + time - damage)
  const [two, three] = CONFIG.difficulty[s.difficulty].lanterns
  return { fares, mood, time, damage, total, lanterns: won ? 1 + (total >= two ? 1 : 0) + (total >= three ? 1 : 0) : 0 }
}

export function rewardFor(score: Pick<Score, 'total' | 'lanterns'>, difficulty: number, won: boolean): { coins: number; xp: number } {
  const pay = CONFIG.difficulty[difficulty]?.pay ?? 1
  const { coins, xp } = CONFIG
  return {
    coins: Math.round(((won ? coins.finished : coins.lost) + score.lanterns * coins.perLantern + score.total / coins.scoreDivisor) * pay),
    xp: Math.round(((won ? xp.finished : xp.lost) + score.lanterns * xp.perLantern) * pay),
  }
}

/** The names are in the language file. Each award looks at one number, and "usual" is a normal amount of it. */
export const AWARDS: { id: string; stat: number; usual: number }[] = [
  { id: 'splasher', stat: Stat.WaterThrown, usual: 5 },
  { id: 'pump', stat: Stat.Bailed, usual: 70 },
  { id: 'spark', stat: Stat.Fuses, usual: 2 },
  { id: 'fisher', stat: Stat.Poles, usual: 3 },
  { id: 'conductor', stat: Stat.Tickets, usual: 8 },
  { id: 'aunty', stat: Stat.Calmed, usual: 4 },
  { id: 'ringer', stat: Stat.Bells, usual: 7 },
  { id: 'marathon', stat: Stat.Walked, usual: 420 },
  { id: 'juggler', stat: Stat.Throws, usual: 9 },
  { id: 'hands', stat: Stat.Catches, usual: 4 },
  { id: 'floor', stat: Stat.Knocks, usual: 7 },
  { id: 'beach', stat: Stat.Sand, usual: 7 },
  { id: 'cowfriend', stat: Stat.Cows, usual: 1.5 },
  { id: 'lifter', stat: Stat.Heavy, usual: 10 },
  { id: 'shelter', stat: Stat.Umbrellas, usual: 4 },
  { id: 'pilot', stat: Stat.Notches, usual: 18 },
  { id: 'butler', stat: Stat.Doors, usual: 4 },
  { id: 'heels', stat: Stat.Brakes, usual: 12 },
  { id: 'medium', stat: Stat.Ghosts, usual: 0.7 },
]

/** One award for each player. Nobody goes without, and no award is given twice. */
export function awardsFor(stats: readonly (readonly number[])[], players: number): string[] {
  const options = stats.slice(0, players).flatMap((row, player) => AWARDS.map((award) => ({ player, id: award.id, weight: (row[award.stat] ?? 0) / award.usual })))
  options.sort((a, b) => b.weight - a.weight || a.player - b.player || (a.id < b.id ? -1 : 1))
  const given: string[] = new Array(players).fill('')
  const used = new Set<string>()
  for (const { player, id } of options) {
    if (given[player] || used.has(id)) continue
    given[player] = id
    used.add(id)
  }
  return given
}

/** Level 1 needs nothing. Every level needs a little more than the one before. */
export function levelFor(xp: number): { level: number; into: number; needed: number } {
  let level = 1
  let rest = Math.max(0, xp)
  while (level < 50 && rest >= 150 + level * 50) { rest -= 150 + level * 50; level++ }
  return { level, into: rest, needed: 150 + level * 50 }
}
