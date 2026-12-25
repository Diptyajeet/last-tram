import { CONFIG } from './config'
import { GHOST_SEAT, SEATS, SPOTS, type Spot } from './layout'
import type { JobId, State } from './state'
import { hasPower, Job, Kind, trackX, Trouble } from './state'

/** What the action button would do right now. seconds is 0 for a tap and -1 for "as long as you hold". */
export interface Target { job: JobId; index: number; x: number; z: number; seconds: number }

const REACH = CONFIG.player.reach
const TAP = 0
const WHILE_HELD = -1

/**
 * Finds the job for the action button. The rules, the prompts on screen and the
 * bots all ask this one function, so they can never disagree.
 */
export function findTarget(s: State, playerIndex: number): Target | null {
  const p = s.players[playerIndex]!
  if (!p.on || p.stun > 0) return null
  const item = p.item >= 0 ? s.items[p.item]! : null
  const carries = item?.kind ?? Kind.None
  let best: Target | null = null
  let bestScore = Infinity

  /** A bonus makes a job win over a nearer one. */
  const offer = (job: JobId, index: number, at: Spot, seconds: number, bonus = 0, reach = REACH) => {
    const dx = at.x - p.x
    const dz = (at.z - p.z) * 0.8
    // The job that is already under way keeps a little more reach, so nobody slips off it.
    const busy = p.held & 1 && p.job === job && p.jobAt === index
    const distance = Math.sqrt(dx * dx + dz * dz)
    if (distance > reach + (busy ? 0.35 : 0)) return
    const score = distance - bonus - (busy ? 5 : 0)
    if (score < bestScore) {
      bestScore = score
      best = { job, index, x: at.x, z: at.z, seconds }
    }
  }

  offer(Job.Controller, 0, SPOTS.controller, TAP)
  offer(Job.Brake, 0, SPOTS.brake, WHILE_HELD)
  offer(Job.Bell, 0, SPOTS.bell, TAP)
  offer(Job.Doors, 0, SPOTS.doors, TAP)
  offer(Job.Sand, 0, SPOTS.sand, WHILE_HELD)

  if (carries === Kind.Fuse && !s.fuse) offer(Job.FitFuse, 0, SPOTS.fuseBox, CONFIG.hold.fuse, 1)
  if (carries === Kind.Umbrella) s.seats.forEach((seat, i) => { if (seat.on && seat.wet) offer(Job.GiveUmbrella, i, SEATS[i]!, CONFIG.hold.umbrella, 1, 1.15) })
  if (carries === Kind.Banana) s.track.forEach((t, i) => { if (t.kind === Trouble.Cow && !t.leaving) offer(Job.Feed, i, { x: trackX(s, t.at) - 0.9, z: 0 }, TAP, 1, 1.4) })
  if (carries === Kind.Bucket) {
    const windows = [SPOTS.windowRear, SPOTS.windowFront]
    if (item!.fill > 0.05) windows.forEach((w, i) => offer(Job.Empty, i, w, CONFIG.hold.empty, 1))
    const inside = p.x > -10 && p.x < 10
    if (inside && item!.fill < 0.95 && s.water > 1.5) offer(Job.Fill, 0, { x: p.x, z: p.z }, CONFIG.hold.fill, -0.7)
  }

  if (!item) {
    if (!s.pole) offer(Job.Pole, 0, SPOTS.pole, TAP, 1)
    offer(Job.TakeFuse, 0, SPOTS.fuses, TAP, s.fuse ? 0 : 0.5)
    offer(Job.TakeUmbrella, 0, SPOTS.umbrellas, TAP)
    offer(Job.TakeBanana, 0, SPOTS.bananas, TAP)
    s.items.forEach((each, i) => { if (each.kind && each.holder < 0 && each.y < 1.4) offer(Job.TakeItem, i, each, TAP, -0.25, 1.1) })
    s.seats.forEach((seat, i) => {
      if (!seat.on) return
      if (!seat.paid) offer(Job.Ticket, i, SEATS[i]!, CONFIG.hold.ticket, -0.1, 1.15)
      else if (seat.mood < 55) offer(Job.Calm, i, SEATS[i]!, CONFIG.hold.calm, 0, 1.15)
    })
    if (s.gust.left > 0) offer(Job.Catch, 0, s.gust, TAP, 2, 1.2)
    if (s.ghost.phase === 1) offer(Job.Ghost, 0, s.ghost, CONFIG.hold.ghost, 0.5, 1.2)
    if (s.stall) offer(Job.Push, 0, { x: SPOTS.push.x, z: p.z }, WHILE_HELD, 1, 1.1)
    s.track.forEach((t, i) => {
      if (t.kind === Trouble.Branch && !t.leaving) offer(Job.Branch, i, { x: trackX(s, t.at) - 0.6, z: p.z }, WHILE_HELD, 1, 1.4)
    })
  }
  return best
}

/** Everything that is wrong right now, with its place. Only what a player can see or hear. */
export interface Problem { job: JobId; index: number; x: number; z: number; severe: boolean }

export function findProblems(s: State): Problem[] {
  const list: Problem[] = []
  const add = (job: JobId, at: Spot, severe = false, index = 0) => list.push({ job, index, x: at.x, z: at.z, severe })
  if (!s.pole) add(Job.Pole, SPOTS.pole, true)
  if (!s.fuse) add(Job.FitFuse, SPOTS.fuseBox, true)
  if (s.stall) add(Job.Push, SPOTS.push, true)
  if (s.water > 35) add(Job.Fill, { x: 0, z: 0 }, s.water > CONFIG.water.hurtsAbove)
  s.track.forEach((t, i) => {
    if (!t.kind || t.leaving) return
    const x = trackX(s, t.at)
    if (x > 100 || x < 10) return
    if (t.kind === Trouble.Branch) add(Job.Branch, { x, z: 0 }, true, i)
    if (t.kind === Trouble.Taxi || t.kind === Trouble.Dog) add(Job.Bell, SPOTS.bell, false, i)
    if (t.kind === Trouble.Cow) add(Job.Feed, { x, z: 0 }, false, i)
  })
  s.leaks.forEach((l, i) => { if (l.left > 0 && !bucketUnder(s, l)) add(Job.Empty, l, false, i) })
  if (s.gust.left > 0) add(Job.Catch, s.gust)
  if (s.ghost.phase === 1 || s.ghost.phase === 2) add(Job.Ghost, s.ghost.phase === 1 ? s.ghost : GHOST_SEAT)
  if (s.grip < 0.35 && s.speed > 1) add(Job.Sand, SPOTS.sand)
  if (s.dip > 0 && s.notch > 1) add(Job.Controller, SPOTS.controller)
  return list
}

/** The bucket that catches a leak, if there is one. A full bucket catches nothing. */
export const bucketUnder = (s: State, l: Spot) =>
  s.items.find((i) => i.kind === Kind.Bucket && i.holder < 0 && i.fill < 1 && Math.abs(i.x - l.x) < 0.75 && Math.abs(i.z - l.z) < 0.9)

export const isDark = (s: State): boolean => !hasPower(s)
