'use client'
import type { Lobby } from '@last-tram/protocol'
import type { Difficulty } from '@last-tram/sim'
import { ROUTES } from '@last-tram/sim'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Game } from '@/game/play'
import { RoomConnection, type RoomView } from '@/game/room'
import { ask } from '@/lib/api'
import { PLAYER_MARKS } from '@/lib/marks'
import { takeTicket } from '@/lib/pass'
import type { OutputOf } from '@/server/api'
import { fill, text } from '@/text'
import { GameScreen } from '@/ui/game-screen'
import { Button, Choice, Page, Problem } from '@/ui/parts'
import { usePlayer, useTask } from '@/ui/player'
import { Portrait } from '@/ui/portrait'
import { ResultTicket } from '@/ui/result'

const NOTHING: RoomView = { status: 'connecting', reason: null, lobby: null, result: null, run: 0 }

export function Room({ code }: { code: string }) {
  const [connection, setConnection] = useState<RoomConnection | null>(null)
  useEffect(() => {
    // The short wait keeps React's double check in development from joining twice.
    let made: RoomConnection | null = null
    const timer = setTimeout(() => { made = new RoomConnection(code, takeTicket(code)); (window as unknown as { room?: RoomConnection }).room = made; setConnection(made) })
    return () => { clearTimeout(timer); made?.leave() }
  }, [code])
  return connection ? <Inside connection={connection} /> : <Waiting line={text.room.connecting} />
}

function Waiting({ line }: { line: string }) { return <Page title={text.room.title}><p role="status" className="ticket">{line}</p></Page> }

function Inside({ connection }: { connection: RoomConnection }) {
  const t = text.room
  const router = useRouter()
  const { refresh, player } = usePlayer()
  const view = useSyncExternalStore(connection.subscribe, connection.getView, () => NOTHING)
  const { lobby, status, result } = view
  const game = useRef<Game | null>(null)
  const [saved, setSaved] = useState<'saving' | 'saved' | 'late'>('saving')
  const runsBefore = useRef<number | null>(null)
  const [playing, setPlaying] = useState<{ run: number; lobby: Lobby } | null>(null)

  // The crew at the start of a run stays on screen until the lobby opens again.
  if (lobby?.phase === 'run' && playing?.run !== view.run) setPlaying({ run: view.run, lobby })
  if (lobby?.phase === 'lobby' && playing) setPlaying(null)

  // A guest gets a ticket by joining, so the name is only known now.
  useEffect(() => { if (status === 'open') void refresh() }, [status, refresh])
  useEffect(() => { if (player && (lobby?.phase === 'lobby' || (lobby?.phase === 'run' && runsBefore.current === null))) runsBefore.current = player.runs }, [player, lobby?.phase])
  useEffect(() => { connection.hear((slot, phrase) => game.current?.bubble(slot, phrase)) }, [connection])

  // The room sends the result to the website, which can take a moment.
  useEffect(() => {
    if (!result) return
    setSaved('saving')
    let isGone = false
    void (async () => {
      // The room tries again after 5, 15 and 60 seconds, so a late result may still arrive while this is on screen.
      for (const [i, seconds] of [0.6, 1.5, 3, 5, 8, 15, 30, 45].entries()) {
        await new Promise((done) => setTimeout(done, seconds * 1000))
        if (isGone) return
        const now = await refresh()
        if (now?.player && now.player.runs > (runsBefore.current ?? now.player.runs - 1)) return setSaved('saved')
        if (i >= 4) setSaved('late')
      }
    })()
    return () => { isGone = true }
  }, [result, refresh])

  const quit = useCallback(() => { connection.leave(); router.push('/') }, [connection, router])

  if (status === 'closed') {
    return (
      <Page title={t.title}>
        <div className="ticket space-y-4">
          <p role="alert">{text.closed[view.reason ?? 'lost'] ?? text.errors[String(view.reason)] ?? text.closed.lost}</p>
          {view.reason === 4006 && <Button look="stamp" onClick={() => location.reload()}>{text.yes}</Button>}
          <div className="flex flex-wrap gap-3"><Button look="stamp" onClick={() => router.push('/')}>{t.back}</Button><Button onClick={() => router.push('/practice')}>{text.home.practice}</Button></div>
        </div>
      </Page>
    )
  }
  if (!lobby) return <Waiting line={t.connecting} />
  if (playing) {
    const crew = playing.lobby.members
    const slots = Math.max(2, ...crew.map((m) => m.slot + 1))
    const at = (slot: number) => crew.find((m) => m.slot === slot)
    const names = Array.from({ length: slots }, (_, i) => at(i)?.name ?? text.hud.bot)
    return (
      <>
        <GameScreen key={playing.run} session={connection} names={names} looks={names.map((_, i) => at(i)?.look ?? null)} tram={playing.lobby.tram} route={playing.lobby.route} isPractice={false}
          onReady={(made) => { game.current = made }} onQuit={quit} onOver={() => {}} hasResult={result !== null} />
        {status === 'reconnecting' && <p role="status" className="line-broken">{t.reconnecting}</p>}
        {result && (
          <ResultTicket result={result} names={names} note={text.result[saved]}>
            <Button look="stamp" onClick={() => connection.send({ type: 'again' })}>{text.result.again}</Button>
            <Button onClick={quit}>{t.leave}</Button>
          </ResultTicket>
        )}
      </>
    )
  }
  if (lobby.phase === 'result') return <Page title={t.title}><div className="ticket"><Button look="stamp" onClick={() => connection.send({ type: 'again' })}>{text.result.again}</Button></div></Page>
  return <Crew connection={connection} lobby={lobby} isLost={status === 'reconnecting'} onLeave={quit} />
}

function Crew({ connection, lobby, isLost, onLeave }: { connection: RoomConnection; lobby: Lobby; isLost: boolean; onLeave: () => void }) {
  const t = text.room
  const [isCopied, setCopied] = useState(false)
  const me = lobby.members.find((m) => m.slot === lobby.you)
  const isAlone = lobby.members.length === 1
  const canStart = lobby.members.every((m) => m.ready || m.host || !m.here)
  const setup = (change: { route?: number; difficulty?: Difficulty }) => connection.send({ type: 'setup', route: lobby.route, difficulty: lobby.difficulty, ...change })
  // The game's code is fetched while people are still arriving.
  useEffect(() => { void import('@/game/play') }, [])
  const copy = async () => {
    const url = `${location.origin}/room/${lobby.code}`
    try { await navigator.clipboard.writeText(url); setCopied(true) } catch { prompt(t.share, url) }
  }
  return (
    <Page title={t.title} wide>
      {isLost && <p role="status" className="problem">{t.reconnecting}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_21rem]">
        {/* On a phone the start button comes right after the crew, and the choices come last. */}
        <div className="contents lg:block lg:space-y-6">
          <ul className="crew order-1">
            {[0, 1, 2, 3].map((slot) => {
              const m = lobby.members.find((x) => x.slot === slot)
              if (!m) return <li key={slot} className="is-free">{t.waiting}</li>
              return (
                <li key={slot} style={{ borderTopColor: PLAYER_MARKS[slot]!.color }}>
                  <Portrait look={m.look} size={72} />
                  <b>{m.name}</b>
                  <span>{[m.slot === lobby.you && t.you, m.host && t.host, fill(text.me.level, m.level)].filter(Boolean).join(' · ')}</span>
                  <span className={`state ${m.ready ? 'is-ready' : ''}`}>{!m.here ? t.away : m.ready ? t.isReady : m.host ? '' : t.notReady}</span>
                  {me?.host && !m.host && <Button look="quiet" onClick={() => connection.send({ type: 'remove', slot })}>{t.remove}<span className="sr-only"> {m.name}</span></Button>}
                </li>
              )
            })}
          </ul>
          <div className="ticket order-3 space-y-5">
            <Choice label={t.difficulty} value={lobby.difficulty} disabled={!me?.host} onChange={(difficulty) => setup({ difficulty })} options={text.difficulties.map((label, i) => ({ value: i as Difficulty, label, note: text.difficultyHints[i]! }))} />
            <Choice label={t.route} value={lobby.route} disabled={!me?.host} onChange={(route) => setup({ route })}
              options={ROUTES.slice(0, 3).map((r, i) => ({ value: i, label: text.routes[r.id]!, disabled: r.level > lobby.level, note: r.level > lobby.level ? fill(t.needsLevel, r.level) : r.stops.join(' · ') }))} />
          </div>
        </div>
        <div className="order-2 flex flex-col gap-6">
          <div className="ticket space-y-3 max-lg:order-2">
            <p className="font-semibold">{t.code}</p>
            <p className="room-code">{lobby.code}</p>
            <p>{t.share}</p>
            <Button className="w-full" onClick={copy}>{isCopied ? t.copied : t.copy}</Button>
          </div>
          <div className="space-y-3">
            {me?.host
              ? <><Button look="stamp" className="w-full" disabled={!canStart} onClick={() => connection.send({ type: 'start' })}>{isAlone ? t.startAlone : t.start}</Button>{!canStart && <p role="status">{t.waitForReady}</p>}</>
              : <><Button look="stamp" className="w-full" aria-pressed={me?.ready} onClick={() => connection.send({ type: 'ready', ready: !me?.ready })}>{me?.ready ? t.isReady : t.ready}</Button><p>{t.waitForHost}</p></>}
            <Button look="quiet" onClick={onLeave}>{t.leave}</Button>
          </div>
          <InviteFriends code={lobby.code} members={lobby.members.map((m) => m.name)} />
        </div>
      </div>
    </Page>
  )
}

function InviteFriends({ code, members }: { code: string; members: string[] }) {
  const { player } = usePlayer()
  const { problem, run } = useTask()
  const [friends, setFriends] = useState<OutputOf<'friends'>['friends']>([])
  const [invited, setInvited] = useState<string[]>([])
  const isSignedIn = player?.isSignedIn ?? false
  useEffect(() => {
    if (!isSignedIn) return
    const look = () => { if (!document.hidden) ask('friends', {}).then((all) => setFriends(all.friends)).catch(() => {}) }
    look()
    const timer = setInterval(look, 30_000)
    return () => clearInterval(timer)
  }, [isSignedIn])
  const here = friends.filter((f) => f.status !== 'away' && !members.includes(f.name))
  if (!here.length) return null
  return (
    <section className="ticket" aria-labelledby="invite">
      <h2 id="invite">{text.room.inviteTitle}</h2>
      <ul className="people">
        {here.map((f) => (
          <li key={f.name}><span className="grow"><b>{f.name}</b><br />{text.friends.status[f.status]}</span>
            <Button disabled={invited.includes(f.name)} onClick={() => run(async () => { await ask('invite', { name: f.name, room: code }); setInvited((all) => [...all, f.name]) })}>{invited.includes(f.name) ? text.room.invited : text.room.invite}<span className="sr-only"> {f.name}</span></Button></li>
        ))}
      </ul>
      <Problem>{problem}</Problem>
    </section>
  )
}
