'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, ask } from '@/lib/api'
import { DEFAULT_SETTINGS, type Settings } from '@/lib/settings'
import type { Me, PlayerView } from '@/server/api'
import { text } from '@/text'

interface PlayerContext {
  /** null until the first answer has arrived. */
  me: Me | null
  player: PlayerView | null
  settings: Settings
  refresh: () => Promise<Me | null>
  saveSettings: (settings: Settings, hidden?: boolean) => void
  isPlaying: boolean
  setPlaying: (isPlaying: boolean) => void
}
const Context = createContext<PlayerContext | null>(null)
export function usePlayer(): PlayerContext {
  const value = useContext(Context)
  if (!value) throw new Error('usePlayer needs a PlayerProvider above it')
  return value
}

const SAVED = 'last-tram-settings'

/** Who is playing, and their settings. A guest without a ticket keeps settings only in the browser. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [isPlaying, setPlaying] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const answer = await ask('me', {})
      setMe(answer)
      const stored = answer.player?.isSignedIn ? answer.player.settings : null
      // The picture quality belongs to this device, and the rest to the player.
      if (stored) setSettings((old) => ({ ...stored, quality: old.quality }))
      return answer
    } catch {
      setMe((old) => old ?? { player: null, signIn: { google: false, test: false } })
      return null
    }
  }, [])

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Settings>
      setSettings({ ...DEFAULT_SETTINGS, ...saved, keys: { ...DEFAULT_SETTINGS.keys, ...saved.keys } })
    } catch { /* Damaged settings are the same as none. */ }
    void refresh()
  }, [refresh])

  useEffect(() => { document.documentElement.dataset.text = settings.textSize }, [settings.textSize])

  const player = me?.player ?? null
  const saveSettings = useCallback((next: Settings, hidden?: boolean) => {
    setSettings(next)
    localStorage.setItem(SAVED, JSON.stringify(next))
    if (player) void ask('settings', { settings: next, hidden: hidden ?? player.hidden }).then(refresh).catch(() => {})
  }, [player, refresh])

  const value = useMemo(() => ({ me, player, settings, refresh, saveSettings, isPlaying, setPlaying }), [me, player, settings, refresh, saveSettings, isPlaying])
  return <Context value={value}>{children}</Context>
}

export const messageOf = (error: unknown) => text.errors[error instanceof ApiError ? error.code : 'broken'] ?? text.errors.broken!

/** Runs one request at a time, and keeps what went wrong for the page to show. */
export function useTask() {
  const [isBusy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const run = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true)
    setProblem('')
    try { await work(); return true } catch (error) { setProblem(messageOf(error)); return false } finally { setBusy(false) }
  }, [])
  return { isBusy, problem, run }
}
