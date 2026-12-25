/**
 * Where everything stands. x runs along the tram and it drives towards +x.
 * z is the depth: -1.3 is the far wall, 1.3 is the side the camera looks through.
 */
export const HALF_LENGTH = 10
export const WALL_FAR = -1.1
export const WALL_NEAR = 1.25
/** How far a player may walk away from a standing tram. */
export const OUT_REAR = -12.6
export const OUT_FRONT = 17

export interface Spot { x: number; z: number }

export const SPOTS = {
  pole: { x: -9.2, z: 0 },
  sand: { x: -7.6, z: -1.1 },
  umbrellas: { x: -6.4, z: -1.1 },
  fuses: { x: -5.4, z: -1.1 },
  windowRear: { x: -4.4, z: -1.1 },
  doors: { x: 0, z: -1.1 },
  windowFront: { x: 4.6, z: -1.1 },
  fuseBox: { x: 5.7, z: -1.1 },
  bananas: { x: 6.7, z: -1.1 },
  bell: { x: 7.8, z: -1.1 },
  brake: { x: 8.5, z: 1 },
  controller: { x: 9.3, z: 0 },
  bucket: { x: -0.9, z: 0.6 },
  push: { x: -11, z: 0 },
} satisfies Record<string, Spot>

/** Twelve seats on two benches along each wall. A passenger's number is the number of the seat. */
export const SEATS: Spot[] = [-3.4, -2.4, -1.4, 1.4, 2.4, 3.4].flatMap((x) => [{ x, z: -1.1 }, { x, z: 1.2 }])
export const GHOST_SEAT: Spot = { x: -8.3, z: 1.1 }
