import type { Room } from './room'

export interface Env {
  ROOMS: DurableObjectNamespace<Room>
  /** Shared with the website. It signs tickets with it, and we sign results. */
  ROOM_SECRET: string
  WEB_URL: string
  /** Opens the very short route for automated tests. Never set on the live server. */
  TEST_ROUTES?: string
}
