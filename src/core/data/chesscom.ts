import { getJson, normaliseUsername } from './http'
import { asResult, pgnHasMoves, pgnHeaders } from './pgnutil'
import { timeClassFromHeaders } from '../report/timeclass'
import { DataError, type GameResult, type GameSummary } from './types'

const BASE = 'https://api.chess.com/pub/player'
const MAX_EMPTY_MONTHS = 6
const MAX_FIND_MONTHS = 12
const DRAWN = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

interface RawSide {
  username: string
  rating?: number
  result?: string
}
interface RawGame {
  url: string
  pgn?: string
  time_class?: string
  rules?: string
  end_time?: number
  white: RawSide
  black: RawSide
}

function resultOf(g: RawGame, headerResult: string | undefined): GameResult {
  const h = asResult(headerResult)
  if (h && h !== '*') return h
  if (g.white.result === 'win') return '1-0'
  if (g.black.result === 'win') return '0-1'
  if (DRAWN.has(g.white.result ?? '') || DRAWN.has(g.black.result ?? '')) return '1/2-1/2'
  return h ?? '*'
}

/** Readable opening name from the ECOUrl slug (move sequence cut), else the ECO code. */
export function openingFrom(headers: Record<string, string>): string | undefined {
  const m = /\/openings\/([^/?#]+)/.exec(headers['ECOUrl'] ?? '')
  if (m) {
    const words: string[] = []
    for (const t of m[1]!.split('-')) {
      if (/\d+\./.test(t) || t.startsWith('...')) break
      words.push(t)
    }
    if (words.length > 0) return words.join(' ')
  }
  return headers['ECO'] || undefined
}

function toSummary(g: RawGame): GameSummary {
  const pgn = g.pgn ?? ''
  const headers = pgnHeaders(pgn)
  const tc = g.time_class
  const timeClass =
    tc === 'bullet' || tc === 'blitz' || tc === 'rapid' || tc === 'daily' ? tc : timeClassFromHeaders(headers)
  const side = (s: RawSide) => (s.rating === undefined ? { name: s.username } : { name: s.username, rating: s.rating })
  const opening = openingFrom(headers)
  return {
    site: 'chesscom',
    id: /(\d+)\/?$/.exec(g.url.split(/[?#]/)[0]!)?.[1] ?? g.url,
    url: g.url,
    white: side(g.white),
    black: side(g.black),
    result: resultOf(g, headers['Result']),
    timeClass,
    variant: !g.rules || g.rules === 'chess' ? 'standard' : g.rules,
    endTime: (g.end_time ?? 0) * 1000,
    ...(opening ? { opening } : {}),
    hasMoves: pgnHasMoves(pgn),
    pgn,
  }
}

async function archives(username: string): Promise<string[]> {
  const r = await getJson<{ archives?: string[] }>(`${BASE}/${username}/games/archives`)
  return r.archives ?? []
}

async function month(url: string): Promise<GameSummary[]> {
  const r = await getJson<{ games?: RawGame[] }>(url)
  return (r.games ?? []).map(toSummary).sort((a, b) => b.endTime - a.endTime)
}

/** One page: the newest non-empty month at or before the cursor archive URL. */
export async function listGames(
  username: string,
  cursor?: string,
): Promise<{ games: GameSummary[]; next?: string }> {
  const list = await archives(normaliseUsername(username))
  let i = cursor === undefined ? list.length - 1 : list.indexOf(cursor)
  let empty = 0
  while (i >= 0 && empty < MAX_EMPTY_MONTHS) {
    const games = await month(list[i]!)
    if (games.length > 0) return i > 0 ? { games, next: list[i - 1]! } : { games }
    empty++
    i--
  }
  return { games: [] }
}

/** Search the newest 12 archives for a game id. */
export async function findGame(username: string, id: string): Promise<GameSummary> {
  const list = await archives(normaliseUsername(username))
  for (const url of list.slice(-MAX_FIND_MONTHS).reverse()) {
    const hit = (await month(url)).find((g) => g.id === id)
    if (hit) return hit
  }
  throw new DataError('not_found')
}
