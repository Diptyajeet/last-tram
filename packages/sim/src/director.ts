import { CONFIG, DT, ROUTES } from './config'
import { SPOTS } from './layout'
import { random } from './rng'
import type { State } from './state'
import { Happened, isSevere, trackX, Trouble } from './state'
import type { Tell } from './step'
import { findProblems } from './targets'

type EventName = keyof typeof CONFIG.events

/**
 * Chooses what goes wrong and when. It looks at the difficulty, the size of the
 * crew and how the crew is doing, and never has two severe things on at once.
 */
export function direct(s: State, tell: Tell) {
  const route = ROUTES[s.route]!
  const level = CONFIG.difficulty[s.difficulty]
  const next = route.at[s.stop]!
  // A stop is a place to breathe, and so are the first metres after it.
  const breathing = s.speed < 0.3 && Math.abs(next - s.pos) < CONFIG.stop.zone
  if (breathing) { s.nextEvent = Math.max(s.nextEvent, CONFIG.stop.quietAfter); return }

  s.nextEvent -= DT
  if (s.nextEvent > 0) return
  const problems = findProblems(s).length
  if (problems > s.crew) { s.nextEvent = 3; return }

  const mercy = s.health < 35 ? 1.45 : 1
  const crowd = 1 - level.crewPressure * (s.crew - 1)
  s.nextEvent = level.eventEvery * mercy * crowd * (0.7 + random(s) * 0.6) * (s.slow ? CONFIG.slowMode.events : 1)

  const choices = (Object.keys(CONFIG.events) as EventName[]).filter((name) => isPossible(s, name))
  let total = 0
  for (const name of choices) total += CONFIG.events[name]
  let pick = random(s) * total
  for (const name of choices) {
    pick -= CONFIG.events[name]
    if (pick <= 0) return start(s, name, tell)
  }
}

const AHEAD = 78

function spotAhead(s: State, length: number): boolean {
  const route = ROUTES[s.route]!
  const at = s.pos + AHEAD
  if (at < route.at[s.stop - 1]! + 30 || at + length > route.at[s.stop]! - 45) return false
  return s.track.every((t) => !t.kind || t.leaving > 0 || at > t.at + t.length + 45)
}

const severeNow = (s: State) => s.stall > 0 || s.track.some((t) => isSevere(t.kind) && !t.leaving)

function isPossible(s: State, name: EventName): boolean {
  const freeTrack = s.track.some((t) => !t.kind)
  switch (name) {
    case 'flood': return freeTrack && !severeNow(s) && spotAhead(s, 40)
    case 'branch': return freeTrack && !severeNow(s) && spotAhead(s, 5)
    case 'taxi': case 'cow': return freeTrack && spotAhead(s, 5)
    case 'pole': return s.pole === 1 && s.speed > 1
    case 'dip': return s.dip === 0 && s.fuse === 1
    case 'leak': return s.leaks.some((l) => l.left <= 0)
    case 'umbrella': return s.gust.left <= 0
    case 'ghost': return s.ghost.phase === 0 && s.stop < 3 && s.tick > 1200
  }
}

function start(s: State, name: EventName, tell: Tell) {
  const between = (low: number, high: number) => low + random(s) * (high - low)
  const place = (kind: number, length = 0, deep = 0) => {
    const slot = s.track.findIndex((t) => !t.kind)
    s.track[slot] = { kind, at: s.pos + AHEAD + random(s) * 6, length, deep, progress: 0, leaving: 0, age: 0 }
    tell(Happened.Trouble, -1, trackX(s, s.track[slot]!.at), kind)
  }
  switch (name) {
    case 'flood': return place(Trouble.Flood, between(24, 36), random(s) < CONFIG.difficulty[s.difficulty].deepFlood ? 1 : 0)
    case 'branch': return place(Trouble.Branch)
    case 'taxi': return place(random(s) < 0.35 ? Trouble.Dog : Trouble.Taxi)
    case 'cow': return place(Trouble.Cow)
    case 'pole':
      s.pole = 0
      return tell(Happened.PoleOff, -1, SPOTS.pole.x)
    case 'dip':
      s.dip = CONFIG.dip.seconds
      return tell(Happened.DipStart)
    case 'leak': {
      const leak = s.leaks.find((l) => l.left <= 0)!
      Object.assign(leak, { left: CONFIG.leakSeconds, x: between(-6.5, 6.5), z: between(-0.3, 0.6) })
      return tell(Happened.Leak, -1, leak.x)
    }
    case 'umbrella': {
      const side = random(s) < 0.5 ? -1 : 1
      Object.assign(s.gust, { left: CONFIG.gustSeconds, x: -8 * side, z: 0, vx: 2.6 * side, vz: between(0.6, 1.1), cool: 0 })
      return tell(Happened.Gust, -1, s.gust.x)
    }
    case 'ghost':
      Object.assign(s.ghost, { phase: 1, x: SPOTS.doors.x + 0.2, z: -0.4, leader: -1, age: 0 })
      return tell(Happened.GhostHello, -1, s.ghost.x)
  }
}
