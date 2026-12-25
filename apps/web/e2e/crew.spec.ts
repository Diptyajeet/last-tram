import { expect, test } from '@playwright/test'
import { breakLine, isDrawing, person, send, tick } from './people'

test('four friends join by link, finish a run, and their coins are saved', async ({ browser }) => {
  test.setTimeout(240_000)
  const [host, ...others] = await Promise.all(['anu_h', 'babu_h', 'chhanda', 'dipu_h'].map((name) => person(browser, name)))
  await host!.goto('/')
  await host!.getByRole('button', { name: 'Open a room' }).click()
  await expect(host!.getByText('Copy the link')).toBeVisible({ timeout: 20_000 })
  const link = host!.url()
  // The address with ?auto lets a bot play for each page.
  await host!.evaluate(() => history.replaceState(null, '', '?auto'))
  await Promise.all(others.map(async (page) => {
    await page.goto(`${link}?auto`)
    await page.getByRole('button', { name: 'I am ready' }).click()
  }))
  for (const name of ['babu_h', 'chhanda', 'dipu_h']) await expect(host!.locator('.crew b', { hasText: name })).toBeVisible()
  await expect(host!.locator('body')).not.toContainText('Real ')
  await expect(host!.locator('body')).not.toContainText('@')

  await send(host!, { type: 'setup', route: 3, difficulty: 0 })
  await host!.getByRole('button', { name: 'Ring the bell and go' }).click()
  await Promise.all([host!, ...others].map(isDrawing))

  // One of them drives through a tunnel, and is back in the same run.
  const before = await tick(others[0]!)
  await breakLine(others[0]!)
  await expect.poll(() => tick(others[0]!), { timeout: 20_000 }).toBeGreaterThan(before + 60)

  for (const page of [host!, ...others]) {
    await expect(page.getByText('honours')).toBeVisible({ timeout: 150_000 })
    await expect(page.getByText('Saved to your ticket')).toBeVisible({ timeout: 60_000 })
  }
  for (const page of [host!, ...others]) {
    await page.goto('/me')
    await expect(page.getByText('Runs: 1')).toBeVisible()
    await expect(page.getByRole('main')).toContainText(/\+[1-9]\d* ·/)
    await expect(page.locator('.purse')).not.toContainText('· 0 coins')
  }
})
