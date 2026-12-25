import type { Metadata } from 'next'
import { text } from '@/text'
import { Wardrobe } from './wardrobe'

export const metadata: Metadata = { title: text.wardrobe.title }
export default function WardrobePage() { return <Wardrobe /> }
