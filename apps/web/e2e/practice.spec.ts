import { devices, expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { Bot } from '@last-tram/bots'
import { advance, Button, createRun, hashState, Stat, type State } from '@last-tram/sim'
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

test('a whole run can be played by touch on a phone', async ({ browser }) => {
  // Without a graphics card the game may run slower than real time, so there is room, and fewer pixels.
  test.setTimeout(300_000)
  const page = await (await browser.newContext({ ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 })).newPage()
  await page.goto('/practice?test&seed=3')
  await page.getByRole('button', { name: 'Start' }).click()
  await isDrawing(page)
  const middle = async (selector: string) => { const b = (await page.locator(selector).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  const [pad, action, throwing] = await Promise.all(['.touch-pad', '.touch-action', '.touch-alt'].map(middle))
  const finger = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })

  // A bot looks at the run and decides. One finger does what it says, on the same places as a thumb.
  const brain = new Bot({ seed: 5, skill: 0.9 })
  let held = 'nothing', last = -1, stats: number[] = []
  while (await page.locator('.result').count() === 0) {
    const state = await page.evaluate(() => (window as unknown as { lastTram: { session: { now: State } } }).lastTram.session.now)
    if (state.tick === last) continue
    last = state.tick
    stats = state.stats[0]!
    const { mx, mz, buttons } = brain.play(state, 0)
    const wanted = buttons & Button.Action ? 'action' : buttons ? 'throw' : mx || mz ? 'pad' : 'nothing'
    if (wanted !== held) {
      if (held !== 'nothing') await touch('touchEnd')
      if (wanted !== 'nothing') await touch('touchStart', wanted === 'pad' ? pad : wanted === 'action' ? action : throwing)
      held = wanted
    }
    if (wanted === 'pad') await touch('touchMove', { x: pad!.x + mx * 6, y: pad!.y + mz * 6 })
  }
  await expect(page.getByText('You made it to the depot')).toBeVisible()
  expect(stats[Stat.Walked]).toBeGreaterThan(20)
  // The finger did some of the work itself. How much is left for it depends on the helper.
  expect(stats.some((n, i) => i !== Stat.Walked && n > 0)).toBe(true)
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
