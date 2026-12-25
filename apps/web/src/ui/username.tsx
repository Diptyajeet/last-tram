'use client'
import { useState } from 'react'
import { ask } from '@/lib/api'
import { text } from '@/text'
import { Button, Problem } from './parts'
import { usePlayer, useTask } from './player'

export function Username() {
  const t = text.me
  const { player, refresh } = usePlayer()
  const { isBusy, problem, run } = useTask()
  const [name, setName] = useState(player?.username ?? '')
  const [isSaved, setSaved] = useState(false)
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await ask('username', { name: name.trim() }); await refresh() }).then(setSaved) }}>
      <label className="field grow">{t.username}<input required minLength={3} maxLength={16} value={name} onChange={(e) => { setName(e.target.value); setSaved(false) }} autoComplete="off" spellCheck={false} aria-describedby="username-hint" /></label>
      <Button type="submit" disabled={isBusy}>{isSaved ? t.saved : t.save}</Button>
      <p id="username-hint" className="w-full text-sm">{t.usernameHint}</p>
      <Problem>{problem}</Problem>
    </form>
  )
}
