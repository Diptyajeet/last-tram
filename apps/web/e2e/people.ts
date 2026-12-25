import { expect, type Browser, type Page } from '@playwright/test'

/** A new person with a browser of their own. Nobody sees the real name, so tests can look for it. */
export async function person(browser: Browser, username: string, options: Parameters<Browser['newContext']>[0] = {}): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage()

  await page.goto('/me')
  await page.getByLabel(/own computer/).fill(`Real ${username}`)
  await page.getByRole('button', { name: 'Local sign-in' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible()
  return page
}

interface Hooks { room: { send: (m: unknown) => void; breakLine: () => void }; lastTram: { stats: { frames: number }; session: { frame: (now: number) => { own: { tick: number; pos: number; players: { x: number }[] } } | null } } }
export const send = (page: Page, message: unknown) => page.evaluate((m) => (window as unknown as Hooks).room.send(m), message)
export const breakLine = (page: Page) => page.evaluate(() => (window as unknown as Hooks).room.breakLine())
export const myPlace = (page: Page, slot = 0) => page.evaluate((i) => (window as unknown as Hooks).lastTram.session.frame(performance.now() / 1000)!.own.players[i]!.x, slot)
export const tick = (page: Page) => page.evaluate(() => (window as unknown as Hooks).lastTram.session.frame(performance.now() / 1000)?.own.tick ?? 0)
export const isDrawing = (page: Page) => page.waitForFunction(() => ((window as unknown as Partial<Hooks>).lastTram?.stats.frames ?? 0) > 5, undefined, { timeout: 45_000 })
