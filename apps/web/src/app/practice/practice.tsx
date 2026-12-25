'use client'
import type { RunResult } from '@last-tram/protocol'
import type { Difficulty } from '@last-tram/sim'
import { awardsFor, ROUTES, scoreOf } from '@last-tram/sim'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { Game } from '@/game/play'
import type { PracticeSession } from '@/game/session'
import { START_LOOK } from '@/lib/catalog'
import { text } from '@/text'
import { GameScreen } from '@/ui/game-screen'
import { Button, Choice, Page } from '@/ui/parts'
import { usePlayer } from '@/ui/player'
import { ResultTicket } from '@/ui/result'

const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))

/** A run with a bot. Everything happens in this browser, so it works while the rooms are closed. */
export function Practice() {
  const t = text.practice
  const router = useRouter()
  const { player, settings, saveSettings } = usePlayer()
  const [difficulty, setDifficulty] = useState<Difficulty>(0)
  const [route, setRoute] = useState(0)
  const [session, setSession] = useState<PracticeSession | null>(null)
  const [result, setResult] = useState<RunResult | null>(null)
  const game = useRef<Game | null>(null)

  const start = async () => {
    const { PracticeSession } = await import('@/game/session')
    // Tests choose the numbers, so that the same run comes again.
    const ask = new URLSearchParams(location.search)
    setResult(null)
    setSession(new PracticeSession({ seed: Number(ask.get('seed')) || crypto.getRandomValues(new Uint32Array(1))[0]!, route: ask.has('test') ? 3 : route, difficulty, slow: settings.slowPractice }))
  }
  if (session) {
    const worn = player?.worn ?? START_LOOK
    const names = [player?.name ?? text.room.you, text.hud.bot]
    return (
      <>
        <GameScreen
          key={session.id} session={session} names={names} looks={[worn, null]} tram={worn} route={session.state.route} isPractice hasResult={result !== null}
          onReady={(made) => { game.current = made }} onQuit={() => { setSession(null); setResult(null) }}
          onOver={() => void wait(2.2).then(() => setResult({ runId: '', over: session.state.over, score: scoreOf(session.state), coins: 0, xp: 0, awards: awardsFor(session.state.stats, 2) }))}
        />
        {result && (
          <ResultTicket result={result} names={names} note={text.result.noCoins}>
            <Button look="stamp" onClick={start}>{text.result.againPractice}</Button>
            <Button onClick={() => { setSession(null); setResult(null); router.push('/') }}>{text.room.back}</Button>
          </ResultTicket>
        )}
      </>
    )
  }
  return (
    <Page title={t.title}>
      <div className="ticket space-y-6">
        <p>{t.about}</p>
        <Choice label={text.room.difficulty} value={difficulty} onChange={setDifficulty} options={text.difficulties.map((label, i) => ({ value: i as Difficulty, label, note: text.difficultyHints[i]! }))} />
        <Choice label={text.room.route} value={route} onChange={setRoute} options={ROUTES.slice(0, 3).map((r, i) => ({ value: i, label: text.routes[r.id]!, note: r.stops.join(' · ') }))} />
        <label className="check"><input type="checkbox" checked={settings.slowPractice} onChange={(e) => saveSettings({ ...settings, slowPractice: e.target.checked })} />{t.slow}</label>
        <Button look="stamp" onClick={start}>{t.start}</Button>
      </div>
    </Page>
  )
}
