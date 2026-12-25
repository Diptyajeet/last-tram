import { runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { vi } from 'vitest'
import type { State } from '@last-tram/sim'
import type { Env } from '../src/env'
import type { Player } from './client'

export const stubOf = (room: string) => {
  const { ROOMS } = env as unknown as Env
  return ROOMS.get(ROOMS.idFromName(room))
}
type Inside = { run: { state: State } | null; saveRun(): void; deliver(): Promise<void>; parcels(): { tries: number }[] }
export const inside = <T>(room: string, look: (room: Inside) => T) => runInDurableObject(stubOf(room), (instance) => look(instance as unknown as Inside))

/** Stands in for the website and remembers what it was told. */
export const website = {
  reports: [] as { body: string; signature: string }[],
  works: true,
  open() {
    this.reports.length = 0
    this.works = true
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (!this.works) throw new Error('offline')
      this.reports.push({ body: String(init!.body), signature: new Headers(init!.headers).get('X-Signature')! })
      return new Response('{}')
    })
  },
}
const players: Player[] = []
/** Stops the players when the test is over. */
export const keep = (list: Player[]) => { players.push(...list); return list }
export const cleanUp = () => { players.splice(0).forEach((p) => p.stop()); vi.restoreAllMocks() }
