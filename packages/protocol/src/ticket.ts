import type { Look, TramLook } from './messages'

/**
 * A ticket is the only way into a room. The website signs it, it lasts a minute
 * and works once. Everything the room says about a player comes from here.
 */
export interface Ticket {
  id: string
  /** Changes with each ticket, so the room can refuse a second use. */
  once: string
  room: string
  /** True when this ticket may open a new room. */
  opens: boolean
  name: string
  level: number
  look: Look
  tram: TramLook
  /** Players who may not meet this one. */
  blocked: string[]
  version: number
  until: number
}
export const TICKET_SECONDS = 60

const encoder = new TextEncoder()
const keyFor = (secret: string) => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** Signs a text for one purpose, so a signature can never be used for another one. */
export async function sign(purpose: 'ticket' | 'result', text: string, secret: string): Promise<string> {
  return toText(new Uint8Array(await crypto.subtle.sign('HMAC', await keyFor(secret), encoder.encode(`${purpose}:${text}`))))
}

export async function isSigned(purpose: 'ticket' | 'result', text: string, signature: string, secret: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify('HMAC', await keyFor(secret), toBytes(signature), encoder.encode(`${purpose}:${text}`))
  } catch {
    return false
  }
}

export async function signTicket(ticket: Ticket, secret: string): Promise<string> {
  const body = toText(encoder.encode(JSON.stringify(ticket)))
  return `${body}.${await sign('ticket', body, secret)}`
}

export async function openTicket(text: string, secret: string, now: number): Promise<Ticket | null> {
  const [body, signature, more] = text.split('.')
  if (!body || !signature || more !== undefined || text.length > 6000) return null
  if (!(await isSigned('ticket', body, signature, secret))) return null
  const ticket = JSON.parse(new TextDecoder().decode(toBytes(body))) as Ticket
  return ticket.until > now ? ticket : null
}

const LETTERS = '23456789abcdefghjkmnpqrstvwxyz'
/** Eight letters and digits that are easy to read aloud. There are 656 billion of them. */
export function newRoomCode(): string {
  let code = ''
  while (code.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 240 && code.length < 8) code += LETTERS[b % 30]
  return code
}
export const isRoomCode = (code: string): boolean => new RegExp(`^[${LETTERS}]{8}$`).test(code)

/** What the room reports when a run is over. */
export interface RunReport {
  runId: string
  room: string
  route: string
  difficulty: number
  over: number
  score: number
  lanterns: number
  health: number
  seconds: number
  players: { id: string; name: string; award: string; stats: number[] }[]
}
