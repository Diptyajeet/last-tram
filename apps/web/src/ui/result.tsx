'use client'
import type { RunResult } from '@last-tram/protocol'
import { PLAYER_MARKS } from '@/lib/marks'
import { fill, text } from '@/text'
import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { Lanterns } from './parts'

/** The ticket that comes out at the end of a run. */
export function ResultTicket({ result, names, note, children }: { result: RunResult; names: string[]; note: string; children: ReactNode }) {
  const t = text.result
  const { score } = result
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const rows: [string, number][] = [[t.fares, score.fares], [t.mood, score.mood], [t.time, score.time], [t.damage, 0 - score.damage]]
  return (
    <div className="result">
      <section className="ticket result-ticket" aria-labelledby="result-title">
        <h2 id="result-title" ref={title} tabIndex={-1}>{text.over[result.over]}</h2>
        <p>{text.overHint[result.over]}</p>
        <div className="my-3 text-3xl"><Lanterns count={score.lanterns} label={fill(t.lanterns, score.lanterns)} /></div>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <dl className="sums">
            {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value.toLocaleString('en-IN')}</dd></div>)}
            <div className="sum"><dt>{t.score}</dt><dd>{score.total.toLocaleString('en-IN')}</dd></div>
          </dl>
          <div>
            <h3>{t.awards}</h3>
            <ul className="space-y-1">
              {names.map((name, i) => <li key={i}><b style={{ borderBottom: `3px solid ${PLAYER_MARKS[i]!.color}` }}>{name}</b> {text.awards[result.awards[i] ?? '']}</li>)}
            </ul>
          </div>
        </div>
        <p role="status" className="mt-4 font-semibold">{result.coins > 0 && `+${result.coins} ${t.coins.toLowerCase()}, +${result.xp} ${t.xp.toLowerCase()}. `}{note}</p>
        <div className="mt-4 flex flex-wrap gap-3">{children}</div>
      </section>
    </div>
  )
}
