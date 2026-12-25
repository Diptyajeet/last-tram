import { z } from 'zod'

/** The keys are KeyboardEvent.code values, so they mean places on the keyboard and not letters. */
export const DEFAULT_KEYS = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', action: 'Space', alt: 'KeyE', chat: 'KeyQ' }
export type KeyName = keyof typeof DEFAULT_KEYS

const share = z.number().min(0).max(1)
export const settingsSchema = z.object({
  music: share, effects: share,
  quality: z.enum(['auto', 'low', 'medium', 'high']),
  flashes: z.enum(['auto', 'full', 'reduced']),
  shake: share,
  textSize: z.enum(['normal', 'large', 'largest']),
  captions: z.boolean(),
  tapToHold: z.boolean(),
  slowPractice: z.boolean(),
  keys: z.object(Object.fromEntries(Object.keys(DEFAULT_KEYS).map((k) => [k, z.string().min(1).max(24)])) as Record<KeyName, z.ZodString>),
})
export type Settings = z.infer<typeof settingsSchema>

export const DEFAULT_SETTINGS: Settings = {
  music: 0.6, effects: 0.8, quality: 'auto', flashes: 'auto', shake: 1, textSize: 'normal', captions: false, tapToHold: false, slowPractice: false, keys: DEFAULT_KEYS,
}
