import type { Difficulty, GameEvent, Input } from '@last-tram/sim'
import { Reader, Writer } from './bytes'
import type { Flat } from './snapshot'
import { readFlat, writeFlat } from './snapshot'

/** Raise this when messages or rules change. An older browser tab is then asked to refresh. */
export const PROTOCOL_VERSION = 1
export const SUBPROTOCOL = 'last-tram'

export const LIMITS = {
  /** No message from a browser is ever this large. */
  messageBytes: 64,
  inputsPerSecond: 15,
  /** What the room accepts. A little above what an honest browser sends, for delays that bunch messages up. */
  acceptedPerSecond: 20,
  burst: 40,
  reconnectSeconds: 60,
  lobbyIdleMinutes: 30,
}
/** The state is sent on every second step, so ten times a second. */
export const STEPS_PER_SNAPSHOT = 2

export const CloseCode = {
  BadMessage: 4000, TooFast: 4001, TooLarge: 4002, Full: 4003, Removed: 4004, Replaced: 4005, Version: 4006,
  NotFound: 4007, Started: 4008, Closed: 4009, Blocked: 4010,
} as const

export const PHRASES = ['water', 'fuse', 'pole', 'help', 'brake', 'mine', 'thanks', 'welldone'] as const

// --- From the browser ----------------------------------------------------------

export type ClientMessage =
  | { type: 'input'; seq: number; input: Input }
  | { type: 'ready'; ready: boolean }
  | { type: 'setup'; route: number; difficulty: Difficulty }
  | { type: 'start' }
  | { type: 'remove'; slot: number }
  | { type: 'say'; phrase: number }
  | { type: 'ping'; at: number }
  | { type: 'again' }
  | { type: 'leave' }
  | { type: 'resend' }

const In = { Input: 1, Ready: 2, Setup: 3, Start: 4, Remove: 5, Say: 6, Ping: 7, Again: 8, Leave: 9, Resend: 10 } as const

export function encodeClient(m: ClientMessage): Uint8Array<ArrayBuffer> {
  const w = new Writer()
  switch (m.type) {
    case 'input': return w.byte(In.Input).uint(m.seq).byte(m.input.mx + 8).byte(m.input.mz + 8).byte(m.input.buttons).done()
    case 'ready': return w.byte(In.Ready).byte(m.ready ? 1 : 0).done()
    case 'setup': return w.byte(In.Setup).byte(m.route).byte(m.difficulty).done()
    case 'start': return w.byte(In.Start).done()
    case 'remove': return w.byte(In.Remove).byte(m.slot).done()
    case 'say': return w.byte(In.Say).byte(m.phrase).done()
    case 'ping': return w.byte(In.Ping).uint(m.at).done()
    case 'again': return w.byte(In.Again).done()
    case 'leave': return w.byte(In.Leave).done()
    case 'resend': return w.byte(In.Resend).done()
  }
}

/** Throws on anything that is not exactly one well-formed message. */
export function decodeClient(data: Uint8Array): ClientMessage {
  const r = new Reader(data)
  const upTo = (max: number) => {
    const value = r.byte()
    if (value > max) throw new Error('The value is out of range')
    return value
  }
  const read = (): ClientMessage => {
    switch (r.byte()) {
      case In.Input: return { type: 'input', seq: r.uint(), input: { mx: upTo(16) - 8, mz: upTo(16) - 8, buttons: upTo(3) } }
      case In.Ready: return { type: 'ready', ready: upTo(1) === 1 }
      case In.Setup: return { type: 'setup', route: upTo(3), difficulty: upTo(2) as Difficulty }
      case In.Start: return { type: 'start' }
      case In.Remove: return { type: 'remove', slot: upTo(3) }
      case In.Say: return { type: 'say', phrase: upTo(PHRASES.length - 1) }
      case In.Ping: return { type: 'ping', at: r.uint() }
      case In.Again: return { type: 'again' }
      case In.Leave: return { type: 'leave' }
      case In.Resend: return { type: 'resend' }
      default: throw new Error('Unknown message')
    }
  }
  const message = read()
  r.end()
  return message
}

// --- From the room ---------------------------------------------------------------

export interface Look { body: number; hat: string; coat: string }
export interface TramLook { paint: string; bell: string; horn: string }
export interface Member { slot: number; name: string; level: number; look: Look; ready: boolean; here: boolean; host: boolean }
export interface Lobby {
  phase: 'lobby' | 'run' | 'result'
  code: string
  you: number
  route: number
  difficulty: Difficulty
  /** The highest level in the room. It decides which routes are open. */
  level: number
  members: Member[]
  tram: TramLook
}
export interface RunResult {
  runId: string
  over: number
  score: { fares: number; mood: number; time: number; damage: number; total: number; lanterns: number }
  coins: number
  xp: number
  awards: string[]
}

export interface Snapshot {
  full: boolean
  /** Number of this snapshot. A missing one means a full copy is needed. */
  number: number
  /** The last input the room has used, and for how many steps. */
  ack: number
  ackSteps: number
  flat: Flat
  events: GameEvent[]
}

export type ServerMessage =
  | { type: 'lobby'; lobby: Lobby }
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'say'; slot: number; phrase: number }
  | { type: 'pong'; at: number }
  | { type: 'result'; result: RunResult }

const Out = { Lobby: 1, Full: 2, Delta: 3, Say: 4, Pong: 5, Result: 6 } as const

export const encodeLobby = (lobby: Lobby) => new Writer().byte(Out.Lobby).text(JSON.stringify(lobby)).done()
export const encodeResult = (result: RunResult) => new Writer().byte(Out.Result).text(JSON.stringify(result)).done()
export const encodeSay = (slot: number, phrase: number) => new Writer().byte(Out.Say).byte(slot).byte(phrase).done()
export const encodePong = (at: number) => new Writer().byte(Out.Pong).uint(at).done()

export function encodeSnapshot(next: Flat, base: Flat | null, about: { number: number; ack: number; ackSteps: number; events: GameEvent[] }) {
  const w = new Writer().byte(base ? Out.Delta : Out.Full).uint(about.number).uint(about.ack).uint(about.ackSteps)
  writeFlat(w, next, base)
  w.uint(about.events.length)
  for (const e of about.events) w.byte(e.type).int(e.player).int(Math.round(e.x * 10)).int(Math.round(e.value * 10))
  return w.done()
}

/** The browser gives the newest snapshot it has, because the next one only holds the changes. */
export function decodeServer(data: Uint8Array, base: { number: number; flat: Flat } | null): ServerMessage | { type: 'gap' } {
  const r = new Reader(data)
  const kind = r.byte()
  switch (kind) {
    case Out.Lobby: return { type: 'lobby', lobby: JSON.parse(r.text(20_000)) as Lobby }
    case Out.Result: return { type: 'result', result: JSON.parse(r.text(20_000)) as RunResult }
    case Out.Say: return { type: 'say', slot: r.byte(), phrase: r.byte() }
    case Out.Pong: return { type: 'pong', at: r.uint() }
    case Out.Full:
    case Out.Delta: {
      const number = r.uint()
      const ack = r.uint()
      const ackSteps = r.uint()
      if (kind === Out.Delta && base?.number !== number - 1) return { type: 'gap' }
      const flat = readFlat(r, kind === Out.Full ? null : base!.flat)
      const events: GameEvent[] = []
      for (let n = r.uint(); n > 0; n--) events.push({ type: r.byte() as GameEvent['type'], player: r.int(), x: r.int() / 10, value: r.int() / 10 })
      return { type: 'snapshot', snapshot: { full: kind === Out.Full, number, ack, ackSteps, flat, events } }
    }
    default: throw new Error('Unknown message')
  }
}
