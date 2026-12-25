import type { ClientMessage, Lobby, RunResult } from '@last-tram/protocol'
import { CloseCode, decodeServer, encodeClient, LIMITS, MatchClient, PROTOCOL_VERSION, SUBPROTOCOL } from '@last-tram/protocol'
import type { GameEvent, Input } from '@last-tram/sim'
import { ask, ApiError } from '@/lib/api'
import type { Session } from './session'

export interface RoomView {
  status: 'connecting' | 'open' | 'reconnecting' | 'closed'
  /** Why it is closed: a close code, or the name of an error. */
  reason: string | number | null
  lobby: Lobby | null
  result: RunResult | null
  /** Changes with each run, so the game screen starts afresh. */
  run: number
}

/** After these there is no point in trying again. */
const FINAL: number[] = [CloseCode.Full, CloseCode.Removed, CloseCode.Replaced, CloseCode.Version, CloseCode.NotFound, CloseCode.Started, CloseCode.Blocked, CloseCode.BadMessage, CloseCode.TooFast, CloseCode.TooLarge]

const SILENCE_MS = 4000

/** The connection to a room. React listens to view, and the game screen uses it as a session. */
export class RoomConnection implements Session {
  readonly canPause = false
  onEvents: ((events: GameEvent[]) => void) | null = null
  private onSay: ((slot: number, phrase: number) => void) | null = null
  private view: RoomView = { status: 'connecting', reason: null, lobby: null, result: null, run: 0 }
  private readonly listeners = new Set<() => void>()
  private socket: WebSocket | null = null
  private match: MatchClient | null = null
  private lostAt: number | null = null
  private isDone = false
  private heardAt = 0
  private keepAlive: ReturnType<typeof setInterval> | undefined
  private retry: ReturnType<typeof setTimeout> | undefined

  constructor(readonly code: string, private first: { ticket: string; url: string } | null) { void this.connect() }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getView = () => this.view
  hear(onSay: (slot: number, phrase: number) => void) { this.onSay = onSay }
  private set(change: Partial<RoomView>) { this.view = { ...this.view, ...change }; this.listeners.forEach((l) => l()) }

  private async connect() {
    try {
      // Only the first ticket can open a new room, so it is kept until the room has answered.
      const pass = this.first ?? (await ask('ticket', { room: this.code, version: PROTOCOL_VERSION }))
      if (this.isDone) return
      const socket = new WebSocket(`${pass.url.replace(/^http/, 'ws')}/room/${this.code}`, [SUBPROTOCOL, pass.ticket])
      socket.binaryType = 'arraybuffer'
      this.socket = socket
      this.heardAt = Date.now()
      socket.onmessage = ({ data }) => { this.heardAt = Date.now(); if (typeof data !== 'string') this.take(new Uint8Array(data as ArrayBuffer)) }
      socket.onclose = ({ code }) => { if (this.socket === socket) this.lost(code) }
      clearInterval(this.keepAlive)
      let seconds = 0
      this.keepAlive = setInterval(() => {
        // The room answers this without waking up.
        if (++seconds % 25 === 0 && socket.readyState === WebSocket.OPEN) socket.send('ping')
        // A run is never silent for long. In a tunnel the browser itself notices much later than this.
        if (this.view.lobby?.phase === 'run' && Date.now() - this.heardAt > SILENCE_MS) { this.socket = null; socket.close(); this.lost(1006) }
      }, 1000)
    } catch (error) {
      if (error instanceof ApiError && error.code !== 'offline' && error.code !== 'broken') return this.close(error.code)
      this.lost(1006)
    }
  }

  private lost(code: number) {
    if (this.isDone) return
    clearInterval(this.keepAlive)
    this.match?.restart()
    if (code === CloseCode.Closed && this.first) this.first = null
    else if (FINAL.includes(code) || (code === CloseCode.Closed && !this.view.lobby)) return this.close(code)
    this.lostAt ??= Date.now()
    if (Date.now() - this.lostAt > LIMITS.reconnectSeconds * 1000) return this.close('lost')
    this.set({ status: this.view.lobby ? 'reconnecting' : 'connecting' })
    const waited = Date.now() - this.lostAt
    // Without a single success the rooms are probably over their daily limit.
    if (!this.view.lobby && waited > 12_000) return this.close('limit')
    this.retry = setTimeout(() => void this.connect(), Math.min(5000, 400 + waited / 2))
  }
  private close(reason: string | number) { this.isDone = true; clearInterval(this.keepAlive); this.set({ status: 'closed', reason }) }

  private take(data: Uint8Array) {
    const m = decodeServer(data, this.match?.base ?? null)
    if (m.type === 'lobby') {
      this.lostAt = null
      this.first = null
      const wasRun = this.view.lobby?.phase === 'run'
      if (m.lobby.phase === 'run' && !wasRun) this.match = null
      this.set({ status: 'open', lobby: m.lobby, ...(m.lobby.phase === 'run' && !wasRun ? { run: this.view.run + 1, result: null } : {}) })
    }
    if (m.type === 'gap') this.send({ type: 'resend' })
    if (m.type === 'say') this.onSay?.(m.slot, m.phrase)
    if (m.type === 'result') this.set({ result: m.result })
    if (m.type === 'snapshot') {
      this.match ??= new MatchClient(this.me, (seq, input) => this.send({ type: 'input', seq, input }), (events) => this.onEvents?.(events))
      this.match.receive(m.snapshot, performance.now() / 1000)
    }
  }

  send(m: ClientMessage) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(encodeClient(m)) }
  leave() {
    this.isDone = true
    clearInterval(this.keepAlive)
    clearTimeout(this.retry)
    this.send({ type: 'leave' })
    this.socket?.close(1000)
  }
  /** For tests: the line breaks, as it does in a tunnel. */
  breakLine() { this.socket?.close(4999) }

  get me() { return this.view.lobby?.you ?? 0 }
  update(seconds: number, wanted: () => Input) { this.match?.update(seconds, wanted) }
  frame(now: number) { return this.match?.frame(now) ?? null }
  say(phrase: number) { this.send({ type: 'say', phrase }) }
}
