import type { Metadata } from 'next'
import { text } from '@/text'
import { SettingsForm } from './settings'

export const metadata: Metadata = { title: text.settings.title }
export default function SettingsFormPage() { return <SettingsForm /> }
