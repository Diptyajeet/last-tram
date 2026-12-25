'use client'
import { useState } from 'react'
import { ApiError } from '@/lib/api'
import { text } from '@/text'
import { Button, Problem } from './parts'
import { usePlayer, useTask } from './player'

async function post(url: string, body: unknown): Promise<{ url?: string }> {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new ApiError('offline') })
  if (!response.ok) throw new ApiError(response.status === 429 ? 'too_many' : 'broken')
  return (await response.json()) as { url?: string }
}

/** Google, or the local sign-in when the server says that it is a test copy. */
export function SignIn() {
  const { me, refresh } = usePlayer()
  const { isBusy, problem, run } = useTask()
  const [name, setName] = useState('')
  if (!me || me.player?.isSignedIn) return null
  const { google, test } = me.signIn
  return (
    <div className="space-y-3">
      <p>{google || test ? text.signIn.why : text.signIn.none}</p>
      {google && <Button look="stamp" disabled={isBusy} onClick={() => run(async () => { location.href = (await post('/api/auth/sign-in/social', { provider: 'google', callbackURL: location.pathname })).url ?? '/' })}>{text.signIn.google}</Button>}
      {test && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post('/api/test-login', { name }); await refresh() }) }}>
          <label className="field">{text.signIn.testHint}<input required value={name} maxLength={16} onChange={(e) => setName(e.target.value)} /></label>
          <Button type="submit" disabled={isBusy}>{text.signIn.test}</Button>
        </form>
      )}
      <Problem>{problem}</Problem>
    </div>
  )
}

export function SignOut() {
  const { refresh } = usePlayer()
  const { isBusy, run } = useTask()
  return <Button look="quiet" disabled={isBusy} onClick={() => run(async () => { await post('/api/auth/sign-out', {}); await refresh() })}>{text.signIn.out}</Button>
}
