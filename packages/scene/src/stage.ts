import * as THREE from 'three'
import type { GameEvent, State } from '@last-tram/sim'
import { bendAt, currentFlood, GHOST_SEAT, Happened, Kind, ROUTES, SEATS, SPOTS, trackX, Trouble } from '@last-tram/sim'
import { City } from './city'
import { Paints } from './kit'
import { COATS, makeMark, makePassenger, Person, PLAYER_MARKS } from './people'
import { iconTextures, type Icon } from './signs'
import { makeItem, makeTrouble } from './things'
import { STREET, TramModel } from './tram'
import { Bits, makeRain } from './weather'

export type Quality = 'low' | 'medium' | 'high'
export interface StageLook { body: number; hat: string; coat: string }
export interface StageOptions {
  canvas: HTMLCanvasElement
  quality: Quality
  looks: (StageLook | null)[]
  paint: string
  route: number
  me: number
  reduceFlashes: boolean
  shake: number
}

const LEVEL = {
  low: { pixels: 0.9e6, antialias: false, lights: 1, rain: 350, bits: 120, reflections: 'lights' },
  medium: { pixels: 2e6, antialias: true, lights: 2, rain: 800, bits: 260, reflections: 'all' },
  high: { pixels: 4.5e6, antialias: true, lights: 3, rain: 1600, bits: 500, reflections: 'all' },
} as const

interface PassengerView { look: number; person: Person; icon: THREE.Sprite; x: number; z: number; leaving: number }

/** Everything that is drawn. It only looks at the state, and never changes it. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(26, 1, 1, 120)
  private readonly paints = new Paints()
  private readonly tram: TramModel
  private readonly city: City
  private readonly people: { person: Person; mark: THREE.Mesh; shadow: THREE.Mesh }[] = []
  private readonly items: { kind: number; model: THREE.Group | null }[] = []
  private readonly passengers: (PassengerView | null)[] = SEATS.map(() => null)
  private readonly leaving: PassengerView[] = []
  private readonly icons = iconTextures()
  private readonly trouble: { kind: number; model: THREE.Group | null }[] = []
  private readonly flood: THREE.Mesh
  private readonly drips: THREE.Mesh[] = []
  private readonly gust: THREE.Group
  private readonly ghost: THREE.Group
  private readonly waiting: Person[] = []
  private readonly bits: Bits
  private readonly rains: ReturnType<typeof makeRain>[]
  private readonly sky = new THREE.HemisphereLight('#6f8fd6', '#2a2136', 1.25)
  private readonly moon = new THREE.DirectionalLight('#8fb0ff', 1.0)
  private time = 0
  private flash = 0
  private nextFlash = 6
  private jolt = 0
  private focusX = 0
  private width = 1
  private height = 1
  private readonly project3 = new THREE.Vector3()
  /** Called when lightning strikes, so the sound can follow. */
  onLightning: (() => void) | null = null

  constructor(private readonly options: StageOptions) {
    const level = LEVEL[options.quality]
    this.renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: level.antialias, powerPreference: 'high-performance' })

    this.scene.background = new THREE.Color('#141d38')
    this.scene.fog = new THREE.Fog('#17223f', 20, 58)
    this.moon.position.set(-6, 12, 14)
    this.scene.add(this.sky, this.moon)
    this.tram = new TramModel(this.paints, options.paint, level.lights)
    this.city = new City(this.paints, level.reflections)
    this.city.prepare(options.route)
    if (level.reflections === 'all') {
      const under = new THREE.Group()
      under.scale.y = -1
      under.position.y = 2 * STREET
      under.add(this.tram.mirrored)
      this.scene.add(under)
    }
    this.scene.add(this.city.root, this.tram.root)

    const shadow = new THREE.CircleGeometry(0.36, 18).rotateX(-Math.PI / 2)
    const shadowPaint = new THREE.MeshBasicMaterial({ color: '#120b12', transparent: true, opacity: 0.4, depthWrite: false })
    const ring = new THREE.RingGeometry(0.4, 0.5, 28).rotateX(-Math.PI / 2)
    const scarf = new THREE.TorusGeometry(0.2, 0.075, 8, 18).rotateX(Math.PI / 2)
    options.looks.forEach((look, slot) => {
      const person = new Person(this.paints, look ? { body: look.body, coat: COATS[look.coat] ?? COATS['coat-khaki']!, hat: look.hat || 'hat-cap' } : { body: slot + 2, coat: ['#6d7a85', '#c9ced4'], hat: 'hat-cap' })
      const mark = makeMark(slot)
      if (slot === options.me) mark.scale.setScalar(1.5)
      // A scarf and a ring on the floor in the player's colour set the crew apart from the passengers.
      const { color } = PLAYER_MARKS[slot]!
      const wrap = new THREE.Mesh(scarf, new THREE.MeshBasicMaterial({ color }))
      wrap.position.y = 1
      person.root.add(mark, wrap)
      const blob = new THREE.Mesh(shadow, shadowPaint)
      blob.renderOrder = 2
      blob.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: slot === options.me ? 1 : 0.55, depthWrite: false })))
      this.people.push({ person, mark, shadow: blob })
      this.scene.add(person.root, blob)
    })

    this.flood = new THREE.Mesh(new THREE.PlaneGeometry(1, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#3f86b8', emissive: '#0d2c48', transparent: true, opacity: 0.7, map: this.paints.brush }))
    this.flood.renderOrder = 3
    this.scene.add(this.flood)
    for (let i = 0; i < 2; i++) {
      const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 2.6, 6), new THREE.MeshBasicMaterial({ color: '#8fd8ff', transparent: true, opacity: 0.75 }))
      this.drips.push(drip)
      this.tram.root.add(drip)
    }
    this.gust = this.makeGust()
    this.ghost = this.makeGhost()
    this.tram.root.add(this.gust, this.ghost)
    for (let i = 0; i < 6; i++) { const p = makePassenger(this.paints, i * 37 + 3); this.waiting.push(p); this.scene.add(p.root) }
    this.bits = new Bits(level.bits)
    this.scene.add(this.bits.points)
    this.rains = [makeRain(level.rain, -2.2, -13, 0.34), makeRain(Math.round(level.rain * 0.3), 7, 2.6, 0.2)]
    this.rains.forEach((r) => this.scene.add(r.lines))
  }

  private makeGust() {
    const g = new THREE.Group()
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.42, 8, 1, true), new THREE.MeshToonMaterial({ color: '#e24a5a', side: THREE.DoubleSide }))
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), new THREE.MeshBasicMaterial({ color: '#3a2418' }))
    stick.position.y = -0.35
    g.add(cone, stick)
    return g
  }

  /** A thin old gentleman with a hat, more like mist than like a person. */
  private makeGhost() {
    const g = new THREE.Group()
    const paint = new THREE.MeshBasicMaterial({ color: '#bfeaff', transparent: true, opacity: 0.5, depthWrite: false })
    const part = (geometry: THREE.BufferGeometry, x: number, y: number) => { const m = new THREE.Mesh(geometry, paint); m.position.set(x, y, 0); g.add(m) }
    part(new THREE.ConeGeometry(0.36, 1.1, 12), 0, 0.72)
    part(new THREE.SphereGeometry(0.25, 14, 10), 0, 1.38)
    part(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 16), 0, 1.56)
    part(new THREE.CylinderGeometry(0.21, 0.23, 0.24, 16), 0, 1.68)
    const eyes = new THREE.MeshBasicMaterial({ color: '#20304a' })
    for (const x of [-0.08, 0.09]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyes); e.position.set(x, 1.4, 0.235); g.add(e) }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI), eyes)
    smile.position.set(0, 1.33, 0.235)
    smile.rotation.z = Math.PI
    g.add(smile)
    const halo = new THREE.Sprite(this.paints.halo('#9fdcff', 0.35))
    halo.position.y = 1
    halo.scale.setScalar(2.6)
    g.add(halo)
    return g
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.setPixels(1)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
  }
  /** The quality says how many pixels are drawn at most, whatever the size of the screen. share lowers that further. */
  setPixels(share: number) {
    const most = Math.sqrt(LEVEL[this.options.quality].pixels / (this.width * this.height))
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, most) * share)
    this.renderer.setSize(this.width, this.height, false)
  }

  /** Turns a place in the world into a place on the screen. behind says it is not visible. */
  project(x: number, y: number, z: number): { x: number; y: number; isOff: boolean } {
    const p = this.project3.set(x, y, z).project(this.camera)
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height, isOff: Math.abs(p.x) > 0.97 || Math.abs(p.y) > 1 }
  }

  /** Small effects where something has just happened. */
  show(e: GameEvent, own: State) {
    const p = e.player >= 0 ? own.players[e.player] : null
    const x = p?.x ?? e.x, z = p?.z ?? 0
    const at = (paint: string, count: number, more?: Parameters<Bits['burst']>[5], y = 1.1) => this.bits.burst(x, y, z + 0.3, paint, count, more)
    switch (e.type) {
      case Happened.Bell: return this.tram.ring()
      case Happened.PoleOn: return this.bits.burst(SPOTS.pole.x, 4.9, -0.3, '#8dff9a', 24, { speed: 3 })
      case Happened.PoleOff: case Happened.PoleMiss: return this.bits.burst(SPOTS.pole.x, 4.9, -0.3, '#ffd34d', 18, { speed: 3 })
      case Happened.FuseBlown: return this.bits.burst(SPOTS.fuseBox.x, 1.4, -1, '#ffb347', 34, { speed: 3.4, up: 3 })
      case Happened.FuseFitted: return this.bits.burst(SPOTS.fuseBox.x, 1.5, -1, '#8dff9a', 22)
      case Happened.Filled: return at('#7fd0ff', 12, undefined, 0.4)
      case Happened.Emptied: return this.bits.burst(e.x, 1.4, -1.7, '#7fd0ff', 26, { speed: 1.4, up: 2.8 })
      case Happened.Splash: return this.bits.burst(e.x, 1.4, 0.5, '#7fd0ff', 60, { speed: 4, up: 3.4, size: 0.12 })
      case Happened.Ticket: case Happened.GhostSeated: return at('#ffd34d', 14)
      case Happened.Calmed: case Happened.Umbrella: return at('#ff9ec1', 12)
      case Happened.Fed: return this.bits.burst(e.x, 1.6, 0.4, '#ff9ec1', 20, { up: 3 })
      case Happened.Hit: this.jolt = 1; return this.bits.burst(10.4, 0.4, 0.8, '#ffd34d', 40, { speed: 5, up: 3 })
      case Happened.Bend: this.jolt = Math.max(this.jolt, 0.35); return this.bits.burst(6.5, STREET + 0.1, 1.2, '#ffd34d', 16, { speed: 4 })
      case Happened.Knock: return at('#fff3c4', 9, { speed: 2, up: 3 }, 1.7)
      case Happened.Miss: return at('#c9c4d6', 8)
      case Happened.Freed: case Happened.Cleared: return this.bits.burst(e.x, 0.6, 0.6, '#8dff9a', 24, { speed: 3 })
      case Happened.GustCaught: return at('#ffffff', 14)
      default:
    }
  }

  render(state: State, own: State, dt: number) {
    this.time += dt
    const { time } = this
    const me = this.options.me
    const flicker = Math.max(state.dip > 0 ? 0.55 : 0, state.ghost.phase === 1 || state.ghost.phase === 2 ? 0.4 : 0) * (this.options.reduceFlashes ? 0.25 : 1)
    this.tram.update(own, dt, time, flicker)
    this.city.update(state)

    // The body sways, and leans in bends.
    const bend = bendAt(state) ? Math.min(1, state.speed / 7) : 0
    const sway = Math.sin(time * 2.3) * 0.004 * Math.min(1, state.speed / 4)
    this.tram.root.rotation.x += (bend * 0.05 + sway - this.tram.root.rotation.x) * Math.min(1, dt * 4)
    this.tram.root.position.y = Math.abs(Math.sin(state.pos * 0.55)) * 0.018 * Math.min(1, state.speed / 4)

    state.players.forEach((other, i) => {
      const view = this.people[i]
      if (!view) return
      const p = i === me ? own.players[i]! : other
      view.person.root.visible = view.shadow.visible = p.on === 1
      if (!p.on) return
      const isOut = Math.abs(p.x) > 10.4
      const floor = isOut ? STREET : 0
      view.person.root.position.set(p.x, view.person.root.position.y + (floor - view.person.root.position.y) * Math.min(1, dt * 12), p.z)
      view.shadow.position.set(p.x, floor + 0.03, p.z)
      const speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
      view.person.update(dt, p.face, { walk: speed, carrying: p.item >= 0, working: p.progress > 0 || ((p.held & 1) === 1 && p.job > 0), stunned: p.stun })
      view.mark.rotation.z = 0
      view.mark.position.y = 2.15 + (i === me ? Math.sin(time * 4) * 0.05 : 0)
    })

    this.drawItems(state, own, dt)
    this.drawPassengers(own, dt)
    this.drawTrouble(state, dt)
    this.drawWeather(state, dt)
    this.moveCamera(own, dt)
    this.bits.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  private drawItems(state: State, own: State, dt: number) {
    const me = this.options.me
    state.items.forEach((theirs, i) => {
      const mine = own.items[i]!
      // What you hold or have just thrown follows your own view of the run.
      const item = mine.holder === me || theirs.holder === me || (mine.thrower === me && mine.age < 1) ? mine : theirs
      const view = (this.items[i] ??= { kind: 0, model: null })
      if (view.kind !== item.kind) {
        if (view.model) this.scene.remove(view.model)
        view.kind = item.kind
        view.model = item.kind ? makeItem(this.paints, item.kind) : null
        if (view.model) this.scene.add(view.model)
      }
      const { model } = view
      if (!model) return
      if (item.holder >= 0) {
        const p = item.holder === me ? own.players[me]! : state.players[item.holder]!
        model.position.set(p.x + p.face * 0.42, 0.72 + (Math.abs(p.x) > 10.4 ? STREET : 0), p.z + 0.14)
        model.rotation.z = 0
      } else {
        model.position.set(item.x, item.y + (Math.abs(item.x) > 10.4 ? STREET : 0), item.z)
        model.rotation.z = item.y > 0.05 ? model.rotation.z - item.vx * dt * 1.2 : 0
      }
      if (item.kind === Kind.Bucket) {
        const water = model.getObjectByName('water')!
        water.visible = item.fill > 0.04
        water.position.y = 0.06 + item.fill * 0.31
      }
    })
  }

  private drawPassengers(s: State, dt: number) {
    s.seats.forEach((seat, i) => {
      let view = this.passengers[i] ?? null
      if (view && (!seat.on || view.look !== seat.look)) { view.leaving = 0; this.leaving.push(view); view.icon.visible = false; view = this.passengers[i] = null }
      if (!seat.on) return
      if (!view) {
        const person = makePassenger(this.paints, seat.look)
        const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.icons.note, fog: false, depthTest: false, transparent: true }))
        icon.scale.setScalar(0.52)
        person.root.add(icon)
        this.scene.add(person.root)
        // Those who board walk in from the door. At the start everybody sits already.
        const fromDoor = this.time > 1
        view = this.passengers[i] = { look: seat.look, person, icon, x: fromDoor ? SPOTS.doors.x : SEATS[i]!.x, z: fromDoor ? -1 : SEATS[i]!.z, leaving: 0 }
      }
      const goal = SEATS[i]!
      this.walkTo(view, goal.x, goal.z, dt)
      const isSeated = Math.abs(view.x - goal.x) < 0.05
      view.person.update(dt, view.x < goal.x - 0.05 ? 1 : isSeated ? 1 : -1, { walk: isSeated ? 0 : 2, carrying: false, working: false, stunned: 0, seated: isSeated })
      if (isSeated) view.person.root.rotation.y = i % 2 ? 0.5 : -Math.PI / 2 + 0.4
      const wants: Icon | null = !seat.paid ? 'ticket' : seat.wet ? 'drop' : seat.mood < 45 ? 'cloud' : null
      view.icon.visible = wants !== null
      if (wants) { view.icon.material.map = this.icons[wants]; view.icon.position.y = 1.92 + Math.sin(this.time * 3 + i) * 0.04 }
    })
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const view = this.leaving[i]!
      view.leaving += dt
      view.person.root.rotation.y = 0
      this.walkTo(view, SPOTS.doors.x, -1.3, dt)
      view.person.update(dt, view.x > SPOTS.doors.x ? -1 : 1, { walk: 2, carrying: false, working: false, stunned: 0 })
      if (Math.abs(view.x - SPOTS.doors.x) < 0.1 || view.leaving > 5) { this.scene.remove(view.person.root); this.leaving.splice(i, 1) }
    }
  }
  private walkTo(view: PassengerView, x: number, z: number, dt: number) {
    const step = 2.6 * dt
    view.x += Math.max(-step, Math.min(step, x - view.x))
    if (Math.abs(view.x - x) < 0.6) view.z += Math.max(-step, Math.min(step, z - view.z))
    view.person.root.position.set(view.x, 0, view.z)
  }

  private drawTrouble(s: State, dt: number) {
    let flooded = false
    s.track.forEach((t, i) => {
      if (t.kind === Trouble.Flood) {
        flooded = true
        this.flood.visible = true
        this.flood.scale.x = t.length + 20
        // From the front wheels at the start until the rear wheels at the end.
        this.flood.position.set(trackX(s, t.at) + (t.length + 20) / 2 - 10, STREET + 0.3 + Math.sin(this.time * 1.7) * 0.02, 23.5)
      }
      const kind = t.kind === Trouble.Flood ? 0 : t.kind
      const view = (this.trouble[i] ??= { kind: 0, model: null })
      if (view.kind !== kind) {
        if (view.model) this.scene.remove(view.model)
        view.kind = kind
        view.model = kind ? makeTrouble(this.paints, kind) : null
        if (view.model) this.scene.add(view.model)
      }
      const { model } = view
      if (!model) return
      const away = t.leaving
      const x = trackX(s, t.at)
      // Taxis drive off, animals stroll away, and a branch is carried to the side.
      const drive = kind === Trouble.Taxi ? away * away * 5 : away * 0.9
      model.position.set(x + (kind === Trouble.Taxi ? 1.6 + drive : 0.8), STREET + (kind === Trouble.Branch ? away * 0.3 : 0), kind === Trouble.Taxi ? 0 : -away * 1.6)
      model.rotation.y = kind === Trouble.Cow ? away * 0.5 : 0
      model.rotation.z = t.progress > 0 && kind === Trouble.Branch ? Math.sin(this.time * 14) * 0.02 : 0
    })
    if (!flooded) this.flood.visible = false
    if (currentFlood(s) && s.speed > 1 && Math.random() < dt * 24) this.bits.burst((Math.random() > 0.5 ? 6.5 : -6.5) + Math.random(), STREET + 0.4, 1.6, '#8fd0f0', s.speed > 4 ? 10 : 3, { speed: 2.6, up: s.speed * 0.6 })

    this.drips.forEach((d, i) => {
      const leak = s.leaks[i]!
      d.visible = leak.left > 0
      if (!d.visible) return
      d.position.set(leak.x, 1.35, leak.z)
      d.scale.x = d.scale.z = 0.8 + Math.sin(this.time * 23 + i) * 0.3
      if (Math.random() < dt * 14) this.bits.burst(leak.x, 0.12 + s.water * 0.006, leak.z, '#8fd8ff', 3, { speed: 1, up: 1.4, size: 0.06, life: 0.4 })
    })
    this.gust.visible = s.gust.left > 0
    if (this.gust.visible) { this.gust.position.set(s.gust.x, 1.1 + Math.sin(this.time * 5) * 0.2, s.gust.z); this.gust.rotation.set(0.5, this.time * 5, Math.sin(this.time * 3) * 0.6 - s.gust.vx * 0.2) }
    this.ghost.visible = s.ghost.phase > 0
    if (this.ghost.visible) { const sit = s.ghost.phase >= 3; this.ghost.position.set(sit ? GHOST_SEAT.x : s.ghost.x, (sit ? -0.12 : 0.1) + Math.sin(this.time * 1.8) * 0.07, sit ? 0.95 : s.ghost.z) }

    this.waiting.forEach((p, i) => {
      p.root.visible = s.stop < 3 && i < s.waiting
      if (!p.root.visible) return
      p.root.position.set(ROUTES[s.route]!.at[s.stop]! - s.pos - 2.6 + i * 1.05, STREET + 0.2, -3 + (i % 2) * 0.5)
      p.update(dt, 1, { walk: 0, carrying: false, working: s.doors === 0 && s.standing === 1, stunned: 0 })
      p.root.rotation.y = -0.9
    })
  }

  private drawWeather(s: State, dt: number) {
    const wind = 0.1 + s.difficulty * 0.06 + s.speed * 0.012
    for (const rain of this.rains) { rain.uniforms.time.value = this.time; rain.uniforms.wind.value = wind }
    this.nextFlash -= dt
    if (this.nextFlash < 0) {
      this.nextFlash = 9 + Math.random() * (22 - s.difficulty * 6)
      this.flash = 1
      this.onLightning?.()
    }
    this.flash = Math.max(0, this.flash - dt * (this.options.reduceFlashes ? 0.7 : 2.6))
    // Two beats, like real lightning. With reduced flashes it is one slow, faint glow.
    const beat = this.options.reduceFlashes ? Math.sin(this.flash * Math.PI) * 0.12 : this.flash > 0.8 || (this.flash < 0.6 && this.flash > 0.3) ? this.flash : this.flash * 0.35
    this.sky.intensity = 1.25 + beat * 2.4
    this.moon.intensity = 1 + beat * 2
    ;(this.scene.background as THREE.Color).set('#141d38').lerp(new THREE.Color('#8da4d8'), beat * 0.6)
  }

  private moveCamera(own: State, dt: number) {
    const me = own.players[this.options.me]
    const aspect = this.width / this.height
    // Wide screens show the whole tram. Narrow ones show a part and follow the player.
    const isPhone = this.height < 500 && aspect > 1.2
    const needed = isPhone ? 17.5 : aspect > 1.55 ? 23.4 : Math.max(9.5, 15.5 * Math.min(1, aspect / 1.2))
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * aspect
    const distance = needed / 2 / half
    // On a phone the thumbs cover both lower corners, so the player is kept nearer to the middle.
    let slack = Math.max(0, 11.7 - needed / 2) + (isPhone ? 3 : 0)
    // Something close in front of the tram comes into view.
    const nearest = Math.min(99, ...own.track.map((t) => (t.kind && t.kind !== Trouble.Flood && !t.leaving ? trackX(own, t.at) : 99)))
    if (nearest < 15) slack = Math.max(slack, 2.4)
    const x = nearest < 15 && needed > 20 ? 2.4 : (me?.x ?? 0)
    let goal = Math.max(-slack, Math.min(slack, x))
    // Somebody who gets off is followed onto the street.
    if (x > 10.4) goal = Math.max(goal, x - needed / 2 + 4)
    if (x < -10.4) goal = Math.min(goal, x + needed / 2 - 3)
    this.focusX += (goal - this.focusX) * Math.min(1, dt * 4)
    this.jolt = Math.max(0, this.jolt - dt * 2.2)
    const shake = this.jolt * this.jolt * 0.35 * this.options.shake
    const tall = aspect < 1 ? 0.4 : 0
    this.camera.position.set(this.focusX + Math.sin(this.time * 47) * shake, 3.9 + Math.cos(this.time * 53) * shake, distance + 0.6)
    this.camera.lookAt(this.focusX, 2.55 - tall, 0)
    const fog = this.scene.fog as THREE.Fog
    fog.near = distance + 2
    fog.far = distance + 40
  }

  dispose() {
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) { (o.geometry as THREE.BufferGeometry).dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose() } })
    this.renderer.dispose()
  }
}
