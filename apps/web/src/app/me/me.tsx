'use client'
import { useEffect, useRef, useState } from 'react'
import { ask } from '@/lib/api'
import { ACHIEVEMENTS, START_LOOK } from '@/lib/catalog'
import type { OutputOf } from '@/server/api'
import { fill, text } from '@/text'
import { Button, Lanterns, Page, Problem } from '@/ui/parts'
import { usePlayer, useTask } from '@/ui/player'
import { Portrait } from '@/ui/portrait'
import { SignIn, SignOut } from '@/ui/sign-in'
import { Username } from '@/ui/username'

export function MyTicket() {
  const t = text.me
  const { me, player, refresh } = usePlayer()
  const { isBusy, problem, run } = useTask()
  const [runs, setRuns] = useState<OutputOf<'history'> | null>(null)
  const sure = useRef<HTMLDialogElement>(null)
  const id = player?.id
  useEffect(() => { if (id) ask('history', {}).then(setRuns).catch(() => setRuns([])) }, [id])
  if (!me) return <Page title={t.title}><p className="ticket">{text.loading}</p></Page>
  if (!player) return <Page title={t.title}><div className="ticket space-y-4"><p>{t.empty}</p><SignIn /></div></Page>

  const download = () => run(async () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(await ask('exportData', {}), null, 2)], { type: 'application/json' }))
    link.download = 'last-tram.json'
    link.click()
    URL.revokeObjectURL(link.href)
  })
  return (
    <Page title={t.title} wide>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <section className="ticket flex gap-5">
            <Portrait look={player.worn ?? START_LOOK} size={90} />
            <div className="grow space-y-2">
              <h2>{player.name}</h2>
              <p>{fill(t.level, player.level)} · {fill(text.wardrobe.coins, player.coins)}</p>
              <progress className="xp" max={player.needed} value={player.into} aria-label={fill(t.next, player.into, player.needed)} />
              <p className="text-sm">{fill(t.next, player.into, player.needed)}</p>
              <p>{t.runs}: <b>{player.runs}</b> · {t.wins}: <b>{player.wins}</b></p>
            </div>
          </section>
          <section className="ticket space-y-3">{player.isSignedIn ? <><Username /><SignOut /></> : <><p>{text.signIn.guest}</p><SignIn /></>}</section>
          <section className="ticket"><h2>{t.achievements}</h2>
            <ul className="stamps">{ACHIEVEMENTS.map((a) => { const has = player.achievements.includes(a); const [name, how] = text.stamps[a]!; return <li key={a} className={has ? 'has' : ''}><b>{name}</b><span>{how}</span>{has && <span className="sr-only">{text.yes}</span>}</li> })}</ul>
          </section>
        </div>
        <div className="space-y-6">
          <section className="ticket"><h2>{t.history}</h2>
            {runs?.length === 0 && <p>{t.noRuns}</p>}
            <ul className="history">
              {runs?.map((r) => (
                <li key={r.id}>
                  <p className="flex justify-between gap-3"><b>{text.routes[r.route]}, {text.difficulties[r.difficulty]}</b><b>{r.score.toLocaleString('en-IN')}</b></p>
                  <p className="flex justify-between gap-3"><span>{text.over[r.over]}</span><Lanterns count={r.lanterns} label={fill(text.result.lanterns, r.lanterns)} /></p>
                  <p className="text-sm">{r.crew.length ? fill(t.crew, r.crew.map((c) => c ?? t.former).join(', ')) : t.alone} · +{r.coins} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
                </li>
              ))}
            </ul>
          </section>
          <section className="ticket space-y-3"><h2>{t.data}</h2>
            <div className="flex flex-wrap gap-3"><Button disabled={isBusy} onClick={download}>{t.download}</Button><Button look="quiet" onClick={() => sure.current?.showModal()}>{t.remove}</Button></div>
            <Problem>{problem}</Problem>
          </section>
        </div>
      </div>
      <dialog ref={sure} className="ticket pause" aria-labelledby="sure"><h2 id="sure">{t.remove}</h2><p className="my-4">{t.removeAsk}</p>
        <div className="flex flex-wrap gap-3">
          <Button look="stamp" onClick={() => sure.current?.close()}>{t.removeNo}</Button>
          <Button disabled={isBusy} onClick={() => run(async () => { await ask('deleteAccount', { sure: true }); sure.current?.close(); await refresh() })}>{t.removeYes}</Button>
        </div>
      </dialog>
    </Page>
  )
}
