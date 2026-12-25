import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Look = 'stamp' | 'plain' | 'quiet'
export const buttonClass = (look: Look = 'plain') => `button button-${look}`

export function Button({ look = 'plain', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look }) {
  return <button type="button" className={`${buttonClass(look)} ${className}`} {...rest} />
}

/** A page is one long ticket: its name on the board, and the paper below. */
export function Page({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <main id="content" className={`mx-auto w-full px-4 pt-6 pb-16 sm:px-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
      <h1 className="board-title">{title}</h1>
      {children}
    </main>
  )
}

export function Problem({ children }: { children: string }) {
  return <p role="alert" className={children ? 'problem' : 'sr-only'}>{children}</p>
}

/** One choice out of a few, like the destinations on a route board. */
export function Choice<T extends string | number>({ label, value, options, onChange, hideLabel = false, disabled = false }: {
  label: string; value: T; options: { value: T; label: string; note?: string; disabled?: boolean }[]; onChange: (value: T) => void; hideLabel?: boolean; disabled?: boolean
}) {
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend className={hideLabel ? 'sr-only' : ''}>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'is-on' : ''}>
            <input type="radio" name={label} checked={o.value === value} disabled={o.disabled} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
            {o.note && <small>{o.note}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Lanterns({ count, label }: { count: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex gap-1">
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 20 28" width="1.1em" height="1.5em" aria-hidden>
          <path d="M7 5a3 3 0 0 1 6 0M4 7h12l1 3H3zM3 24h14v2H3z" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M5 10h10l1.5 7L15 24H5l-1.5-7z" fill={i < count ? '#f4a93a' : 'none'} stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ))}
    </span>
  )
}
