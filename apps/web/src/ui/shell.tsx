'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Route } from 'next'
import { useEffect, useState, type ReactNode } from 'react'
import { ask } from '@/lib/api'
import type { OutputOf } from '@/server/api'
import { fill, text } from '@/text'
import { Button, buttonClass } from './parts'
import { usePlayer } from './player'

const PAGES: [Route, string][] = [['/', text.nav.home], ['/wardrobe', text.nav.wardrobe], ['/friends', text.nav.friends], ['/boards', text.nav.boards], ['/me', text.nav.me], ['/settings', text.nav.settings]]

/** The line of stops above every page. During a run it is gone, and nothing asks the server. */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname()
  const { player, isPlaying } = usePlayer()
  // The page itself must keep its place in this tree, or React would build it again when a run starts.
  return (
    <div className="flex min-h-dvh flex-col">
      {!isPlaying && <a href="#content" className="skip">{text.nav.skip}</a>}
      {!isPlaying && <header>
        <nav aria-label={text.nav.menu} className="line-nav">
          <ul>
            {PAGES.map(([href, name]) => <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined}>{name}</Link></li>)}
          </ul>
        </nav>
        {player && <p className="purse"><span className="sr-only sm:not-sr-only">{player.name} · {fill(text.me.level, player.level)} · </span>{fill(text.wardrobe.coins, player.coins)}</p>}
      </header>}
      {player?.isSignedIn && !isPlaying && !path.startsWith('/room') && <Invites />}
      <div className="grow">{children}</div>
      {!isPlaying && <footer className="flex justify-center gap-6 px-4 py-6 text-sm text-mist">
        <Link href="/credits" className="underline underline-offset-4">{text.nav.credits}</Link>
        <Link href="/privacy" className="underline underline-offset-4">{text.privacy.link}</Link>
      </footer>}
    </div>
  )
}

const EVERY = 30_000

/** Asks for invites now and then, but only while the page is in front. That also tells friends that you are here. */
function Invites() {
  const [invites, setInvites] = useState<OutputOf<'inbox'>['invites']>([])
  useEffect(() => {
    let last = 0
    const look = () => {
      if (document.hidden || Date.now() - last < EVERY - 500) return
      last = Date.now()
      ask('inbox', {}).then((inbox) => setInvites(inbox.invites)).catch(() => {})
    }
    look()
    const timer = setInterval(look, EVERY)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look) }
  }, [])
  const drop = (room: string) => { setInvites((all) => all.filter((i) => i.room !== room)); void ask('dropInvite', { room }).catch(() => {}) }
  return (
    <div role="status" className="mx-auto w-full max-w-3xl px-4">
      {invites.map((i) => (
        <div key={i.room} className="invite">
          <p className="grow">{fill(text.friends.invite, i.from)}</p>
          <Link href={`/room/${i.room}`} className={buttonClass('stamp')} onClick={() => drop(i.room)}>{text.friends.join}</Link>
          <Button look="quiet" onClick={() => drop(i.room)}>{text.friends.later}</Button>
        </div>
      ))}
    </div>
  )
}
