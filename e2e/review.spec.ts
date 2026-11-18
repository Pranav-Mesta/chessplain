import { expect, test, type Page } from '@playwright/test'
import lz from 'lz-string'
import { fixture, mockApi } from './api.ts'

/*
 * Review page, end to end, with the real Stockfish build. Depth is seeded low
 * through the settings key so a full Opera Game report takes a few seconds.
 */

const OPERA = fixture('pgn/opera.pgn')
const pgnUrl = (pgn: string, search = '') => `/review/pgn${search}#${lz.compressToEncodedURIComponent(pgn)}`

/** FEN after 1.e4 e5 2.Nf3 d6 3.d4 (ply 5). */
const FEN_PLY5 = 'rnbqkbnr/ppp2ppp/3p4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3'
const FEN_PLY4 = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3'

async function seed(page: Page, depth = 10) {
  await page.addInitScript((d) => {
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear()
      localStorage.setItem('chessplain:settings', JSON.stringify({ depth: d }))
      sessionStorage.setItem('e2e-init', '1')
    }
  }, depth)
}

const board = (page: Page) => page.getByTestId('board')
const current = (page: Page) => page.locator('.mv[aria-current="true"]')
const mainMoves = (page: Page) => page.locator('.ss-row .mv[data-id]')
const sideMoves = (page: Page) => page.locator('.var .mv[data-id]')
const progress = (page: Page) => page.getByRole('progressbar', { name: 'Analysing' })

async function open(page: Page, pgn = OPERA, search = '') {
  await page.goto(pgnUrl(pgn, search))
  await expect(board(page)).toBeVisible()
  await expect(mainMoves(page).first()).toBeVisible()
}

/** Centre of a square on the board, in page coordinates. */
async function square(page: Page, sq: string) {
  const box = (await page.locator('cg-board').boundingBox())!
  const flipped = (await board(page).getAttribute('data-orientation')) === 'black'
  const f = sq.charCodeAt(0) - 97
  const r = Number(sq[1]) - 1
  const col = flipped ? 7 - f : f
  const row = flipped ? r : 7 - r
  return { x: box.x + ((col + 0.5) * box.width) / 8, y: box.y + ((row + 0.5) * box.height) / 8 }
}

async function drag(page: Page, from: string, to: string) {
  const a = await square(page, from)
  const b = await square(page, to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 })
  await page.mouse.move(b.x, b.y, { steps: 4 })
  await page.mouse.up()
}

async function clickMove(page: Page, from: string, to: string) {
  const a = await square(page, from)
  const b = await square(page, to)
  await page.mouse.click(a.x, a.y)
  await expect(page.locator('cg-board square.selected')).toHaveCount(1)
  await page.mouse.click(b.x, b.y)
}

async function press(page: Page, key: string, times = 1) {
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
}

const reportDone = async (page: Page) => {
  await expect(progress(page)).toHaveCount(0, { timeout: 100_000 })
  await expect(page.locator('.ss-row .mv[data-id] [role="img"]')).toHaveCount(33, { timeout: 10_000 })
}

test.beforeEach(async ({ page }) => {
  await seed(page)
})

test('the board is usable before analysis completes and progress advances', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 14 })))
  await open(page)
  await expect(progress(page)).toBeVisible()
  const first = Number(await progress(page).getAttribute('aria-valuenow'))
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveText(/e4/)
  await expect
    .poll(async () => Number((await progress(page).getAttribute('aria-valuenow').catch(() => null)) ?? 999), { timeout: 30_000 })
    .toBeGreaterThan(first)
})

test('arrows, buttons and clicks move through the game', async ({ page }) => {
  await open(page)
  await press(page, 'ArrowRight', 5)
  await expect(current(page)).toHaveText(/^d4/)
  await expect(current(page)).toHaveAttribute('data-ply', '5')
  await expect(board(page)).toHaveAttribute('data-fen', FEN_PLY5)
  await expect(page).toHaveURL(/\?line=e2e4,e7e5,g1f3,d7d6,d2d4#/)
  await press(page, 'ArrowLeft')
  await expect(current(page)).toHaveText(/^d6/)
  await expect(board(page)).toHaveAttribute('data-fen', FEN_PLY4)

  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', FEN_PLY5)
  await page.getByRole('button', { name: 'Previous move' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', FEN_PLY4)
  await page.getByRole('button', { name: 'End' }).click()
  await expect(current(page)).toHaveText(/^Rd8#/)
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(current(page)).toHaveCount(0)
  await press(page, 'End')
  await expect(current(page)).toHaveText(/^Rd8#/)
  await press(page, 'Home')
  await expect(current(page)).toHaveCount(0)

  await mainMoves(page).filter({ hasText: /^Bc4/ }).click()
  await expect(current(page)).toHaveAttribute('data-ply', '11')
  // keys still work after clicking the list
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveAttribute('data-ply', '12')
})

test('a played side line leaves the main line alone and can be walked, left and deleted', async ({ page }) => {
  await open(page)
  await press(page, 'ArrowRight', 5)
  await drag(page, 'g8', 'f6')
  await expect(sideMoves(page)).toHaveCount(1)
  await expect(current(page)).toHaveText(/Nf6/)
  await clickMove(page, 'd4', 'e5')
  await expect(sideMoves(page)).toHaveCount(2)
  await expect(current(page)).toHaveText(/dxe5/)
  // main line unchanged
  await expect(mainMoves(page)).toHaveCount(33)
  await expect(mainMoves(page).nth(5)).toHaveText(/^Bg4/)

  await press(page, 'ArrowLeft')
  await expect(current(page)).toHaveText(/Nf6/)
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveText(/dxe5/)
  await page.getByRole('button', { name: 'Previous move' }).click()
  await expect(current(page)).toHaveText(/Nf6/)
  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(current(page)).toHaveText(/dxe5/)
  await press(page, 'ArrowLeft', 2)
  await expect(current(page)).toHaveAttribute('data-ply', '5')
  await press(page, 'ArrowDown')
  await expect(current(page)).toHaveAttribute('data-ply', '5')
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveText(/^Bg4/)
  await press(page, 'ArrowDown')
  await expect(current(page)).toHaveText(/Nf6/)

  await page.getByRole('button', { name: 'Back to game' }).click()
  await expect(current(page)).toHaveAttribute('data-ply', '5')
  await expect(page.getByRole('button', { name: 'Back to game' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Delete line' }).click()
  await expect(sideMoves(page)).toHaveCount(0)
  await expect(mainMoves(page)).toHaveCount(33)
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveText(/^Bg4/)
})

test('a promotion asks for the piece and records it', async ({ page }) => {
  const pgn = '[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Ka2 Kg7 *'
  await open(page, pgn)
  await drag(page, 'a7', 'a8')
  const picker = page.getByRole('dialog', { name: 'Promote to' })
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: 'Knight' }).click()
  await expect(picker).toHaveCount(0)
  await expect(current(page)).toHaveText(/a8=N/)
  await expect(board(page)).toHaveAttribute('data-fen', /^N7\//)
})

test('a reload inside a side line keeps the position and the line', async ({ page }) => {
  await open(page)
  await press(page, 'ArrowRight', 5)
  await drag(page, 'g8', 'f6')
  await expect(current(page)).toHaveText(/Nf6/)
  await clickMove(page, 'd4', 'e5')
  await expect(current(page)).toHaveText(/dxe5/)
  await page.waitForTimeout(700) // side lines save on a 300ms debounce
  await page.reload()
  await expect(current(page)).toHaveText(/dxe5/)
  await expect(sideMoves(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Back to game' })).toBeVisible()
  await press(page, 'ArrowLeft')
  await expect(current(page)).toHaveText(/Nf6/)
})

test('a reload right after a move keeps it', async ({ page }) => {
  await open(page)
  await press(page, 'ArrowRight', 5)
  await drag(page, 'g8', 'f6')
  await expect(current(page)).toHaveText(/Nf6/)
  await press(page, 'ArrowLeft')
  // the reload lands on this second line through ?line=; the first one only survives if saved
  await drag(page, 'b8', 'c6')
  await expect(current(page)).toHaveText(/Nc6/)
  await page.reload() // inside the 300ms save debounce
  await expect(current(page)).toHaveText(/Nc6/)
  await expect(sideMoves(page)).toHaveCount(2)
  await expect(sideMoves(page).filter({ hasText: /Nf6/ })).toHaveCount(1)
})

test.describe('report', () => {
  test.describe.configure({ retries: 1 })
  test('the finished report: accuracy, game rating, grade table, coach line and key moments', async ({ page }) => {
  // Multi-threaded Stockfish is not deterministic: at depth 8 it often misses Morphy's
  // follow-up and the core grades 15.Bxd7+ a mistake; at 12 it still does now and then
  // under parallel load (reported as a core concern). Depth 12, one retry.
  test.info().annotations.push({ type: 'engine', description: 'depth 12, nondeterministic' })
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 12 })))
  const rated = OPERA.replace('[Result "1-0"]', '[Result "1-0"]\n[WhiteElo "2600"]\n[BlackElo "1900"]')
  await open(page, rated)
  await reportDone(page)

  await mainMoves(page).filter({ hasText: /^Bxd7\+/ }).click()
  const coach = page.getByTestId('coach')
  await expect(coach).toContainText('Bxd7+')
  const line = (await coach.locator('.coach-line').textContent()) ?? ''
  expect(line).toContain('d7')
  expect(line).not.toMatch(/mistake/i)

  // n jumps to the first key moment
  await press(page, 'Home')
  const key = await page.evaluate(() => {
    const keys = ['Brilliant', 'Great', 'Inaccuracy', 'Mistake', 'Blunder', 'Miss']
    const btn = Array.from(document.querySelectorAll('.ss-row .mv[data-id]')).find((b) =>
      keys.includes(b.querySelector('[role="img"]')?.getAttribute('aria-label') ?? ''),
    )
    return btn?.getAttribute('data-id') ?? null
  })
  expect(key).not.toBeNull()
  await press(page, 'n')
  await expect(current(page)).toHaveAttribute('data-id', key!)

  await page.getByRole('tab', { name: 'Report' }).click()
  const rep = page.getByRole('tabpanel', { name: 'Report' })
  await expect(rep.getByTestId('accuracy-white')).toHaveText(/^\d{1,3}/)
  await expect(rep.getByTestId('accuracy-black')).toHaveText(/^\d{1,3}/)
  await expect(rep.getByTestId('rating-white')).toContainText(/\d{3,4}\s*game rating/)
  await expect(rep.getByTestId('rating-black')).toContainText(/\d{3,4}\s*game rating/)
  await expect(rep.getByTestId('rating-white')).toContainText('2600')
  await expect(rep.getByTestId('rating-black')).toContainText('1900')
  const rows = rep.locator('table.gtable tbody tr')
  await expect(rows).toHaveCount(10)
  const total = await rows.evaluateAll((trs) =>
    trs.reduce((s, tr) => s + Number(tr.children[1]!.textContent) + Number(tr.children[2]!.textContent), 0),
  )
  expect(total).toBe(33)
  // move controls stay available on the Report tab
  await page.getByRole('button', { name: 'Next move' }).click()
})

})

test('clicking the eval graph jumps to that move', async ({ page }) => {
  await open(page)
  const graph = page.getByRole('slider', { name: 'Evaluation graph' })
  const box = (await graph.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2)
  await expect(graph).toHaveAttribute('aria-valuenow', /^1[6-8]$/)
  const ply = await graph.getAttribute('aria-valuenow')
  await expect(current(page)).toHaveAttribute('data-ply', ply!)
  await page.mouse.click(box.x + 2, box.y + box.height / 2)
  await expect(graph).toHaveAttribute('aria-valuenow', '0')
})

test('the copied report link reopens on the same position', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await press(page, 'ArrowRight', 7)
  await expect(current(page)).toHaveAttribute('data-ply', '7')
  const fen = await board(page).getAttribute('data-fen')
  await page.getByRole('tab', { name: 'Report' }).click()
  await page.getByRole('button', { name: 'Copy report link' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url).toMatch(/\/review\/pgn\?line=.+#.+/)
  const other = await context.newPage()
  await other.goto(url)
  await expect(other.locator('.mv[aria-current="true"]')).toHaveAttribute('data-ply', '7')
  await expect(other.getByTestId('board')).toHaveAttribute('data-fen', fen!)
})

test('a link shared from a side line lands on it in a fresh browser, without the other side lines', async ({ page, context, browser, browserName }) => {
  test.skip(browserName !== 'chromium')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  // a side line the sharer keeps to themself: 3...Nf6
  await press(page, 'ArrowRight', 5)
  await drag(page, 'g8', 'f6')
  await expect(current(page)).toHaveText(/Nf6/)
  await page.getByRole('button', { name: 'Back to game' }).click()
  // the shared one: 4...d5 instead of 4...Bxf3
  await press(page, 'ArrowRight', 2)
  await expect(current(page)).toHaveAttribute('data-ply', '7')
  await drag(page, 'd6', 'd5')
  await expect(current(page)).toHaveText(/d5/)
  const fen = await board(page).getAttribute('data-fen')
  await page.getByRole('tab', { name: 'Report' }).click()
  await page.getByRole('button', { name: 'Copy report link' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())

  const fresh = await browser.newContext()
  const other = await fresh.newPage()
  await other.goto(url)
  await expect(other.getByTestId('board')).toHaveAttribute('data-fen', fen!)
  await expect(other.locator('.mv[aria-current="true"]')).toHaveText(/d5/)
  await expect(other.locator('.var .mv[data-id]')).toHaveCount(1)
  await expect(other.locator('.var .mv[data-id]')).toHaveText(/d5/)
  await fresh.close()
})

test('a ?line= that leads nowhere is cleared, and a broken one keeps its valid part', async ({ page }) => {
  await open(page, OPERA, '?line=e2e5')
  await expect(current(page)).toHaveCount(0)
  await expect(page).not.toHaveURL(/line=/)
  await expect(page).toHaveURL(/\/review\/pgn#/)
  await open(page, OPERA, '?line=e2e4,e7e5,zzzz')
  await expect(current(page)).toHaveAttribute('data-ply', '2')
  await expect(page).toHaveURL(/\?line=e2e4,e7e5#/)
})

test('when the multi-threaded engine fails to load, the review completes on the single-threaded one', async ({ page }) => {
  test.setTimeout(120_000)
  await page.route('**/engine/stockfish-19-lite.js', (route) => route.abort())
  await open(page)
  await reportDone(page)
  await expect(page.locator('.rv')).toHaveAttribute('data-engine', 'lite-single')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('Back mid-analysis leaves the page in one press without console errors', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 16 })))
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/review')
  await page.getByRole('textbox', { name: 'Username, game link or PGN' }).fill(OPERA)
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(board(page)).toBeVisible()
  await expect(progress(page)).toBeVisible()
  await press(page, 'ArrowRight', 3)
  await expect(page).toHaveURL(/\?line=e2e4,e7e5,g1f3#/)
  await page.goBack()
  await expect(page).toHaveURL(/\/review$/)
  await expect(page.getByRole('heading', { name: 'Review a game' })).toBeVisible()
  await page.waitForTimeout(500)
  expect(errors).toEqual([])
})

test('a phone gets no sideways scroll and thumb-reach controls', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page)
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scroll).toBeLessThanOrEqual(375)
  for (const name of ['Previous move', 'Next move']) {
    const box = (await page.getByRole('button', { name }).boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(812 - 120)
    expect(box.y + box.height).toBeLessThanOrEqual(812)
  }
  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', /4P3/)
  for (const tab of ['Report', 'Settings']) {
    await page.getByRole('tab', { name: tab }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    const box = (await page.getByRole('button', { name: 'Next move' }).boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(812 - 120)
  }
})

test('a Lichess game shows its players and opens from the list on the searched player’s side', async ({ page }) => {
  await mockApi(page, {
    'https://lichess.org/game/export/rF6gn01H?': { body: fixture('api/lichess-game.json') },
    'https://lichess.org/api/games/user/penguingim1?': { body: fixture('api/lichess-games.ndjson') },
  })
  await page.goto('/review/lichess/rF6gn01H')
  await expect(board(page)).toHaveAttribute('data-orientation', 'white')
  await expect(page.locator('.pstrip').filter({ hasText: 'penguingim1' })).toContainText('2808')
  await expect(page.locator('.pstrip').filter({ hasText: 'Heisenberg01' })).toContainText('2816')
  await expect(page).toHaveTitle(/penguingim1 – Heisenberg01/)

  await page.goto('/lichess/penguingim1')
  await page.locator('[data-row]').filter({ hasText: 'Sulfur64' }).click()
  await expect(page).toHaveURL(/\/review\/lichess\/BLyW4wWB$/)
  await expect(board(page)).toHaveAttribute('data-orientation', 'black')
  // Back returns to the list in one press
  await page.goBack()
  await expect(page).toHaveURL(/\/lichess\/penguingim1$/)
})

test('the phone back button says where it leads and goes there', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await mockApi(page, {
    'https://lichess.org/api/games/user/penguingim1?': { body: fixture('api/lichess-games.ndjson') },
  })
  const backBtn = page.locator('.tb-back')
  const idx = () => page.evaluate(() => (history.state as { idx?: number } | null)?.idx ?? 0)

  // opened directly: up to the load page, replacing the review
  await open(page)
  await expect(backBtn).toHaveAttribute('aria-label', 'Load')
  await backBtn.click()
  await expect(page).toHaveURL(/\/review$/)
  expect(await idx()).toBe(0)

  // from the load page: history back, labelled neutrally
  await page.getByRole('textbox', { name: 'Username, game link or PGN' }).fill(OPERA)
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(board(page)).toBeVisible()
  await expect(backBtn).toHaveAttribute('aria-label', 'Back')
  await backBtn.click()
  await expect(page).toHaveURL(/\/review$/)
  expect(await idx()).toBe(0)

  // from the list: history back, labelled by the list
  await page.goto('/lichess/penguingim1')
  await page.locator('[data-row]').filter({ hasText: 'Sulfur64' }).click()
  await expect(page).toHaveURL(/\/review\/lichess\/BLyW4wWB$/)
  await expect(backBtn).toHaveAttribute('aria-label', 'Games')
  await backBtn.click()
  await expect(page).toHaveURL(/\/lichess\/penguingim1$/)
})

test('a broken link says so and offers a way on', async ({ page }) => {
  const good = lz.compressToEncodedURIComponent(OPERA)
  // garbage, empty, truncated (lz returns null or junk), and a non-PGN payload
  for (const hash of ['not-a-game', '', good.slice(0, 40), '%E0%A4%A', lz.compressToEncodedURIComponent('hello world')]) {
    await page.goto(`/review/pgn#${hash}`)
    await expect(page.getByRole('heading', { name: 'This game can’t be read' })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Load a game' }).click()
  await expect(page).toHaveURL(/\/review$/)
})

test('f flips the board and keys are ignored while typing in a field', async ({ page }) => {
  await open(page)
  await press(page, 'f')
  await expect(board(page)).toHaveAttribute('data-orientation', 'black')
  await page.getByRole('tab', { name: 'Settings' }).click()
  await page.getByLabel('Depth').focus()
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveCount(0)
  await page.getByRole('tab', { name: 'Review' }).click()
  // a focused tab keeps the arrows for itself; with focus elsewhere they step the game
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  await press(page, 'ArrowRight')
  await expect(current(page)).toHaveText(/^e4/)
  await press(page, 'f')
  await expect(board(page)).toHaveAttribute('data-orientation', 'white')
})

test('the tabs are a roving tablist: arrows, Home and End move between them and the move keys stay out', async ({ page }) => {
  await open(page)
  const tab = (name: string) => page.getByRole('tab', { name })
  await expect(tab('Review')).toHaveAttribute('tabindex', '0')
  await expect(tab('Report')).toHaveAttribute('tabindex', '-1')
  await tab('Review').focus()
  await press(page, 'ArrowRight')
  await expect(tab('Report')).toHaveAttribute('aria-selected', 'true')
  await expect(tab('Report')).toBeFocused()
  await expect(tab('Report')).toHaveAttribute('tabindex', '0')
  await expect(tab('Review')).toHaveAttribute('tabindex', '-1')
  await press(page, 'End')
  await expect(tab('Settings')).toBeFocused()
  await expect(tab('Settings')).toHaveAttribute('aria-selected', 'true')
  await press(page, 'ArrowRight')
  await expect(tab('Review')).toBeFocused()
  await press(page, 'ArrowLeft')
  await expect(tab('Settings')).toBeFocused()
  await press(page, 'Home')
  await expect(tab('Review')).toBeFocused()
  await expect(tab('Review')).toHaveAttribute('aria-selected', 'true')
  // none of that stepped the game
  await expect(current(page)).toHaveCount(0)
  await expect(page.getByRole('slider', { name: 'Evaluation graph' })).toHaveAttribute('aria-valuenow', '0')
})

test('arrow keys on the focused eval graph move the cursor once per press', async ({ page }) => {
  await open(page)
  const graph = page.getByRole('slider', { name: 'Evaluation graph' })
  await graph.focus()
  await press(page, 'ArrowRight')
  await expect(graph).toHaveAttribute('aria-valuenow', '1')
  await press(page, 'ArrowRight')
  await expect(graph).toHaveAttribute('aria-valuenow', '2')
  await press(page, 'ArrowLeft')
  await expect(graph).toHaveAttribute('aria-valuenow', '1')
  await press(page, 'End')
  await expect(graph).toHaveAttribute('aria-valuenow', '33')
  await press(page, 'Home')
  await expect(graph).toHaveAttribute('aria-valuenow', '0')
})

test('the depth slider starts at the analysis minimum and a pending change survives leaving the tab', async ({ page }) => {
  await open(page)
  await page.getByRole('tab', { name: 'Settings' }).click()
  const depth = page.getByLabel('Depth')
  await expect(depth).toHaveAttribute('min', '10')
  await expect(depth).toHaveAttribute('max', '20')
  await depth.focus()
  await press(page, 'ArrowRight')
  await expect(depth).toHaveValue('11')
  // leave inside the 400 ms debounce window
  await page.getByRole('tab', { name: 'Review' }).click()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('chessplain:settings') ?? '{}').depth))
    .toBe(11)
})

test('a stored depth below the minimum is raised to it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('chessplain:settings', JSON.stringify({ depth: 6 })))
  await open(page)
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(page.getByLabel('Depth')).toHaveValue('10')
})

test('a review chunk that fails to load shows a retry that reloads', async ({ page }) => {
  let blocked = true
  await page.route('**/assets/ReviewPage-*.js', (route) => (blocked ? route.abort() : route.continue()))
  await page.goto(pgnUrl(OPERA))
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeVisible()
  blocked = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(board(page)).toBeVisible()
})
