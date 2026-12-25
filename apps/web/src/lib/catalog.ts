/** Everything in the shop. Items change looks and sounds, and never how strong anybody is. */
export type ItemKind = 'coat' | 'hat' | 'paint' | 'bell' | 'horn'
export interface ShopItem { id: string; kind: ItemKind; price: number; level: number; /** Shown in the shop, and used by the 3D scene. */ colors: string[] }

export const SHOP: ShopItem[] = [
  { id: 'coat-khaki', kind: 'coat', price: 0, level: 1, colors: ['#b08d57', '#7d6238'] },
  { id: 'coat-navy', kind: 'coat', price: 80, level: 1, colors: ['#2f4670', '#e6c36a'] },
  { id: 'coat-raincoat', kind: 'coat', price: 160, level: 2, colors: ['#e8b423', '#b07f10'] },
  { id: 'coat-panjabi', kind: 'coat', price: 220, level: 3, colors: ['#f1e6cf', '#b5402f'] },
  { id: 'coat-emerald', kind: 'coat', price: 380, level: 5, colors: ['#1f6b52', '#e6c36a'] },
  { id: 'hat-cap', kind: 'hat', price: 0, level: 1, colors: ['#3a3f52', '#c9a25a'] },
  { id: 'hat-gamchha', kind: 'hat', price: 70, level: 1, colors: ['#c23b34', '#f3ead8'] },
  { id: 'hat-topor', kind: 'hat', price: 240, level: 3, colors: ['#f7f1e1', '#d8b45c'] },
  { id: 'hat-tokri', kind: 'hat', price: 150, level: 2, colors: ['#c99a4b', '#8f6627'] },
  { id: 'hat-pot', kind: 'hat', price: 320, level: 4, colors: ['#9fa7ad', '#6d757c'] },
  { id: 'paint-green', kind: 'paint', price: 0, level: 1, colors: ['#2f6b57', '#f0e2bd'] },
  { id: 'paint-red', kind: 'paint', price: 150, level: 1, colors: ['#a5342c', '#f3e3c0'] },
  { id: 'paint-blue', kind: 'paint', price: 200, level: 2, colors: ['#28598c', '#f2c14b'] },
  { id: 'paint-mustard', kind: 'paint', price: 300, level: 4, colors: ['#cf8f22', '#6b2f2a'] },
  { id: 'paint-durga', kind: 'paint', price: 600, level: 7, colors: ['#b3202c', '#f6d36b'] },
  { id: 'bell-brass', kind: 'bell', price: 0, level: 1, colors: ['#d7a94a'] },
  { id: 'bell-temple', kind: 'bell', price: 120, level: 2, colors: ['#b8862f'] },
  { id: 'bell-bicycle', kind: 'bell', price: 90, level: 1, colors: ['#b9c2c9'] },
  { id: 'horn-none', kind: 'horn', price: 0, level: 1, colors: ['#8a8f98'] },
  { id: 'horn-bulb', kind: 'horn', price: 110, level: 1, colors: ['#33363d', '#d7a94a'] },
  { id: 'horn-conch', kind: 'horn', price: 260, level: 4, colors: ['#f2dfc8', '#d99a86'] },
]
export const itemOf = (id: string) => SHOP.find((i) => i.id === id)
export const isFree = (id: string) => itemOf(id)?.price === 0

export const START_LOOK = { body: 0, hat: 'hat-cap', coat: 'coat-khaki', paint: 'paint-green', bell: 'bell-brass', horn: 'horn-none' }
export const BODIES = 6

export const ACHIEVEMENTS = ['first-ride', 'first-depot', 'three-lanterns', 'monsoon', 'kalbaishakhi', 'full-crew', 'spotless', 'cow-whisperer', 'ghost-host', 'bucket-brigade', 'ten-runs', 'fifty-runs'] as const
