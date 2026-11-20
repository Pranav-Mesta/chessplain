import { expect, test, type Page } from '@playwright/test'
import lz from 'lz-string'
import { CC_API, ccArchives, ccMonth, fixture, mockApi, northfile } from './api.ts'

const rows = (page: Page) => page.locator('[data-row]')
const field = (page: Page) => page.getByRole('textbox', { name: 'Username, game link or PGN' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear()
      sessionStorage.setItem('e2e-init', '1')
    }
  })
})

test('a username with Lichess selected opens /lichess/<name> and lists the games', async ({ page }) => {
  await mockApi(page, {
    'https://lichess.org/api/games/user/penguingim1?': { body: fixture('api/lichess-games.ndjson') },
  })
  await page.goto('/review')
  await field(page).fill('penguingim1')
  await page.getByRole('button', { name: 'Lichess' }).click()
  await page.getByRole('button', { name: 'Find games' }).click()
  await expect(page).toHaveURL(/\/lichess\/penguingim1$/)
  await expect(rows(page)).toHaveCount(3)
  await expect(page.getByRole('heading', { level: 1, name: 'penguingim1' })).toBeVisible()
  await expect(rows(page).first()).toContainText('Heisenberg01')
})

test('pasting the Opera PGN opens /review/pgn# with the game in the hash', async ({ page }) => {
  const opera = fixture('pgn/opera.pgn')
  await page.goto('/review')
  await field(page).focus()
  await page.evaluate((text) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, opera)
  await expect(field(page)).toHaveValue(opera)
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\/review\/pgn#.+/)
  const hash = new URL(page.url()).hash.slice(1)
  expect(lz.decompressFromEncodedURIComponent(hash)).toContain('17. Rd8#')
})

test('a bad PGN highlights the move and offers the legal part', async ({ page }) => {
  const bad = fixture('pgn/opera.pgn').replace('12. O-O-O', '12. Nxe9')
  await page.goto('/review')
  await field(page).fill(bad)
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page.getByText('Move 12 can’t be read: e9 isn’t a square.')).toBeVisible()
  await expect(page.locator('mark')).toHaveText('Nxe9')
  await page.getByRole('button', { name: 'Review moves 1–11' }).click()
  await expect(page).toHaveURL(/\/review\/pgn#.+/)
  const pgn = lz.decompressFromEncodedURIComponent(new URL(page.url()).hash.slice(1))
  expect(pgn).toContain('11. Bxb5+ Nbd7')
  expect(pgn).not.toContain('Nxe9')
})

test('a Lichess game link opens /review/lichess/<id>', async ({ page }) => {
  await page.goto('/review')
  await field(page).fill('https://lichess.org/rF6gn01H')
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\/review\/lichess\/rF6gn01H$/)
})

test('a Chess.com game link asks whose game it is, then opens the review', async ({ page }) => {
  await page.goto('/review')
  await field(page).fill('https://www.chess.com/game/live/184737879616')
  await page.getByRole('textbox', { name: 'Chess.com username' }).fill('Hikaru')
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page).toHaveURL(/\/review\/chesscom\/hikaru\/184737879616$/)
})

test('an unknown user shows not found with a way forward', async ({ page }) => {
  await mockApi(page, {})
  await page.goto('/review')
  await field(page).fill('nobody_here')
  await page.getByRole('button', { name: 'Find games' }).click()
  await expect(page.getByText('No Chess.com player called nobody_here.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Search Lichess' })).toBeVisible()
  await expect(page).toHaveURL(/\/review$/)
  // the field stays editable: fixing the name clears the error
  await field(page).fill('nobody_her')
  await expect(page.getByText('No Chess.com player called nobody_here.')).toHaveCount(0)

  // a direct visit gets the state block with an edit action
  await page.goto('/chesscom/nobody_here')
  await expect(page.getByRole('heading', { name: 'No Chess.com player called nobody_here' })).toBeVisible()
  await page.getByRole('link', { name: 'Edit username' }).click()
  await expect(page).toHaveURL(/\/review\?/)
  await expect(field(page)).toHaveValue('nobody_here')
})

test('a 429 shows a countdown, then retries on its own', async ({ page }) => {
  let n = 0
  await mockApi(page, {
    [`${CC_API}/busy/games/archives`]: () =>
      n++ === 0 ? { status: 429, headers: { 'Retry-After': '2' } } : { body: ccArchives('busy', ['2026/10']) },
    [`${CC_API}/busy/games/2026/10`]: { body: fixture('api/chesscom-2026-10.json') },
  })
  await page.goto('/chesscom/busy')
  await expect(page.getByRole('heading', { name: 'Chess.com is limiting requests' })).toBeVisible()
  await expect(page.getByText(/Trying again in 0:0[12]\./)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry now' })).toBeVisible()
  await expect(rows(page)).toHaveCount(3, { timeout: 6000 })
})

test('recent players appear as chips after a visit, and a chip fetches the newest games', async ({ page }) => {
  const calls = await mockApi(page, northfile())
  const newest = () => calls.filter((u) => u.endsWith('/northfile/games/2026/11')).length
  await page.goto('/chesscom/northfile')
  await expect(rows(page).first()).toBeVisible()
  expect(newest()).toBe(1)
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Review' }).click()
  const chip = page.getByRole('link', { name: /northfile.*Chess\.com/ })
  await expect(chip).toBeVisible()
  await chip.click()
  await expect(page).toHaveURL(/\/chesscom\/northfile$/)
  await expect.poll(newest).toBe(2)
  await expect(rows(page).first()).toBeVisible()
  // Back from a game still shows the cached list: the chip's refresh happens once.
  await rows(page).first().click()
  await expect(page).toHaveURL(/\/review\/chesscom\//)
  await page.goBack()
  await expect(rows(page).first()).toBeVisible()
  expect(newest()).toBe(2)
})

test('filters narrow the rows and live in the URL', async ({ page }) => {
  await mockApi(page, northfile())
  await page.goto('/chesscom/northfile')
  await expect(rows(page)).toHaveCount(40)
  await page.getByRole('group', { name: 'Time control' }).getByRole('button', { name: 'Bullet' }).click()
  await expect(page).toHaveURL(/tc=bullet/)
  // The few bullet rows leave the end of the list in view, so October loads by itself.
  // Once its heading is up the list is complete and the counts below can't move.
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible()
  await expect(async () => {
    const n = await rows(page).count()
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThan(40)
  }).toPass()
  const bullet = await rows(page).count()
  await expect(rows(page).locator('[data-tc]')).toHaveText(Array<string>(bullet).fill('1+0'))
  await page.getByRole('group', { name: 'Result' }).getByRole('button', { name: /^(Lost|Loss)/ }).click()
  await expect(page).toHaveURL(/r=loss/)
  // fewer rows, and every remaining one is a loss (the fixture's bullet games are all wins, so none may stay)
  await expect(async () => expect(await rows(page).count()).toBeLessThan(bullet)).toPass()
  await expect(rows(page).locator('[data-result]:not([data-result="loss"])')).toHaveCount(0)
})

test('a newline around a username does not make it a PGN', async ({ page }) => {
  await page.goto('/review')
  await field(page).focus()
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'hikaru\n')
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(field(page)).toHaveValue('hikaru')
  await expect(page.getByRole('button', { name: 'Find games' })).toBeVisible()
  // typed, too
  await field(page).fill('\nhikaru\n\n')
  await expect(page.getByRole('button', { name: 'Find games' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0)
  // a newline inside the text still does
  await field(page).fill('1. e4 e5\n2. Nf3 Nc6')
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible()
})

test('a search that finishes after the field changed does not navigate', async ({ page }) => {
  await mockApi(page, {})
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const headers = { 'Access-Control-Allow-Origin': '*' }
  await page.route(`${CC_API}/slowpoke/games/archives`, async (route) => {
    await gate
    await route.fulfill({ status: 200, body: ccArchives('slowpoke', ['2026/10']), headers })
  })
  await page.route(`${CC_API}/slowpoke/games/2026/10`, (route) =>
    route.fulfill({ status: 200, body: JSON.stringify(ccMonth('slowpoke', 2026, 10, 3)), headers }),
  )
  await page.goto('/review')
  await field(page).fill('slowpoke')
  await page.getByRole('button', { name: 'Find games' }).click()
  await expect(page.getByRole('button', { name: 'Find games' })).toBeDisabled()
  await field(page).fill('slowpoke2')
  release()
  await expect(page.getByRole('button', { name: 'Find games' })).toBeEnabled()
  await expect(page).toHaveURL(/\/review$/)
  await expect(field(page)).toHaveValue('slowpoke2')
})

test('a filter that matches nothing stops after three pages and offers Load more', async ({ page }) => {
  const months = ['2026/06', '2026/07', '2026/08', '2026/09', '2026/10']
  const table: Parameters<typeof mockApi>[1] = { [`${CC_API}/quiet/games/archives`]: { body: ccArchives('quiet', months) } }
  for (const m of months) {
    const [y, mo] = m.split('/').map(Number) as [number, number]
    const month = ccMonth('quiet', y, mo, 12)
    table[`${CC_API}/quiet/games/${m}`] = { body: JSON.stringify({ games: month.games.filter((g) => g.time_class === 'blitz') }) }
  }
  const calls = await mockApi(page, table)
  const pages = () => calls.filter((u) => /\/games\/\d{4}\/\d{2}$/.test(u)).length
  await page.goto('/chesscom/quiet?tc=bullet')
  await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No games match these filters' })).toBeVisible()
  expect(pages()).toBe(3)
  await page.getByRole('button', { name: 'Load more' }).click()
  await expect.poll(pages).toBe(4)
  await expect(page.getByRole('button', { name: 'Load more' })).toBeEnabled()
  expect(pages()).toBe(4)
  // clearing the filter shows rows and keeps scrolling on its own
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(rows(page).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0)
})

test('Continue lists the five latest reviews and links to each', async ({ page }) => {
  await page.goto('/review')
  await expect(field(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Continue' })).toHaveCount(0)
  await page.evaluate(() => {
    const now = Date.now()
    const list = Array.from({ length: 7 }, (_, i) => ({
      path: i === 1 ? '/review/pgn#abc' : `/review/lichess/game000${i}`,
      white: `white${i}`,
      black: `black${i}`,
      result: i === 2 ? '' : '1–0',
      openedAt: now - i * 86_400_000 * 2,
    }))
    localStorage.setItem('chessplain:reviews', JSON.stringify(list))
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Continue' })).toBeVisible()
  const links = page.getByRole('region', { name: 'Continue' }).getByRole('link')
  await expect(links).toHaveCount(5)
  await expect(links.first()).toContainText('white0 – black0')
  await expect(links.first()).toContainText('Lichess · today')
  await expect(links.first()).toContainText('1–0')
  await expect(links.nth(1)).toContainText('PGN')
  await expect(links.nth(1)).toHaveAttribute('href', '/review/pgn#abc')
  await expect(links.nth(2)).not.toContainText('–0')
  await links.nth(3).click()
  await expect(page).toHaveURL(/\/review\/lichess\/game0003$/)
})

test('scrolling to the bottom loads the next month', async ({ page }) => {
  await mockApi(page, northfile())
  await page.goto('/chesscom/northfile')
  await expect(rows(page)).toHaveCount(40)
  await expect(page.getByRole('heading', { name: 'October 2026' })).toHaveCount(0)
  await page.mouse.wheel(0, 20000)
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible()
  await expect(rows(page)).toHaveCount(70)
})

test('Chess960 rows are unsupported and games without moves are disabled', async ({ page }) => {
  await mockApi(page, northfile())
  await page.goto('/chesscom/northfile')
  const c960 = rows(page).filter({ hasText: 'Chess960' })
  await expect(c960).toHaveCount(1)
  await expect(c960).toHaveAttribute('aria-disabled', 'true')
  await expect(c960).toContainText('Not supported')
  await expect(c960.locator('a')).toHaveCount(0)
  expect(await c960.evaluate((el) => el.tagName)).not.toBe('A')
  const empty = rows(page).filter({ hasText: 'No moves' })
  await expect(empty).toHaveCount(1)
  await expect(empty).toHaveAttribute('aria-disabled', 'true')
  await c960.click({ force: true })
  await expect(page).toHaveURL(/\/chesscom\/northfile$/)
})

test('Back from a game restores the list, its filters and the scroll position', async ({ page }) => {
  const calls = await mockApi(page, northfile())
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/chesscom/northfile')
  await page.getByRole('group', { name: 'Time control' }).getByRole('button', { name: 'Blitz' }).click()
  await expect(page).toHaveURL(/tc=blitz/)
  await expect(rows(page).first()).toBeVisible()
  // load every month first so the list's length is settled before measuring
  // (an instant jump: a wheel scroll keeps animating and would fight the scrollTo below)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 600))
  await page.waitForFunction(() => Math.abs(window.scrollY - 600) < 2)
  const before = await page.evaluate(() => window.scrollY)
  const fetched = calls.length
  const target = rows(page).nth(8)
  const href = await target.getAttribute('href')
  await target.click()
  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await page.goBack()
  await expect(page).toHaveURL(/\/chesscom\/northfile\?tc=blitz$/)
  await expect(page.getByRole('group', { name: 'Time control' }).getByRole('button', { name: 'Blitz' })).toHaveAttribute('aria-pressed', 'true')
  await expect(rows(page).first()).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 4)
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(4)
  expect(calls.length).toBe(fetched)
})

test('an unknown route says so and links home', async ({ page }) => {
  await page.goto('/no/such/page/here')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await page.getByRole('link', { name: 'Review a game' }).click()
  await expect(page).toHaveURL(/\/review$/)
})

test('a page that fails to render shows the app’s error state', async ({ page }) => {
  await page.addInitScript(() => {
    window.IntersectionObserver = function () {
      throw new Error('render failure')
    } as unknown as typeof IntersectionObserver
  })
  await mockApi(page, northfile())
  await page.goto('/chesscom/northfile')
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
})

test('a paste of several games says the first one opens, and opens it', async ({ page }) => {
  const two = `${fixture('pgn/opera.pgn')}\n\n${fixture('pgn/immortal.pgn')}`
  await page.goto('/review')
  await field(page).fill(fixture('pgn/opera.pgn'))
  await expect(page.getByText(/First of \d+ games/)).toHaveCount(0)
  await field(page).fill(two)
  await expect(page.getByRole('status').filter({ hasText: 'First of 2 games' })).toBeVisible()
  await page.getByRole('button', { name: 'Review' }).click()
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page).toHaveTitle(/Morphy/)
})
