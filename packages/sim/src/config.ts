/**
 * Every number that shapes a run, in one place. Distances are metres, times are
 * seconds and speeds are metres a second, unless a comment says otherwise.
 * After a change, run "pnpm balance" and read docs/BALANCE.md.
 */
export const TICKS_PER_SECOND = 20
export const DT = 1 / TICKS_PER_SECOND
export const MAX_PLAYERS = 4

export interface Level { eventEvery: number; deepFlood: number; damage: number; rain: number; crewPressure: number; lanterns: [number, number]; pay: number }

export const CONFIG = {
  /** The run ends when this is used up. On screen it is 11:40 pm to midnight. */
  runSeconds: 480,

  player: {
    speed: 3.7,
    /** How quickly walking speed is reached. Higher is snappier. */
    grip: 14,
    /** Share of walking speed lost when the tram is full of water. */
    waterSlowdown: 0.55,
    /** Walking while a "hold" job is running. */
    workingSpeed: 0.3,
    reach: 0.95,
    stun: 0.7,
    throwSpeed: 7,
    throwLift: 3.2,
  },

  tram: {
    /** Speeds of the controller: stop, slow, normal, fast. */
    notches: [0, 3, 6, 9],
    accel: 1.5,
    /** Slowing down with the controller alone, and rolling without power. */
    coast: 0.55,
    /** The hand brake on perfectly dry rails. Wet rails leave part of it. */
    brake: 3.6,
    brakeWetShare: 0.35,
    /** Speed that a bend allows, and the damage for each second above it. */
    bendSpeed: 6.6,
    bendDamage: 5,
    /** Damage of a collision is this times speed squared. */
    hitDamage: 0.32,
    /** Speeds below this only touch an obstacle. */
    gentle: 0.9,
  },

  rails: { dryOut: 0.022, sandPerSecond: 0.7, start: 0.8, wettest: 0.15 },

  /** Water on the floor, 0 to 100. */
  water: {
    perBucket: 16,
    rain: 0.1,
    leak: 1.5,
    floodSlow: 0.7,
    floodFast: 6.5,
    doors: 0.5,
    /** Above this, water starts to blow fuses. Chance for each second at 100. */
    shortsAbove: 45,
    shortChance: 0.09,
    /** Above this, the tram itself suffers. Damage for each second. */
    hurtsAbove: 75,
    hurts: 1.1,
  },

  /** How long each "hold" job takes. */
  hold: { fuse: 1.1, fill: 0.9, empty: 0.5, ticket: 0.7, umbrella: 0.5, calm: 1.3, push: 3.5, branch: 3.5, ghost: 0.4 },

  pole: {
    /** Seconds for the pole to swing from one side to the other. */
    swing: 1.15,
    /** Half of the winning zone, where the whole swing is -1 to 1. */
    zone: 0.24,
    missPause: 0.6,
  },

  dip: { seconds: 11, /** Running faster than slow for this long blows the fuse. */ grace: 3.5 },
  leakSeconds: 45,
  gustSeconds: 25,
  /** The city sends help if a crew cannot clear a branch or leave a flood by itself. */
  rescueSeconds: 50,
  bellRange: 48,
  bellsForTaxi: 2,

  ghost: { panicAfter: 14, helpsAfter: 12, coin: 40 },

  stop: { zone: 13, secondsPerPassenger: 0.55, quietAfter: 5 },

  passengers: {
    atStart: 5,
    /** Waiting at each stop, for each player in the crew. */
    waitingBase: 2,
    waitingPerPlayer: 1,
    wetChance: 0.45,
    startMood: 72,
    recover: 0.35,
    dark: 1.8,
    wet: 0.75,
    water: 0.9,
    unpaidPatience: 0,
    jolt: 10,
    missedStop: 30,
    openDoors: 3,
    calmed: 32,
  },

  score: { fare: 15, moodBonus: 12, perSecondLeft: 1.5, perDamage: 2 },

  /** One entry for each level: Drizzle, Monsoon, Kalbaishakhi. */
  difficulty: [
    { eventEvery: 23, deepFlood: 0.25, damage: 0.7, rain: 0.6, crewPressure: 0.08, lanterns: [420, 620], pay: 1 },
    { eventEvery: 14.4, deepFlood: 0.45, damage: 1.1, rain: 1.1, crewPressure: 0.145, lanterns: [380, 560], pay: 1.5 },
    { eventEvery: 11.5, deepFlood: 0.65, damage: 1.4, rain: 1.45, crewPressure: 0.14, lanterns: [320, 500], pay: 2.2 },
  ] as [Level, Level, Level],

  /** How likely each kind of trouble is, compared with the others. */
  events: { flood: 1.2, pole: 1.6, dip: 1, branch: 1, taxi: 1.1, cow: 0.9, leak: 1.2, umbrella: 0.8, ghost: 0.5 },

  /** The slower practice mode in the settings. */
  slowMode: { time: 1.3, events: 1.6, swing: 1.6 },

  coins: { finished: 40, lost: 12, perLantern: 20, scoreDivisor: 20 },
  xp: { finished: 100, lost: 40, perLantern: 40 },
}

export type Difficulty = 0 | 1 | 2

/** A route is three stretches. Bends are [start, length], measured from the first stop. */
export interface Route {
  id: string
  level: number
  stops: [string, string, string, string]
  /** Distance of each stop from the first one. */
  at: [number, number, number, number]
  bends: [number, number][]
  /** City mood of each stretch: 0 old north houses, 1 book stalls, 2 neon streets. */
  moods: [number, number, number]
}

export const ROUTES: Route[] = [
  { id: 'last-line', level: 1, stops: ['Shyambazar', 'College Street', 'Esplanade', 'Gariahat Depot'], at: [0, 580, 1180, 1800], bends: [[330, 34], [860, 38], [1470, 40]], moods: [0, 1, 2] },
  { id: 'river-line', level: 3, stops: ['Bagbazar Ghat', 'Hatibagan', 'Sealdah', 'Gariahat Depot'], at: [0, 540, 1200, 1840], bends: [[180, 30], [380, 34], [780, 36], [1010, 30], [1560, 44]], moods: [0, 0, 2] },
  { id: 'south-line', level: 6, stops: ['Kidderpore', 'Hazra', 'Rashbehari', 'Gariahat Depot'], at: [0, 640, 1260, 1880], bends: [[220, 40], [470, 30], [820, 44], [1060, 34], [1420, 30], [1640, 44]], moods: [2, 1, 2] },
  /** One stop and about a minute, for automated tests. The room only accepts it when TEST_ROUTES is on. */
  { id: 'test', level: 99, stops: ['A', 'B', 'C', 'D'], at: [0, 30, 31, 62], bends: [], moods: [0, 1, 2] },
]
export const TEST_ROUTE = 3
