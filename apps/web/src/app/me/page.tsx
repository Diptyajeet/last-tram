import type { Metadata } from 'next'
import { text } from '@/text'
import { MyTicket } from './me'

export const metadata: Metadata = { title: text.me.title }
export default function MyTicketPage() { return <MyTicket /> }
