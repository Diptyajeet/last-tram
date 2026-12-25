import { devices, expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { Bot } from '@last-tram/bots'
import { advance, createRun, hashState } from '@last-tram/sim'
import { isDrawing, myPlace } from './people'

test('practice works while every server call fails', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/practice')
  await page.getByRole('button', { name: 'Start' }).click()
  await isDrawing(page)
  const start = await myPlace(page)
  await page.keyboard.down('KeyA')
  await expect.poll(() => myPlace(page)).toBeLessThan(start - 1)
  await page.keyboard.up('KeyA')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible()
  await page.getByRole('button', { name: 'Leave the run' }).click()
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
})

test('a thumb can walk and work on a phone', async ({ browser }) => {
  const page = await (await browser.newContext(devices['Pixel 7 landscape'])).newPage()
  await page.goto('/practice?seed=2')
  await page.getByRole('button', { name: 'Start' }).click()
  await isDrawing(page)
  const pad = (await page.locator('.touch-pad').boundingBox())!
  const start = await myPlace(page)
  // A real touch, sent through the browser's own tools, because a mouse is not a finger.
  const finger = await page.context().newCDPSession(page)
  const x = pad.x + pad.width / 2, y = pad.y + pad.height / 2
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 60, y }] })
  await expect.poll(() => myPlace(page)).toBeGreaterThan(start + 1)
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('.touch-action')).toBeInViewport()
})

test('with reduced motion the lightning is only a faint glow', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage()
  await page.goto('/practice')
  await page.getByRole('button', { name: 'Start' }).click()
  await isDrawing(page)
  await expect(page.locator('.game-place')).toHaveAttribute('data-reduce-flashes', 'true')
})

/** The same run must end in the same state in Node and in a browser. Prediction depends on it. */
const playSteps = `(seed, difficulty) => {
  const { Bot, advance, createRun, hashState } = Rules
  const state = createRun({ seed, players: 3, route: 0, difficulty })
  const crew = [0, 1, 2].map((i) => new Bot({ seed: seed + i, skill: 0.7 }))
  for (let i = 0; i < 4000 && !state.over; i++) advance(state, crew.map((bot, me) => bot.play(state, me)))
  return hashState(state)
}`
test('the rules give the same answer in Node and in the browser', async ({ page }) => {
  const path = (name: string) => fileURLToPath(new URL(`../../../packages/${name}/src/index.ts`, import.meta.url)).replaceAll('\\', '/')
  const { outputFiles } = await build({ stdin: { contents: `export * from '${path('sim')}'; export { Bot } from '${path('bots')}'`, resolveDir: fileURLToPath(new URL('..', import.meta.url)) }, bundle: true, write: false, format: 'iife', globalName: 'Rules' })
  await page.addScriptTag({ content: outputFiles[0]!.text })
  const inNode = new Function('Rules', `return ${playSteps}`)({ Bot, advance, createRun, hashState }) as (seed: number, difficulty: number) => number
  for (const [seed, difficulty] of [[11, 0], [12, 1], [13, 2]] as const) {
    expect(await page.evaluate(`(${playSteps})(${seed}, ${difficulty})`)).toBe(inNode(seed, difficulty))
  }
})
