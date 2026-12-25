/** The keys are KeyboardEvent.code values, so they mean places on the keyboard and not letters. */
export const DEFAULT_KEYS = { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', action: 'Space', alt: 'KeyE', chat: 'KeyQ' }
export type KeyName = keyof typeof DEFAULT_KEYS

export interface Settings {
  music: number
  effects: number
  quality: 'auto' | 'low' | 'medium' | 'high'
  flashes: 'auto' | 'full' | 'reduced'
  shake: number
  textSize: 'normal' | 'large' | 'largest'
  captions: boolean
  tapToHold: boolean
  slowPractice: boolean
  keys: Record<KeyName, string>
}

export const DEFAULT_SETTINGS: Settings = {
  music: 0.6, effects: 0.8, quality: 'auto', flashes: 'auto', shake: 1, textSize: 'normal', captions: false, tapToHold: false, slowPractice: false, keys: DEFAULT_KEYS,
}
