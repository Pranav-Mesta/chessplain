import { getJson, getText, normaliseUsername } from './http'
import { asResult, pgnHeaders } from './pgnutil'
import type { GameResult, GameSummary, Player } from './types'

const BASE = 'https://lichess.org'
const PAGE = 50

interface RawSide {
  user?: { name: string }
  aiLevel?: number
  rating?: number
}
interface RawGame {
  id: string
  variant?: string
  speed?: string
  createdAt: number
  lastMoveAt?: number
  status?: string
  winner?: 'white' | 'black'
  players: { white: RawSide; black: RawSide }
  opening?: { name?: string }
  moves?: string
  pgn?: string
}

function player(s: RawSide): Player {
  const name = s.user?.name ?? (s.aiLevel === undefined ? 'Anonymous' : `Stockfish level ${s.aiLevel}`)
  return s.rating === undefined ? { name } : { name, rating: s.rating }
}

function timeClassOf(speed: string | undefined): GameSummary['timeClass'] {
  switch (speed) {
    case 'ultraBullet':
    case 'bullet':
      return 'bullet'
    case 'blitz':
      return 'blitz'
    case 'classical':
      return 'classical'
    case 'correspondence':
      return 'daily'
    default:
      return 'rapid'
  }
}

function toSummary(g: RawGame): GameSummary {
  const pgn = g.pgn ?? ''
  const fromPgn = asResult(pgnHeaders(pgn)['Result'])
  const result: GameResult =
    fromPgn ??
    (g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : g.status === 'draw' || g.status === 'stalemate' ? '1/2-1/2' : '*')
  const s: GameSummary = {
    site: 'lichess',
    id: g.id,
    url: `${BASE}/${g.id}`,
    white: player(g.players.white),
    black: player(g.players.black),
    result,
    timeClass: timeClassOf(g.speed),
    variant: g.variant ?? 'standard',
    endTime: g.lastMoveAt ?? g.createdAt,
    hasMoves: (g.moves ?? '').trim().length > 0,
    pgn,
  }
  if (g.opening?.name) s.opening = g.opening.name
  return s
}

/** Up to 50 games, newest first; `until` is a ms timestamp (exclusive cursor). */
export async function listGames(
  username: string,
  until?: number,
): Promise<{ games: GameSummary[]; next?: number }> {
  const u = normaliseUsername(username)
  const q = `max=${PAGE}${until === undefined ? '' : `&until=${until}`}&pgnInJson=true&opening=true&clocks=true&evals=false`
  const text = await getText(`${BASE}/api/games/user/${u}?${q}`, 'application/x-ndjson')
  const raw: RawGame[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      raw.push(JSON.parse(line) as RawGame)
    } catch {
      // ignore a truncated trailing line
    }
  }
  if (raw.length === 0) return { games: [] }
  const oldest = Math.min(...raw.map((g) => g.createdAt))
  return { games: raw.map(toSummary), ...(raw.length >= PAGE ? { next: oldest - 1 } : {}) }
}

export async function getGame(id: string): Promise<GameSummary> {
  return toSummary(await getJson<RawGame>(`${BASE}/game/export/${encodeURIComponent(id)}?pgnInJson=true&opening=true&clocks=true`))
}
