import { expect, test } from '@playwright/test'

/* Settings: one page in the side nav for every app-wide choice. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear()
      localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 10 }))
      sessionStorage.setItem('e2e-init', '1')
    }
  })
})

test('the side nav opens Settings, and its choices are saved and reach the board', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Sections' })
  await nav.getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(nav.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('radio', { name: 'Walnut' }).click()
  await expect(page.getByRole('radio', { name: 'Walnut' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('switch', { name: 'Move sounds' }).click()
  await expect(page.getByRole('switch', { name: 'Move sounds' })).toHaveAttribute('aria-checked', 'false')

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chessplain:settings') ?? '{}'))
  expect(saved).toMatchObject({ boardTheme: 'walnut', sound: false })

  await nav.getByRole('link', { name: 'Analysis' }).click()
  await expect(page.locator('.rv')).toHaveAttribute('data-board', 'walnut')
  const sound = page.getByRole('button', { name: 'Sound' })
  await expect(sound).toBeVisible()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
})

test('the depth slider runs from the analysis minimum to 20 and saves each step', async ({ page }) => {
  await page.goto('/settings')
  const depth = page.getByLabel('Depth')
  await expect(depth).toHaveAttribute('min', '10')
  await expect(depth).toHaveAttribute('max', '20')
  await expect(depth).toHaveValue('10')
  await depth.focus()
  await page.keyboard.press('ArrowRight')
  await expect(depth).toHaveValue('11')
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('chessplain:settings') ?? '{}').depth))
    .toBe(11)
})

test('a stored depth below the minimum is raised to it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 6 })))
  await page.goto('/settings')
  await expect(page.getByLabel('Depth')).toHaveValue('10')
})

test('on a phone Settings fits the screen and is in the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByTestId('board')).toBeVisible()
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByRole('radio', { name: 'Night' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
