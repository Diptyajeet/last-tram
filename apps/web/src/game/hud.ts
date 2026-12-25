import { PLAYER_MARKS, type Stage } from '@last-tram/scene'
import type { GameEvent, State, Target } from '@last-tram/sim'
import { bendAt, Button, findProblems, Happened, isAtStop, Job, ROUTES, stillBoarding, Trouble } from '@last-tram/sim'
import { keyLabel } from '@/lib/keys'
import type { Settings } from '@/lib/settings'
import { fill, text } from '@/text'
import type { Controls } from './input'

type Props = Record<string, string>
/** Makes one element. The panel on top of the game is plain DOM, so it never waits for React. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', content: string | Node[] = '', attributes: Props = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = className
  if (typeof content === 'string') e.textContent = content
  else e.append(...content)
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v)
  return e
}
const put = (e: HTMLElement, value: string) => { if (e.textContent !== value) e.textContent = value }


const HINT_TIMES = 3

export interface HudOptions { names: string[]; settings: Settings; controls: Controls; isPractice: boolean; onSay: (phrase: number) => void; onMenu: () => void }

export class Hud {
  readonly root = el('div', 'hud')
  private readonly clock = el('div', 'hud-clock', '11:40')
  private readonly line = el('div', 'hud-line')
  private readonly lineTram = el('div', 'hud-line-tram')
  private readonly notice = el('div', 'hud-notice', '', { role: 'status' })
  private readonly meters: Record<'health' | 'water' | 'mood', { bar: HTMLElement; root: HTMLElement }>
  private readonly fares = el('b', '', '0')
  private readonly notches: HTMLElement[]
  private readonly prompt = el('div', 'hud-prompt')
  private readonly chatButton = el('button', 'hud-chat', text.hud.chat, { type: 'button', 'aria-haspopup': 'true' })
  private readonly promptKey = el('kbd', 'hud-key')
  private readonly promptText = el('span')
  private readonly promptHint = el('small')
  private readonly promptBar = el('i', 'hud-progress')
  private readonly pole = el('div', 'hud-pole', [el('i', 'hud-pole-zone'), el('i', 'hud-pole-tip')])
  private readonly arrows = el('div')
  private readonly problems = el('ul', 'hud-problems')
  private readonly captions = el('div', 'hud-captions', '', { 'aria-live': 'polite' })
  private readonly tags: HTMLElement[] = []
  private readonly bubbles: { e: HTMLElement; until: number }[] = []
  private readonly wheel: HTMLElement
  private readonly seen: Record<string, number>
  private lastJob = 0
  private noticeUntil = 0
  private slow = 0
  private readonly actionName = el('span')
  private readonly actionBar = el('i')
  private readonly actionButton: HTMLButtonElement
  private readonly altButton: HTMLButtonElement

  constructor(private readonly options: HudOptions) {
    const t = text.hud
    this.seen = JSON.parse(localStorage.getItem('last-tram-hints') ?? '{}') as Record<string, number>
    const meter = (name: 'health' | 'water' | 'mood') => {
      const bar = el('i')
      const root = el('div', `hud-meter hud-${name}`, [el('span', '', t[name]), el('div', 'hud-bar', [bar])], { role: 'meter', 'aria-label': t[name], 'aria-valuemin': '0', 'aria-valuemax': '100' })
      return { bar, root }
    }
    this.meters = { health: meter('health'), water: meter('water'), mood: meter('mood') }
    this.notches = t.speed.map((name) => el('li', '', name))
    const menu = el('button', 'hud-menu', '☰', { type: 'button', 'aria-label': t.menu })
    menu.onclick = options.onMenu
    const chat = this.chatButton
    chat.onclick = () => this.toggleWheel()
    this.wheel = el('div', 'hud-wheel', text.phrases.map((phrase, i) => {
      const b = el('button', '', [el('kbd', '', String(i + 1)), document.createTextNode(phrase)], { type: 'button' })
      b.onclick = () => { this.say(i) }
      return b
    }), { hidden: '' })
    this.prompt.append(this.promptKey, el('div', '', [this.promptText, this.promptHint]), this.promptBar)
    options.names.forEach((name, i) => { const tag = el('div', 'hud-tag', name); tag.style.color = PLAYER_MARKS[i]!.color; this.tags.push(tag) })

    // Touch controls: a stick wherever the left thumb lands, and two buttons for the right one.
    const stick = el('div', 'touch-stick', [el('i')])
    const pad = el('div', 'touch-pad', [stick])
    this.actionButton = el('button', 'touch-action', '', { type: 'button' })
    this.actionButton.append(this.actionName, this.actionBar)
    this.altButton = el('button', 'touch-alt', t.alt, { type: 'button' })
    this.wireStick(pad, stick)
    this.wireButton(this.actionButton, Button.Action)
    this.wireButton(this.altButton, Button.Alt)

    this.root.append(
      el('div', 'hud-top', [
        el('div', 'hud-left', [this.meters.health.root, this.meters.water.root, this.meters.mood.root, this.problems]),
        el('div', 'hud-board', [this.clock, this.line, this.notice]),
        el('div', 'hud-right', [el('div', 'hud-fares', [el('span', '', t.fares), this.fares]), el('ol', 'hud-notches', this.notches), el('div', 'hud-buttons', [chat, menu])]),
      ]),
      this.arrows, ...this.tags, this.prompt, this.pole, this.captions, this.wheel, el('div', 'touch', [pad, this.altButton, this.actionButton]),
    )
    options.controls.onChat = () => this.toggleWheel()
    options.controls.onPhrase = (n) => this.say(n)
  }

  private wireStick(pad: HTMLElement, stick: HTMLElement) {
    const { touch } = this.options.controls
    let id = -1, x = 0, y = 0
    const knob = stick.firstElementChild as HTMLElement
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      const dx = (e.clientX - x) / 48, dy = (e.clientY - y) / 48, length = Math.max(1, Math.hypot(dx, dy))
      touch.x = dx / length
      touch.y = dy / length
      knob.style.transform = `translate(${touch.x * 34}px, ${touch.y * 34}px)`
    }
    pad.onpointerdown = (e) => {
      if (id !== -1) return
      ;({ pointerId: id, clientX: x, clientY: y } = e)
      try { pad.setPointerCapture(id) } catch { /* A test finger cannot be captured. */ }
      const box = pad.getBoundingClientRect()
      stick.style.left = `${x - box.left}px`
      stick.style.top = `${y - box.top}px`
      stick.classList.add('is-held')
      this.options.controls.device = 'touch'
      move(e)
    }
    pad.onpointermove = move
    pad.onpointerup = pad.onpointercancel = (e) => {
      if (e.pointerId !== id) return
      id = -1
      touch.x = touch.y = 0
      knob.style.transform = ''
      stick.classList.remove('is-held')
      stick.style.left = stick.style.top = ''
    }
  }
  private wireButton(b: HTMLElement, button: number) {
    const { controls } = this.options
    b.onpointerdown = (e) => { e.preventDefault(); controls.device = 'touch'; controls.press(button); controls.touch.buttons |= button; b.classList.add('is-held') }
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => { controls.touch.buttons &= ~button; b.classList.remove('is-held') }
    b.oncontextmenu = (e) => e.preventDefault()
  }

  private toggleWheel() { this.wheel.hidden = !this.wheel.hidden; if (!this.wheel.hidden) (this.wheel.firstElementChild as HTMLElement).focus({ preventScroll: true }) }
  private say(phrase: number) { this.wheel.hidden = true; (document.activeElement as HTMLElement | null)?.blur(); this.options.onSay(phrase) }

  /** A speech bubble over a player. */
  bubble(slot: number, phrase: number) {
    const e = el('div', 'hud-bubble', text.phrases[phrase] ?? '')
    e.style.borderColor = PLAYER_MARKS[slot]!.color
    this.root.append(e)
    this.bubbles[slot]?.e.remove()
    this.bubbles[slot] = { e, until: performance.now() + 2600 }
    this.caption(`${this.options.names[slot] ?? ''}: ${text.phrases[phrase] ?? ''}`)
  }
  private caption(line: string) {
    if (!this.options.settings.captions) return
    const e = el('span', '', line)
    this.captions.append(e)
    while (this.captions.childElementCount > 3) this.captions.firstElementChild!.remove()
    setTimeout(() => e.remove(), 3200)
  }
  thunder() { this.caption(text.captions.thunder!) }

  happened(e: GameEvent) {
    const line = text.captions[e.type]
    if (line) this.caption(line)
    if (e.type === Happened.MissedStop) this.say2(text.hud.passed)
    if (e.type === Happened.Rescue) this.say2(text.hud.rescue)
  }
  private say2(line: string) { put(this.notice, line); this.noticeUntil = performance.now() + 2500 }

  update(state: State, own: State, target: Target | null, stage: Stage, me: number) {
    const now = performance.now()
    this.drawPrompt(own, target, stage, me)
    own.players.forEach((_, i) => {
      const p = (i === me ? own : state).players[i]!
      const tag = this.tags[i]
      const at = stage.project(p.x, 2.42, p.z)
      if (tag) { tag.hidden = !p.on || at.isOff; tag.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)` }
      const bubble = this.bubbles[i]
      if (bubble) {
        if (now > bubble.until) { bubble.e.remove(); delete this.bubbles[i] } else bubble.e.style.transform = `translate(${Math.max(70, Math.min(stage.renderer.domElement.clientWidth - 70, at.x))}px, ${at.y - 20}px) translate(-50%, -100%)`
      }
    })
    this.drawArrows(own, stage)
    // The rest changes slowly, so it is written less often.
    if (now - this.slow < 100) return
    this.slow = now
    this.drawBoard(own, now)
  }

  private drawPrompt(own: State, target: Target | null, stage: Stage, me: number) {
    const p = own.players[me]!
    const { controls, settings } = this.options
    this.actionButton.classList.toggle('is-useful', target !== null)
    put(this.actionName, target ? text.jobs[target.job]! : text.hud.action)
    const done = !target ? 0 : target.seconds < 0 ? (p.held & 1 ? 1 : 0) : p.progress
    this.actionBar.style.transform = this.promptBar.style.transform = `scaleX(${done})`
    const alt = target?.job === Job.Controller && p.item < 0 ? text.slower : text.hud.alt
    put(this.altButton, alt)
    this.altButton.classList.toggle('is-useful', p.item >= 0 || target?.job === Job.Controller)

    this.pole.hidden = target?.job !== Job.Pole
    if (!this.pole.hidden) {
      const phase = own.swing % 1
      const at = stage.project(-9.2, 3.5, 0)
      this.pole.style.transform = `translate(${Math.max(80, at.x)}px, ${at.y}px) translate(-50%, 0)`
      ;(this.pole.lastElementChild as HTMLElement).style.left = `${50 + (phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4) * 50}%`
    }
    this.prompt.hidden = !target || p.stun > 0
    if (!target) { this.lastJob = 0; return }
    if (target.job !== this.lastJob) {
      this.lastJob = target.job
      const times = (this.seen[target.job] ?? 0) + 1
      put(this.promptHint, times <= HINT_TIMES ? text.hints[target.job]! : '')
    }
    // Above your own name, so the two never cover each other.
    const at = stage.project(target.x, 2.75, target.z)
    const width = stage.renderer.domElement.clientWidth
    const half = this.prompt.offsetWidth / 2 + 8
    let bottom = Math.max(150, at.y - 26)
    let right = width
    // The hint never covers the buttons for the menu. It goes to the left of them, or below them on a narrow screen.
    const buttons = this.chatButton.getBoundingClientRect(), height = this.prompt.offsetHeight
    if (bottom - height < buttons.bottom) {
      if (half * 2 < buttons.left) right = buttons.left
      else bottom = buttons.bottom + height + 6
    }
    this.prompt.style.transform = `translate(${Math.round(Math.max(half, Math.min(right - half, at.x)))}px, ${Math.round(bottom)}px) translate(-50%, -100%)`
    put(this.promptKey, controls.device === 'pad' ? 'A' : controls.device === 'touch' ? '●' : keyLabel(settings.keys.action))
    put(this.promptText, text.jobs[target.job]!)

  }
  /** Counts a job that was done, so its hint goes away after a few times. */
  learned(job: number) { this.seen[job] = (this.seen[job] ?? 0) + 1; localStorage.setItem('last-tram-hints', JSON.stringify(this.seen)) }

  private drawArrows(own: State, stage: Stage) {
    const width = stage.renderer.domElement.clientWidth
    const list = findProblems(own).flatMap((p) => { const at = stage.project(p.x, 1.3, p.z); return at.isOff && p.job !== Job.Fill ? [{ ...p, isLeft: at.x < width / 2 }] : [] }).slice(0, 4)
    while (this.arrows.childElementCount < list.length) this.arrows.append(el('div', 'hud-arrow'))
    ;[...this.arrows.children].forEach((node, i) => {
      const e = node as HTMLElement
      const p = list[i]
      e.hidden = !p
      if (!p) return
      e.className = `hud-arrow ${p.isLeft ? 'is-left' : 'is-right'}${p.severe ? ' is-severe' : ''}`
      const distance = p.x > 12 ? ` ${Math.round(p.x - 10)} m` : ''
      put(e, `${p.isLeft ? '◀ ' : ''}${text.problems[p.job] ?? ''}${distance}${p.isLeft ? '' : ' ▶'}`)
      e.style.setProperty('--row', String(i))
    })
  }

  private drawBoard(s: State, now: number) {
    const route = ROUTES[s.route]!
    const total = s.timeLeft + s.tick / 20
    const minutes = Math.min(20, (20 * (s.tick / 20)) / total)
    put(this.clock, s.over === 3 ? '12:00' : `11:${String(40 + Math.floor(minutes)).padStart(2, '0')}`.replace('11:60', '12:00'))
    this.clock.classList.toggle('is-late', s.timeLeft < 60)
    if (!this.line.childElementCount) {
      route.stops.forEach((name, i) => { const stop = el('div', 'hud-stop', [el('span', '', name)]); stop.style.left = `${(100 * route.at[i]!) / route.at[3]}%`; this.line.append(stop) })
      this.line.append(this.lineTram)
    }
    this.lineTram.style.left = `${Math.min(100, (100 * s.pos) / route.at[3])}%`
    const seated = s.seats.filter((p) => p.on)
    const values = { health: s.health, water: s.water, mood: seated.length ? seated.reduce((sum, p) => sum + p.mood, 0) / seated.length : 100 }
    for (const name of ['health', 'water', 'mood'] as const) {
      const { bar, root } = this.meters[name]
      bar.style.transform = `scaleX(${values[name] / 100})`
      root.setAttribute('aria-valuenow', String(Math.round(values[name])))
      root.classList.toggle('is-bad', name === 'water' ? values.water > 45 : values[name] < 35)
    }
    put(this.fares, String(Math.round(s.fares)))
    this.notches.forEach((n, i) => n.classList.toggle('is-on', i === s.notch))

    const list = findProblems(s)
    while (this.problems.childElementCount < list.length) this.problems.append(el('li'))
    ;[...this.problems.children].forEach((node, i) => { const li = node as HTMLElement; li.hidden = !list[i]; if (list[i]) { put(li, text.problems[list[i].job] ?? ''); li.classList.toggle('is-severe', list[i].severe) } })

    if (now < this.noticeUntil) return
    const toStop = route.at[s.stop]! - s.pos
    const name = route.stops[s.stop]!
    const isBend = s.speed > 6.6 && [0, 15, 30, 45].some((d) => bendAt(s, s.pos + d))
    const isFlood = s.notch > 1 && s.track.some((t) => t.kind === Trouble.Flood && t.at - s.pos < 45 && t.at + t.length > s.pos - 20)
    const left = stillBoarding(s)
    this.notice.classList.toggle('is-warning', isBend || isFlood)
    put(this.notice, isBend ? text.hud.bend : isFlood ? text.hud.flood : s.stop < 3 && isAtStop(s) ? (!s.doors && left > 0 ? fill(text.hud.atStop, name) : left > 0 ? fill(text.hud.boarding, name, left) : fill(text.hud.leaveNow, name)) : fill(text.hud.nextStop, name, Math.max(0, Math.round(toStop))))
  }
}
