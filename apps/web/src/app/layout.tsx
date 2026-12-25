import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/anek-bangla/standard.css'
import './globals.css'
import './game.css'
import { text } from '@/text'
import { PlayerProvider } from '@/ui/player'
import { Shell } from '@/ui/shell'

export const metadata: Metadata = {
  title: { default: text.name, template: `%s · ${text.name}` },
  description: text.tagline,
  metadataBase: new URL(process.env.SITE_URL || 'http://localhost:3000'),
  openGraph: { title: text.name, description: text.tagline, images: ['/tram.webp'] },
}
export const viewport: Viewport = { themeColor: '#101b30', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang={text.code}><body><PlayerProvider><Shell>{children}</Shell></PlayerProvider></body></html>
}
