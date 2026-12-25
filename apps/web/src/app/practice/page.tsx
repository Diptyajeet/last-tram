import type { Metadata } from 'next'
import { text } from '@/text'
import { Practice } from './practice'

export const metadata: Metadata = { title: text.practice.title }
export default function PracticePage() { return <Practice /> }
