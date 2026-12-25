'use client'
import { ROUTES } from '@last-tram/sim'
import { useEffect, useState } from 'react'
import { ask } from '@/lib/api'
import type { OutputOf } from '@/server/api'
import { fill, text } from '@/text'
import { Choice, Lanterns, Page, Problem } from '@/ui/parts'
import { messageOf, usePlayer } from '@/ui/player'

export function Boards() {
  const t = text.boards
  const { player } = usePlayer()
  const [route, setRoute] = useState(ROUTES[0]!.id)
  const [difficulty, setDifficulty] = useState(0)
  const [who, setWho] = useState<'everyone' | 'friends'>('everyone')
  const [rows, setRows] = useState<OutputOf<'board'> | null>(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let isOld = false
    setRows(null)
    setProblem('')
    ask('board', { route, difficulty, who }).then((r) => { if (!isOld) setRows(r) }).catch((error: unknown) => { if (!isOld) setProblem(messageOf(error)) })
    return () => { isOld = true }
  }, [route, difficulty, who])
  return (
    <Page title={t.title}>
      <div className="space-y-4">
        <Choice label={text.room.route} value={route} onChange={setRoute} options={ROUTES.slice(0, 3).map((r) => ({ value: r.id, label: text.routes[r.id]! }))} />
        <Choice label={text.room.difficulty} value={difficulty} onChange={setDifficulty} options={text.difficulties.map((label, value) => ({ value, label }))} />
        <Choice label={t.player} value={who} onChange={setWho} options={[{ value: 'everyone', label: t.everyone }, { value: 'friends', label: t.friends, disabled: !player?.isSignedIn }]} />
        <Problem>{problem}</Problem>
        <div className="ticket min-h-40">
          {rows === null ? !problem && <p role="status">{text.loading}</p> : rows.length === 0 ? <p>{t.empty}</p> : (
            <table className="table">
              <thead><tr><th scope="col">{t.place}</th><th scope="col">{t.player}</th><th scope="col">{t.lanterns}</th><th scope="col" className="text-right">{t.score}</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.place} className={r.isYou ? 'is-you' : ''}><td>{r.place}</td><td>{r.name}{r.isYou && ` (${text.room.you})`}</td><td><Lanterns count={r.lanterns} label={fill(text.result.lanterns, r.lanterns)} /></td><td className="text-right">{r.score.toLocaleString('en-IN')}</td></tr>)}</tbody>
            </table>
          )}
          <p className="mt-4 text-sm">{t.needAccount}</p>
        </div>
      </div>
    </Page>
  )
}
