import * as THREE from 'three'
import { Kit, type Paints } from './kit'

/** Each player has a colour and also a shape, so nobody depends on seeing colours. */
export const PLAYER_MARKS = [
  { color: '#ff9a4d', shape: 'circle' }, { color: '#5cc8ff', shape: 'triangle' }, { color: '#c3e35b', shape: 'square' }, { color: '#f59be0', shape: 'diamond' },
] as const

const SKIN = ['#8d5a3b', '#a8714a', '#c08a5c', '#6f452e', '#d1a074', '#7b4c33']
const HAIR = '#1d1518'

export const COATS: Record<string, [string, string]> = {
  'coat-khaki': ['#b08d57', '#7d6238'], 'coat-navy': ['#2f4670', '#e6c36a'], 'coat-raincoat': ['#e8b423', '#b07f10'], 'coat-panjabi': ['#f1e6cf', '#b5402f'], 'coat-emerald': ['#1f6b52', '#e6c36a'],
}

function hat(k: Kit, id: string) {
  const y = 1.42
  switch (id) {
    case 'hat-gamchha': k.add('dome', 0, y - 0.02, 0, 0.27, 0.2, 0.27, '#c23b34').box(0, y + 0.02, 0, 0.56, 0.07, 0.56, '#f3ead8', { ry: 0.4 }).box(-0.24, y - 0.12, -0.1, 0.1, 0.32, 0.12, '#c23b34', { rz: -0.3 }); break
    case 'hat-topor': k.add('cone', 0, y + 0.28, 0, 0.2, 0.62, 0.2, '#f7f1e1').tube(0, y + 0.02, 0, 0.26, 0.09, '#f7f1e1').ball(0, y + 0.6, 0, 0.06, '#d8b45c').box(0.18, y + 0.06, 0.17, 0.07, 0.12, 0.05, '#d8b45c'); break
    case 'hat-tokri': k.add('dome', 0, y - 0.03, 0, 0.42, 0.24, 0.42, '#c99a4b').tube(0, y - 0.01, 0, 0.45, 0.05, '#8f6627'); break
    case 'hat-pot': k.tube(0, y + 0.1, 0, 0.29, 0.28, '#9fa7ad').tube(0, y + 0.24, 0, 0.31, 0.03, '#6d757c').box(0.38, y + 0.18, 0, 0.26, 0.05, 0.07, '#6d757c'); break
    default: k.tube(0, y + 0.04, 0, 0.27, 0.13, '#3a3f52').box(0.2, y - 0.01, 0, 0.24, 0.035, 0.34, '#22252f').box(0.262, y + 0.05, 0, 0.03, 0.07, 0.09, '#c9a25a')
  }
}

export interface Pose { walk: number; carrying: boolean; working: boolean; stunned: number; seated?: boolean }

/** A chunky little person. It looks towards +x and turns around for the other side. */
export class Person {
  readonly root = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly arms: THREE.Group[] = []
  private readonly legs: THREE.Group[] = []
  private facing = 1
  private time = Math.random() * 9

  constructor(paints: Paints, look: { body: number; coat: [string, string]; hat: string | null; saree?: boolean; hair?: 'bun' | 'short' | 'grey' }) {
    const [coat, trim] = look.coat
    const skin = SKIN[look.body % SKIN.length]!
    const k = new Kit(undefined, 0.05)
    k.add('ball', 0, 0.72, 0, 0.31, 0.4, 0.27, coat, { shade: 0.1 }).tube(0, 0.47, 0, 0.3, 0.2, coat).box(0.27, 0.74, 0, 0.05, 0.44, 0.09, trim)
    if (look.saree) k.add('cone', 0, 0.38, 0, 0.42, 0.7, 0.38, coat).box(0.05, 0.86, 0.12, 0.5, 0.13, 0.34, trim, { rz: -0.7 })
    k.ball(0, 1.22, 0, 0.29, skin, { shade: 0.05 }).ball(0.29, 1.19, 0, 0.05, skin)
    for (const z of [-0.11, 0.11]) k.ball(0.255, 1.27, z, 0.038, '#17101a')
    k.box(0.27, 1.1, 0, 0.03, 0.025, 0.12, '#5c2a26')
    const hair = look.hair === 'grey' ? '#a9a3a8' : HAIR
    k.add('dome', -0.03, 1.25, 0, 0.31, 0.27, 0.31, hair)
    if (look.hair === 'bun') k.ball(-0.3, 1.33, 0, 0.13, hair)
    if (look.hat) hat(k, look.hat)
    this.body.add(paints.outlined(k))
    for (const z of [-0.3, 0.3]) {
      const arm = paints.outlined(new Kit(undefined, 0.05).add('ball', 0, -0.17, 0, 0.09, 0.22, 0.09, coat).ball(0, -0.38, 0, 0.085, skin))
      arm.position.set(0, 0.92, z)
      this.arms.push(arm)
      this.body.add(arm)
    }
    if (!look.saree) for (const z of [-0.13, 0.13]) {
      const leg = paints.outlined(new Kit(undefined, 0.05).tube(0, -0.17, 0, 0.1, 0.34, '#2c2a38').box(0.05, -0.36, 0, 0.27, 0.11, 0.17, '#17131c'))
      leg.position.set(0, 0.42, z)
      this.legs.push(leg)
      this.body.add(leg)
    }
    this.root.add(this.body)
  }

  update(dt: number, face: number, pose: Pose) {
    this.time += dt
    this.facing += (face - this.facing) * Math.min(1, dt * 14)
    this.body.rotation.y = pose.seated ? 0 : (1 - this.facing) * Math.PI * 0.5 - 0.35 * this.facing
    const pace = Math.min(1, pose.walk / 2)
    const swing = Math.sin(this.time * 13) * pace
    this.legs.forEach((leg, i) => { leg.rotation.z = pose.seated ? 1.35 : swing * (i ? 0.8 : -0.8) })
    this.arms.forEach((arm, i) => {
      const goal = pose.carrying ? 1.5 : pose.working ? 1.2 + Math.sin(this.time * 16 + i) * 0.35 : swing * (i ? -0.7 : 0.7)
      arm.rotation.z += (goal - arm.rotation.z) * Math.min(1, dt * 18)
    })
    const bob = pose.working ? Math.abs(Math.sin(this.time * 8)) * 0.05 : Math.abs(Math.sin(this.time * 13)) * 0.07 * pace + Math.sin(this.time * 2) * 0.008
    this.body.position.y = pose.seated ? 0.08 : bob
    const lie = pose.stunned > 0 ? Math.min(1, pose.stunned * 5) : 0
    this.body.rotation.z += (lie * 1.35 - this.body.rotation.z) * Math.min(1, dt * 16)
    if (lie) this.body.position.y = 0.15
  }
}

const PASSENGER_COATS: [string, string][] = [['#8c3b52', '#e7b85e'], ['#3e6d74', '#efe0b8'], ['#a86b2c', '#5b2a1d'], ['#5f5a86', '#e9c1c8'], ['#d6cdb6', '#6c5c43'], ['#4a6b42', '#e6d27d'], ['#b5533c', '#f2dfb3'], ['#35506e', '#c9d6df']]

/** Eight kinds of passengers. The number comes from the rules, so everybody sees the same person. */
export function makePassenger(paints: Paints, look: number): Person {
  const isSaree = (look & 1) === 1
  return new Person(paints, { body: look >> 2, coat: PASSENGER_COATS[(look >> 3) % 8]!, hat: null, saree: isSaree, hair: isSaree ? 'bun' : (look & 2) ? 'grey' : 'short' })
}

/** The floating mark over a player's head. */
export function makeMark(slot: number): THREE.Mesh {
  const { color, shape } = PLAYER_MARKS[slot]!
  const outline = { circle: 24, triangle: 3, square: 4, diamond: 4 }[shape]
  const g = new THREE.CircleGeometry(0.13, outline, shape === 'triangle' ? -Math.PI / 2 : shape === 'square' ? Math.PI / 4 : 0)
  if (shape === 'square') g.scale(1.1, 1.1, 1)
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false }))
  const edge = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#141019', fog: false }))
  edge.scale.setScalar(1.45)
  edge.position.z = -0.01
  mesh.add(edge)
  mesh.position.y = 2.15
  return mesh
}
