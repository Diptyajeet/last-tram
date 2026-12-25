import { DurableObject } from 'cloudflare:workers'
import type { ClientMessage, Lobby, RunReport, RunResult, Ticket } from '@last-tram/protocol'
import { CloseCode, decodeClient, encodeLobby, encodePong, encodeResult, encodeSay, LIMITS, PROTOCOL_VERSION, sign, SUBPROTOCOL } from '@last-tram/protocol'
import type { Difficulty, State } from '@last-tram/sim'
import { awardsFor, createRun, MAX_PLAYERS, Over, rewardFor, ROUTES, scoreOf, TEST_ROUTE, TICKS_PER_SECOND } from '@last-tram/sim'
import type { Env } from './env'
import { LiveRun } from './run'
import { Store } from './store'

/** A place in the crew. It stays while its player is away for a moment. */
interface Seat {
  id: string
  slot: number
  name: string
  level: number
  look: Ticket['look']
  tram: Ticket['tram']
  blocked: string[]
  ready: boolean
  /** When the connection was lost, or null while the player is here. */
  goneAt: number | null
}
interface Saved { code: string; phase: Lobby['phase']; route: number; difficulty: Difficulty; host: string; seats: Seat[]; removed: string[]; touched: number }
interface SavedRun { id: string; state: State; crew: string[] }
interface Parcel { body: string; runId: string; tries: number; nextAt: number }

const STEP_MS = 1000 / TICKS_PER_SECOND
const SAVE_EVERY_STEPS = 5 * TICKS_PER_SECOND
/** Waiting times before a result is sent again, in seconds. The last one repeats. */
const RETRY = [5, 15, 60, 300, 900, 3600]
const MAX_TRIES = 40
const AWAY_MS = LIMITS.reconnectSeconds * 1000

/**
 * One crew. The room owns the run: browsers only say which buttons are pressed.
 *
 * In the lobby nothing ticks, so the object can sleep while the sockets stay open.
 * That is why everything important is in SQLite or attached to a socket.
 */
export class Room extends DurableObject<Env> {
  private readonly store: Store
  private room: Saved | null
  private run: LiveRun | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private startedAt = 0
  private stepped = 0
  private readonly talk = new Map<WebSocket, { left: number; at: number; strikes: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.store = new Store(ctx.storage.sql)
    this.room = this.store.get<Saved>('room')
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    // The object was restarted in the middle of a run: carry on from the last copy.
    const saved = this.store.get<SavedRun>('run')
    if (saved && this.room) {
      this.run = new LiveRun(saved.id, saved.state)
      const here = new Set(this.sockets().map(([, id]) => id))
      for (const seat of this.room.seats) if (!here.has(seat.id)) seat.goneAt ??= Date.now()
      this.startClock()
    }
  }

  // --- Coming and going ------------------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    const ticket = JSON.parse(decodeURIComponent(request.headers.get('X-Ticket')!)) as Ticket
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket]
    this.ctx.acceptWebSocket(server)
    const refusal = this.enter(ticket, server)
    if (refusal) server.close(refusal, 'Not possible')
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': SUBPROTOCOL } })
  }

  /** Gives the player a place. Returns the reason when that is not possible. */
  private enter(ticket: Ticket, socket: WebSocket): number | null {
    const now = Date.now()
    if (!this.store.useTicket(ticket.once, ticket.until, now)) return CloseCode.Closed
    if (ticket.version !== PROTOCOL_VERSION) return CloseCode.Version
    if (!this.room) {
      if (!ticket.opens) return CloseCode.NotFound
      this.room = { code: ticket.room, phase: 'lobby', route: 0, difficulty: 0, host: ticket.id, seats: [], removed: [], touched: now }
    }
    const room = this.room
    if (room.removed.includes(ticket.id)) return CloseCode.Removed
    this.dropAbsent(now)
    let seat = room.seats.find((s) => s.id === ticket.id)
    if (seat) {
      for (const [old, id] of this.sockets()) if (id === ticket.id && old !== socket) old.close(CloseCode.Replaced, 'Opened somewhere else')
    } else {
      if (room.seats.some((s) => ticket.blocked.includes(s.id) || s.blocked.includes(ticket.id))) return CloseCode.Blocked
      if (room.phase === 'run') return CloseCode.Started
      if (room.seats.length >= MAX_PLAYERS) return CloseCode.Full
      const slot = [0, 1, 2, 3].find((n) => !room.seats.some((s) => s.slot === n))!
      seat = { id: ticket.id, slot, name: '', level: 1, look: ticket.look, tram: ticket.tram, blocked: [], ready: false, goneAt: null }
      room.seats.push(seat)
    }
    Object.assign(seat, { name: ticket.name, level: ticket.level, look: ticket.look, tram: ticket.tram, blocked: ticket.blocked, goneAt: null })
    socket.serializeAttachment({ id: ticket.id })
    this.chooseHost()
    this.changed()
    this.run?.welcome(seat.slot)
    return null
  }

  override webSocketClose(socket: WebSocket): void {
    // Answers the goodbye. Without it the browser would wait, and reconnect much later.
    try { socket.close(1000) } catch { /* It is closed already. */ }
    this.lost(socket)
  }
  override webSocketError(socket: WebSocket): void { this.lost(socket) }

  private lost(socket: WebSocket): void {
    this.talk.delete(socket)
    const id = idOf(socket)
    const seat = this.room?.seats.find((s) => s.id === id)
    // A second tab may have taken over already.
    if (!seat || this.sockets().some(([other, theirs]) => other !== socket && theirs === id)) return
    seat.goneAt = Date.now()
    seat.ready = false
    this.chooseHost()
    this.changed()
  }

  /** The host is the first player who is here. */
  private chooseHost(): void {
    const room = this.room!
    if (room.seats.some((s) => s.id === room.host && s.goneAt === null)) return
    room.host = room.seats.find((s) => s.goneAt === null)?.id ?? room.host
  }

  /** Gives up the places of people who were away for too long. */
  private dropAbsent(now: number): boolean {
    const room = this.room!
    const before = room.seats.length
    room.seats = room.seats.filter((s) => s.goneAt === null || now - s.goneAt < AWAY_MS)
    return room.seats.length !== before
  }

  // --- Messages ----------------------------------------------------------------------

  override webSocketMessage(socket: WebSocket, data: ArrayBuffer | string): void {
    const seat = this.room?.seats.find((s) => s.id === idOf(socket))
    if (!seat) return
    const size = typeof data === 'string' ? data.length : data.byteLength
    if (size > LIMITS.messageBytes) return socket.close(CloseCode.TooLarge, 'The message is too large')
    const talk = this.allow(socket)
    if (talk.left < 0) {
      if (++talk.strikes > 60) socket.close(CloseCode.TooFast, 'Too many messages')
      return
    }
    try {
      if (typeof data === 'string') throw new Error('Text is not used')
      this.handle(socket, seat, decodeClient(new Uint8Array(data)))
    } catch {
      talk.strikes += 20
      if (talk.strikes > 60) socket.close(CloseCode.BadMessage, 'The message could not be read')
    }
  }

  /** Short bursts are fine, a constant flood is not. */
  private allow(socket: WebSocket) {
    const now = Date.now()
    const talk = this.talk.get(socket) ?? { left: LIMITS.burst, at: now, strikes: 0 }
    talk.left = Math.min(LIMITS.burst, talk.left + ((now - talk.at) / 1000) * LIMITS.acceptedPerSecond)
    talk.at = now
    if (talk.left >= 0) talk.left--
    this.talk.set(socket, talk)
    return talk
  }

  private handle(socket: WebSocket, seat: Seat, m: ClientMessage): void {
    const room = this.room!
    const isHost = seat.id === room.host
    switch (m.type) {
      case 'input': return this.run?.take(seat.slot, m.seq, m.input)
      case 'resend': return this.run?.resend(seat.slot)
      case 'ping': return socket.send(encodePong(m.at))
      case 'say': return this.toAll(encodeSay(seat.slot, m.phrase))
      case 'leave':
        if (room.phase !== 'run') room.seats = room.seats.filter((s) => s !== seat)
        socket.serializeAttachment(null)
        socket.close(1000, 'Goodbye')
        seat.goneAt = room.phase === 'run' ? Date.now() - AWAY_MS : seat.goneAt
        this.chooseHost()
        return this.changed()
      case 'again':
        if (room.phase !== 'result') return
        room.phase = 'lobby'
        room.seats.forEach((s) => { s.ready = false })
        return this.changed()
    }
    if (room.phase !== 'lobby') return
    switch (m.type) {
      case 'ready':
        seat.ready = m.ready
        return this.changed()
      case 'setup':
        if (!isHost || !this.isOpen(m.route)) return
        room.route = m.route
        room.difficulty = m.difficulty
        return this.changed()
      case 'remove': {
        const other = room.seats.find((s) => s.slot === m.slot)
        if (!isHost || !other || other === seat) return
        room.removed.push(other.id)
        room.seats = room.seats.filter((s) => s !== other)
        for (const [theirs, id] of this.sockets()) if (id === other.id) theirs.close(CloseCode.Removed, 'Removed by the host')
        return this.changed()
      }
      case 'start':
        if (isHost && room.seats.every((s) => s === seat || (s.ready && s.goneAt === null))) this.begin()
    }
  }

  private isOpen(route: number): boolean {
    if (route === TEST_ROUTE) return Boolean(this.env.TEST_ROUTES)
    return ROUTES[route]!.level <= Math.max(...this.room!.seats.map((s) => s.level))
  }

  // --- The run -------------------------------------------------------------------------

  private begin(): void {
    const room = this.room!
    if (!this.isOpen(room.route)) room.route = 0
    // Places are filled without gaps, because the rules count players from the front.
    room.seats.sort((a, b) => a.slot - b.slot).forEach((s, i) => { s.slot = i })
    room.phase = 'run'
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
    // Somebody who starts alone gets a bot as a helper.
    const state = createRun({ seed, players: Math.max(2, room.seats.length), route: room.route, difficulty: room.difficulty })
    this.run = new LiveRun(crypto.randomUUID(), state)
    this.saveRun()
    this.changed()
    this.startClock()
  }

  private saveRun(): void {
    this.store.set('run', { id: this.run!.id, state: this.run!.state, crew: this.room!.seats.map((s) => s.id) } satisfies SavedRun)
  }

  private startClock(): void {
    if (this.timer !== null) return
    this.startedAt = Date.now()
    this.stepped = 0
    this.timer = setInterval(() => this.tick(), STEP_MS)
  }
  private stopClock(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private tick(): void {
    const run = this.run
    const room = this.room
    if (!run || !room) return this.stopClock()
    const now = Date.now()
    let due = Math.floor((now - this.startedAt) / STEP_MS) - this.stepped
    // After a long pause the lost time is skipped, or everything would race.
    if (due > 10) { this.stepped += due - 2; due = 2 }
    const here = room.seats.filter((s) => s.goneAt === null).map((s) => s.slot)
    for (; due > 0 && !run.state.over; due--) {
      this.stepped++
      run.step((slot) => here.includes(slot))
      run.share(here, (slot, data) => this.toSlot(slot, data))
      if (run.state.tick % SAVE_EVERY_STEPS === 0) {
        this.saveRun()
        if (this.dropAbsent(now)) this.changed()
        // Nobody is left to come back.
        if (room.seats.length === 0) return this.close()
      }
    }
    if (run.state.over) this.finish(run)
  }

  private finish(run: LiveRun): void {
    this.stopClock()
    const room = this.room!
    const s = run.state
    const score = scoreOf(s)
    const awards = awardsFor(s.stats, s.crew)
    this.run = null
    this.store.remove('run')
    room.phase = 'result'
    const report: RunReport = {
      runId: run.id, room: room.code, route: ROUTES[s.route]!.id, difficulty: s.difficulty, over: s.over, score: score.total, lanterns: score.lanterns,
      health: Math.round(s.health), seconds: Math.round(s.tick / TICKS_PER_SECOND),
      players: room.seats.map((seat) => ({ id: seat.id, name: seat.name, award: awards[seat.slot]!, stats: s.stats[seat.slot]!.map((v) => Math.round(v * 10) / 10) })),
    }
    this.store.set('parcels', [...this.parcels(), { body: JSON.stringify(report), runId: run.id, tries: 0, nextAt: Date.now() } satisfies Parcel])
    const result: RunResult = { runId: run.id, over: s.over, score, awards, ...rewardFor(score, s.difficulty, s.over === Over.Arrived) }
    this.toAll(encodeResult(result))
    this.changed()
    this.ctx.waitUntil(this.deliver())
  }

  // --- Telling the website ---------------------------------------------------------------

  private parcels = (): Parcel[] => this.store.get<Parcel[]>('parcels') ?? []

  /** Sends results until the website has confirmed them. The same run may arrive twice; the website pays once. */
  async deliver(): Promise<void> {
    for (const parcel of this.parcels()) {
      if (parcel.nextAt > Date.now()) continue
      let isDone = false
      try {
        const answer = await fetch(new URL('/api/runs', this.env.WEB_URL), {
          method: 'POST', body: parcel.body, redirect: 'manual', signal: AbortSignal.timeout(10_000),
          headers: { 'Content-Type': 'application/json', 'X-Signature': await sign('result', parcel.body, this.env.ROOM_SECRET) },
        })
        await answer.body?.cancel()
        // A refusal will not change, so only trouble on the way is tried again.
        isDone = answer.ok || answer.status === 400
      } catch { /* It could not be reached. */ }
      const rest = this.parcels().flatMap((p): Parcel[] => {
        if (p.runId !== parcel.runId) return [p]
        if (isDone || p.tries >= MAX_TRIES) return []
        return [{ ...p, tries: p.tries + 1, nextAt: Date.now() + RETRY[Math.min(p.tries, RETRY.length - 1)]! * 1000 }]
      })
      this.store.set('parcels', rest)
    }
    await this.plan()
  }

  // --- Housekeeping ------------------------------------------------------------------------

  /** Saves the room, tells everybody, and sets the next alarm. */
  private changed(): void {
    const room = this.room
    if (!room) return
    room.touched = Date.now()
    this.store.set('room', room)
    const members = room.seats.map((s) => ({ slot: s.slot, name: s.name, level: s.level, look: s.look, ready: s.ready, here: s.goneAt === null, host: s.id === room.host })).sort((a, b) => a.slot - b.slot)
    const tram = (room.seats.find((s) => s.id === room.host) ?? room.seats[0])?.tram ?? { paint: '', bell: '', horn: '' }
    const level = Math.max(1, ...room.seats.map((s) => s.level))
    for (const [socket, id] of this.sockets()) {
      const you = room.seats.find((s) => s.id === id)
      if (you) send(socket, encodeLobby({ phase: room.phase, code: room.code, you: you.slot, route: room.route, difficulty: room.difficulty, level, members, tram }))
    }
    this.ctx.waitUntil(this.plan())
  }

  private async plan(): Promise<void> {
    const times = this.parcels().map((p) => p.nextAt)
    if (this.room && this.room.phase !== 'run') {
      times.push(this.room.touched + LIMITS.lobbyIdleMinutes * 60_000)
      for (const seat of this.room.seats) if (seat.goneAt !== null) times.push(seat.goneAt + AWAY_MS)
      if (this.room.seats.length === 0) times.push(this.room.touched + AWAY_MS)
    }
    // During a run the step timer looks after everything.
    if (times.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 100, Math.min(...times)))
  }

  override async alarm(): Promise<void> {
    const now = Date.now()
    if (this.room && this.room.phase !== 'run') {
      const isIdle = now - this.room.touched >= LIMITS.lobbyIdleMinutes * 60_000
      if (this.dropAbsent(now)) { this.chooseHost(); this.changed() }
      if (isIdle || (this.room.seats.length === 0 && now - this.room.touched >= AWAY_MS)) this.close()
    }
    await this.deliver()
    if (!this.room && this.parcels().length === 0) await this.ctx.storage.deleteAll()
  }

  /** Ends the room. Results that are still on their way are kept until they arrive. */
  private close(): void {
    this.stopClock()
    this.run = null
    this.room = null
    this.store.remove('run')
    this.store.remove('room')
    for (const [socket] of this.sockets()) socket.close(CloseCode.Closed, 'The room was closed')
    this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + 1000))
  }

  private sockets(): [WebSocket, string][] {
    return this.ctx.getWebSockets().flatMap((socket): [WebSocket, string][] => {
      const id = idOf(socket)
      return id && socket.readyState === WebSocket.OPEN ? [[socket, id]] : []
    })
  }
  private toAll(data: Uint8Array): void { for (const [socket] of this.sockets()) send(socket, data) }
  private toSlot(slot: number, data: Uint8Array): void {
    const id = this.room?.seats.find((s) => s.slot === slot)?.id
    for (const [socket, theirs] of this.sockets()) if (theirs === id) send(socket, data)
  }
}

const idOf = (socket: WebSocket) => (socket.deserializeAttachment() as { id: string } | null)?.id

function send(socket: WebSocket, data: Uint8Array): void {
  try { socket.send(data) } catch { /* It closed in this moment, and webSocketClose follows. */ }
}
