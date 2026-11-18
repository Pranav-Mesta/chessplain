import { expect, test, type Page } from '@playwright/test'

/* The analysis board (the home screen) and the side navigation, with the real Stockfish build. */

const board = (page: Page) => page.getByTestId('board')
const mainMoves = (page: Page) => page.locator('.ss-row .mv[data-id]')
const sideMoves = (page: Page) => page.locator('.var .mv[data-id]')

async function square(page: Page, sq: string) {
  const box = (await page.locator('cg-board').boundingBox())!
  const flipped = (await board(page).getAttribute('data-orientation')) === 'black'
  const f = sq.charCodeAt(0) - 97
  const r = Number(sq[1]) - 1
  const col = flipped ? 7 - f : f
  const row = flipped ? r : 7 - r
  return { x: box.x + ((col + 0.5) * box.width) / 8, y: box.y + ((row + 0.5) * box.height) / 8 }
}

async function clickMove(page: Page, from: string, to: string) {
  const a = await square(page, from)
  const b = await square(page, to)
  await page.mouse.click(a.x, a.y)
  await expect(page.locator('cg-board square.selected')).toHaveCount(1)
  await page.mouse.click(b.x, b.y)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear()
      localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 10 }))
      sessionStorage.setItem('e2e-init', '1')
    }
  })
})

test('the board is the home screen; the side nav leads to Review and back to a fresh board', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Sections' })
  await expect(nav.getByRole('link', { name: 'Analysis' })).toHaveAttribute('aria-current', 'page')
  await expect(board(page)).toBeVisible()
  await expect(page.locator('.lines .line').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Next key moment' })).toHaveCount(0)

  await clickMove(page, 'e2', 'e4')
  await clickMove(page, 'e7', 'e5')
  await expect(page).toHaveURL(/\/\?line=e2e4,e7e5$/)
  await expect(mainMoves(page)).toHaveCount(2)

  await page.keyboard.press('ArrowLeft')
  await clickMove(page, 'c7', 'c5')
  await expect(mainMoves(page)).toHaveCount(2)
  await expect(sideMoves(page)).toHaveCount(1)

  // A refresh lands on the same position.
  await page.reload()
  await expect(page).toHaveURL(/\?line=e2e4,c7c5$/)
  await expect(page.locator('.mv[aria-current="true"]')).toHaveText(/c5/)

  // Review is the second section.
  await nav.getByRole('link', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\/review$/)
  await expect(nav.getByRole('link', { name: 'Review' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Review a game' })).toBeVisible()

  // Back to Analysis: a fresh board.
  await nav.getByRole('link', { name: 'Analysis' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(board(page)).toBeVisible()
  await expect(mainMoves(page)).toHaveCount(0)
})

test('an old /analysis link lands on the board with its line', async ({ page }) => {
  await page.goto('/analysis?line=d2d4')
  await expect(page).toHaveURL(/\/\?line=d2d4$/)
  await expect(page.locator('.mv[aria-current="true"]')).toHaveText(/d4/)
})

test('on a phone the menu opens the side nav as a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(board(page)).toBeVisible()
  const menu = page.getByRole('button', { name: 'Menu' })
  await menu.click()
  const drawer = page.getByRole('dialog', { name: 'Menu' })
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await menu.click()
  await drawer.getByRole('link', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\/review$/)
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Review a game' })).toBeVisible()
})
