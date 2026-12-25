import type { Metadata } from 'next'
import { text } from '@/text'
import { Boards } from './boards'

export const metadata: Metadata = { title: text.boards.title }
export default function BoardsPage() { return <Boards /> }
