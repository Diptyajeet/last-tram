import type { Metadata } from 'next'
import { text } from '@/text'
import { Room } from './room'

export const metadata: Metadata = { title: text.room.title, robots: { index: false } }
export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  return <Room code={(await params).code.toLowerCase()} />
}
