import { isRoomCode, openTicket, SUBPROTOCOL } from '@last-tram/protocol'
import type { Env } from './env'

export { Room } from './room'

/**
 * The door of the rooms. It checks the ticket and the page before a room is
 * woken up, so strangers cannot use up the daily limits.
 */
export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/health') return new Response('ok')
    const code = /^\/room\/([^/]+)$/.exec(pathname)?.[1] ?? ''
    if (!isRoomCode(code)) return new Response('Not found', { status: 404 })
    if (!env.ROOM_SECRET) return new Response('ROOM_SECRET is not set', { status: 503 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('A WebSocket is needed', { status: 426 })
    if (request.headers.get('Origin') !== new URL(env.WEB_URL).origin) return new Response('Wrong origin', { status: 403 })
    const [protocol, text] = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((part) => part.trim())
    const ticket = protocol === SUBPROTOCOL && text ? await openTicket(text, env.ROOM_SECRET, Date.now()) : null
    if (!ticket || ticket.room !== code) return new Response('Not allowed', { status: 401 })
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/', {
      headers: { Upgrade: 'websocket', 'X-Ticket': encodeURIComponent(JSON.stringify(ticket)) },
    })
  },
} satisfies ExportedHandler<Env>
