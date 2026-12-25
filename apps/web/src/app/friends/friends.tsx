'use client'
import { useCallback, useEffect, useState } from 'react'
import { ask } from '@/lib/api'
import type { OutputOf } from '@/server/api'
import { fill, text } from '@/text'
import { Button, Page, Problem } from '@/ui/parts'
import { usePlayer, useTask } from '@/ui/player'
import { SignIn } from '@/ui/sign-in'
import { Username } from '@/ui/username'

export function Friends() {
  const t = text.friends
  const { me, player } = usePlayer()
  const { isBusy, problem, run } = useTask()
  const [all, setAll] = useState<OutputOf<'friends'> | null>(null)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const isReady = Boolean(player?.isSignedIn && player.username)

  const load = useCallback(() => ask('friends', {}).then(setAll), [])
  useEffect(() => {
    if (!isReady) return
    const look = () => { if (!document.hidden) load().catch(() => {}) }
    look()
    const timer = setInterval(look, 30_000)
    return () => clearInterval(timer)
  }, [isReady, load])
  const act = (work: () => Promise<unknown>) => run(async () => { setNote(''); await work(); await load() })

  if (!me) return <Page title={t.title}><p className="ticket">{text.loading}</p></Page>
  if (!isReady) return <Page title={t.title}><div className="ticket space-y-4"><p>{t.needAccount}</p>{player?.isSignedIn ? <Username /> : <SignIn />}</div></Page>

  const list = (title: string, names: string[], actions: (name: string) => React.ReactNode) => names.length > 0 && (
    <section className="ticket"><h2>{title}</h2><ul className="people">{names.map((n) => <li key={n}><b className="grow">{n}</b>{actions(n)}</li>)}</ul></section>
  )
  const act1 = (label: string, who: string, work: () => Promise<unknown>, look: 'stamp' | 'plain' | 'quiet' = 'plain') => <Button look={look} disabled={isBusy} onClick={() => act(work)}>{label}<span className="sr-only"> {who}</span></Button>
  return (
    <Page title={t.title}>
      <div className="space-y-6">
        <form className="ticket flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void act(async () => { await ask('askFriend', { name: name.trim() }); setNote(fill(t.sent, name.trim())); setName('') }) }}>
          <label className="field grow">{t.name}<input required maxLength={16} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} /></label>
          <Button type="submit" look="stamp" disabled={isBusy}>{t.send}</Button>
          <p role="status" className="w-full empty:hidden">{note}</p>
        </form>
        <Problem>{problem}</Problem>
        {list(t.asking, all?.asking ?? [], (n) => <>{act1(t.accept, n, () => ask('answerFriend', { name: n, yes: true }), 'stamp')}{act1(t.decline, n, () => ask('answerFriend', { name: n, yes: false }))}</>)}
        <section className="ticket">
          <h2>{t.title}</h2>
          {all && !all.friends.length && <p>{t.none}</p>}
          <ul className="people">
            {all?.friends.map((f) => (
              <li key={f.name}>
                <span className="grow"><b>{f.name}</b><br /><span className={`presence is-${f.status}`}>{t.status[f.status]}</span> · {fill(text.me.level, f.level)}</span>
                {act1(t.remove, f.name, () => ask('removeFriend', { name: f.name }), 'quiet')}{act1(t.block, f.name, () => ask('block', { name: f.name, on: true }), 'quiet')}
              </li>
            ))}
          </ul>
        </section>
        {list(t.asked, all?.asked ?? [], (n) => act1(t.remove, n, () => ask('removeFriend', { name: n }), 'quiet'))}
        {list(t.blocked, all?.blocked ?? [], (n) => act1(t.unblock, n, () => ask('block', { name: n, on: false }), 'quiet'))}
      </div>
    </Page>
  )
}
