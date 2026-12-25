/**
 * Plays many runs with bots and writes docs/BALANCE.md.
 *   pnpm balance              500 runs for each difficulty and crew size
 *   pnpm balance 60 --dry     60 runs, printed only
 */
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import type { Difficulty } from '@last-tram/sim'
import { Over } from '@last-tram/sim'
import { playRun } from './run'

const LEVELS = ['Drizzle', 'Monsoon', 'Kalbaishakhi']
const JOBS = ['Water thrown', 'Water bailed', 'Fuses fitted', 'Pole fixed', 'Tickets sold', 'People calmed', 'Bells', 'Metres walked', 'Throws', 'Catches', 'Knocks', 'Seconds of sand', 'Cows fed', 'Seconds of heavy work', 'Umbrellas given', 'Controller moves', 'Doors', 'Seconds of braking', 'Ghosts seated']
interface Job { players: number; difficulty: Difficulty; skill: number; from: number; runs: number }
interface Sum { runs: number; won: number; broken: number; late: number; health: number; minutes: number; score: number; scores: number[]; stats: number[]; dark: number }

const empty = (): Sum => ({ runs: 0, won: 0, broken: 0, late: 0, health: 0, minutes: 0, score: 0, scores: [], stats: JOBS.map(() => 0), dark: 0 })

function work(job: Job): Sum {
  const sum = empty()
  for (let i = 0; i < job.runs; i++) {
    const run = playRun({ seed: 1000 + job.from + i, players: job.players, difficulty: job.difficulty, skill: job.skill })
    sum.runs++
    if (run.state.over === Over.Arrived) { sum.won++; sum.scores.push(run.score.total) }
    if (run.state.over === Over.Broken) sum.broken++
    if (run.state.over === Over.Midnight) sum.late++
    sum.health += run.state.health
    sum.minutes += run.minutes
    sum.score += run.score.total
    sum.dark += run.darkSeconds
    run.stats.forEach((v, k) => { sum.stats[k]! += v })
  }
  return sum
}

if (!isMainThread) {
  parentPort!.postMessage(work(workerData as Job))
} else {
  const runs = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 500)
  const isDry = process.argv.includes('--dry')
  const started = Date.now()
  const groups: { key: string; skill: number; players: number; difficulty: Difficulty; sum: Sum }[] = []
  const queue: { job: Job; into: Sum }[] = []
  for (const skill of [0.35, 0.8]) for (const difficulty of [0, 1, 2] as const) for (const players of [1, 2, 3, 4]) {
    const sum = empty()
    groups.push({ key: LEVELS[difficulty]!, skill, players, difficulty, sum })
    const part = Math.ceil(runs / 4)
    for (let from = 0; from < runs; from += part) queue.push({ job: { players, difficulty, skill, from, runs: Math.min(part, runs - from) }, into: sum })
  }
  const runOne = ({ job, into }: (typeof queue)[number]) => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: job, execArgv: ['--import', 'tsx'] })
    worker.once('error', reject)
    worker.once('message', (sum: Sum) => {
      for (const key of ['runs', 'won', 'broken', 'late', 'health', 'minutes', 'score', 'dark'] as const) into[key] += sum[key]
      sum.stats.forEach((v, k) => { into.stats[k]! += v })
      into.scores.push(...sum.scores)
      resolve()
    })
  })
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await runOne(next)
  }))

  const percent = (n: number, of: number) => `${Math.round((100 * n) / of)}%`
  const table = (skill: number) => ['| Difficulty | Crew | Won | Broke down | Midnight | Health left | Minutes | Dark seconds | Score of a win: low, middle, high |', '|---|---|---|---|---|---|---|---|---|',
    ...groups.filter((g) => g.skill === skill).map(({ key, players, sum }) => {
      const scores = sum.scores.sort((a, b) => a - b)
      const at = (share: number) => scores[Math.floor(scores.length * share)] ?? '-'
      return `| ${key} | ${players} | **${percent(sum.won, sum.runs)}** | ${percent(sum.broken, sum.runs)} | ${percent(sum.late, sum.runs)} | ${Math.round(sum.health / sum.runs)} | ${(sum.minutes / sum.runs).toFixed(1)} | ${Math.round(sum.dark / sum.runs)} | ${at(0.2)}, ${at(0.5)}, ${at(0.8)} |`
    })].join('\n')
  const jobs = ['| Job, for each run on Monsoon | 1 | 2 | 3 | 4 |', '|---|---|---|---|---|', ...JOBS.map((name, k) => `| ${name} | ${groups.filter((g) => g.skill === 0.8 && g.difficulty === 1).map(({ sum }) => (sum.stats[k]! / sum.runs).toFixed(1)).join(' | ')} |`)].join('\n')
  const text = `# Balance

**Status: needs real players.** These numbers come from bots. They show that the rules work, not that the game is fun.

Written by \`pnpm balance\`: ${runs} runs for each line, on the route "The Last Line". All numbers are in \`packages/sim/src/config.ts\`.

A crew of 1 is one bot alone. In the game a person who plays alone always gets a helper, so they are a crew of 2.

## Practised crew

Bots that decide quickly and rarely miss.

${table(0.8)}

## New crew

Bots that hesitate and often miss the wire.

${table(0.35)}

## Is every job used?

${jobs}

"Water thrown" is low because bots only throw a bucket by accident. People do it on purpose.
`
  if (isDry) console.log(text)
  else writeFileSync(new URL('../../../docs/BALANCE.md', import.meta.url), text)
  console.log(`${groups.length * runs} runs in ${Math.round((Date.now() - started) / 1000)} s`)
}
