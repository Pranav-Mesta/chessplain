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

test('the board editor builds a position by drag and drop and analyses it', async ({ page }) => {
  await page.goto('/?line=e2e4')
  await expect(board(page)).toBeVisible()
  await page.getByRole('button', { name: 'Edit position' }).click()
  const ed = page.getByTestId('editor-board')
  // it opens on the current position
  await expect(ed).toHaveAttribute('data-placement', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR')

  await page.getByRole('button', { name: 'Clear board' }).click()
  await expect(ed).toHaveAttribute('data-placement', '8/8/8/8/8/8/8/8')
  await expect(page.getByRole('alert')).toHaveText(/Each side needs one king/)
  await expect(page.getByRole('button', { name: 'Analyse' })).toBeDisabled()

  const at = async (sq: string) => {
    const box = (await ed.locator('cg-board').boundingBox())!
    const f = sq.charCodeAt(0) - 97
    const r = Number(sq[1]) - 1
    return { x: box.x + ((f + 0.5) * box.width) / 8, y: box.y + ((7 - r + 0.5) * box.height) / 8 }
  }
  const dragIn = async (name: string, sq: string) => {
    const from = (await page.getByRole('button', { name, exact: true }).first().boundingBox())!
    const to = await at(sq)
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    await page.mouse.up()
  }
  await dragIn('White king', 'g1')
  await dragIn('Black king', 'g8')
  await dragIn('White rook', 'd1')
  // a tray piece picked as a tool: clicks put it down
  await page.getByRole('button', { name: 'Black pawn', exact: true }).first().click()
  for (const sq of ['f7', 'g7', 'h7']) {
    const p = await at(sq)
    await page.mouse.click(p.x, p.y)
  }
  await page.getByRole('button', { name: 'White pawn', exact: true }).first().click()
  for (const sq of ['f2', 'g2', 'h2']) {
    const p = await at(sq)
    await page.mouse.click(p.x, p.y)
  }
  await expect(ed).toHaveAttribute('data-placement', '6k1/5ppp/8/8/8/8/5PPP/3R2K1')
  // dragging a piece off the board removes it, with the move tool
  await page.getByRole('button', { name: 'Move pieces' }).first().click()
  const h2 = await at('h2')
  await page.mouse.move(h2.x, h2.y)
  await page.mouse.down()
  await page.mouse.move(h2.x + 400, h2.y, { steps: 6 })
  await page.mouse.up()
  await expect(ed).toHaveAttribute('data-placement', '6k1/5ppp/8/8/8/8/5PP1/3R2K1')
  await expect(page.getByRole('alert')).toHaveCount(0)
  // opened after 1.e4, so Black was to move
  await expect(page.getByRole('button', { name: 'Black', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'White', exact: true }).click()

  await page.getByRole('button', { name: 'Analyse' }).click()
  await expect(page).toHaveURL(/\/\?fen=6k1\/5ppp\/8\/8\/8\/8\/5PP1\/3R2K1_w_-_-_0_1$/)
  await expect(board(page)).toHaveAttribute('data-fen', '6k1/5ppp/8/8/8/8/5PP1/3R2K1 w - - 0 1')
  await expect(page.locator('.eval-num')).toHaveText('M1', { timeout: 30_000 })
  // a move keeps the position in the URL, and a reload lands on it
  await clickMove(page, 'd1', 'd8')
  await expect(page).toHaveURL(/\?fen=.*&line=d1d8$/)
  await page.reload()
  await expect(board(page)).toHaveAttribute('data-fen', /^3R2k1\//)
})

test('the board editor takes a pasted FEN, and Cancel leaves the board as it was', async ({ page }) => {
  await page.goto('/?line=e2e4')
  await expect(board(page)).toBeVisible()
  await page.getByRole('button', { name: 'Edit position' }).click()
  const fen = page.getByLabel('FEN')
  await fen.fill('4k3/8/8/8/8/8/8/R3K2R b KQ - 0 1')
  await expect(page.getByTestId('editor-board')).toHaveAttribute('data-placement', '4k3/8/8/8/8/8/8/R3K2R')
  await expect(page.getByRole('button', { name: 'Black', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('White kingside castling')).toBeChecked()
  await expect(page.getByLabel('Black kingside castling')).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(/\/\?line=e2e4$/)
  await expect(board(page)).toHaveAttribute('data-fen', /4P3/)
})
