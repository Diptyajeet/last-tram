import AxeBuilder from '@axe-core/playwright'
import { devices, expect, test } from '@playwright/test'
import { person } from './people'

const PAGES = ['/', '/practice', '/wardrobe', '/friends', '/boards', '/me', '/settings', '/credits', '/privacy']
const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

for (const [size, options] of [['desktop', {}], ['phone', devices['Pixel 7']]] as const) {
  test(`every menu passes the accessibility rules on a ${size}`, async ({ browser }) => {
    const page = await person(browser, `axe_${size}`, options)
    for (const path of PAGES) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const { violations } = await new AxeBuilder({ page }).withTags(rules).analyze()
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
      const isTooWide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      expect(isTooWide, `${path} scrolls sideways`).toBe(false)
    }
    await page.goto('/')
    await page.getByRole('button', { name: 'Open a room' }).click()
    await expect(page.getByText('Copy the link')).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).withTags(rules).analyze()
    expect(violations.map((v) => `room ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  })
}

test('the menus work with the keyboard alone', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari goes past links on every website, until its owner changes that in the settings.')
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused()
  const practise = page.getByRole('link', { name: 'Practise alone' })
  for (let i = 0; i < 20 && !(await practise.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/practice/)
  const drizzle = page.getByRole('radio', { name: /Drizzle/ })
  await drizzle.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: /Monsoon/ })).toBeChecked()
})

test('a key can be changed, and the choice stays', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: /^Left: A/ }).click()
  await page.keyboard.press('KeyS')
  await expect(page.getByRole('alert').filter({ hasText: 'used already' })).toBeVisible()
  await page.keyboard.press('KeyJ')
  await expect(page.getByRole('button', { name: 'Left: J' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Left: J' })).toBeVisible()
})

test('friends find each other, and an invite leads into the room', async ({ browser }) => {
  const [anu, babu] = await Promise.all([person(browser, 'anu_f'), person(browser, 'babu_f')])
  await anu.goto('/friends')
  await anu.getByLabel('Their username').fill('babu_f')
  await anu.getByRole('button', { name: 'Ask' }).click()
  await expect(anu.getByText('Asked babu_f.')).toBeVisible()
  await babu.goto('/friends')
  await babu.getByRole('button', { name: 'Accept anu_f' }).click()
  await expect(babu.getByRole('button', { name: 'Remove anu_f' })).toBeVisible()

  await anu.goto('/')
  await anu.getByRole('button', { name: 'Open a room' }).click()
  await anu.getByRole('button', { name: 'Invite babu_f' }).click()
  await expect(anu.getByRole('button', { name: 'Invited babu_f' })).toBeVisible()
  await babu.goto('/')
  await babu.getByRole('link', { name: 'Get on' }).click()
  await expect(babu.getByRole('button', { name: 'I am ready' })).toBeVisible()
  await expect(anu.locator('.crew b', { hasText: 'babu_f' })).toBeVisible()
})
