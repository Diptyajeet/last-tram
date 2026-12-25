import { Over } from '@last-tram/sim'
import { expect, test } from 'vitest'
import { playRun } from '../src/index'

const winRate = (players: number, difficulty: 0 | 1 | 2, runs: number, skill = 0.8) => {
  let won = 0
  for (let seed = 1; seed <= runs; seed++) if (playRun({ seed, players, difficulty, skill }).state.over === Over.Arrived) won++
  return won / runs
}

test('a bot run gives the same result every time', () => {
  const a = playRun({ seed: 12, players: 3, difficulty: 1 })
  const b = playRun({ seed: 12, players: 3, difficulty: 1 })
  expect(a).toEqual(b)
})

test('one bot alone does clearly worse than two on Monsoon', { timeout: 120_000 }, () => {
  const alone = winRate(1, 1, 60)
  const pair = winRate(2, 1, 60)
  expect(pair).toBeGreaterThan(alone + 0.15)
})

test('Drizzle is easier than Kalbaishakhi, and both can be won and lost', { timeout: 120_000 }, () => {
  const easy = winRate(2, 0, 50)
  const hard = winRate(2, 2, 50)
  expect(easy).toBeGreaterThan(hard + 0.2)
  expect(easy).toBeLessThan(1)
  expect(hard).toBeGreaterThan(0)
})
