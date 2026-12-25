import * as THREE from 'three'

/** Invented shops. No sign shows a real business. */
export const SIGNS: { bn: string; en: string; back: string; ink: string; neon?: boolean }[] = [
  { bn: 'মিতালি কেবিন', en: 'MITALI CABIN', back: '#7c1f22', ink: '#ffe3a0' },
  { bn: 'রাতের চা', en: 'NIGHT TEA', back: '#0f3f3a', ink: '#ffd36b' },
  { bn: 'টিপটপ টেলার্স', en: 'TIPTOP TAILORS', back: '#23345e', ink: '#ffe9c4' },
  { bn: 'মিষ্টিমুখ', en: 'MISHTIMUKH SWEETS', back: '#a33a1e', ink: '#fff0c2' },
  { bn: 'পুরনো বই', en: 'OLD BOOKS', back: '#e7c978', ink: '#5a1f18' },
  { bn: 'নতুন পাতা পুস্তকালয়', en: 'NOTUN PATA BOOKS', back: '#2a5b47', ink: '#fff1c9' },
  { bn: 'খাতা কলম', en: 'PAPER & PEN', back: '#efe2bf', ink: '#23345e' },
  { bn: 'লণ্ঠন ঘর', en: 'LANTERN HOUSE', back: '#5a3216', ink: '#ffcf70' },
  { bn: 'চাঁদের আলো', en: 'MOONLIGHT SAREES', back: '#190f2c', ink: '#ff7fb0', neon: true },
  { bn: 'বৃষ্টি স্টুডিও', en: 'RAIN STUDIO', back: '#081a2c', ink: '#5ee0ff', neon: true },
  { bn: 'গানের বাক্স', en: 'MUSIC BOX', back: '#1a0f12', ink: '#ffb347', neon: true },
  { bn: 'দিদির হেঁশেল', en: "DIDI'S KITCHEN", back: '#0d2418', ink: '#8dff9a', neon: true },
]
export const COLUMNS = 3
export const ROWS = 4
const W = 340
const H = 128

export const SIGN_FONT = '"Anek Bangla Variable", "Anek Bangla", "Noto Sans Bengali", "Nirmala UI", sans-serif'

/** All signs in one picture, so the whole street needs one texture. */
export function signTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = W * COLUMNS
  c.height = H * ROWS
  const g = c.getContext('2d')!
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  SIGNS.forEach((sign, i) => {
    const x = (i % COLUMNS) * W
    const y = Math.floor(i / COLUMNS) * H
    g.fillStyle = sign.back
    g.fillRect(x, y, W, H)
    g.strokeStyle = sign.ink
    g.lineWidth = 3
    g.strokeRect(x + 8, y + 8, W - 16, H - 16)
    if (sign.neon) { g.shadowColor = sign.ink; g.shadowBlur = 16 }
    g.fillStyle = sign.ink
    fit(g, sign.bn, 700, 54, W - 40)
    g.fillText(sign.bn, x + W / 2, y + 54)
    fit(g, sign.en, 600, 24, W - 48)
    g.fillText(sign.en, x + W / 2, y + 100)
    g.shadowBlur = 0
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number) {
  do g.font = `${weight} ${size}px ${SIGN_FONT}`
  while (g.measureText(text).width > width && --size > 10)
}

/** A board with its own picture, such as the route board on the tram. */
export function boardTexture(lines: [string, number, string][], back: string, w = 512, h = 96): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = back
  g.fillRect(0, 0, w, h)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  lines.forEach(([text, size, ink], i) => {
    g.fillStyle = ink
    fit(g, text, 700, size, w - 24)
    g.fillText(text, w / 2, (h * (i + 0.55)) / lines.length)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export type Icon = 'ticket' | 'drop' | 'cloud' | 'note'

/** Small pictures over the heads of passengers. Each has its own outline, not only its own colour. */
export function iconTextures(): Record<Icon, THREE.Texture> {
  const make = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const g = c.getContext('2d')!
    g.lineJoin = g.lineCap = 'round'
    g.lineWidth = 7
    g.strokeStyle = '#1b1420'
    draw(g)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const shape = (g: CanvasRenderingContext2D, fill: string, path: () => void) => { g.beginPath(); path(); g.closePath(); g.fillStyle = fill; g.stroke(); g.fill() }
  return {
    ticket: make((g) => { shape(g, '#ffe2a1', () => { g.rect(10, 24, 76, 48) }); g.fillStyle = '#8a2b22'; g.font = `800 40px ${SIGN_FONT}`; g.textAlign = 'center'; g.fillText('₹', 48, 63) }),
    drop: make((g) => shape(g, '#7fd0ff', () => { g.moveTo(48, 10); g.bezierCurveTo(84, 52, 78, 86, 48, 86); g.bezierCurveTo(18, 86, 12, 52, 48, 10) })),
    cloud: make((g) => { shape(g, '#c9c4d6', () => { g.arc(32, 44, 18, Math.PI * 0.6, Math.PI * 1.6); g.arc(52, 34, 20, Math.PI * 1.1, Math.PI * 1.95); g.arc(70, 50, 14, Math.PI * 1.5, Math.PI * 0.5); g.lineTo(30, 64) }); g.beginPath(); g.moveTo(46, 66); g.lineTo(38, 78); g.lineTo(50, 78); g.lineTo(42, 90); g.strokeStyle = '#ffd34d'; g.lineWidth = 6; g.stroke() }),
    note: make((g) => shape(g, '#fff', () => g.arc(48, 48, 30, 0, 7))),
  }
}
