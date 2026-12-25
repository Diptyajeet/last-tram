import type { Input, State, Target } from '@last-tram/sim'
import { Button } from '@last-tram/sim'
import type { KeyName, Settings } from '@/lib/settings'

const ARROWS: Record<string, KeyName> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'action' }

/** Keyboard, gamepad and touch, turned into the one kind of input that the rules know. */
export class Controls {
  private readonly held = new Set<KeyName>()
  /** Buttons that were pressed since the last step. A very short tap must not get lost. */
  private tapped = 0
  /** Direction and buttons of the touch controls. */
  readonly touch = { x: 0, y: 0, buttons: 0 }
  private pad = { buttons: 0, chat: false }
  /** With "tap once instead of holding", this job goes on by itself. */
  private auto: { job: number; index: number } | null = null
  private target: Target | null = null
  /** Names of the last kind of device, so prompts show the right button. */
  device: 'keys' | 'pad' | 'touch' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  onChat: (() => void) | null = null
  onPhrase: ((n: number) => void) | null = null
  onMenu: (() => void) | null = null
  isPaused = false

  constructor(private readonly settings: Settings) {
    addEventListener('keydown', this.down)
    addEventListener('keyup', this.up)
    addEventListener('blur', this.clear)
  }
  dispose() {
    removeEventListener('keydown', this.down)
    removeEventListener('keyup', this.up)
    removeEventListener('blur', this.clear)
  }

  private nameOf(code: string): KeyName | undefined {
    return (Object.entries(this.settings.keys).find(([, c]) => c === code)?.[0] as KeyName | undefined) ?? ARROWS[code]
  }
  private readonly down = (e: KeyboardEvent) => {
    if (e.code === 'Escape') { e.preventDefault(); return this.onMenu?.() }
    if (this.isPaused || e.ctrlKey || e.metaKey || e.altKey) return
    // Buttons and links on the page keep their own keys.
    if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, dialog') && (e.code === 'Enter' || e.code === 'Space')) return
    if (/^Digit[1-8]$/.test(e.code)) return this.onPhrase?.(Number(e.code[5]) - 1)
    const name = this.nameOf(e.code)
    if (!name) return
    e.preventDefault()
    this.device = 'keys'
    if (e.repeat) return
    if (name === 'chat') return this.onChat?.()
    this.held.add(name)
    if (name === 'action') this.press(Button.Action)
    if (name === 'alt') this.press(Button.Alt)
  }
  private readonly up = (e: KeyboardEvent) => { const name = this.nameOf(e.code); if (name) this.held.delete(name) }
  readonly clear = () => { this.held.clear(); this.auto = null; Object.assign(this.touch, { x: 0, y: 0, buttons: 0 }) }

  /** Also called by the touch buttons. */
  press(button: number) {
    this.tapped |= button
    if (button !== Button.Action || !this.settings.tapToHold) return
    if (this.auto) this.auto = null
    else if (this.target && this.target.seconds !== 0) this.auto = { job: this.target.job, index: this.target.index }
  }

  private readPad(): { x: number; y: number; buttons: number } {
    const pad = navigator.getGamepads?.().find((p) => p?.connected)
    if (!pad) return { x: 0, y: 0, buttons: 0 }
    const is = (n: number) => pad.buttons[n]?.pressed ?? false
    const dead = (v: number | undefined) => (Math.abs(v ?? 0) < 0.22 ? 0 : v!)
    const x = is(14) ? -1 : is(15) ? 1 : dead(pad.axes[0])
    const y = is(12) ? -1 : is(13) ? 1 : dead(pad.axes[1])
    const buttons = (is(0) ? Button.Action : 0) | (is(1) || is(2) ? Button.Alt : 0)
    if (x || y || buttons) this.device = 'pad'
    for (const b of [Button.Action, Button.Alt]) if (buttons & b && !(this.pad.buttons & b)) this.press(b)
    if (is(3) && !this.pad.chat) this.onChat?.()
    this.pad = { buttons, chat: is(3) }
    return { x, y, buttons }
  }

  /** Read once for each step of the rules. */
  read = (own: State | null, me: number): Input => {
    if (this.isPaused) return { mx: 0, mz: 0, buttons: 0 }
    const pad = this.readPad()
    const key = (name: KeyName) => (this.held.has(name) ? 1 : 0)
    let x = key('right') - key('left') + pad.x + this.touch.x
    let y = key('down') - key('up') + pad.y + this.touch.y
    const length = Math.hypot(x, y)
    if (length > 1) { x /= length; y /= length }
    // Eight directions and three speeds are enough, and need far fewer messages than every small move of a thumb.
    const round = (v: number) => Math.max(-8, Math.min(8, Math.round((v * 8) / 3) * 3))
    let buttons = pad.buttons | this.touch.buttons | (key('action') ? Button.Action : 0) | (key('alt') ? Button.Alt : 0) | this.tapped
    this.tapped = 0
    if (this.settings.tapToHold) {
      if (this.auto && (length > 0.3 || own?.players[me]?.lock || this.target?.job !== this.auto.job)) this.auto = null
      if (this.auto) buttons |= Button.Action
    }
    return { mx: round(x), mz: round(y), buttons }
  }
  look(target: Target | null) { this.target = target }
  get isAuto() { return this.auto !== null }
}
