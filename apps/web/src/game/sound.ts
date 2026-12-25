import type { GameEvent, State } from '@last-tram/sim'
import { findProblems, Happened, hasPower } from '@last-tram/sim'

/**
 * All sound is made here from simple waves and noise. There are no sound files.
 * The tune is original. It follows the notes of Desh, a raga of the rainy season.
 */
const NOTE = (steps: number) => 220 * 2 ** (steps / 12)
/** Desh upwards is Sa Re Ma Pa Ni, and downwards Ni(flat) Dha Pa Ma Ga Re. Numbers are half steps, and null rests. */
const TUNE: (number | null)[] = [
  0, null, 2, null, 5, null, 7, null, 11, null, 12, null, null, null, 10, null, 9, null, 7, null, 5, 4, 2, null, null, null, 4, 2, 0, null, null, null,
  7, null, 9, 7, 5, null, 7, null, 12, null, 11, null, 12, null, 14, null, 12, 10, 9, null, 7, null, 5, 4, 2, null, 5, 4, 2, null, 0, null,
]
const BASS = [0, 0, -5, -5, -3, -5, 0, 0]

/** A device without working sound still gets a game. */
export function openSound(...options: ConstructorParameters<typeof Sound>): Sound | null {
  try { return new Sound(...options) } catch (error) { console.warn('There is no sound here:', error); return null }
}

export class Sound {
  private readonly context: AudioContext
  private readonly effects: GainNode
  private readonly music: GainNode
  private readonly layers: GainNode[]
  private readonly noise: AudioBuffer
  private readonly rain: GainNode
  private readonly rails: GainNode
  private readonly railTone: BiquadFilterNode
  private readonly hum: GainNode
  private nextNote = 0
  private beat = 0
  private lastJoint = 0
  private trouble = 0

  constructor(volume: { music: number; effects: number }, private readonly bell = 'bell-brass', private readonly horn = 'horn-none') {
    this.context = new AudioContext()
    const c = this.context
    const out = c.createDynamicsCompressor()
    out.connect(c.destination)
    this.effects = this.gain(volume.effects, out)
    this.music = this.gain(volume.music * 0.5, out)
    this.layers = [0.9, 0, 0, 0].map((v) => this.gain(v, this.music))
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.rain = this.gain(0.09, this.effects)
    this.loop(this.filter('highpass', 900, this.filter('lowpass', 6500, this.rain)))
    this.rails = this.gain(0, this.effects)
    this.railTone = this.filter('lowpass', 160, this.rails)
    this.loop(this.railTone)
    this.hum = this.gain(0, this.effects)
    for (const f of [58, 87.5]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(this.hum); o.start() }
  }

  /** Browsers only allow sound after the first key or touch. */
  wake = () => { if (this.context.state !== 'running') this.pause(false) }
  setVolume(v: { music: number; effects: number }) { this.effects.gain.value = v.effects; this.music.gain.value = v.music * 0.5 }
  pause(isPaused: boolean) { if (this.context.state !== 'closed') (isPaused ? this.context.suspend() : this.context.resume()).catch(() => { /* It was closed in this moment. */ }) }
  dispose() { if (this.context.state !== 'closed') void this.context.close() }

  private gain(value: number, to: AudioNode) { const g = this.context.createGain(); g.gain.value = value; g.connect(to); return g }
  private filter(type: BiquadFilterType, frequency: number, to: AudioNode) { const f = this.context.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.connect(to); return f }
  private loop(to: AudioNode) { const s = this.context.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(to); s.start() }

  /** One tone that fades out. bend is the frequency it slides to. */
  private tone(frequency: number, { at = 0, length = 0.2, volume = 0.2, type = 'sine' as OscillatorType, bend = 0, to = this.effects as AudioNode, attack = 0.004 } = {}) {
    const c = this.context, t = c.currentTime + at
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(frequency, t)
    if (bend) o.frequency.exponentialRampToValueAtTime(bend, t + length)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(to)
    o.start(t)
    o.stop(t + length + 0.05)
  }
  private hiss(type: BiquadFilterType, frequency: number, { at = 0, length = 0.2, volume = 0.3, bend = 0, to = this.effects as AudioNode } = {}) {
    const c = this.context, t = c.currentTime + at
    const s = c.createBufferSource()
    s.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(frequency, t)
    if (bend) f.frequency.exponentialRampToValueAtTime(bend, t + length)
    const g = c.createGain()
    g.gain.setValueAtTime(volume, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(to)
    s.start(t, Math.random() * 2, length + 0.1)
  }

  thunder() {
    this.hiss('lowpass', 900, { at: 0.25, length: 0.5, volume: 0.5, bend: 120 })
    this.hiss('lowpass', 220, { at: 0.4, length: 2.8, volume: 0.75, bend: 50 })
  }
  ringBell() {
    const shape = { 'bell-temple': [[1, 2.2], [2.1, 1.6], [2.9, 1.2], [4.3, 0.7]], 'bell-bicycle': [[1, 0.35], [2.7, 0.3]] }[this.bell] ?? [[1, 0.8], [2.4, 0.5], [4.1, 0.3], [5.6, 0.2]]
    const base = this.bell === 'bell-temple' ? 523 : this.bell === 'bell-bicycle' ? 2090 : 880
    for (const again of this.bell === 'bell-bicycle' ? [0, 0.09, 0.18] : [0, 0.17]) for (const [part, length] of shape as [number, number][]) this.tone(base * part, { at: again, length, volume: 0.16 / part })
    if (this.horn === 'horn-bulb') { this.tone(310, { at: 0.3, length: 0.18, type: 'sawtooth', volume: 0.12 }); this.tone(230, { at: 0.5, length: 0.24, type: 'sawtooth', volume: 0.12 }) }
    if (this.horn === 'horn-conch') this.tone(392, { at: 0.3, length: 1.3, type: 'triangle', volume: 0.16, bend: 415, attack: 0.2 })
  }

  play(e: GameEvent) {
    const H = Happened
    switch (e.type) {
      case H.Bell: return this.ringBell()
      case H.Grab: return this.tone(420, { length: 0.08, bend: 620, volume: 0.14 })
      case H.Throw: return this.hiss('bandpass', 900, { length: 0.18, volume: 0.16, bend: 2200 })
      case H.Caught: return this.tone(660, { length: 0.1, volume: 0.18 })
      case H.Miss: return this.tone(260, { length: 0.16, bend: 150, type: 'triangle', volume: 0.22 })
      case H.Notch: this.hiss('highpass', 2400, { length: 0.04, volume: 0.25 }); return this.tone(180 + e.value * 70, { length: 0.1, type: 'square', volume: 0.05 })
      case H.DoorsOpen: case H.DoorsClose: this.hiss('bandpass', 500, { length: 0.35, volume: 0.22, bend: 300 }); return this.tone(110, { at: 0.3, length: 0.12, type: 'triangle', volume: 0.3 })
      case H.PoleOff: this.hiss('highpass', 3000, { length: 0.35, volume: 0.35 }); return this.tone(300, { length: 0.5, bend: 70, type: 'sawtooth', volume: 0.1 })
      case H.PoleOn: this.tone(98, { length: 0.12, type: 'square', volume: 0.12 }); return this.chime([0, 7, 12])
      case H.PoleMiss: return this.hiss('highpass', 3500, { length: 0.12, volume: 0.28 })
      case H.FuseBlown: this.hiss('bandpass', 1800, { length: 0.16, volume: 0.6 }); return this.tone(420, { length: 0.9, bend: 45, type: 'triangle', volume: 0.24 })
      case H.FuseFitted: return this.chime([4, 7, 12])
      case H.Filled: return this.tone(240, { length: 0.2, bend: 560, volume: 0.2 })
      case H.Emptied: return this.hiss('lowpass', 1800, { length: 0.45, volume: 0.35, bend: 400 })
      case H.Splash: return this.hiss('lowpass', 2600, { length: 0.6, volume: 0.6, bend: 300 })
      case H.Ticket: this.tone(1320, { length: 0.07, volume: 0.12 }); return this.tone(1760, { at: 0.07, length: 0.16, volume: 0.12 })
      case H.Umbrella: case H.Calmed: return this.chime([7, 12])
      case H.Hit: this.hiss('lowpass', 700, { length: 0.6, volume: 0.9, bend: 80 }); return this.tone(90, { length: 0.4, bend: 35, volume: 0.5 })
      case H.Bend: return this.tone(1500, { length: 0.5, bend: 1150, type: 'sawtooth', volume: 0.05 })
      case H.Cleared: return e.value === 3 ? (this.tone(150, { length: 0.9, bend: 260, type: 'sawtooth', volume: 0.08 })) : this.chime([0, 5])
      case H.Freed: case H.Rescue: case H.GhostHelp: return this.chime([0, 4, 7, 12])
      case H.Stall: return this.tone(130, { length: 1.2, bend: 30, type: 'sawtooth', volume: 0.16 })
      case H.Fed: case H.Moo: this.tone(165, { length: 0.9, bend: 120, type: 'sawtooth', volume: 0.1, attack: 0.15 }); return this.tone(247, { length: 0.9, bend: 180, type: 'triangle', volume: 0.09, attack: 0.15 })
      case H.Trouble: return this.tone(440, { length: 0.3, volume: 0.12, bend: 392, type: 'triangle' })
      case H.DipStart: return this.tone(120, { length: 1, bend: 52, type: 'triangle', volume: 0.3 })
      case H.DipEnd: return this.tone(60, { length: 0.6, bend: 120, type: 'triangle', volume: 0.25 })
      case H.Leak: return [0, 0.22, 0.4].forEach((at) => this.tone(900, { at, length: 0.09, bend: 1500, volume: 0.12 }))
      case H.Gust: return this.hiss('bandpass', 500, { length: 1, volume: 0.35, bend: 1300 })
      case H.GustCaught: return this.chime([7, 11])
      case H.Knock: return this.tone(190, { length: 0.18, bend: 90, volume: 0.3 })
      case H.GhostHello: return [0, 0.3].forEach((at, i) => this.tone(520 + i * 90, { at, length: 1.1, volume: 0.09, bend: 500 + i * 100, attack: 0.25 }))
      case H.GhostSeated: return this.chime([2, 5, 9, 14])
      case H.Boarded: case H.Left: return this.tone(150, { length: 0.07, volume: 0.16 })
      case H.MissedStop: return this.tone(330, { length: 0.5, bend: 220, type: 'triangle', volume: 0.2 })
      case H.StopReached: return this.chime([0, 7])
      case H.Over: return e.value === 1 ? [0, 4, 7, 12, 16].forEach((n, i) => this.tone(NOTE(n + 12), { at: i * 0.14, length: 0.9, volume: 0.18, type: 'triangle' })) : [7, 4, 0, -5].forEach((n, i) => this.tone(NOTE(n), { at: i * 0.26, length: 0.8, volume: 0.18, type: 'triangle' }))
      default:
    }
  }
  private chime(steps: number[]) { steps.forEach((n, i) => this.tone(NOTE(n + 12), { at: i * 0.07, length: 0.35, volume: 0.13, type: 'triangle' })) }

  /** Called for each frame. The rails follow the speed, and the tune follows the trouble. */
  update(s: State) {
    const c = this.context
    const soon = c.currentTime + 0.1
    this.rails.gain.setTargetAtTime(Math.min(0.5, s.speed * 0.07), soon, 0.1)
    this.railTone.frequency.setTargetAtTime(110 + s.speed * 28, soon, 0.1)
    this.hum.gain.setTargetAtTime(hasPower(s) && !s.stall ? 0.012 + s.speed * 0.004 : 0, soon, 0.12)
    this.rain.gain.setTargetAtTime(0.07 + s.difficulty * 0.035, soon, 0.5)
    const joint = Math.floor(s.pos / 6)
    if (joint !== this.lastJoint) { this.lastJoint = joint; if (s.speed > 0.5) for (const at of [0, 0.11]) this.hiss('lowpass', 340, { at, length: 0.07, volume: 0.32 }) }
    const problems = findProblems(s).reduce((n, p) => n + (p.severe ? 1.5 : 1), 0) + (s.timeLeft < 60 ? 1 : 0)
    this.trouble += (problems - this.trouble) * 0.01
    ;[0.9, this.trouble > 0.7 ? 0.8 : 0.25, this.trouble > 1.6 ? 0.8 : 0, this.trouble > 2.6 ? 0.8 : 0].forEach((v, i) => this.layers[i]!.gain.setTargetAtTime(v, soon, 0.8))
    this.compose()
  }

  private compose() {
    const c = this.context
    if (c.state !== 'running') return
    const sixteenth = 60 / (92 + Math.min(4, this.trouble) * 5) / 4
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05
    while (this.nextNote < c.currentTime + 0.15) {
      const at = this.nextNote - c.currentTime, n = this.beat
      const [ground, pluck, high, drums] = this.layers as [GainNode, GainNode, GainNode, GainNode]
      const bass = BASS[Math.floor(n / 8) % BASS.length]!
      if (n % 8 === 0) this.tone(NOTE(bass - 24), { at, length: sixteenth * 7, volume: 0.32, type: 'triangle', to: ground, attack: 0.03 })
      if (n % 32 === 0) for (const step of [0, 7]) this.tone(NOTE(step - 12), { at, length: sixteenth * 30, volume: 0.05, type: 'sawtooth', to: ground, attack: 0.8 })
      const note = TUNE[n % TUNE.length]
      if (note !== null && note !== undefined) {
        this.tone(NOTE(note), { at, length: 0.55, volume: 0.2, type: 'triangle', to: pluck })
        this.tone(NOTE(note + 12), { at, length: 0.25, volume: 0.05, type: 'sawtooth', to: pluck })
        if (n % 4 === 0) this.tone(NOTE(note + 24), { at: at + sixteenth, length: 0.3, volume: 0.08, to: high })
      }
      if (n % 2 === 0) this.tone(NOTE([0, 7, 12, 7][(n / 2) % 4]! + 12), { at, length: 0.12, volume: 0.06, type: 'square', to: high })
      // A hand drum: a low stroke that bends, and dry taps.
      if (n % 16 === 0 || n % 16 === 10) this.tone(120, { at, length: 0.3, bend: 72, volume: 0.45, to: drums })
      if (n % 4 === 2 || n % 16 === 13) this.hiss('bandpass', 1500, { at, length: 0.05, volume: 0.24, to: drums })
      this.nextNote += sixteenth
      this.beat++
    }
  }
}
