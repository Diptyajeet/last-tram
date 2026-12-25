import Link from 'next/link'
import { text } from '@/text'
import { buttonClass, Page } from '@/ui/parts'

export default function NotFound() {
  return <Page title={text.errors.not_found!}><p><Link className={buttonClass('stamp')} href="/">{text.room.back}</Link></p></Page>
}
