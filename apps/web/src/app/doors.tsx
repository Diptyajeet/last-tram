'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ask } from '@/lib/api'
import { keepTicket } from '@/lib/pass'
import { text } from '@/text'
import { Button, buttonClass, Problem } from '@/ui/parts'
import { useTask } from '@/ui/player'

/** The three ways onto the tram. */
export function Doors() {
  const t = text.home
  const router = useRouter()
  const { isBusy, problem, run } = useTask()
  const [code, setCode] = useState('')
  const open = () => run(async () => {
    const { PROTOCOL_VERSION } = await import('@last-tram/protocol')
    const pass = await ask('ticket', { version: PROTOCOL_VERSION })
    keepTicket(pass)
    router.push(`/room/${pass.room}`)
  })
  return (
    <div className="ticket doors">
      <div>
        <Button look="stamp" className="w-full" disabled={isBusy} onClick={open}>{t.open}</Button>
        <p>{t.openHint}</p>
      </div>
      <div>
        <Link className={`${buttonClass()} w-full`} href="/practice">{t.practice}</Link>
        <p>{t.practiceHint}</p>
      </div>
      <form className="stub" onSubmit={(e) => { e.preventDefault(); const clean = code.trim().toLowerCase().replace(/[^a-z0-9]/g, ''); if (clean) router.push(`/room/${clean}`) }}>
        <label className="field">{t.code}<input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="········" /></label>
        <Button type="submit" disabled={!code.trim()}>{t.joinButton}</Button>
      </form>
      <Problem>{problem}</Problem>
    </div>
  )
}
