import * as THREE from 'three'
import type { State } from '@last-tram/sim'
import { hasPower, poleOffset, SEATS, SPOTS } from '@last-tram/sim'
import { Kit, type Paints } from './kit'
import { boardTexture } from './signs'

export const PAINT_COLORS: Record<string, [string, string]> = {
  'paint-green': ['#2f6b57', '#f0e2bd'], 'paint-red': ['#a5342c', '#f3e3c0'], 'paint-blue': ['#28598c', '#f2c14b'], 'paint-mustard': ['#cf8f22', '#6b2f2a'], 'paint-durga': ['#b3202c', '#f6d36b'],
}
const WOOD = '#9c6236'
const WOOD_DARK = '#6d4023'
const WOOD_LIGHT = '#c08650'
const BRASS = '#e3b04a'
const IRON = '#3b3a45'
/** Height of the street below the tram's floor. */
export const STREET = -0.62
const FAR = -1.45
const ROOF = 2.75
const LAMPS = [-7.6, -3.9, 0, 3.9, 7.6]

/** The tram, cut open on the side of the camera. Moving parts are found by name in update. */
export class TramModel {
  readonly root = new THREE.Group()
  /** Shown upside down in the wet street. */
  readonly mirrored = new THREE.Group()
  private readonly controller = new THREE.Group()
  private readonly brake = new THREE.Group()
  private readonly sand = new THREE.Group()
  private readonly bell = new THREE.Group()
  private readonly doors: THREE.Mesh[] = []
  private readonly pole = new THREE.Group()
  private readonly wheels: THREE.Object3D[] = []
  private readonly bulbs: THREE.Mesh
  private readonly halos: THREE.Sprite[] = []
  private readonly lights: THREE.PointLight[] = []
  private readonly fuseLamp: THREE.Mesh
  private readonly notchLamps: THREE.Mesh[] = []
  private readonly water: THREE.Mesh
  private readonly waterTime = { value: 0 }
  private readonly target: THREE.Group
  private bellSwing = 0
  private brightness = 1

  constructor(paints: Paints, paintId: string, lightCount: number) {
    const [main, trim] = PAINT_COLORS[paintId] ?? PAINT_COLORS['paint-green']!
    const k = new Kit(undefined, 0.12)

    // Floor boards, and the edge where the tram is cut.
    for (let i = 0; i < 34; i++) k.box(-9.9 + i * 0.6, -0.06, 0, 0.58, 0.12, 2.86, i % 3 ? WOOD : WOOD_LIGHT, { shade: 0.1 })
    k.box(0, -0.2, 1.4, 20.6, 0.3, 0.1, main).box(0, -0.03, 1.46, 20.6, 0.07, 0.06, trim)
    k.box(0, -0.32, 0, 16, 0.24, 2, IRON)
    // Far wall: a painted lower part, windows, and a board above them.
    k.box(0, 0.42, FAR, 17.2, 0.94, 0.1, WOOD, { shade: 0.35 }).box(0, 0.93, FAR + 0.05, 17.2, 0.08, 0.14, BRASS).box(0, 2.35, FAR, 17.2, 0.72, 0.1, WOOD_DARK).box(0, 2.02, FAR + 0.04, 17.2, 0.07, 0.13, WOOD_LIGHT)
    for (let x = -8.6; x <= 8.61; x += 1.075) {
      if (Math.abs(x) < 0.6) continue
      k.box(x, 1.5, FAR, 0.13, 1.1, 0.12, WOOD_DARK)
    }
    // Panels that read as hand-made.
    for (let x = -8.06; x < 8.2; x += 1.075) if (Math.abs(x) > 0.7) k.box(x, 0.45, FAR + 0.06, 0.86, 0.6, 0.03, WOOD_LIGHT, { shade: 0.3 })
    // Roof, cut in the middle of its depth. The cut edge is bright, so the opening is easy to read.
    k.box(0, ROOF, -0.75, 20.8, 0.12, 1.55, main).box(0, ROOF, 0.04, 20.8, 0.15, 0.06, trim).box(0, ROOF + 0.24, -0.95, 17.4, 0.4, 0.95, trim, { shade: 0.3 }).box(0, ROOF + 0.48, -0.95, 17.8, 0.1, 1.15, main)
    for (let x = -8; x <= 8; x += 1) k.box(x, ROOF + 0.26, -0.46, 0.5, 0.2, 0.04, '#7fb3b0')
    for (let x = -8; x <= 8; x += 2) k.box(x, ROOF - 0.11, -0.7, 0.1, 0.12, 1.4, WOOD_DARK)
    // Platforms at both ends: posts, a dash board, and steps.
    for (const side of [-1, 1]) {
      for (const z of [-1.35, 1.35]) k.tube(side * 10.15, 1.35, z, 0.05, 2.75, BRASS)
      k.tube(side * 8.62, 1.35, 1.35, 0.045, 2.7, BRASS).box(side * 10.28, 0.35, -0.85, 0.09, 0.95, 1.1, main).box(side * 10.34, 0.35, -0.85, 0.05, 0.12, 1.1, trim).box(side * 10.35, -0.42, 0.3, 0.5, 0.08, 1.1, IRON)
    }
    // Hand rail with straps.
    k.tube(0, 2.3, -0.55, 0.025, 16.6, BRASS, { rz: Math.PI / 2 })
    for (let x = -7.5; x <= 7.5; x += 1.25) k.box(x, 2.14, -0.55, 0.03, 0.26, 0.03, '#4c2f1c').tube(x, 1.97, -0.55, 0.075, 0.03, WOOD_LIGHT, { rx: Math.PI / 2 })
    // Seats. Those on the near side are only low benches, because the camera looks over them.
    for (const [i, s] of SEATS.entries()) {
      const isFar = i % 2 === 0
      k.box(s.x, 0.4, isFar ? -1.16 : 1.18, 0.9, 0.07, 0.46, WOOD_LIGHT).box(s.x - 0.36, 0.2, isFar ? -1.16 : 1.18, 0.07, 0.38, 0.4, WOOD_DARK).box(s.x + 0.36, 0.2, isFar ? -1.16 : 1.18, 0.07, 0.38, 0.4, WOOD_DARK)
      if (isFar) for (const y of [0.62, 0.76]) k.box(s.x, y, -1.36, 0.9, 0.09, 0.05, WOOD_LIGHT)
    }
    k.box(-8.3, 0.4, 1.15, 0.9, 0.07, 0.46, '#4a5a86').box(-8.3, 0.2, 1.15, 0.8, 0.38, 0.3, '#333f63')
    // Shelves for what people carry.
    const shelf = (x: number, paint: string) => k.box(x, 0.86, -1.28, 0.8, 0.07, 0.32, WOOD_LIGHT).box(x, 1.55, -1.38, 0.8, 0.7, 0.04, paint)
    shelf(SPOTS.fuses.x, '#8d2f2a')
    for (const dx of [-0.24, 0, 0.24]) k.tube(SPOTS.fuses.x + dx, 1.03, -1.24, 0.07, 0.24, '#f6efe0').tube(SPOTS.fuses.x + dx, 1.16, -1.24, 0.08, 0.05, BRASS)
    k.box(SPOTS.umbrellas.x, 0.3, -1.2, 0.62, 0.5, 0.34, '#33507a')
    for (const [dx, c] of [[-0.18, '#2f3f8c'], [0, '#8c2f55'], [0.18, '#2f6b57']] as const) k.add('cone', SPOTS.umbrellas.x + dx, 0.75, -1.2, 0.07, 0.7, 0.07, c, { rx: Math.PI }).tube(SPOTS.umbrellas.x + dx, 1.18, -1.2, 0.016, 0.22, WOOD_DARK)
    k.box(SPOTS.bananas.x, 1.75, -1.3, 0.7, 0.05, 0.2, WOOD_DARK)
    for (let i = 0; i < 9; i++) k.add('ball', SPOTS.bananas.x + ((i % 3) - 1) * 0.13, 1.6 - Math.floor(i / 3) * 0.17, -1.2, 0.05, 0.15, 0.05, '#ffd23c', { rz: ((i % 3) - 1) * 0.5 })
    // The fuse box, open.
    k.box(SPOTS.fuseBox.x, 1.35, -1.3, 0.72, 0.95, 0.2, IRON).box(SPOTS.fuseBox.x, 1.35, -1.19, 0.6, 0.82, 0.02, '#c9c1ab').box(SPOTS.fuseBox.x + 0.62, 1.35, -1.18, 0.55, 0.95, 0.05, IRON, { ry: 0.5 }).tube(SPOTS.fuseBox.x, 1.18, -1.15, 0.06, 0.34, '#f6efe0')
    // Stand of the controller, and the post of the brake.
    k.tube(SPOTS.controller.x + 0.25, 0.5, -0.5, 0.24, 1, main).tube(SPOTS.controller.x + 0.25, 1.02, -0.5, 0.27, 0.08, BRASS).tube(SPOTS.brake.x, 0.5, 1.22, 0.05, 1, BRASS).box(SPOTS.sand.x, 0.3, -1.2, 0.6, 0.6, 0.35, '#c7a667').box(SPOTS.sand.x, 0.62, -1.2, 0.66, 0.06, 0.4, WOOD_DARK)
    // Emptying windows are marked by a painted frame and an arrow of boards.
    for (const w of [SPOTS.windowRear, SPOTS.windowFront]) k.box(w.x, 0.99, FAR + 0.1, 1, 0.09, 0.2, '#58b7e8').box(w.x - 0.5, 1.5, FAR + 0.08, 0.08, 1.05, 0.08, '#58b7e8').box(w.x + 0.5, 1.5, FAR + 0.08, 0.08, 1.05, 0.08, '#58b7e8')
    // Under the floor.
    for (const x of [-6.5, 6.5]) k.box(x, -0.42, 1, 2.9, 0.16, 0.12, IRON)
    const shell = new THREE.Mesh(k.geometry(), paints.solid)
    this.root.add(shell)
    this.mirrored.add(new THREE.Mesh(shell.geometry, paints.solid))

    for (const x of [-7.4, -5.6, 5.6, 7.4]) {
      const wheel = new THREE.Mesh(new Kit(undefined, 0.05).tube(0, 0, 0, 0.36, 0.14, '#55535f', { rx: Math.PI / 2 }).tube(0, 0, 0.08, 0.12, 0.05, BRASS, { rx: Math.PI / 2 }).box(0, 0, 0.08, 0.6, 0.06, 0.03, '#2b2a33').geometry(), paints.solid)
      wheel.position.set(x, STREET + 0.36, 1.05)
      this.wheels.push(wheel)
      this.root.add(wheel)
    }

    // Route board, in both scripts.
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.62), new THREE.MeshBasicMaterial({ map: boardTexture([['শেষ ট্রাম  ·  LAST TRAM', 60, '#ffe3a0']], '#5a1c1a', 700, 94) }))
    board.position.set(0, ROOF + 0.95, -0.4)
    const frame = new THREE.Mesh(new Kit().box(0, ROOF + 0.95, -0.45, 4.8, 0.8, 0.06, BRASS).box(-1.8, ROOF + 0.5, -0.45, 0.08, 0.3, 0.06, IRON).box(1.8, ROOF + 0.5, -0.45, 0.08, 0.3, 0.06, IRON).geometry(), paints.solid)
    this.root.add(board, frame)

    const part = (group: THREE.Group, kit: Kit, x: number, y: number, z: number) => { group.add(...paints.outlined(kit).children); group.position.set(x, y, z); this.root.add(group) }
    part(this.controller, new Kit().tube(0, 0.05, 0, 0.05, 0.12, BRASS).box(0.2, 0.12, 0, 0.5, 0.06, 0.08, BRASS).ball(0.44, 0.2, 0, 0.075, '#22141a'), SPOTS.controller.x + 0.25, 1.06, -0.5)
    const wheel = new Kit()
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; wheel.box(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0, 0.16, 0.06, 0.06, BRASS, { rz: a + Math.PI / 2 }) }
    part(this.brake, wheel.box(0, 0, 0, 0.6, 0.05, 0.05, BRASS).box(0, 0, 0, 0.05, 0.6, 0.05, BRASS).ball(0.32, 0, 0.09, 0.07, '#a5342c'), SPOTS.brake.x, 1.08, 1.22)
    part(this.sand, new Kit().tube(0, 0.32, 0, 0.035, 0.64, IRON).ball(0, 0.66, 0, 0.09, '#a5342c'), SPOTS.sand.x, 0.62, -1.05)
    part(this.bell, new Kit().add('dome', 0, -0.16, 0, 0.2, 0.3, 0.2, BRASS).tube(0, -0.18, 0, 0.23, 0.05, BRASS).ball(0, -0.24, 0, 0.06, '#7a5a1c').box(0, -0.42, 0, 0.025, 0.34, 0.025, '#a5342c'), SPOTS.bell.x, 2.1, -1.15)
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(new Kit(undefined, 0.1).box(0, 0.95, 0, 0.56, 1.95, 0.07, main).box(0, 1.4, 0.03, 0.4, 0.75, 0.05, '#7fb3b0').box(0, 0.5, 0.04, 0.4, 0.55, 0.03, trim).geometry(), paints.solid)
      door.position.set(side * 0.29, 0, FAR + 0.04)
      this.doors.push(door)
      this.root.add(door)
    }

    // The trolley pole on the roof, and its rope down to the rear platform.
    this.pole.position.set(-3, ROOF + 0.55, -0.6)
    this.pole.add(new THREE.Mesh(new Kit().tube(-3.1, 0.82, 0, 0.055, 6.3, '#8b8791', { rz: Math.PI / 2 - 0.26 }).ball(-6.15, 1.65, 0, 0.13, BRASS).box(0, 0, 0, 0.7, 0.2, 0.7, IRON).geometry(), paints.solid))
    const rope = new THREE.Mesh(new Kit().tube(-6.2, 0.05, 0.5, 0.022, 3.2, '#d9c49a').geometry(), paints.solid)
    this.pole.add(rope)
    this.root.add(this.pole)
    this.target = new THREE.Group()
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 20), new THREE.MeshBasicMaterial({ color: '#8dff9a', fog: false, side: THREE.DoubleSide }))
    this.target.add(ring)
    this.target.position.set(-9.15, 4.95, -0.3)
    this.root.add(this.target)

    const bulbKit = new Kit(undefined, 0)
    for (const x of LAMPS) bulbKit.ball(x, 2.42, -0.35, 0.1, '#fff1c0').box(x, 2.56, -0.35, 0.05, 0.2, 0.05, '#fff1c0')
    this.bulbs = new THREE.Mesh(bulbKit.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true }))
    this.root.add(this.bulbs)
    for (const x of LAMPS) {
      const halo = new THREE.Sprite(paints.halo('#ffbf5e', 0.42))
      halo.position.set(x, 2.38, -0.2)
      halo.scale.setScalar(2.1)
      this.halos.push(halo)
      this.root.add(halo)
    }
    const spread = lightCount === 1 ? [0] : lightCount === 2 ? [-5, 5] : [-6.8, 0, 6.8]
    for (const x of spread) {
      const light = new THREE.PointLight('#ffc371', 1, 15, 1.1)
      light.position.set(x, 2.3, 1.1)
      this.lights.push(light)
      this.root.add(light)
    }
    const lamp = (x: number, y: number, z: number, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: '#333' })); m.position.set(x, y, z); this.root.add(m); return m }
    this.fuseLamp = lamp(SPOTS.fuseBox.x, 1.65, -1.14, 0.08)
    for (let i = 0; i < 4; i++) this.notchLamps.push(lamp(SPOTS.controller.x + 0.02 + i * 0.155, 0.82, -0.24, 0.055))

    const surface = new THREE.PlaneGeometry(20.3, 2.8, 60, 6).rotateX(-Math.PI / 2)
    const waterPaint = new THREE.MeshLambertMaterial({ color: '#4aa3d6', transparent: true, opacity: 0.62, emissive: '#0d3a5c' })
    waterPaint.onBeforeCompile = (s) => {
      s.uniforms.time = this.waterTime
      s.vertexShader = `uniform float time;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += (sin(position.x * 2.1 + time * 3.0) + sin(position.z * 3.7 - time * 2.3)) * 0.022;')
    }
    this.water = new THREE.Mesh(surface, waterPaint)
    this.root.add(this.water)
  }

  ring() { this.bellSwing = 1 }

  /** flicker is 0 to 1: how much the lamps fail, because of the ghost or a power dip. */
  update(s: State, dt: number, time: number, flicker: number) {
    const ease = Math.min(1, dt * 14)
    this.controller.rotation.y += (1.9 - s.notch * 1.15 - this.controller.rotation.y) * ease
    this.brake.rotation.z += s.brake ? dt * 7 : 0
    const isSanding = s.players.some((p) => p.on && p.job === 9)
    this.sand.rotation.z += ((isSanding ? -0.8 : 0.35) - this.sand.rotation.z) * ease
    this.bellSwing = Math.max(0, this.bellSwing - dt * 1.3)
    this.bell.rotation.z = Math.sin(time * 24) * 0.5 * this.bellSwing
    this.doors.forEach((d, i) => { const side = i ? 1 : -1; d.position.x += (side * (s.doors ? 0.82 : 0.29) - d.position.x) * ease })
    this.wheels.forEach((w) => { w.rotation.z -= (s.speed * dt) / 0.36 })
    const isOff = s.pole === 0
    this.pole.rotation.x += ((isOff ? poleOffset(s) * 0.42 : 0) - this.pole.rotation.x) * (isOff ? 1 : ease)
    this.pole.rotation.z += ((isOff ? -0.05 : 0) - this.pole.rotation.z) * ease
    this.target.visible = isOff
    this.target.scale.setScalar(1 + Math.sin(time * 9) * 0.12)

    const goal = hasPower(s) ? 1 - flicker * (0.5 + 0.5 * Math.sin(time * 31) * Math.sin(time * 17)) : 0.06
    this.brightness += (goal - this.brightness) * Math.min(1, dt * 20)
    const share = 3 / this.lights.length
    for (const light of this.lights) light.intensity = 0.8 + 9 * this.brightness * share
    for (const halo of this.halos) halo.material.opacity = 0.42 * this.brightness
    ;(this.bulbs.material as THREE.MeshBasicMaterial).color.setScalar(0.18 + 0.82 * this.brightness)
    paint(this.fuseLamp, s.fuse ? '#6dff86' : Math.sin(time * 10) > 0 ? '#ff4a3a' : '#4a1410')
    this.notchLamps.forEach((l, i) => paint(l, i === s.notch ? ['#ff5a48', '#ffd23c', '#8dff9a', '#5cc8ff'][i]! : '#3a2a22'))
    this.water.visible = s.water > 0.5
    this.water.position.y = 0.02 + s.water * 0.0062
    this.waterTime.value = time
  }
}
const paint = (m: THREE.Mesh, c: string) => (m.material as THREE.MeshBasicMaterial).color.set(c)
