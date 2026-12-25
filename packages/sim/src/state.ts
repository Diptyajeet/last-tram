import type { Difficulty } from './config'
import { CONFIG, MAX_PLAYERS, ROUTES } from './config'
import { SEATS, SPOTS } from './layout'
import { random } from './rng'

export const Button = { Action: 1, Alt: 2 } as const

/** What a player pressed. Directions are whole numbers from -8 to 8. */
export interface Input { mx: number; mz: number; buttons: number }
export const IDLE: Input = { mx: 0, mz: 0, buttons: 0 }

export const Kind = { None: 0, Fuse: 1, Bucket: 2, Umbrella: 3, Banana: 4 } as const
export const Trouble = { None: 0, Flood: 1, Branch: 2, Taxi: 3, Dog: 4, Cow: 5 } as const
export const Over = { No: 0, Arrived: 1, Broken: 2, Midnight: 3 } as const

export const Job = {
  None: 0, TakeFuse: 1, TakeUmbrella: 2, TakeBanana: 3, TakeItem: 4, Controller: 5, Brake: 6, Pole: 7, FitFuse: 8,
  Sand: 9, Fill: 10, Empty: 11, Bell: 12, Doors: 13, Ticket: 14, GiveUmbrella: 15, Calm: 16, Push: 17, Branch: 18,
  Feed: 19, Catch: 20, Ghost: 21,
} as const
export type JobId = (typeof Job)[keyof typeof Job]

/** Counted for each player, for the awards and the long-term statistics. */
export const Stat = {
  WaterThrown: 0, Bailed: 1, Fuses: 2, Poles: 3, Tickets: 4, Calmed: 5, Bells: 6, Walked: 7, Throws: 8, Catches: 9,
  Knocks: 10, Sand: 11, Cows: 12, Heavy: 13, Umbrellas: 14, Notches: 15, Doors: 16, Brakes: 17, Ghosts: 18,
} as const
export const STAT_COUNT = 19

export interface Player {
  on: number
  x: number; z: number; vx: number; vz: number
  face: number
  stun: number
  /** Number of the item in the hands, or -1. */
  item: number
  /** Buttons in the step before, to notice a new press. */
  held: number
  job: number
  jobAt: number
  progress: number
  /** The action button must be let go before the next hold job starts. */
  lock: number
  pause: number
}

export interface Item {
  kind: number
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  holder: number
  /** Water in a bucket, 0 to 1. */
  fill: number
  thrower: number
  /** Seconds since it last changed hands. */
  age: number
}

export interface Passenger { on: number; look: number; dest: number; paid: number; wet: number; mood: number }
export interface TrackTrouble { kind: number; at: number; length: number; deep: number; progress: number; leaving: number; age: number }
export interface Leak { left: number; x: number; z: number }
export interface Gust { left: number; x: number; z: number; vx: number; vz: number; cool: number }
/** phase: 0 none, 1 waiting at the door, 2 following a player, 3 seated, 4 has helped */
export interface Ghost { phase: number; x: number; z: number; leader: number; age: number }

export interface State {
  tick: number
  route: number
  difficulty: Difficulty
  slow: number
  crew: number
  over: number
  timeLeft: number

  pos: number; speed: number; notch: number; brake: number; doors: number
  grip: number; pole: number; swing: number; fuse: number
  water: number; health: number
  dip: number; overload: number; stall: number; pushed: number
  fares: number; mood: number
  /** The next stop, and how many people still wait there. */
  stop: number; waiting: number; doorTimer: number; standing: number

  players: Player[]
  items: Item[]
  seats: Passenger[]
  track: TrackTrouble[]
  leaks: Leak[]
  gust: Gust
  ghost: Ghost

  stats: number[][]

  /** Hidden from players and bots, because it says what will happen next. */
  rng: number
  nextEvent: number
}

export interface GameEvent { type: EventType; player: number; x: number; value: number }
export const Happened = {
  Grab: 1, Throw: 2, Caught: 3, Miss: 4, Notch: 5, Bell: 6, DoorsOpen: 7, DoorsClose: 8, PoleOff: 9, PoleOn: 10,
  PoleMiss: 11, FuseBlown: 12, FuseFitted: 13, Filled: 14, Emptied: 15, Splash: 16, Ticket: 17, Umbrella: 18, Calmed: 19,
  Hit: 20, Bend: 21, Cleared: 22, Freed: 23, Stall: 24, Fed: 25, Trouble: 26, DipStart: 27, DipEnd: 28, Leak: 29, Gust: 30,
  GustCaught: 31, Knock: 32, GhostHello: 33, GhostSeated: 34, GhostHelp: 35, Boarded: 36, Left: 37, MissedStop: 38,
  StopReached: 39, Over: 40, Moo: 41, Rescue: 42,
} as const
export type EventType = (typeof Happened)[keyof typeof Happened]

export interface RunOptions { seed: number; players: number; route?: number; difficulty?: Difficulty; slow?: boolean }

export const ITEM_SLOTS = 12
export const TRACK_SLOTS = 3
export const LEAK_SLOTS = 2

export const emptyItem = (): Item => ({ kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, holder: -1, fill: 0, thrower: -1, age: 0 })
export const emptyTrack = (): TrackTrouble => ({ kind: 0, at: 0, length: 0, deep: 0, progress: 0, leaving: 0, age: 0 })

/** Three or four players get a second bucket. */
export const bucketCount = (crew: number): number => (crew > 2 ? 2 : 1)
export const bucketHome = (index: number) => ({ x: SPOTS.bucket.x + index * 1.8, z: SPOTS.bucket.z })

export function createRun({ seed, players, route = 0, difficulty = 0, slow = false }: RunOptions): State {
  const crew = Math.max(1, Math.min(MAX_PLAYERS, players))
  const state: State = {
    tick: 0, route, difficulty, slow: slow ? 1 : 0, crew, over: Over.No,
    timeLeft: CONFIG.runSeconds * (slow ? CONFIG.slowMode.time : 1),
    pos: 0, speed: 0, notch: 0, brake: 0, doors: 0,
    grip: CONFIG.rails.start, pole: 1, swing: 0, fuse: 1, water: 0, health: 100,
    dip: 0, overload: 0, stall: 0, pushed: 0, fares: 0, mood: 0,
    stop: 1, waiting: 0, doorTimer: 0, standing: 0,
    players: Array.from({ length: MAX_PLAYERS }, (_, i) => ({
      on: i < crew ? 1 : 0, x: 2.4 - i * 1.6, z: 0.1, vx: 0, vz: 0, face: 1, stun: 0, item: -1, held: 0, job: 0, jobAt: 0, progress: 0, lock: 0, pause: 0,
    })),
    items: Array.from({ length: ITEM_SLOTS }, emptyItem),
    seats: SEATS.map(() => ({ on: 0, look: 0, dest: 0, paid: 0, wet: 0, mood: 0 })),
    track: Array.from({ length: TRACK_SLOTS }, emptyTrack),
    leaks: Array.from({ length: LEAK_SLOTS }, () => ({ left: 0, x: 0, z: 0 })),
    gust: { left: 0, x: 0, z: 0, vx: 0, vz: 0, cool: 0 },
    ghost: { phase: 0, x: 0, z: 0, leader: -1, age: 0 },
    stats: Array.from({ length: MAX_PLAYERS }, () => new Array<number>(STAT_COUNT).fill(0)),
    rng: seed >>> 0, nextEvent: 14,
  }
  for (let i = 0; i < bucketCount(crew); i++) state.items[i] = { ...emptyItem(), kind: Kind.Bucket, ...bucketHome(i) }
  for (let i = 0; i < CONFIG.passengers.atStart; i++) seatPassenger(state, 0)
  state.waiting = waitingAt(state)
  return state
}

export const waitingAt = (s: State): number => CONFIG.passengers.waitingBase + CONFIG.passengers.waitingPerPlayer * s.crew

/** Puts somebody on a free seat who boards at the given stop. Returns the seat, or -1 when the tram is full. */
export function seatPassenger(s: State, boardedAt: number): number {
  const free = s.seats.flatMap((seat, i) => (seat.on ? [] : [i]))
  if (free.length === 0) return -1
  const index = free[Math.floor(random(s) * free.length)]!
  const last = ROUTES[s.route]!.stops.length - 1
  s.seats[index] = {
    on: 1, look: Math.floor(random(s) * 256), dest: boardedAt + 1 + Math.floor(random(s) * (last - boardedAt)),
    paid: 0, wet: random(s) < CONFIG.passengers.wetChance ? 1 : 0, mood: CONFIG.passengers.startMood,
  }
  return index
}

export function cloneState(s: State): State {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p })), items: s.items.map((i) => ({ ...i })), seats: s.seats.map((p) => ({ ...p })),
    track: s.track.map((t) => ({ ...t })), leaks: s.leaks.map((l) => ({ ...l })), gust: { ...s.gust }, ghost: { ...s.ghost },
    stats: s.stats.map((row) => [...row]),
  }
}

/** A short fingerprint of the whole state (FNV-1a over its text). */
export function hashState(s: State): string {
  const text = JSON.stringify(s)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export const hasPower = (s: State): boolean => s.pole === 1 && s.fuse === 1
export const isSevere = (kind: number): boolean => kind === Trouble.Flood || kind === Trouble.Branch
/** Position along the tram of something that lies on the track. */
export const trackX = (s: State, at: number): number => 10 + at - s.pos
