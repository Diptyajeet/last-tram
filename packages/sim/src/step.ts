import { CONFIG, DT, ROUTES } from './config'
import { direct } from './director'
import { GHOST_SEAT, OUT_FRONT, OUT_REAR, SEATS, SPOTS, WALL_FAR, WALL_NEAR } from './layout'
import { random } from './rng'
import type { EventType, GameEvent, Input, State, TrackTrouble } from './state'
import { bucketHome, Button, cloneState, emptyItem, emptyTrack, Happened, hasPower, IDLE, Job, Kind, Over, seatPassenger, Stat, trackX, Trouble, waitingAt } from './state'
import { bucketUnder, findTarget, type Target } from './targets'

const C = CONFIG
const clamp = (v: number, low: number, high: number) => (v < low ? low : v > high ? high : v)
const moveTo = (v: number, goal: number, by: number) => (v < goal ? Math.min(goal, v + by) : Math.max(goal, v - by))

/** One twentieth of a second. The state that goes in is left alone. */
export function step(state: State, inputs: readonly (Input | undefined)[]): { state: State; events: GameEvent[] } {
  const next = cloneState(state)
  return { state: next, events: advance(next, inputs) }
}

/** The same as step, but it changes the state it is given. Used where speed matters. */
export function advance(s: State, inputs: readonly (Input | undefined)[]): GameEvent[] {
  if (s.over) return []
  const events: GameEvent[] = []
  const tell = (type: EventType, player = -1, x = 0, value = 0) => { events.push({ type, player, x, value }) }
  s.tick++
  s.brake = 0
  let pushers = 0
  const lifters = [0, 0, 0]

  // Whoever goes first changes every step, so no seat in the crew wins every clash.
  for (let n = 0; n < s.players.length; n++) {
    const i = (n + s.tick) % s.players.length
    if (!s.players[i]!.on) continue
    const working = act(s, i, inputs[i] ?? IDLE, tell)
    if (working?.job === Job.Push) pushers++
    if (working?.job === Job.Branch) lifters[working.index]!++
  }
  moveItems(s, tell)
  heavyWork(s, pushers, lifters, tell)
  drive(s, tell)
  water(s, tell)
  gust(s, tell)
  ghost(s, tell)
  passengers(s, tell)
  stops(s, tell)
  direct(s, tell)

  s.timeLeft = Math.max(0, s.timeLeft - DT)
  if (s.pos >= ROUTES[s.route]!.at[3]) finish(s, Over.Arrived, tell)
  else if (s.health <= 0) finish(s, Over.Broken, tell)
  else if (s.timeLeft <= 0) finish(s, Over.Midnight, tell)
  return events
}

export type Tell = (type: EventType, player?: number, x?: number, value?: number) => void

function finish(s: State, how: number, tell: Tell) {
  if (how === Over.Arrived) {
    // Whoever is still aboard gets off at the depot.
    for (const seat of s.seats) if (seat.on) { s.mood += seat.mood / 100; seat.on = 0 }
  }
  s.over = how
  tell(Happened.Over, -1, 0, how)
}

export function hurt(s: State, amount: number) {
  s.health = clamp(s.health - amount * C.difficulty[s.difficulty].damage, 0, 100)
}

// --- Players ---------------------------------------------------------------------

/** Moves one player and does what they press. Returns the job they are holding, if any. */
function act(s: State, i: number, input: Input, tell: Tell): Target | null {
  const p = s.players[i]!
  const pressed = input.buttons & ~p.held
  let target = findTarget(s, i)
  const holding = (input.buttons & Button.Action) !== 0
  if (!holding) p.lock = 0
  if (p.pause > 0) p.pause = Math.max(0, p.pause - DT)

  let working: Target | null = null
  if (p.stun > 0) {
    p.stun = Math.max(0, p.stun - DT)
    p.progress = 0
  } else {
    if (pressed & Button.Alt) {
      alternative(s, i, input, target, tell)
      // The hands may be empty now, so the job from before no longer counts.
      target = findTarget(s, i)
    }
    if (!target || !holding) {
      p.progress = 0
      p.job = Job.None
      if (!target && pressed & Button.Action) lateGrab(s, i, tell)
    } else if (target.seconds === 0) {
      if (pressed & Button.Action) tap(s, i, target, tell)
      p.job = Job.None
    } else {
      if (p.job !== target.job || p.jobAt !== target.index) p.progress = 0
      p.job = target.job
      p.jobAt = target.index
      if (target.seconds < 0) {
        working = target
        keepDoing(s, i, target)
      } else if (!p.lock) {
        working = target
        p.progress += DT / target.seconds
        if (p.progress >= 1) {
          p.progress = 0
          p.lock = 1
          complete(s, i, target, tell)
        }
      }
    }
  }

  walk(s, i, input, working !== null)
  p.held = input.buttons & 3
  return working
}

/** Exported because the browser also uses it to move your own character at once. */
export function walk(s: State, i: number, input: Input, isWorking: boolean) {
  const p = s.players[i]!
  let mx = clamp(input.mx, -8, 8) / 8
  let mz = clamp(input.mz, -8, 8) / 8
  const length = Math.sqrt(mx * mx + mz * mz)
  if (length > 1) { mx /= length; mz /= length }
  const inside = Math.abs(p.x) <= 10
  let speed = C.player.speed
  if (inside) speed *= 1 - (C.player.waterSlowdown * s.water) / 100
  if (isWorking) speed *= C.player.workingSpeed
  if (p.stun > 0) speed = 0
  const blend = Math.min(1, (p.stun > 0 ? 5 : C.player.grip) * DT)
  p.vx += (mx * speed - p.vx) * blend
  p.vz += (mz * speed - p.vz) * blend
  if (mx > 0.1) p.face = 1
  if (mx < -0.1) p.face = -1
  const before = p.x
  p.x += p.vx * DT
  p.z = clamp(p.z + p.vz * DT, WALL_FAR + 0.15, WALL_NEAR - 0.15)
  s.stats[i]![Stat.Walked]! += Math.abs(p.x - before)

  // The platforms at both ends are open, but only a standing tram lets you off.
  if (s.speed < 0.4) {
    let front = OUT_FRONT
    for (const t of s.track) if (t.kind && t.kind !== Trouble.Flood && !t.leaving) front = Math.min(front, Math.max(9.8, trackX(s, t.at) - 0.7))
    p.x = clamp(p.x, OUT_REAR, front)
  } else if (p.x > 9.8) p.x = moveTo(p.x, 9.8, 9 * DT)
  else if (p.x < -9.8) p.x = moveTo(p.x, -9.8, 9 * DT)
}

function take(s: State, i: number, index: number, tell: Tell) {
  const item = s.items[index]!
  Object.assign(item, { holder: i, vx: 0, vy: 0, vz: 0, age: 0 })
  s.players[i]!.item = index
  tell(Happened.Grab, i, s.players[i]!.x, item.kind)
}

function takeNew(s: State, i: number, kind: number, tell: Tell) {
  let index = s.items.findIndex((each) => !each.kind)
  if (index < 0) {
    // Everything is lying around already. The oldest thing on the floor goes back to its shelf.
    let oldest = -1
    s.items.forEach((each, k) => { if (each.holder < 0 && each.kind !== Kind.Bucket && each.age > oldest) { oldest = each.age; index = k } })
  }
  if (index < 0) return
  s.items[index] = { ...emptyItem(), kind }
  take(s, i, index, tell)
}

/** Tells a player that somebody else was faster, instead of leaving them wondering. */
function lateGrab(s: State, i: number, tell: Tell) {
  const p = s.players[i]!
  if (p.item >= 0) return
  const lost = s.items.some((it) => it.kind && it.holder >= 0 && it.holder !== i && it.age < 0.4 && Math.abs(s.players[it.holder]!.x - p.x) < 2)
  if (lost) tell(Happened.Miss, i, p.x)
}

function tap(s: State, i: number, target: Target, tell: Tell) {
  const p = s.players[i]!
  const stats = s.stats[i]!
  switch (target.job) {
    case Job.TakeFuse: return takeNew(s, i, Kind.Fuse, tell)
    case Job.TakeUmbrella: return takeNew(s, i, Kind.Umbrella, tell)
    case Job.TakeBanana: return takeNew(s, i, Kind.Banana, tell)
    case Job.TakeItem: return take(s, i, target.index, tell)
    case Job.Controller:
      s.notch = (s.notch + 1) % 4
      stats[Stat.Notches]!++
      return tell(Happened.Notch, i, p.x, s.notch)
    case Job.Bell: return ringBell(s, i, tell)
    case Job.Doors:
      s.doors = s.doors ? 0 : 1
      s.doorTimer = 0
      stats[Stat.Doors]!++
      return tell(s.doors ? Happened.DoorsOpen : Happened.DoorsClose, i, SPOTS.doors.x)
    case Job.Pole:
      if (p.pause > 0) return
      if (Math.abs(poleOffset(s)) <= C.pole.zone) {
        s.pole = 1
        stats[Stat.Poles]!++
        return tell(Happened.PoleOn, i, SPOTS.pole.x)
      }
      p.pause = C.pole.missPause
      return tell(Happened.PoleMiss, i, SPOTS.pole.x)
    case Job.Feed: return feed(s, i, s.track[target.index]!, tell)
    case Job.Catch:
      s.gust.left = 0
      stats[Stat.Catches]!++
      tell(Happened.GustCaught, i, s.gust.x)
      return takeNew(s, i, Kind.Umbrella, tell)
    default:
  }
}

/** Where the swinging pole is, from -1 to 1. The wire is at 0. */
export function poleOffset(s: State): number {
  const phase = s.swing - Math.floor(s.swing)
  return phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4
}

function keepDoing(s: State, i: number, target: Target) {
  const stats = s.stats[i]!
  if (target.job === Job.Brake) { s.brake = 1; if (s.speed > 0.5) stats[Stat.Brakes]! += DT }
  if (target.job === Job.Sand) {
    if (s.grip < 0.98) stats[Stat.Sand]! += DT
    s.grip = Math.min(1, s.grip + C.rails.sandPerSecond * DT)
  }
  if (target.job === Job.Push || target.job === Job.Branch) stats[Stat.Heavy]! += DT
}

function complete(s: State, i: number, target: Target, tell: Tell) {
  const p = s.players[i]!
  const stats = s.stats[i]!
  const item = p.item >= 0 ? s.items[p.item]! : null
  const useUp = () => { if (item) Object.assign(item, emptyItem()); p.item = -1 }
  switch (target.job) {
    case Job.FitFuse:
      useUp()
      s.fuse = 1
      s.overload = 0
      stats[Stat.Fuses]!++
      return tell(Happened.FuseFitted, i, target.x)
    case Job.Fill: {
      const room = Math.min((1 - item!.fill) * C.water.perBucket, s.water)
      s.water -= room
      item!.fill = clamp(item!.fill + room / C.water.perBucket, 0, 1)
      return tell(Happened.Filled, i, p.x)
    }
    case Job.Empty:
      stats[Stat.Bailed]! += item!.fill * C.water.perBucket
      item!.fill = 0
      return tell(Happened.Emptied, i, target.x)
    case Job.Ticket: {
      const seat = s.seats[target.index]!
      seat.paid = 1
      s.fares += C.score.fare
      stats[Stat.Tickets]!++
      return tell(Happened.Ticket, i, target.x, C.score.fare)
    }
    case Job.GiveUmbrella: {
      const seat = s.seats[target.index]!
      useUp()
      seat.wet = 0
      seat.mood = clamp(seat.mood + 15, 0, 100)
      stats[Stat.Umbrellas]!++
      return tell(Happened.Umbrella, i, target.x)
    }
    case Job.Calm: {
      const seat = s.seats[target.index]!
      seat.mood = clamp(seat.mood + C.passengers.calmed, 0, 100)
      stats[Stat.Calmed]!++
      return tell(Happened.Calmed, i, target.x)
    }
    case Job.Ghost:
      Object.assign(s.ghost, { phase: 2, leader: i, age: 0 })
      return tell(Happened.GhostHello, i, s.ghost.x)
    default:
  }
}

function alternative(s: State, i: number, input: Input, target: Target | null, tell: Tell) {
  const p = s.players[i]!
  if (p.item >= 0) {
    const item = s.items[p.item]!
    const moving = input.mx !== 0 || input.mz !== 0
    const length = Math.sqrt(input.mx * input.mx + input.mz * input.mz) || 1
    Object.assign(item, {
      holder: -1, thrower: i, age: 0, x: p.x + p.face * 0.3, z: p.z, y: moving ? 1.1 : 0.4,
      vx: moving ? (input.mx / length) * C.player.throwSpeed : 0, vz: moving ? (input.mz / length) * C.player.throwSpeed * 0.5 : 0, vy: moving ? C.player.throwLift : 0,
    })
    p.item = -1
    if (moving) s.stats[i]![Stat.Throws]!++
    tell(Happened.Throw, i, p.x, item.kind)
  } else if (target?.job === Job.Controller && s.notch > 0) {
    s.notch--
    s.stats[i]![Stat.Notches]!++
    tell(Happened.Notch, i, p.x, s.notch)
  }
}

function ringBell(s: State, i: number, tell: Tell) {
  s.stats[i]![Stat.Bells]!++
  tell(Happened.Bell, i, SPOTS.bell.x)
  for (const t of s.track) {
    const gap = t.at - s.pos
    if (t.leaving || gap > C.bellRange || gap < 0) continue
    if (t.kind === Trouble.Cow) tell(Happened.Moo, -1, trackX(s, t.at))
    if (t.kind !== Trouble.Taxi && t.kind !== Trouble.Dog) continue
    t.progress++
    if (t.progress >= (t.kind === Trouble.Dog ? 1 : C.bellsForTaxi)) leave(s, t, i, tell)
  }
}

function leave(s: State, t: TrackTrouble, player: number, tell: Tell) {
  t.leaving = DT
  tell(Happened.Cleared, player, trackX(s, t.at), t.kind)
}

function feed(s: State, i: number, cow: TrackTrouble, tell: Tell) {
  const p = s.players[i]!
  Object.assign(s.items[p.item]!, emptyItem())
  p.item = -1
  s.stats[i]![Stat.Cows]!++
  tell(Happened.Fed, i, trackX(s, cow.at))
  leave(s, cow, i, tell)
}

function knock(s: State, i: number, vx: number, tell: Tell) {
  const p = s.players[i]!
  if (!p.on || p.stun > 0) return
  p.stun = C.player.stun
  p.vx += vx
  s.stats[i]![Stat.Knocks]!++
  tell(Happened.Knock, i, p.x)
}

/** Everybody falls over and nobody aboard likes it. */
function jolt(s: State, strength: number, tell: Tell) {
  s.players.forEach((p, i) => { if (Math.abs(p.x) <= 10) knock(s, i, strength * 0.7, tell) })
  upset(s, C.passengers.jolt * Math.min(1.5, strength / 5))
}

const upset = (s: State, amount: number) => { for (const seat of s.seats) if (seat.on) seat.mood = clamp(seat.mood - amount, 0, 100) }

// --- Loose things ------------------------------------------------------------------

function moveItems(s: State, tell: Tell) {
  s.items.forEach((item, index) => {
    if (!item.kind) return
    item.age = Math.min(600, item.age + DT)
    if (item.holder >= 0) {
      const p = s.players[item.holder]!
      item.x = p.x; item.y = 0.9; item.z = p.z
      return
    }
    const flying = item.y > 0.5 || Math.abs(item.vx) > 1.5
    if (flying) {
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i]!
        if (!p.on || p.stun > 0 || (item.thrower === i && item.age < 0.6)) continue
        if (Math.abs(p.x - item.x) > 0.55 || Math.abs(p.z - item.z) > 0.75 || item.y > 1.7) continue
        if (item.kind === Kind.Bucket && item.fill > 0.2 && item.thrower >= 0) {
          // A full bucket arrives with half of its water in your face.
          const spilled = item.fill * 0.5
          item.fill -= spilled
          s.water = clamp(s.water + spilled * C.water.perBucket, 0, 100)
          s.stats[item.thrower]![Stat.WaterThrown]! += spilled * C.water.perBucket
          tell(Happened.Splash, item.thrower, p.x, i)
        }
        if (p.item < 0) {
          take(s, i, index, () => {})
          s.stats[i]![Stat.Catches]!++
          return tell(Happened.Caught, i, p.x, item.kind)
        }
        if (Math.abs(item.vx) > 2) { knock(s, i, item.vx * 0.4, tell); item.vx *= -0.3 }
      }
      if (item.kind === Kind.Banana) {
        for (const t of s.track) {
          const x = trackX(s, t.at)
          if (t.kind !== Trouble.Cow || t.leaving || Math.abs(item.x - x) > 1.1) continue
          const thrower = item.thrower
          Object.assign(item, emptyItem())
          if (thrower >= 0) s.stats[thrower]![Stat.Cows]!++
          tell(Happened.Fed, thrower, x)
          return leave(s, t, thrower, tell)
        }
      }
    }
    item.vy -= 11 * DT
    item.x += item.vx * DT
    item.y += item.vy * DT
    item.z += item.vz * DT
    if (item.z < WALL_FAR || item.z > WALL_NEAR) { item.z = clamp(item.z, WALL_FAR, WALL_NEAR); item.vz *= -0.5 }
    if (item.y <= 0) {
      item.y = 0
      item.vy = item.vy < -2 ? -item.vy * 0.35 : 0
      item.vx = moveTo(item.vx, 0, 9 * DT)
      item.vz = moveTo(item.vz, 0, 9 * DT)
    }
    // Things left on the street stay behind. A bucket is always found again.
    if (Math.abs(item.x) > 10.1 && (s.speed > 0.4 || Math.abs(item.x) > 24)) {
      Object.assign(item, item.kind === Kind.Bucket ? { ...emptyItem(), kind: Kind.Bucket, ...bucketHome(index) } : emptyItem())
    }
  })
}

function heavyWork(s: State, pushers: number, lifters: number[], tell: Tell) {
  if (s.stall) {
    if (pushers >= 2) s.pushed += DT / C.hold.push
    s.stall += DT
    if (s.pushed >= 1 || s.stall > C.rescueSeconds) {
      tell(s.pushed >= 1 ? Happened.Freed : Happened.Rescue, -1, SPOTS.push.x)
      s.stall = 0
      s.pushed = 0
      s.speed = 2
      for (const t of s.track) if (t.kind === Trouble.Flood) t.deep = 0
    }
  }
  s.track.forEach((t, i) => {
    if (t.kind !== Trouble.Branch || t.leaving) return
    if (lifters[i]! >= 2) t.progress += DT / C.hold.branch
    if (trackX(s, t.at) < 17 && s.speed < 0.4) t.age += DT
    if (t.progress >= 1) leave(s, t, -1, tell)
    else if (t.age > C.rescueSeconds) { tell(Happened.Rescue, -1, trackX(s, t.at)); leave(s, t, -1, tell) }
  })
}

// --- The tram ----------------------------------------------------------------------

export function currentFlood(s: State): TrackTrouble | undefined {
  return s.track.find((t) => t.kind === Trouble.Flood && s.pos > t.at && s.pos - 20 < t.at + t.length)
}

export const bendAt = (s: State, pos = s.pos) => ROUTES[s.route]!.bends.find(([at, length]) => pos > at && pos < at + length)

function drive(s: State, tell: Tell) {
  const T = C.tram
  s.grip = Math.max(C.rails.wettest, s.grip - C.rails.dryOut * C.difficulty[s.difficulty].rain * DT * (s.speed > 0.5 ? 1 : 0.3))
  s.swing += DT / (C.pole.swing * 2 * (s.slow ? C.slowMode.swing : 1))
  if (s.swing >= 1) s.swing -= 1

  if (s.dip > 0) {
    s.dip = Math.max(0, s.dip - DT)
    if (s.notch > 1 && hasPower(s)) s.overload += DT
    if (s.overload > C.dip.grace) blowFuse(s, tell)
    if (s.dip === 0) { s.overload = 0; tell(Happened.DipEnd) }
  }

  const flood = currentFlood(s)
  const powered = hasPower(s) && !s.stall
  let goal = powered ? T.notches[s.notch]! : 0
  if (s.dip > 0) goal = Math.min(goal, 4.5)
  if (s.brake) s.speed = Math.max(0, s.speed - T.brake * (T.brakeWetShare + (1 - T.brakeWetShare) * s.grip) * DT)
  else if (s.speed < goal) s.speed = Math.min(goal, s.speed + T.accel * (0.45 + 0.55 * s.grip) * DT)
  else s.speed = Math.max(goal, s.speed - T.coast * DT)

  if (flood) {
    s.water = clamp(s.water + (s.speed > T.notches[1]! * 1.25 ? C.water.floodFast : C.water.floodSlow) * DT, 0, 100)
    if (s.speed > 3.2) s.speed = Math.max(3.2, s.speed - 1.6 * DT)
    // The motor drowns in the middle of a deep one.
    const middle = s.pos - 10 > flood.at + flood.length / 2
    if (!s.stall && flood.deep && middle) { s.stall = DT; s.speed = 0; tell(Happened.Stall) }
  }

  const bend = bendAt(s)
  if (bend && s.speed > T.bendSpeed) {
    hurt(s, T.bendDamage * DT)
    upset(s, 6 * DT)
    if (s.tick % 14 === 0) {
      const i = Math.floor(random(s) * s.players.length)
      knock(s, i, 3, tell)
      tell(Happened.Bend, -1, 0)
      if (s.pole && random(s) < 0.3) { s.pole = 0; tell(Happened.PoleOff, -1, SPOTS.pole.x) }
    }
  }

  s.pos += s.speed * DT
  for (const t of s.track) {
    if (!t.kind) continue
    if (t.leaving) {
      t.leaving += DT
      if (t.leaving > 2.2) Object.assign(t, emptyTrack())
      continue
    }
    if (t.kind === Trouble.Flood) {
      if (s.pos - 24 > t.at + t.length) Object.assign(t, emptyTrack())
      continue
    }
    if (t.at - s.pos > 1.2 || s.speed <= 0) continue
    s.pos = t.at - 1.2
    if (s.speed > T.gentle) {
      const strength = s.speed
      hurt(s, T.hitDamage * strength * strength)
      tell(Happened.Hit, -1, 10, strength)
      jolt(s, strength, tell)
      if (t.kind === Trouble.Dog) leave(s, t, -1, tell)
    }
    s.speed = 0
  }
}

export function blowFuse(s: State, tell: Tell) {
  if (!s.fuse) return
  s.fuse = 0
  s.overload = 0
  tell(Happened.FuseBlown, -1, SPOTS.fuseBox.x)
}

function water(s: State, tell: Tell) {
  const rain = C.difficulty[s.difficulty].rain
  s.water += C.water.rain * rain * DT
  if (s.doors && s.speed > 1) s.water += C.water.doors * DT
  for (const leak of s.leaks) {
    if (leak.left <= 0) continue
    leak.left = Math.max(0, leak.left - DT)
    const bucket = bucketUnder(s, leak)
    if (bucket) bucket.fill = Math.min(1, bucket.fill + ((C.water.leak * rain) / C.water.perBucket) * DT * 0.6)
    else s.water += C.water.leak * rain * DT
  }
  s.water = clamp(s.water, 0, 100)
  if (s.water > C.water.shortsAbove && s.fuse) {
    const share = (s.water - C.water.shortsAbove) / (100 - C.water.shortsAbove)
    if (random(s) < C.water.shortChance * share * DT) blowFuse(s, tell)
  }
  if (s.water > C.water.hurtsAbove) hurt(s, C.water.hurts * DT)
}

function gust(s: State, tell: Tell) {
  const g = s.gust
  if (g.left <= 0) return
  g.left = Math.max(0, g.left - DT)
  g.cool = Math.max(0, g.cool - DT)
  g.x += g.vx * DT
  g.z += g.vz * DT
  if (Math.abs(g.x) > 9) { g.x = clamp(g.x, -9, 9); g.vx = -g.vx }
  if (g.z < WALL_FAR || g.z > WALL_NEAR) { g.z = clamp(g.z, WALL_FAR, WALL_NEAR); g.vz = -g.vz }
  if (g.cool > 0) return
  s.players.forEach((p, i) => {
    // Hands ready means a catch: somebody who faces it with the button down is safe.
    if (!p.on || p.stun > 0 || Math.abs(p.x - g.x) > 0.45 || Math.abs(p.z - g.z) > 0.5) return
    g.cool = 1.6
    knock(s, i, g.vx, tell)
  })
  s.seats.forEach((seat, i) => { if (seat.on && Math.abs(SEATS[i]!.x - g.x) < 0.3) seat.mood = clamp(seat.mood - 5 * DT, 0, 100) })
}

function ghost(s: State, tell: Tell) {
  const g = s.ghost
  if (!g.phase) return
  g.age += DT
  if (g.phase === 2) {
    const p = s.players[g.leader]
    if (!p?.on) { g.phase = 1; return }
    g.x += (p.x - p.face * 0.9 - g.x) * Math.min(1, 4 * DT)
    g.z += (p.z - g.z) * Math.min(1, 4 * DT)
    if (Math.abs(p.x - GHOST_SEAT.x) < 1.3) {
      Object.assign(g, { phase: 3, x: GHOST_SEAT.x, z: GHOST_SEAT.z, age: 0 })
      s.fares += C.ghost.coin
      s.stats[g.leader]![Stat.Ghosts]!++
      return tell(Happened.GhostSeated, g.leader, g.x, C.ghost.coin)
    }
  }
  if (g.phase < 3 && g.age > C.ghost.panicAfter) {
    for (let i = 0; i < s.seats.length; i++) if (s.seats[i]!.on && Math.abs(SEATS[i]!.x - g.x) < 3) s.seats[i]!.mood = clamp(s.seats[i]!.mood - 2 * DT, 0, 100)
  }
  if (g.phase === 3 && g.age > C.ghost.helpsAfter) {
    // He quietly puts one thing right.
    if (!s.fuse) { s.fuse = 1; s.overload = 0 }
    else if (!s.pole) s.pole = 1
    else if (s.leaks.some((l) => l.left > 0)) s.leaks.find((l) => l.left > 0)!.left = 0
    else if (s.water > 25) s.water -= 20
    else return
    g.phase = 4
    tell(Happened.GhostHelp, -1, g.x)
  }
}

// --- Passengers --------------------------------------------------------------------

function passengers(s: State, _tell: Tell) {
  const P = C.passengers
  const power = hasPower(s)
  for (const seat of s.seats) {
    if (!seat.on) continue
    let change = 0
    if (!power) change -= P.dark
    if (seat.wet) change -= P.wet
    if (s.water > 40) change -= P.water
    if (s.doors && s.speed > 1) change -= P.openDoors
    if (change === 0) change = P.recover
    seat.mood = clamp(seat.mood + change * DT, 0, 100)
  }
}

export const isAtStop = (s: State): boolean => s.speed < 0.3 && Math.abs(ROUTES[s.route]!.at[s.stop]! - s.pos) < C.stop.zone

function stops(s: State, tell: Tell) {
  const route = ROUTES[s.route]!
  const last = route.stops.length - 1
  if (s.stop >= last) return
  const at = route.at[s.stop]!
  if (isAtStop(s)) {
    if (!s.standing) { s.standing = 1; tell(Happened.StopReached, -1, 0, s.stop) }
    if (!s.doors) return
    s.doorTimer += DT
    if (s.doorTimer < C.stop.secondsPerPassenger) return
    s.doorTimer = 0
    const leaving = s.seats.findIndex((seat) => seat.on && seat.dest <= s.stop)
    if (leaving >= 0) {
      s.mood += s.seats[leaving]!.mood / 100
      s.seats[leaving]!.on = 0
      return tell(Happened.Left, -1, SEATS[leaving]!.x, leaving)
    }
    if (s.waiting > 0) {
      const seat = seatPassenger(s, s.stop)
      s.waiting = seat < 0 ? 0 : s.waiting - 1
      if (seat >= 0) tell(Happened.Boarded, -1, SPOTS.doors.x, seat)
    }
  } else if (s.pos > at + C.stop.zone) {
    let missed = s.waiting
    for (const seat of s.seats) {
      if (!seat.on || seat.dest > s.stop) continue
      missed++
      seat.dest = s.stop + 1
      seat.mood = clamp(seat.mood - C.passengers.missedStop, 0, 100)
    }
    if (missed > 0) tell(Happened.MissedStop, -1, 0, missed)
    s.stop++
    s.standing = 0
    s.waiting = s.stop < last ? waitingAt(s) : 0
    if (s.ghost.phase >= 3) s.ghost.phase = 0
  }
}

/** People who still want to get off or on while the tram stands at the stop. */
export const stillBoarding = (s: State): number => s.seats.filter((seat) => seat.on && seat.dest <= s.stop).length + s.waiting
