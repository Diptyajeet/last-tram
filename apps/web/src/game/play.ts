import { SIGN_FONT, Stage, type Quality, type StageLook } from '@last-tram/scene'
import { Bot } from '@last-tram/bots'
import type { GameEvent, State } from '@last-tram/sim'
import { findTarget, Happened, Job } from '@last-tram/sim'
import type { Settings } from '@/lib/settings'
import { Hud } from './hud'
import { Controls } from './input'
import type { Session } from './session'
import { openSound } from './sound'

export interface GameOptions {
  root: HTMLElement
  session: Session
  settings: Settings
  names: string[]
  looks: (StageLook | null)[]
  tram: { paint: string; bell: string; horn: string }
  route: number
  isPractice: boolean
  /** A bot plays for you. Used by automated tests and to record pictures. */
  isAuto: boolean
  onOver: () => void
  onMenu: () => void
}
export interface Game { session: Session; dispose(): void; setPaused(isPaused: boolean): void; bubble(slot: number, phrase: number): void; stats: { frames: number; worst: number; quality: Quality } }

const SAVED_QUALITY = 'last-tram-quality'
function chooseQuality(wanted: Settings['quality']): Quality {
  if (wanted !== 'auto') return wanted
  const saved = localStorage.getItem(SAVED_QUALITY)
  if (saved === 'low' || saved === 'medium' || saved === 'high') return saved
  return matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency <= 4 ? 'low' : 'medium'
}

/** Which job a finished action belongs to, for the first-run hints. */
const JOB_OF: Partial<Record<number, number>> = { [Happened.PoleOn]: Job.Pole, [Happened.FuseFitted]: Job.FitFuse, [Happened.Filled]: Job.Fill, [Happened.Emptied]: Job.Empty, [Happened.Bell]: Job.Bell, [Happened.DoorsOpen]: Job.Doors, [Happened.Ticket]: Job.Ticket, [Happened.Umbrella]: Job.GiveUmbrella, [Happened.Calmed]: Job.Calm, [Happened.Fed]: Job.Feed, [Happened.GustCaught]: Job.Catch, [Happened.GhostSeated]: Job.Ghost, [Happened.Notch]: Job.Controller }

/** Runs the game screen until dispose is called. React only gives it a place on the page. */
export async function startGame(options: GameOptions): Promise<Game> {
  const { root, session, settings } = options
  // The signs in the street are painted once, so the letters must be there first.
  await Promise.all([document.fonts.load(`700 40px ${SIGN_FONT}`, 'শেষ ট্রাম'), document.fonts.load(`700 40px ${SIGN_FONT}`, 'LAST')]).catch(() => {})
  const canvas = document.createElement('canvas')
  canvas.className = 'game-canvas'
  const quality = chooseQuality(settings.quality)
  const reduceFlashes = settings.flashes === 'reduced' || (settings.flashes === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const stage = new Stage({ canvas, quality, looks: options.looks, paint: options.tram.paint, route: options.route, me: session.me, reduceFlashes, shake: settings.shake })
  const controls = new Controls(settings)
  const sound = openSound(settings, options.tram.bell, options.tram.horn)
  const hud = new Hud({ names: options.names, settings, controls, isPractice: options.isPractice, onSay: (n) => { session.say(n); if (options.isPractice) hud.bubble(session.me, n) }, onMenu: options.onMenu })
  controls.onMenu = options.onMenu
  root.append(canvas, hud.root)
  root.dataset.reduceFlashes = String(reduceFlashes)

  const wakeSound = () => sound?.wake()
  // A finger only counts for the browser when it is lifted.
  const wakers = ['pointerdown', 'pointerup', 'keydown'] as const
  for (const name of wakers) addEventListener(name, wakeSound)
  stage.onLightning = () => { sound?.thunder(); hud.thunder() }

  let own: State | null = null
  const onEvents = (events: GameEvent[]) => {
    for (const e of events) {
      sound?.play(e)
      hud.happened(e)
      if (own) stage.show(e, own)
      const job = JOB_OF[e.type]
      if (job && e.player === session.me) hud.learned(job)
      if (e.type === Happened.Over) options.onOver()
    }
  }
  session.onEvents = onEvents
  const fit = () => stage.resize(root.clientWidth, root.clientHeight)
  const observer = new ResizeObserver(fit)
  observer.observe(root)
  fit()

  const pilot = options.isAuto ? new Bot({ seed: session.me + 7, skill: 0.9 }) : null
  let last = performance.now()
  let handle = 0
  let isPaused = false
  let slowTime = 0, measured = 0, scale = 1
  const stats = { frames: 0, worst: 0, quality }
  const loop = (now: number) => {
    handle = requestAnimationFrame(loop)
    const seconds = Math.min(0.25, (now - last) / 1000)
    last = now
    if (isPaused) return
    session.update(seconds, () => (pilot && own ? pilot.play(own, session.me) : controls.read(own, session.me)))
    const frame = session.frame(now / 1000)
    if (!frame) return
    own = frame.own
    const target = findTarget(own, session.me)
    controls.look(target)
    stage.render(frame.state, own, seconds)
    hud.update(frame.state, own, target, stage, session.me)
    sound?.update(frame.state)
    stats.frames++
    if (stats.frames > 30) stats.worst = Math.max(stats.worst, seconds)
    adapt(seconds)
  }
  /** When a computer is too slow, fewer pixels are drawn, and next time a simpler picture is chosen. */
  const adapt = (seconds: number) => {
    if (settings.quality !== 'auto' || document.hidden) return
    measured++
    slowTime += seconds
    if (measured < 90) return
    const average = slowTime / measured
    measured = slowTime = 0
    if (average > 1 / 42 && scale > 0.6) { scale *= 0.85; stage.setPixels(scale) }
    else if (average > 1 / 30) localStorage.setItem(SAVED_QUALITY, quality === 'high' ? 'medium' : 'low')
  }
  handle = requestAnimationFrame(loop)

  return {
    session,
    stats,
    setPaused(value) { isPaused = value && session.canPause; controls.isPaused = value; controls.clear(); if (session.canPause) sound?.pause(value); last = performance.now() },
    bubble: (slot, phrase) => hud.bubble(slot, phrase),
    dispose() {
      cancelAnimationFrame(handle)
      observer.disconnect()
      // A newer screen may have taken over already.
      if (session.onEvents === onEvents) session.onEvents = null
      for (const name of wakers) removeEventListener(name, wakeSound)
      controls.dispose()
      sound?.dispose()
      stage.dispose()
      canvas.remove()
      hud.root.remove()
    },
  }
}
