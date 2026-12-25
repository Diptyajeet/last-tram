import { en, type Text } from './en'

const languages: Record<string, Text> = { en }

/** The words of the current language. For now there is one. */
export const text: Text = languages.en!
export type { Text }

/** Puts values into a sentence: fill('Level {0}', 3). */
export const fill = (sentence: string, ...values: (string | number)[]) => sentence.replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)] ?? ''))
