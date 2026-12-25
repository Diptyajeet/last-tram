import { Bot } from '@last-tram/bots'
import type { ClientMessage, Lobby, RunResult, Ticket } from '@last-tram/protocol'
import { decodeServer, encodeClient, MatchClient, newRoomCode, PROTOCOL_VERSION, signTicket, SUBPROTOCOL } from '@last-tram/protocol'
import type { GameEvent, State } from '@last-tram/sim'
import { IDLE } from '@last-tram/sim'
import { exports } from 'cloudflare:workers'
import { expect, vi } from 'vitest'

export const SECRET = 'only-for-tests'
export const waitFor = (check: () => void, timeout = 15_000): Promise<void> => vi.waitFor(check, { timeout, interval: 20 })
const worker = (exports as unknown as { default: { fetch(input: string, init?: RequestInit): Promise<Response> } }).default

export const ticketFor = (room: string, id: string, more: Partial<Ticket> = {}): Ticket => ({
  id, once: crypto.randomUUID(), room, opens: true, name: id, level: 1, look: { body: 0, hat: '', coat: '' }, tram: { paint: '', bell: '', horn: '' },
  blocked: [], version: PROTOCOL_VERSION, until: Date.now() + 60_000, ...more,
})
export const knock = (room: string, text: string, origin = 'https://app.test') =>
  worker.fetch(`https://rooms.test/room/${room}`, { headers: { Upgrade: 'websocket', Origin: origin, 'Sec-WebSocket-Protocol': `${SUBPROTOCOL}, ${text}` } })

/** delay and jitter are for one direction, in milliseconds. */
export interface Net { delay: number; jitter: number }

/** A whole player: a socket with a slow line, the browser's match code, and a bot at the keyboard. */
export class Player {
  lobby: Lobby | null = null
  result: RunResult | null = null
  closed: number | null = null
  state: State | null = null
  match: MatchClient | null = null
  events: GameEvent[] = []
  bytes = 0
  sent = 0
  private socket!: WebSocket
  private readonly bot: Bot
  private loop: ReturnType<typeof setInterval> | null = null
  private readonly line = { inbox: { at: 0, queue: [] as (() => void)[] }, outbox: { at: 0, queue: [] as (() => void)[] } }
  /** While this is in the future, nothing gets through in either direction. */
  private stuckUntil = 0

  constructor(readonly room: string, readonly id: string, private readonly net: Net = { delay: 0, jitter: 0 }) {
    this.bot = new Bot({ seed: id.length * 17 + id.charCodeAt(id.length - 1), skill: 0.8 })
  }
  static async join(room = newRoomCode(), id = 'p1', net?: Net, more?: Partial<Ticket>): Promise<Player> {
    const player = new Player(room, id, net)
    await player.connect(more)
    return player
  }

  async connect(more?: Partial<Ticket>): Promise<void> {
    const response = await knock(this.room, await signTicket(ticketFor(this.room, this.id, more), SECRET))
    expect(response.status).toBe(101)
    const socket = response.webSocket!
    this.socket = socket
    this.closed = null
    this.match = null
    socket.accept()
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('message', ({ data }) => { if (typeof data !== 'string') this.later('inbox', () => { if (socket === this.socket) this.take(new Uint8Array(data as ArrayBuffer)) }) })
    socket.addEventListener('close', ({ code }) => { if (socket === this.socket) this.closed = code })
  }

  /** Delays a message, and keeps the order, like a real connection does. */
  private later(box: 'inbox' | 'outbox', run: () => void): void {
    const now = Date.now()
    const { delay, jitter } = this.net
    if (!delay) return run()
    const line = this.line[box]
    line.at = Math.max(line.at, this.stuckUntil + delay, now + delay + (Math.random() * 2 - 1) * jitter)
    line.queue.push(run)
    setTimeout(() => line.queue.shift()!(), line.at - now)
  }
  stick(ms: number): void { this.stuckUntil = Date.now() + ms }

  private take(data: Uint8Array): void {
    this.bytes += data.length
    const m = decodeServer(data, this.match?.base ?? null)
    if (m.type === 'lobby') this.lobby = m.lobby
    if (m.type === 'result') this.result = m.result
    if (m.type === 'gap') this.say({ type: 'resend' })
    if (m.type === 'snapshot') {
      this.match ??= new MatchClient(this.lobby!.you, (seq, input) => { this.sent++; this.say({ type: 'input', seq, input }) }, (events) => this.events.push(...events))
      this.match.receive(m.snapshot, performance.now() / 1000)
      this.state = this.match.base!.state
    }
  }
  say(m: ClientMessage): void { this.raw(encodeClient(m)) }
  raw(data: Uint8Array | string): void {
    const socket = this.socket
    this.later('outbox', () => { if (this.closed === null) try { socket.send(data) } catch { /* closed */ } })
  }

  play(): void {
    let last = performance.now()
    this.loop = setInterval(() => {
      const now = performance.now()
      this.match?.update((now - last) / 1000, () => {
        // The bot looks at what a person would see: its own character now, the others a little late.
        const frame = this.match!.frame(now / 1000)
        return frame && !frame.own.over ? this.bot.play(frame.own, this.lobby!.you) : IDLE
      })
      last = now
    }, 16)
  }
  /** The line goes dead without a goodbye. */
  drop(): void { this.stop(); this.socket.close(1001) }
  stop(): void { if (this.loop) clearInterval(this.loop); this.loop = null }
}

/** Opens a room with some players and starts the very short route. */
export async function startRun(count: number, net?: Net, route = 3): Promise<Player[]> {
  const room = newRoomCode()
  const players: Player[] = []
  for (let i = 0; i < count; i++) players.push(await Player.join(room, `player${i}`, net))
  await waitFor(() => expect(players[0]!.lobby?.members).toHaveLength(count))
  players[0]!.say({ type: 'setup', route, difficulty: 0 })
  players.slice(1).forEach((p) => p.say({ type: 'ready', ready: true }))
  await waitFor(() => expect(players[0]!.lobby!.members.filter((m) => m.ready)).toHaveLength(count - 1))
  players[0]!.say({ type: 'start' })
  await waitFor(() => players.forEach((p) => expect(p.state).not.toBeNull()))
  return players
}
