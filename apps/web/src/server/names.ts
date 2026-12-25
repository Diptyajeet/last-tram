import type { t } from './db/index'

type Profile = Pick<typeof t.profile.$inferSelect, 'id' | 'username'>

/** The name other players see. It never comes from Google. */
export function displayName(profile: Profile): string {
  if (profile.username) return profile.username
  let number = 7
  for (const c of profile.id) number = (number * 31 + c.charCodeAt(0)) % 9000
  return `Guest ${number + 1000}`
}

const RESERVED = ['admin', 'moderator', 'support', 'lasttram', 'last_tram', 'official', 'guest', 'former', 'system']
/** Basic on purpose. Names are the only text that players can write. */
const RUDE = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'fagg', 'rape', 'nazi', 'hitler', 'porn', 'penis', 'vagina', 'whore', 'slut', 'chutiya', 'madarch', 'behench', 'bhosd', 'randi', 'khanki', 'magi', 'bokachoda', 'gandu', 'lund', 'chod']
const PLAIN: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' }

export function isNameAllowed(name: string): boolean {
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return false
  const plain = name.toLowerCase().replace(/[0-9]/g, (d) => PLAIN[d] ?? d)
  const joined = plain.replace(/_/g, '')
  if (RESERVED.some((word) => plain.startsWith(word) || joined.startsWith(word))) return false
  return !RUDE.some((word) => joined.includes(word))
}
