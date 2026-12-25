import type { Metadata } from 'next'
import { text } from '@/text'
import { Friends } from './friends'

export const metadata: Metadata = { title: text.friends.title }
export default function FriendsPage() { return <Friends /> }
