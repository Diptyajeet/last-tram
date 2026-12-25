import type { Input, JobId, State } from '@last-tram/sim'
import { bendAt, Button, bucketUnder, CONFIG, currentFlood, findTarget, GHOST_SEAT, hasPower, IDLE, isAtStop, Job, Kind, poleOffset, random, ROUTES, SEATS, SPOTS, stillBoarding, trackX, Trouble } from '@last-tram/sim'

/** What a player can see. The seed and the time of the next event are left out. */
export type View = Omit<State, 'rng' | 'nextEvent'>

interface Task { job: JobId; index: number; x: number; z: number; urgency: number; /** Kind of thing needed in the hands: 0 empty, -1 does not matter. */ hands: number; helpers?: number }

export interface BotOptions { seed: number; /** 0 is a beginner and 1 a practised player. */ skill?: number }

/**
 * A simple crew member. It looks at the same state as a person, decides a few
 * times a second, and answers with the same buttons. It drives by itself, but it
 * leaves a job alone when a friend is nearer to it.
 */
export class Bot {
  private readonly memory: { rng: number }
  private readonly skill: number
  private task: Task | null = null
  private thinkIn = 0
  private tapIn = 0
  private aim = 0
  private waited = 0

  constructor({ seed, skill = 0.7 }: BotOptions) {
    this.memory = { rng: seed >>> 0 }
    this.skill = skill
  }

  play(s: View, me: number): Input {
    const p = s.players[me]!
    if (!p.on || p.stun > 0) return IDLE
    if (this.tapIn > 0) this.tapIn--
    if (--this.thinkIn <= 0) {
      this.thinkIn = Math.round(5 + (1 - this.skill) * 10 + random(this.memory) * 4)
      this.task = this.choose(s, me)
      this.aim = (random(this.memory) - 0.5) * (1.1 - this.skill) * 1.2
    }
    return this.task ? this.pursue(s, me, this.task) : IDLE
  }

  private choose(s: View, me: number): Task | null {
    const p = s.players[me]!
    const carries = p.item >= 0 ? s.items[p.item]!.kind : Kind.None
    let best: Task | null = null
    let bestScore = 4
    for (const task of listTasks(s)) {
      let score = task.urgency - (Math.abs(task.x - p.x) + Math.abs(task.z - p.z) * 0.5) * 2.2
      if (carries && task.hands === 0) score -= 6
      if (carries && task.hands > 0 && carries === task.hands) score += 14
      if (this.task && this.task.job === task.job && this.task.index === task.index) score += 9
      let nearer = 0
      s.players.forEach((other, i) => {
        if (i === me || !other.on || other.stun > 0) return
        const theirs = Math.abs(other.x - task.x)
        const mine = Math.abs(p.x - task.x)
        const isOnIt = task.hands > 0 && carries !== task.hands && other.item >= 0 && s.items[other.item]!.kind === task.hands
        if (isOnIt || theirs < mine - 0.2 || (Math.abs(theirs - mine) <= 0.2 && i < me)) nearer++
      })
      if (nearer > (task.helpers ?? 0)) score -= 22 * (nearer - (task.helpers ?? 0))
      if (score > bestScore) { bestScore = score; best = task }
    }
    return best
  }

  private pursue(s: View, me: number, task: Task): Input {
    const p = s.players[me]!
    const item = p.item >= 0 ? s.items[p.item]! : null
    const carries = item?.kind ?? Kind.None

    if (task.hands === 0 && carries) return this.putDown(p)
    if (task.hands > 0 && carries !== task.hands) return carries ? this.putDown(p) : this.fetch(s, me, task.hands)
    // A bucket is put down under a leak, and emptied when it is full.
    if (task.job === Job.Empty && task.index >= 10) {
      if (item!.fill > 0.6) return this.go(s, me, nearestWindow(p.x), Job.Empty)
      if (Math.abs(p.x - task.x) < 0.3 && Math.abs(p.z - task.z) < 0.4) return this.tap(Button.Alt)
      return this.walk(p, task)
    }
    if (task.job === Job.Fill) {
      if (item!.fill > 0.9 || (item!.fill > 0.3 && s.water < 4)) return this.go(s, me, nearestWindow(p.x), Job.Empty)
      return findTarget(s as State, me)?.job === Job.Fill ? { mx: 0, mz: 0, buttons: this.hold(p.lock) } : this.walk(p, { x: 0, z: 0.2 })
    }
    if (task.job === Job.Ghost && s.ghost.phase === 2) return s.ghost.leader === me ? this.walk(p, GHOST_SEAT) : IDLE
    return this.go(s, me, task, task.job)
  }

  private fetch(s: View, me: number, kind: number): Input {
    const p = s.players[me]!
    let best = { x: 0, z: 0, away: Infinity }
    s.items.forEach((i) => {
      if (i.kind !== kind || i.holder >= 0 || i.y > 1) return
      const away = Math.abs(i.x - p.x)
      if (away < best.away) best = { x: i.x, z: i.z, away }
    })
    const shelf = kind === Kind.Fuse ? SPOTS.fuses : kind === Kind.Umbrella ? SPOTS.umbrellas : kind === Kind.Banana ? SPOTS.bananas : null
    if (shelf && Math.abs(shelf.x - p.x) < best.away) best = { ...shelf, away: 0 }
    if (best.away === Infinity) return IDLE
    const target = findTarget(s as State, me)
    const takes = [Job.TakeFuse, Job.TakeUmbrella, Job.TakeBanana, Job.TakeItem] as number[]
    const isRight = target && takes.includes(target.job) && (target.job === Job.TakeItem ? s.items[target.index]!.kind === kind : target.job === (kind === Kind.Fuse ? Job.TakeFuse : kind === Kind.Umbrella ? Job.TakeUmbrella : Job.TakeBanana))
    return isRight ? this.tap(Button.Action) : this.walk(p, best)
  }

  private go(s: View, me: number, at: { x: number; z: number }, job: JobId): Input {
    const p = s.players[me]!
    const target = findTarget(s as State, me)
    if (target?.job !== job) { this.waited = 0; return this.walk(p, at) }
    if (job === Job.Controller || job === Job.Doors) {
      // Two people at one switch undo each other. Let the first one try, but not for ever.
      const other = s.players.findIndex((o, i) => i !== me && o.on && !o.stun && Math.abs(o.x - at.x) < 0.9 && Math.abs(o.z - at.z) < 0.9)
      if (other >= 0 && other < me && this.waited++ < 16) return IDLE
    }
    if (job === Job.Controller) {
      const wanted = wantedNotch(s)
      if (wanted === s.notch) return IDLE
      return this.tap(wanted < s.notch && p.item < 0 ? Button.Alt : Button.Action)
    }
    if (job === Job.Pole) return Math.abs(poleOffset(s as State) + this.aim) < 0.13 ? this.tap(Button.Action) : IDLE
    if (job === Job.Doors && s.doors === (isAtStop(s as State) && stillBoarding(s as State) > 0 ? 1 : 0)) return IDLE
    if (target.seconds === 0) return this.tap(Button.Action)
    const closer = Math.abs(at.x - p.x) > 0.5 ? this.walk(p, at) : IDLE
    return { ...closer, buttons: this.hold(p.lock) }
  }

  private hold = (lock: number) => (lock ? 0 : Button.Action)

  private tap(button: number): Input {
    if (this.tapIn > 0) return IDLE
    this.tapIn = 4 + Math.round((1 - this.skill) * 4)
    return { mx: 0, mz: 0, buttons: button }
  }

  /** Near the ends of the tram a thing on the floor is in the way, so it is thrown towards the middle. */
  private putDown(p: { x: number }): Input {
    const input = this.tap(Button.Alt)
    return input.buttons && Math.abs(p.x) > 6.5 ? { ...input, mx: p.x > 0 ? -8 : 8 } : input
  }

  private walk(p: { x: number; z: number }, to: { x: number; z: number }): Input {
    const dx = to.x - p.x
    const dz = to.z - p.z
    return { mx: Math.abs(dx) < 0.12 ? 0 : Math.max(-8, Math.min(8, Math.round(dx * 12))), mz: Math.abs(dz) < 0.12 ? 0 : Math.max(-8, Math.min(8, Math.round(dz * 12))), buttons: 0 }
  }
}

const nearestWindow = (x: number) => (Math.abs(x - SPOTS.windowRear.x) < Math.abs(x - SPOTS.windowFront.x) ? SPOTS.windowRear : SPOTS.windowFront)

const blocker = (s: View) => s.track.filter((t) => t.kind && t.kind !== Trouble.Flood && !t.leaving && t.at > s.pos).sort((a, b) => a.at - b.at)[0]

/** The speed a careful driver would choose. */
export function wantedNotch(s: View): number {
  const route = ROUTES[s.route]!
  const toStop = route.at[s.stop]! - s.pos
  const roll = (s.speed * s.speed) / (2 * CONFIG.tram.coast)
  const isLastStretch = s.stop === 3
  // Once the driver has shut off, a small margin does not change that again.
  const calm = s.notch === 0 && s.speed > 0.5 ? 7 : 0
  if (!isLastStretch && toStop > -CONFIG.stop.zone) {
    if (isAtStop(s as State)) return stillBoarding(s as State) > 0 || s.doors ? 0 : 2
    if (toStop < 0) return 0
    if (roll > toStop - 1 - calm) return 0
    if (toStop < 16) return 1
  }
  const ahead = blocker(s)
  if (ahead) {
    const gap = ahead.at - s.pos - 3.5
    if (gap < 70) {
      const needsHands = ahead.kind === Trouble.Branch || ahead.kind === Trouble.Cow
      if (roll > gap - calm || (needsHands && gap < 3.2)) return 0
      return gap < 22 ? 1 : 2
    }
  }
  if (s.dip > 0) return 1
  if (currentFlood(s as State)) return 1
  if (s.track.some((t) => t.kind === Trouble.Flood && t.at - s.pos < 26 && t.at > s.pos)) return 1
  const scheduleLeft = (route.at[3]! - s.pos) / 5.2 + (3 - s.stop) * 14
  const late = scheduleLeft > s.timeLeft - 70
  const bendNear = [10, 30, 50, 70].some((d) => bendAt(s as State, s.pos + d)) || bendAt(s as State)
  return late && !bendNear && s.grip > 0.3 ? 3 : 2
}

function listTasks(s: View): Task[] {
  const tasks: Task[] = []
  const add = (job: JobId, at: { x: number; z: number }, urgency: number, hands = -1, index = 0, helpers = 0) => tasks.push({ job, index, x: at.x, z: at.z, urgency, hands, helpers })
  const ahead = blocker(s)
  const gap = ahead ? ahead.at - s.pos : Infinity
  const brakePower = CONFIG.tram.brake * (CONFIG.tram.brakeWetShare + (1 - CONFIG.tram.brakeWetShare) * s.grip)

  const wanted = wantedNotch(s)
  if (wanted !== s.notch) add(Job.Controller, SPOTS.controller, wanted < s.notch ? 85 : hasPower(s as State) ? 62 : 14)
  const toStop = ROUTES[s.route]!.at[s.stop]! - s.pos
  const rollTo = Math.min(gap - 3, s.stop < 3 && toStop > -4 ? toStop + 4 : Infinity)
  if (s.speed > 0.6 && (s.speed * s.speed) / (2 * CONFIG.tram.coast) > rollTo && (s.speed * s.speed) / (2 * brakePower) > rollTo - 14) add(Job.Brake, SPOTS.brake, 95)

  const boarding = stillBoarding(s as State)
  if (isAtStop(s as State) && !s.doors && boarding > 0) add(Job.Doors, SPOTS.doors, 75)
  if (s.doors && (!isAtStop(s as State) || boarding === 0)) add(Job.Doors, SPOTS.doors, 72)

  if (!s.pole) add(Job.Pole, SPOTS.pole, 80, 0)
  if (!s.fuse) add(Job.FitFuse, SPOTS.fuseBox, 82, Kind.Fuse)
  if (s.stall) add(Job.Push, SPOTS.push, 88, 0, 0, 1)
  if (ahead && gap < CONFIG.bellRange && (ahead.kind === Trouble.Taxi || ahead.kind === Trouble.Dog)) add(Job.Bell, SPOTS.bell, 78)
  s.track.forEach((t, i) => {
    if (!t.kind || t.leaving) return
    const x = trackX(s as State, t.at)
    if (t.kind === Trouble.Cow && x < 55) add(Job.Feed, { x: s.speed < 0.4 ? x - 0.9 : Math.min(x - 0.9, 9.5), z: 0 }, 74, Kind.Banana, i)
    if (t.kind === Trouble.Branch && x < 17 && s.speed < 0.4) add(Job.Branch, { x: x - 0.7, z: 0.2 }, 86, 0, i, 1)
  })

  if (s.water > 12) add(Job.Fill, { x: 0, z: 0 }, 18 + s.water * 0.9, Kind.Bucket)
  s.leaks.forEach((l, i) => { if (l.left > 6 && !bucketUnder(s as State, l)) add(Job.Empty, l, 40, Kind.Bucket, 10 + i) })
  if (s.grip < 0.4 && s.speed > 0.5) add(Job.Sand, SPOTS.sand, 34 + (0.4 - s.grip) * 60)
  if (s.gust.left > 0) add(Job.Catch, s.gust, 36, 0)
  if (s.ghost.phase === 1 || s.ghost.phase === 2) add(Job.Ghost, s.ghost.phase === 1 ? s.ghost : GHOST_SEAT, 38, 0)
  s.seats.forEach((seat, i) => {
    if (!seat.on) return
    if (!seat.paid) add(Job.Ticket, SEATS[i]!, 30, 0, i)
    else if (seat.mood < 45) add(Job.Calm, SEATS[i]!, 22, 0, i)
    if (seat.wet) add(Job.GiveUmbrella, SEATS[i]!, 23, Kind.Umbrella, i)
  })
  // With nothing else to do, wait near the middle.
  add(Job.None, { x: 3, z: 0.2 }, 6)
  return tasks
}
