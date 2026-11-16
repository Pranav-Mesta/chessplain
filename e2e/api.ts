import { readFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'

export const fixture = (name: string) =>
  readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), 'utf8')

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After' }
const CC = 'https://api.chess.com/pub/player'

export type Reply = { status?: number; body?: string; headers?: Record<string, string> }
type Handler = Reply | ((url: string) => Reply)

/**
 * Serves api.chess.com and lichess.org from a url → reply table. Keys match the
 * full URL, or its path when the key ends in '?' (query ignored). Anything
 * unmatched is a 404, so no test reaches the real network.
 */
export async function mockApi(page: Page, table: Record<string, Handler>) {
  const calls: string[] = []
  const handle = async (route: Route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...CORS, 'Access-Control-Allow-Headers': '*' } })
    const url = req.url()
    calls.push(url)
    const bare = url.split('?')[0]!
    const h = table[url] ?? table[`${bare}?`]
    const r: Reply = h === undefined ? { status: 404, body: '{}' } : typeof h === 'function' ? h(url) : h
    await route.fulfill({ status: r.status ?? 200, body: r.body ?? '', headers: { ...CORS, ...(r.headers ?? {}) } })
  }
  await page.route('https://api.chess.com/**', handle)
  await page.route('https://lichess.org/**', handle)
  return calls
}

/* ---------- synthetic chess.com player 'northfile' ---------- */

const OPP = [
  'kestrel_9', 'mateinbothways', 'rookandroll', 'pawnstorm77', 'el_alfil', 'zugzwangster', 'quietmoves',
  'fianchettoed', 'nimzo_now', 'opposition', 'twobishops', 'h_file_hero', 'castlelong', 'gambiteer', 'endgame_ed',
]
const OPENINGS = [
  'Sicilian-Defense-Najdorf-Variation-6.Be3', 'Italian-Game-Giuoco-Pianissimo-4.d3', 'Queens-Gambit-Declined-3.Nc3',
  'Caro-Kann-Defense-Advance-Variation-3...Bf5', 'London-System-2...Nf6', 'French-Defense-Winawer-Variation-4.e5',
]
const TC = [
  ['blitz', '180'], ['blitz', '180+2'], ['bullet', '60'], ['rapid', '600'], ['blitz', '180'], ['daily', '1/86400'],
] as const

export interface SynthOpts {
  chess960At?: number[]
  noMovesAt?: number[]
}

/** One archive month of `count` games, newest last (as chess.com serves it). */
export function ccMonth(user: string, year: number, month: number, count: number, opts: SynthOpts = {}) {
  const games = []
  for (let i = 0; i < count; i++) {
    const day = 27 - Math.floor((i * 26) / count)
    const end = Date.UTC(year, month - 1, day, 18, 59 - (i % 50)) / 1000
    const meWhite = i % 2 === 0
    const [timeClass, timeControl] = TC[i % TC.length]!
    const outcome = (['win', 'loss', 'win', 'draw'] as const)[i % 4]
    const opp = OPP[(i + month) % OPP.length]!
    const myR = 1850 + ((i * 7) % 30)
    const oppR = 1790 + ((i * 13) % 170)
    const whiteWins = outcome === 'draw' ? null : (outcome === 'win') === meWhite
    const result = whiteWins === null ? '1/2-1/2' : whiteWins ? '1-0' : '0-1'
    const side = (name: string, rating: number, white: boolean) => ({
      username: name,
      rating,
      result: whiteWins === null ? 'agreed' : whiteWins === white ? 'win' : 'resigned',
    })
    const white = meWhite ? side(user, myR, true) : side(opp, oppR, true)
    const black = meWhite ? side(opp, oppR, false) : side(user, myR, false)
    const noMoves = opts.noMovesAt?.includes(i) ?? false
    const plies = 20 + ((i * 11) % 60)
    let moves = ''
    for (let p = 0; p < plies; p++) {
      const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'][p % 4]!
      moves += p % 2 === 0 ? `${p / 2 + 1}. ${shuffle} ` : `${shuffle} `
    }
    const id = String(180000000000 + year * 10000 + month * 100 + i)
    const pgn = [
      '[Event "Live Chess"]',
      '[Site "Chess.com"]',
      `[White "${white.username}"]`,
      `[Black "${black.username}"]`,
      `[Result "${noMoves ? '*' : result}"]`,
      `[ECOUrl "https://www.chess.com/openings/${OPENINGS[i % OPENINGS.length]}"]`,
      `[TimeControl "${timeControl}"]`,
      '',
      noMoves ? '*' : `${moves}${result}`,
    ].join('\n')
    games.push({
      url: `https://www.chess.com/game/live/${id}`,
      pgn,
      time_class: timeClass,
      rules: opts.chess960At?.includes(i) ? 'chess960' : 'chess',
      end_time: end,
      white,
      black,
    })
  }
  return { games: games.reverse() }
}

export const ccArchives = (user: string, months: string[]) =>
  JSON.stringify({ archives: months.map((m) => `${CC}/${user}/games/${m}`) })

/** northfile: Nov 2026 (40 games, a Chess960 at 3, an empty game at 5), Oct 2026 (30 games). */
export function northfile(): Record<string, Reply> {
  return {
    [`${CC}/northfile/games/archives`]: { body: ccArchives('northfile', ['2026/10', '2026/11']) },
    [`${CC}/northfile/games/2026/11`]: { body: JSON.stringify(ccMonth('northfile', 2026, 11, 40, { chess960At: [3], noMovesAt: [5] })) },
    [`${CC}/northfile/games/2026/10`]: { body: JSON.stringify(ccMonth('northfile', 2026, 10, 30)) },
  }
}

export const CC_API = CC
