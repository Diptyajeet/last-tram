import type { Metadata } from 'next'
import { text } from '@/text'
import { Page } from '@/ui/parts'

export const metadata: Metadata = { title: text.privacy.title }
export default function Privacy() {
  return <Page title={text.privacy.title}><dl className="ticket prose">{text.privacy.parts.map(([name, about]) => <div key={name}><dt>{name}</dt><dd>{about}</dd></div>)}</dl></Page>
}
