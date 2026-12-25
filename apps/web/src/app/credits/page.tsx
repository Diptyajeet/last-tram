import type { Metadata } from 'next'
import { text } from '@/text'
import { Page } from '@/ui/parts'

export const metadata: Metadata = { title: text.credits.title }
export default function Credits() {
  return <Page title={text.credits.title}><dl className="ticket prose">{text.creditsParts.map(([name, about]) => <div key={name}><dt>{name}</dt><dd>{about}</dd></div>)}</dl></Page>
}
