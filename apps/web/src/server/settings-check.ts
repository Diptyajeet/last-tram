import { z } from 'zod'
import { DEFAULT_KEYS, type KeyName, type Settings } from '@/lib/settings'

const share = z.number().min(0).max(1)

/** Settings come from a browser, so they are checked before they are saved. */
export const settingsSchema: z.ZodType<Settings, Settings> = z.object({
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
