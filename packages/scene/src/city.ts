import * as THREE from 'three'
import { ROUTES, type State } from '@last-tram/sim'
import { Kit, seeded, type Paints } from './kit'
import { COLUMNS, ROWS, signTexture } from './signs'
import { STREET } from './tram'

/** The street is built from pieces of this length, and only a few of them exist. */
const PIECE = 26
const VARIANTS = 4
const SHOWN = 5
const FRONT = -11.5

interface Piece { solid: THREE.BufferGeometry; lit: THREE.BufferGeometry; signs: THREE.BufferGeometry; lamps: [number, number, number, string][] }

const PLASTER = ['#8f6b4a', '#7d5a52', '#5f7467', '#8a7a55', '#6a5b78', '#93604a', '#56697c']
const SHUTTER = ['#2f5f51', '#365a7a', '#6d3b2c', '#4a6b42']
const SPINES = ['#b5482f', '#d9a441', '#3f8a8f', '#8c2f3a', '#e8d9a8', '#5c7f45', '#35608c', '#c77b4a', '#f0e6cf']
const TARPS = ['#2b6fa3', '#a3402b', '#3b7a52', '#b8892f']

class SignQuads {
  readonly position: number[] = []
  readonly uv: number[] = []
  add(index: number, x: number, y: number, z: number, w: number) {
    const h = w * (128 / 340)
    const u = (index % COLUMNS) / COLUMNS, v = 1 - (Math.floor(index / COLUMNS) + 1) / ROWS
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const
    for (const [a, b] of corners) { this.position.push(x + (a * w) / 2, y + (b * h) / 2, z); this.uv.push(u + ((a + 1) / 2) / COLUMNS, v + ((b + 1) / 2) / ROWS) }
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeBoundingSphere()
    return g
  }
}

function buildPiece(mood: number, variant: number): Piece {
  const r = seeded(mood * 100 + variant * 17 + 5)
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!
  const k = new Kit(r, 0.16)
  const lit = new Kit(r, 0.25)
  const signs = new SignQuads()
  const lamps: Piece['lamps'] = []
  const y0 = STREET + 0.18
  // Footpath and kerb.
  k.box(0, y0 - 0.09, FRONT + 1.4, PIECE, 0.18, 3, '#4b4a55').box(0, y0 - 0.06, FRONT + 2.95, PIECE, 0.24, 0.14, '#75727a')

  let x = -PIECE / 2
  while (x < PIECE / 2 - 2) {
    const w = Math.min(PIECE / 2 - x, 5 + r() * 4)
    const middle = x + w / 2
    if (mood === 0) oldHouse(middle, w)
    else if (mood === 1) college(middle, w)
    else neonBlock(middle, w)
    x += w
  }
  if (mood === 1) for (let sx = -PIECE / 2 + 1.7; sx < PIECE / 2 - 1; sx += 3.1) if (r() > 0.12) stall(sx)
  if (mood !== 1) for (let i = 0; i < 2; i++) { const tx = -9 + i * 13 + r() * 5; if (r() > 0.45) cart(tx) }
  // Lamp posts stand between the tram and the houses.
  for (const lx of [-PIECE / 4, PIECE / 4]) {
    k.tube(lx, y0 + 2.4, FRONT + 2.7, 0.08, 4.8, '#2f3138').tube(lx, y0 + 0.25, FRONT + 2.7, 0.15, 0.5, '#2f3138').box(lx, y0 + 4.75, FRONT + 3.05, 0.08, 0.08, 0.8, '#2f3138')
    lit.ball(lx, y0 + 4.6, FRONT + 3.4, 0.2, '#ffdf9a')
    lamps.push([lx, y0 + 4.6, FRONT + 3.45, '#ffb657'])
  }
  return { solid: k.geometry(), lit: lit.geometry(), signs: signs.geometry(), lamps }

  function windowAt(wx: number, wy: number, w: number, h: number, isLit: boolean) {
    if (isLit) lit.box(wx, wy, FRONT + 0.03, w, h, 0.06, pick(['#ffc766', '#f7b14d', '#ffd98c', '#e89a45']), { shade: 0.35 })
    else k.box(wx, wy, FRONT + 0.03, w, h, 0.06, '#1b2236')
  }

  /** North Kolkata: shutters, balconies with iron rails, rounded tops, old plaster. */
  function oldHouse(mx: number, w: number) {
    const floors = 2 + Math.floor(r() * 2.4)
    const paint = pick(PLASTER), green = pick(SHUTTER)
    const h = floors * 3.1 + 0.9
    k.box(mx, y0 + h / 2, FRONT - 2, w - 0.12, h, 4, paint, { shade: 0.45 }).box(mx, y0 + h, FRONT + 0.1, w, 0.3, 0.5, '#a8977a')
    if (r() > 0.4) k.tube(mx, y0 + h + 0.1, FRONT, 0.95, 0.24, paint, { rx: Math.PI / 2 })
    const bays = Math.max(2, Math.round(w / 2.1))
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const wx = mx + (b - (bays - 1) / 2) * (w / bays), wy = y0 + 1.65 + f * 3.1
      const isLit = r() > 0.5
      windowAt(wx, wy, 0.85, 1.6, isLit)
      k.box(wx, wy + 0.95, FRONT + 0.1, 1.2, 0.14, 0.2, '#a8977a')
      for (const s of [-1, 1]) k.box(wx + s * 0.66, wy, FRONT + 0.16, 0.42, 1.6, 0.06, green, { ry: s * -0.4 })
      if (f > 0 && b === 0) {
        k.box(mx, y0 + f * 3.1 + 0.3, FRONT + 0.55, w - 0.6, 0.14, 1.1, '#8d7d64').box(mx, y0 + f * 3.1 + 1.15, FRONT + 1.05, w - 0.6, 0.06, 0.06, '#22242c')
        for (let q = 0; q <= w * 2.4; q++) k.box(mx - w / 2 + 0.35 + q * ((w - 0.7) / (w * 2.4)), y0 + f * 3.1 + 0.75, FRONT + 1.05, 0.035, 0.8, 0.035, '#22242c')
        if (r() > 0.5) for (let c = 0; c < 3; c++) k.box(mx - 0.8 + c * 0.7, y0 + f * 3.1 + 0.95, FRONT + 1.12, 0.5, 0.75, 0.03, pick(SPINES))
      }
    }
    if (r() > 0.45) { signs.add(Math.floor(r() * 5), mx, y0 + 3.1, FRONT + 0.62, Math.min(w - 0.8, 3.6)); k.box(mx, y0 + 3.1, FRONT + 0.5, Math.min(w - 0.6, 3.8), 1.5, 0.14, '#3a2a22') }
  }

  /** College Street: long pillared fronts, with book stalls before them. */
  function college(mx: number, w: number) {
    const paint = pick(['#8a5a44', '#94714f', '#7a4a40'])
    k.box(mx, y0 + 4.4, FRONT - 2, w, 8.8, 4, paint, { shade: 0.4 }).box(mx, y0 + 7.9, FRONT + 0.25, w, 0.5, 0.7, '#b5a585').box(mx, y0 + 3.6, FRONT + 0.2, w, 0.3, 0.5, '#b5a585')
    const bays = Math.max(2, Math.round(w / 1.9))
    for (let b = 0; b < bays; b++) {
      const wx = mx + (b - (bays - 1) / 2) * (w / bays)
      k.tube(wx + w / bays / 2, y0 + 5.7, FRONT + 0.25, 0.17, 4, '#b5a585')
      windowAt(wx, y0 + 5.6, 0.9, 2.2, r() > 0.45)
      k.tube(wx, y0 + 6.7, FRONT + 0.06, 0.45, 0.1, '#b5a585', { rx: Math.PI / 2 })
    }
  }
  function stall(sx: number) {
    const z = FRONT + 1.6, tarp = pick(TARPS)
    k.box(sx, y0 + 1.2, z - 0.7, 2.8, 2.4, 0.08, '#2f4a42').box(sx - 1.4, y0 + 1.2, z - 0.2, 0.07, 2.4, 1, '#2f4a42').box(sx + 1.4, y0 + 1.2, z - 0.2, 0.07, 2.4, 1, '#2f4a42')
    for (let i = 0; i < 6; i++) k.box(sx - 1.32 + i * 0.53, y0 + 2.6, z + 0.25, 0.53, 0.06, 2, i % 2 ? tarp : '#e7dcc0', { rx: 0.22 })
    k.box(sx, y0 + 0.4, z + 0.35, 2.7, 0.8, 0.9, '#5d4129')
    for (let row = 0; row < 3; row++) for (let bx = -1.25; bx < 1.25;) { const t = 0.07 + r() * 0.1; k.box(sx + bx, y0 + 1.15 + row * 0.44, z - 0.5, t, 0.3 + r() * 0.1, 0.24, pick(SPINES)); bx += t + 0.012 }
    for (let p = 0; p < 5; p++) { let h = y0 + 0.82; const px = sx - 1.1 + p * 0.55; for (let n = 2 + Math.floor(r() * 6); n > 0; n--) { const t = 0.05 + r() * 0.06; k.box(px + (r() - 0.5) * 0.06, h + t / 2, z + 0.35, 0.4, t, 0.3, pick(SPINES), { ry: (r() - 0.5) * 0.3 }); h += t } }
    lit.ball(sx, y0 + 2.15, z + 0.3, 0.1, '#fff0b8')
    lamps.push([sx, y0 + 2.1, z + 0.4, '#ffb657'])
    if (r() > 0.4) signs.add(4 + Math.floor(r() * 3), sx, y0 + 3.15, z + 0.2, 2.5)
  }

  /** The wide streets of the south: shop windows and neon. */
  function neonBlock(mx: number, w: number) {
    const h = 7 + r() * 7
    const paint = pick(['#3d4660', '#4b4258', '#38505a', '#53475a'])
    k.box(mx, y0 + h / 2, FRONT - 2, w - 0.1, h, 4, paint, { shade: 0.4 })
    lit.box(mx, y0 + 1.35, FRONT + 0.04, w - 1, 2.1, 0.06, pick(['#ffd9a0', '#bfe9ff', '#ffc4d8', '#fff0c8']), { shade: 0.4 })
    for (let c = 0; c < 3; c++) k.box(mx + (c - 1) * (w / 4), y0 + 1, FRONT + 0.14, 0.4, 1.3, 0.1, pick(SPINES))
    for (let wy = y0 + 5.2; wy < y0 + h - 0.8; wy += 1.7) for (let wx = mx - w / 2 + 0.9; wx < mx + w / 2 - 0.5; wx += 1.25) windowAt(wx, wy, 0.8, 1, r() > 0.52)
    signs.add((r() > 0.3 ? 8 : 0) + Math.floor(r() * 4), mx, y0 + 3.55, FRONT + 0.3, Math.min(w - 0.6, 4.6))
    k.box(mx, y0 + 3.55, FRONT + 0.15, Math.min(w - 0.4, 4.8), 1.8, 0.2, '#15121c')
    const tube = pick(['#ff5fa2', '#4fe0ff', '#ffb347', '#8dff9a'])
    lit.box(mx - w / 2 + 0.25, y0 + h * 0.55, FRONT + 0.14, 0.09, h * 0.55, 0.09, tube).box(mx, y0 + h - 0.2, FRONT + 0.14, w - 0.5, 0.09, 0.09, tube)
    lamps.push([mx, y0 + 2.2, FRONT + 0.8, tube])
  }

  function cart(cx: number) {
    const z = FRONT + 2.1
    k.box(cx, y0 + 0.75, z, 1.7, 0.5, 0.8, pick(TARPS)).box(cx, y0 + 1.95, z, 2, 0.07, 1.1, pick(TARPS), { rx: 0.12 }).tube(cx - 0.8, y0 + 1.4, z, 0.03, 1.1, '#5d4129').tube(cx + 0.8, y0 + 1.4, z, 0.03, 1.1, '#5d4129')
    for (const s of [-0.55, 0.55]) k.tube(cx + s, y0 + 0.3, z + 0.42, 0.3, 0.06, '#2b2a33', { rx: Math.PI / 2 })
    for (let i = 0; i < 6; i++) k.ball(cx - 0.6 + i * 0.24, y0 + 1.06, z + 0.1, 0.1, pick(['#d9a441', '#c23b34', '#5c7f45']))
    lit.ball(cx, y0 + 1.75, z + 0.2, 0.08, '#fff0b8')
    lamps.push([cx, y0 + 1.7, z + 0.3, '#ffb657'])
  }
}

interface Slot { group: THREE.Group; index: number; solid: THREE.Mesh; lit: THREE.Mesh; signs: THREE.Mesh; mirror: THREE.Mesh; mirrorLit: THREE.Mesh; mirrorSigns: THREE.Mesh; halos: THREE.Sprite[] }

/** The street behind the tram. It is drawn a second time upside down, under a wet road that is a little see-through. */
export class City {
  readonly root = new THREE.Group()
  private readonly pieces = new Map<number, Piece>()
  private readonly slots: Slot[] = []
  private readonly skyline: THREE.Mesh
  private readonly poles: THREE.Group[] = []
  private readonly stop: THREE.Group
  private readonly depot: THREE.Group
  private readonly bendBoard: THREE.Group

  constructor(private readonly paints: Paints, reflections: 'lights' | 'all') {
    const signPaint = new THREE.MeshBasicMaterial({ map: signTexture() })
    const none = new THREE.BufferGeometry()
    for (let i = 0; i < SHOWN; i++) {
      const group = new THREE.Group()
      const under = new THREE.Group()
      under.scale.y = -1
      under.position.y = 2 * STREET
      const mesh = (paint: THREE.Material, parent: THREE.Group) => { const m = new THREE.Mesh(none, paint); parent.add(m); return m }
      const slot: Slot = {
        group, index: NaN, solid: mesh(paints.solid, group), lit: mesh(paints.lit, group), signs: mesh(signPaint, group),
        mirror: mesh(paints.solid, under), mirrorLit: mesh(paints.lit, under), mirrorSigns: mesh(signPaint, under),
        halos: Array.from({ length: 12 }, () => { const s = new THREE.Sprite(paints.halo('#ffb657', 0.55)); group.add(s); return s }),
      }
      slot.mirror.visible = reflections === 'all'
      group.add(under)
      this.slots.push(slot)
      this.root.add(group)
    }

    // The wet road lies over the mirrored city and hides most of it.
    const road = new THREE.Mesh(new THREE.PlaneGeometry(120, 70).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#2b3148', transparent: true, opacity: 0.74, map: paints.brush }))
    road.position.set(0, STREET, 26.4)
    road.renderOrder = 1
    const rails = new Kit()
    for (const z of [-0.95, 0.95]) rails.box(0, STREET + 0.02, z, 120, 0.05, 0.09, '#9fa9c4', { shade: 0 })
    rails.tube(0, 5.05, -0.6, 0.02, 120, '#0e1220', { rz: Math.PI / 2 })
    this.root.add(road, new THREE.Mesh(rails.geometry(), paints.solid))

    const sky = new Kit(seeded(4), 0.1)
    const r = seeded(11)
    for (let x = -70; x < 70; x += 4) { const h = 8 + r() * 13; sky.box(x, h / 2 - 2, -34, 3.9, h, 2, '#1c2744', { shade: 0 }); if (r() > 0.7) sky.box(x, h - 1, -34, 1.2, 2.4, 1, '#1c2744', { shade: 0 }) }
    this.skyline = new THREE.Mesh(sky.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))
    this.root.add(this.skyline)

    for (let i = 0; i < 4; i++) {
      const pole = new THREE.Group()
      pole.add(new THREE.Mesh(new Kit().tube(0, 2.4, -3.4, 0.09, 6.2, '#23252e').box(0, 5.2, -2, 0.06, 0.06, 2.9, '#23252e').geometry(), paints.solid))
      this.poles.push(pole)
      this.root.add(pole)
    }
    this.stop = this.makeStop()
    this.depot = this.makeDepot()
    this.bendBoard = new THREE.Group()
    this.bendBoard.add(new THREE.Mesh(new Kit().tube(0, 0.6, -2.4, 0.05, 2.6, '#c9ced4').box(0, 1.8, -2.4, 1, 1, 0.06, '#f2c14b', { rz: Math.PI / 4 }).box(-0.08, 1.7, -2.35, 0.12, 0.5, 0.03, '#1b1420').box(0.08, 1.95, -2.35, 0.42, 0.12, 0.03, '#1b1420', { rz: 0.5 }).geometry(), paints.lit))
    this.root.add(this.stop, this.depot, this.bendBoard)
  }

  private makeStop() {
    const g = new THREE.Group()
    const y = STREET
    g.add(new THREE.Mesh(new Kit().box(0, y + 0.1, -3.2, 9, 0.2, 2.2, '#8a8791').tube(-3.6, y + 1.5, -3.9, 0.07, 2.8, '#2f6b57').tube(3.6, y + 1.5, -3.9, 0.07, 2.8, '#2f6b57').box(0, y + 2.95, -3.5, 8.4, 0.12, 2, '#a5342c', { rx: 0.12 }).box(0, y + 0.65, -4, 4, 0.1, 0.5, '#9c6236').geometry(), this.paints.solid))
    const lamp = new THREE.Sprite(this.paints.halo('#ffcf7a', 0.8))
    lamp.position.set(0, y + 2.6, -3)
    lamp.scale.set(8, 4, 1)
    g.add(lamp)
    return g
  }
  private makeDepot() {
    const g = new THREE.Group()
    const y = STREET
    g.add(new THREE.Mesh(new Kit(undefined, 0.14).box(3, y + 3.4, -4.5, 26, 6.8, 2, '#7a3f34').box(3, y + 6.9, -4, 27, 0.5, 3.4, '#b5a585').box(-9.5, y + 3.2, -2.6, 0.7, 6.4, 0.7, '#b5a585').box(15.5, y + 3.2, -2.6, 0.7, 6.4, 0.7, '#b5a585').geometry(), this.paints.solid))
    const lit = new Kit(undefined, 0.1)
    for (let x = -7; x < 14; x += 3.4) lit.box(x, y + 2.5, -3.46, 2.3, 3.6, 0.06, '#ffc766', { shade: 0.4 })
    g.add(new THREE.Mesh(lit.geometry(), this.paints.lit))
    return g
  }

  private pieceFor(mood: number, variant: number): Piece {
    const key = mood * VARIANTS + variant
    let piece = this.pieces.get(key)
    if (!piece) this.pieces.set(key, (piece = buildPiece(mood, variant)))
    return piece
  }
  /** Builds everything before the run, so the street never makes the game stutter. */
  prepare(route: number) { for (const mood of new Set(ROUTES[route]!.moods)) for (let v = 0; v < VARIANTS; v++) this.pieceFor(mood, v) }

  update(s: State) {
    const route = ROUTES[s.route]!
    const first = Math.floor((s.pos - (SHOWN * PIECE) / 2) / PIECE) + 1
    for (let i = 0; i < SHOWN; i++) {
      const index = first + i
      const slot = this.slots[((index % SHOWN) + SHOWN) % SHOWN]!
      slot.group.position.x = index * PIECE - s.pos
      if (slot.index === index) continue
      slot.index = index
      const at = index * PIECE
      const mood = route.moods[at < route.at[1] ? 0 : at < route.at[2] ? 1 : 2]!
      const piece = this.pieceFor(mood, (((index * 7 + (index >> 2)) % VARIANTS) + VARIANTS) % VARIANTS)
      slot.solid.geometry = slot.mirror.geometry = piece.solid
      slot.lit.geometry = slot.mirrorLit.geometry = piece.lit
      slot.signs.geometry = slot.mirrorSigns.geometry = piece.signs
      slot.halos.forEach((halo, h) => {
        const lamp = piece.lamps[h]
        halo.visible = Boolean(lamp)
        if (!lamp) return
        halo.position.set(lamp[0], lamp[1], lamp[2])
        halo.scale.setScalar(3.4)
        halo.material.color.set(lamp[3])
      })
    }
    this.skyline.position.x = -((s.pos * 0.12) % 4)
    this.poles.forEach((p, i) => { p.position.x = i * 17 - 34 - (s.pos % 17) })
    const shown = [s.stop - 1, s.stop].find((n) => n >= 0 && n < 3 && Math.abs(route.at[n]! - s.pos) < 40)
    this.stop.visible = shown !== undefined
    if (shown !== undefined) this.stop.position.x = route.at[shown]! - s.pos
    this.depot.position.x = route.at[3] - s.pos + 8
    this.depot.visible = this.depot.position.x < 60
    const bend = route.bends.find(([at]) => at - s.pos > -40 && at - s.pos < 60)
    this.bendBoard.visible = Boolean(bend)
    if (bend) this.bendBoard.position.x = 10 + bend[0] - s.pos
  }
}

