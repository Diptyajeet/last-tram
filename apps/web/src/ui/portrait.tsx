import { itemOf } from '@/lib/catalog'

const SKIN = ['#8d5a3b', '#a8714a', '#c08a5c', '#6f452e', '#d1a074', '#7b4c33']

function Hat({ id }: { id: string }) {
  const [a = '#3a3f52', b = '#c9a25a'] = itemOf(id)?.colors ?? []
  switch (id) {
    case 'hat-gamchha': return <><path d="M24 34q2-20 26-20t26 20l-52 4z" fill={a} /><path d="M23 33l54-4v7l-54 4z" fill={b} /><path d="M24 36l-8 22 9-3 5-18z" fill={a} /></>
    case 'hat-topor': return <><path d="M50-14L68 32H32z" fill={a} /><path d="M27 28h46v8H27z" fill={a} /><circle cx="50" cy="-14" r="5" fill={b} /><path d="M66 22l8 0-4 10zM26 22h8l-4 10zM47 14h6l-3 12z" fill={b} /></>
    case 'hat-tokri': return <><path d="M12 32Q18 6 50 6t38 26z" fill={a} /><path d="M10 30h80v6H10z" fill={b} /><path d="M24 14l10 16M42 7l2 23M60 7l-4 23M77 15L66 30" stroke={b} strokeWidth="2" /></>
    case 'hat-pot': return <><path d="M24 6h52v24q0 6-6 6H30q-6 0-6-6z" fill={a} /><path d="M21 4h58v6H21zM76 8h26v5H76z" fill={b} /></>
    default: return <><path d="M26 32V18q24-10 48 0v14z" fill={a} /><path d="M22 31q28-7 56 0v6q-28-6-56 0z" fill="#22252f" /><circle cx="50" cy="22" r="5" fill={b} /></>
  }
}

/** A small drawing of a character, so the menus do not need the 3D scene. */
export function Portrait({ look, size = 96 }: { look: { body: number; hat: string; coat: string }; size?: number }) {
  const [coat = '#b08d57', trim = '#7d6238'] = itemOf(look.coat)?.colors ?? []
  return (
    <svg viewBox="-4 -22 108 142" width={size} height={size * 1.31} aria-hidden>
      <g stroke="#1b1320" strokeWidth="3" strokeLinejoin="round">
        <path d="M34 98h13v18H34zM53 98h13v18H53z" fill="#2c2a38" />
        <path d="M50 62c22 0 27 12 27 24s-6 18-27 18-27-6-27-18 5-24 27-24z" fill={coat} />
        <path d="M46 64h8v39h-8z" fill={trim} stroke="none" />
        <circle cx="50" cy="42" r="26" fill={SKIN[look.body % SKIN.length]} />
        <path d="M24 41q0-27 26-27t26 27q-10-10-26-10t-26 10z" fill="#1d1518" />
        <Hat id={look.hat} />
      </g>
      <circle cx="41" cy="46" r="3.6" fill="#17101a" /><circle cx="59" cy="46" r="3.6" fill="#17101a" />
      <path d="M44 56q6 5 12 0" fill="none" stroke="#5c2a26" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function TramPicture({ paint, size = 150 }: { paint: string; size?: number }) {
  const [a = '#2f6b57', b = '#f0e2bd'] = itemOf(paint)?.colors ?? []
  return (
    <svg viewBox="0 0 200 96" width={size} height={size * 0.48} aria-hidden>
      <path d="M92 20L60 2" stroke="#1b1320" strokeWidth="3" />
      <g stroke="#1b1320" strokeWidth="3" strokeLinejoin="round">
        <path d="M14 30q2-11 14-11h144q12 0 14 11z" fill="#6f6a72" />
        <path d="M10 30h180v50H10z" fill={b} /><path d="M10 56h180v24H10z" fill={a} />
        {[20, 48, 76, 104, 132, 160].map((x) => <path key={x} d={`M${x} 35h20v17h-20z`} fill="#ffcf6e" strokeWidth="2.4" />)}
        <circle cx="48" cy="84" r="9" fill="#2a2630" /><circle cx="152" cy="84" r="9" fill="#2a2630" />
      </g>
    </svg>
  )
}

export function SoundPicture({ id }: { id: string }) {
  const [a = '#d7a94a', b = '#33363d'] = itemOf(id)?.colors ?? []
  return (
    <svg viewBox="0 0 80 64" width={96} height={77} aria-hidden stroke="#1b1320" strokeWidth="3" strokeLinejoin="round">
      {id === 'horn-none' ? <path d="M16 32h48" strokeWidth="6" /> : id === 'horn-bulb' ? <><circle cx="16" cy="36" r="12" fill={a} /><path d="M28 32h22l22-16v40L50 40H28z" fill={b} /></>
        : id === 'horn-conch' ? <><path d="M8 34Q26 8 56 14q18 6 16 22-10 20-36 18Q18 50 8 34z" fill={a} /><path d="M34 40q14-10 34-8-4 16-26 18z" fill={b} /></>
        : <><path d={id === 'bell-bicycle' ? 'M14 46q0-28 26-28t26 28z' : 'M18 48q6-6 6-22 2-14 16-14t16 14q0 16 6 22z'} fill={a} /><circle cx="40" cy="54" r="5" fill={a} /></>}
    </svg>
  )
}
