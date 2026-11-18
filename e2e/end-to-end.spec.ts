import { expect, test } from '@playwright/test'
import { mockApi, northfile } from './api.ts'

/*
 * The whole journey against the production build served by `vite preview` (see
 * playwright.config.ts), COOP/COEP on, the real multi-threaded Stockfish, and the
 * Chess.com API served from fixtures. Navigation uses browser history only.
 */

const rows = (page: import('@playwright/test').Page) => page.locator('[data-row]')

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear()
      // the lowest depth the analysis accepts keeps three runs of this journey quick
      localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 10 }))
      sessionStorage.setItem('e2e-init', '1')
    }
  })
})

test('username to list to review and back, twice, through history alone', async ({ page }) => {
  test.setTimeout(90_000)
  const calls = await mockApi(page, northfile())

  // The page is cross-origin isolated, so the multi-threaded engine is available.
  const home = await page.goto('/review')
  expect(home?.headers()['cross-origin-opener-policy']).toBe('same-origin')
  expect(home?.headers()['cross-origin-embedder-policy']).toBe('require-corp')
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
  await expect(page.getByRole('heading', { name: 'Continue' })).toHaveCount(0)

  // username -> list
  await page.getByRole('textbox', { name: 'Username, game link or PGN' }).fill('northfile')
  await page.getByRole('button', { name: 'Find games' }).click()
  await expect(page).toHaveURL(/\/chesscom\/northfile$/)
  await expect(rows(page)).toHaveCount(40)
  const fetched = calls.length

  // list -> first game: analysis starts, the board answers the keyboard, on the multi-threaded engine
  const first = rows(page).nth(1)
  const firstHref = (await first.getAttribute('href'))!
  await first.click()
  await expect(page).toHaveURL(new RegExp(`${firstHref}$`))
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Analysing' })).toBeVisible()
  await expect(page.locator('.rv')).toHaveAttribute('data-engine', 'lite')
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
  const url = page.url()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect(page.locator('.mv[aria-current="true"]')).toHaveAttribute('data-ply', '3')
  expect(page.url().split('?')[0]).toBe(url) // stepping never adds a history entry (and keeps the path)

  // Back: one press returns to the list, as it was
  await page.goBack()
  await expect(page).toHaveURL(/\/chesscom\/northfile$/)
  await expect(rows(page)).toHaveCount(40)

  // list -> another game
  const second = rows(page).nth(0)
  const secondHref = (await second.getAttribute('href'))!
  expect(secondHref).not.toBe(firstHref)
  await second.click()
  await expect(page).toHaveURL(new RegExp(`${secondHref}$`))
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page.locator('.rv')).toHaveAttribute('data-engine', 'lite')

  // Back, Back: the list, then home
  await page.goBack()
  await expect(page).toHaveURL(/\/chesscom\/northfile$/)
  await expect(rows(page)).toHaveCount(40)
  await page.goBack()
  await expect(page).toHaveURL(/\/review$/)
  await expect(page.getByRole('textbox', { name: 'Username, game link or PGN' })).toBeVisible()

  // opening a review twice never refetched the list, and both reviews are listed under Continue
  expect(calls.length).toBe(fetched)
  const links = page.getByRole('region', { name: 'Continue' }).getByRole('link')
  await expect(links).toHaveCount(2)
  await expect(links.nth(0)).toHaveAttribute('href', secondHref)
  await expect(links.nth(1)).toHaveAttribute('href', firstHref)
  await expect(links.nth(0)).toContainText('Chess.com')
})
