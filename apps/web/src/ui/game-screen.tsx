'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Game, GameOptions } from '@/game/play'
import { text } from '@/text'
import { Button } from './parts'
import { usePlayer } from './player'

type Props = Omit<GameOptions, 'root' | 'settings' | 'onMenu' | 'isAuto'> & { onReady?: (game: Game) => void; onQuit: () => void; hasResult: boolean }

/** Gives the game a place on the page. The 3D code is only loaded here. */
export function GameScreen({ onReady, onQuit, hasResult, ...options }: Props) {
  const { me, settings, setPlaying } = usePlayer()
  const place = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const game = useRef<Game | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'broken'>('loading')
  // The game is started once and keeps the options it was started with.
  const [first] = useState({ options, settings, onReady, isAuto: (options.isPractice || me?.signIn.test === true) && new URLSearchParams(location.search).has('auto') })
  const over = useRef(options.onOver)
  useEffect(() => { over.current = options.onOver })

  const openMenu = useCallback(() => { if (!dialog.current?.open) { dialog.current?.showModal(); game.current?.setPaused(true) } }, [])

  useEffect(() => {
    setPlaying(true)
    let isGone = false
    void import('@/game/play').then(({ startGame }) => startGame({ ...first.options, settings: first.settings, isAuto: first.isAuto, root: place.current!, onOver: () => over.current(), onMenu: openMenu })).then((made) => {
      if (isGone) return made.dispose()
      game.current = made
      ;(window as unknown as { lastTram?: Game }).lastTram = made
      setState('ready')
      first.onReady?.(made)
    }).catch((error: unknown) => { console.error(error); if (!isGone) setState('broken') })
    return () => { isGone = true; setPlaying(false); game.current?.dispose(); game.current = null }
  }, [first, openMenu, setPlaying])

  useEffect(() => { if (hasResult) dialog.current?.close() }, [hasResult])

  return (
    <main id="content" className="game">
      <h1 className="sr-only">{text.name}</h1>
      <div ref={place} className={`game-place ${hasResult ? 'has-result' : ''}`} inert={hasResult} />
      {state === 'loading' && <p className="game-loading" role="status">{text.loading}</p>}
      {state === 'broken' && <div className="game-loading"><p role="alert">{text.noWebgl}</p><Button onClick={onQuit}>{text.room.back}</Button></div>}
      <p className="turn-phone">{text.rotate}</p>
      <dialog ref={dialog} className="ticket pause" aria-labelledby="pause-title" onClose={() => game.current?.setPaused(false)}>
        <h2 id="pause-title">{options.session.canPause ? text.pause.title : text.pause.titleLive}</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button look="stamp" onClick={() => dialog.current?.close()}>{text.hud.resume}</Button>
          <Button onClick={onQuit}>{text.hud.quit}</Button>
        </div>
      </dialog>
    </main>
  )
}
