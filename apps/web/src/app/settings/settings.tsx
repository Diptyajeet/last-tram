'use client'
import { useState } from 'react'
import { keyLabel } from '@/lib/keys'
import { DEFAULT_KEYS, type KeyName } from '@/lib/settings'
import { text } from '@/text'
import { Button, Choice, Page, Problem } from '@/ui/parts'
import { usePlayer } from '@/ui/player'

const options = <T extends string>(names: Record<T, string>) => (Object.entries(names) as [T, string][]).map(([value, label]) => ({ value, label }))

export function SettingsForm() {
  const t = text.settings
  const { settings, saveSettings, player } = usePlayer()
  const [waiting, setWaiting] = useState<KeyName | null>(null)
  const [problem, setProblem] = useState('')
  const set = (change: Partial<typeof settings>) => saveSettings({ ...settings, ...change })

  const slider = (name: 'music' | 'effects' | 'shake', label: string) => (
    <label className="slider">{label}<input type="range" min={0} max={100} step={5} value={Math.round(settings[name] * 100)} onChange={(e) => set({ [name]: Number(e.target.value) / 100 })} /><output>{Math.round(settings[name] * 100)}</output></label>
  )
  const check = (name: 'captions' | 'tapToHold' | 'slowPractice', label: string) => <label className="check"><input type="checkbox" checked={settings[name]} onChange={(e) => set({ [name]: e.target.checked })} />{label}</label>
  // Safari does not focus a button that is clicked, and without the focus no key would arrive here.
  const takeKey = (name: KeyName, e: React.KeyboardEvent) => {
    if (waiting !== name) return
    // Tab must always lead on, or the keyboard would be trapped here.
    if (e.code === 'Tab' || e.code === 'Escape') return setWaiting(null)
    e.preventDefault()
    const isUsed = Object.entries(settings.keys).some(([other, code]) => other !== name && code === e.code)
    setProblem(isUsed ? t.keyUsed : '')
    if (isUsed) return
    set({ keys: { ...settings.keys, [name]: e.code } })
    setWaiting(null)
  }
  return (
    <Page title={t.title}>
      <div className="space-y-6">
        <section className="ticket space-y-3"><h2>{t.sound}</h2>{slider('music', t.music)}{slider('effects', t.effects)}</section>
        <section className="ticket space-y-4"><h2>{t.picture}</h2>
          <Choice label={t.quality} value={settings.quality} onChange={(quality) => set({ quality })} options={options(t.qualities)} />
          <Choice label={t.flashes} value={settings.flashes} onChange={(flashes) => set({ flashes })} options={options(t.flashOptions)} />
          {slider('shake', t.shake)}
        </section>
        <section className="ticket space-y-4"><h2>{t.reading}</h2>
          <Choice label={t.textSize} value={settings.textSize} onChange={(textSize) => set({ textSize })} options={options(t.textSizes)} />
          {check('captions', t.captions)}
        </section>
        <section className="ticket space-y-4"><h2>{t.playing}</h2>{check('tapToHold', t.tapToHold)}{check('slowPractice', t.slow)}</section>
        <section className="ticket space-y-3"><h2>{t.keys}</h2>
          <ul className="keys">
            {(Object.keys(DEFAULT_KEYS) as KeyName[]).map((name) => (
              <li key={name}><span>{t.keyNames[name]}</span><button type="button" className="hud-key" aria-label={`${t.keyNames[name]}: ${waiting === name ? t.pressKey : keyLabel(settings.keys[name])}`} onClick={(e) => { e.currentTarget.focus(); setWaiting(name) }} onBlur={() => setWaiting(null)} onKeyDown={(e) => takeKey(name, e)}>{waiting === name ? t.pressKey : keyLabel(settings.keys[name])}</button></li>
            ))}
          </ul>
          <Problem>{problem}</Problem>
          <Button look="quiet" onClick={() => set({ keys: DEFAULT_KEYS })}>{t.resetKeys}</Button>
        </section>
        {player?.isSignedIn && <section className="ticket"><h2>{t.people}</h2><label className="check"><input type="checkbox" checked={player.hidden} onChange={(e) => saveSettings(settings, e.target.checked)} />{t.hidden}</label></section>}
      </div>
    </Page>
  )
}
