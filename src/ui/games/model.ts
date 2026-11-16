import { pgnHeaders } from '../../core/data/pgnutil'
import type { GameSummary, Player } from '../../core/data/types'

export type Site = GameSummary['site']
export type TimeClass = GameSummary['timeClass']
export type Outcome = 'win' | 'loss' | 'draw'
export type Colour = 'white' | 'black'

export const SITES: readonly Site[] = ['chesscom', 'lichess']
export const SITE_NAME: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' }
export const isSite = (s: string | undefined): s is Site => s === 'chesscom' || s === 'lichess'

export const profileUrl = (site: Site, name: string) =>
  site === 'chesscom' ? `https://www.chess.com/member/${encodeURIComponent(name)}` : `https://lichess.org/@/${encodeURIComponent(name)}`

/** Time classes each site actually has; Chess.com has no classical. */
export const TIME_CLASSES: Record<Site, readonly TimeClass[]> = {
  chesscom: ['bullet', 'blitz', 'rapid', 'daily'],
  lichess: ['bullet', 'blitz', 'rapid', 'classical', 'daily'],
}

export interface Filters {
  tc: TimeClass | 'all'
  r: Outcome | 'all'
  c: Colour | 'all'
}

export const NO_FILTERS: Filters = { tc: 'all', r: 'all', c: 'all' }
const TC_ALL = new Set<string>(['bullet', 'blitz', 'rapid', 'classical', 'daily'])

export function parseFilters(params: URLSearchParams): Filters {
  const tc = params.get('tc') ?? ''
  const r = params.get('r') ?? ''
  const c = params.get('c') ?? ''
  return {
    tc: TC_ALL.has(tc) ? (tc as TimeClass) : 'all',
    r: r === 'win' || r === 'loss' || r === 'draw' ? r : 'all',
    c: c === 'white' || c === 'black' ? c : 'all',
  }
}

/** Search params for `f`, keeping any unrelated params; 'all' values are dropped. */
export function filtersToParams(f: Filters, base?: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base)
  for (const k of ['tc', 'r', 'c'] as const) {
    if (f[k] === 'all') p.delete(k)
    else p.set(k, f[k])
  }
  return p
}

export const hasFilters = (f: Filters) => f.tc !== 'all' || f.r !== 'all' || f.c !== 'all'

export interface Perspective {
  colour: Colour
  me: Player
  opponent: Player
  outcome: Outcome | null
}

/** The game seen from `username` (case-insensitive); White when they are on neither side. */
export function perspective(g: GameSummary, username: string): Perspective {
  const u = username.toLowerCase()
  const colour: Colour = g.black.name.toLowerCase() === u && g.white.name.toLowerCase() !== u ? 'black' : 'white'
  const me = colour === 'white' ? g.white : g.black
  const opponent = colour === 'white' ? g.black : g.white
  let outcome: Outcome | null = null
  if (g.result === '1/2-1/2') outcome = 'draw'
  else if (g.result === '1-0') outcome = colour === 'white' ? 'win' : 'loss'
  else if (g.result === '0-1') outcome = colour === 'black' ? 'win' : 'loss'
  return { colour, me, opponent, outcome }
}

export function filterGames(games: readonly GameSummary[], f: Filters, username: string): GameSummary[] {
  if (!hasFilters(f)) return [...games]
  return games.filter((g) => {
    if (f.tc !== 'all' && g.timeClass !== f.tc) return false
    if (f.r === 'all' && f.c === 'all') return true
    const p = perspective(g, username)
    if (f.r !== 'all' && p.outcome !== f.r) return false
    if (f.c !== 'all' && p.colour !== f.c) return false
    return true
  })
}

/** Variants the review can handle: standard rules, from the start or a set-up position. */
export const isSupported = (g: GameSummary) => g.variant === 'standard' || g.variant === 'fromPosition'

const VARIANT_NAME: Record<string, string> = {
  chess960: 'Chess960',
  crazyhouse: 'Crazyhouse',
  antichess: 'Antichess',
  atomic: 'Atomic',
  horde: 'Horde',
  kingOfTheHill: 'King of the Hill',
  kingofthehill: 'King of the Hill',
  racingKings: 'Racing Kings',
  threeCheck: 'Three-check',
  threecheck: 'Three-check',
  bughouse: 'Bughouse',
  oddschess: 'Odds chess',
}
export const variantName = (v: string) => VARIANT_NAME[v] ?? v.charAt(0).toUpperCase() + v.slice(1)

const FRACTION: Record<number, string> = { 15: '¼', 30: '½', 45: '¾' }

/** '3+0', '10+5', '½+0', '1 day', '3 days'; '' when unknown. Reads the PGN TimeControl header. */
export function timeControlLabel(raw: string | undefined): string {
  if (!raw || raw === '?' ) return ''
  if (raw === '-') return 'Daily'
  const daily = /^1\/(\d+)$/.exec(raw)
  if (daily) {
    const days = Math.max(1, Math.round(Number(daily[1]) / 86400))
    return days === 1 ? '1 day' : `${days} days`
  }
  const m = /^(\d+)(?:\+(\d+))?$/.exec(raw)
  if (!m) return ''
  const base = Number(m[1])
  const inc = m[2] ?? '0'
  const mins = base < 60 ? (FRACTION[base] ?? `${base}s`) : String(+(base / 60).toFixed(1))
  return `${mins}+${inc}`
}

/** Full moves in the PGN's mainline (comments, variations, NAGs and numbers ignored). */
export function moveCount(pgn: string): number {
  let body = pgn.replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ')
  // strip nested variations innermost first
  for (let prev = ''; prev !== body; ) {
    prev = body
    body = body.replace(/\([^()]*\)/g, ' ')
  }
  const plies = body
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, ' ')
    .split(/\s+/)
    .filter((t) => t !== '' && !/^[!?]+$/.test(t)).length
  return Math.ceil(plies / 2)
}

export interface GameFacts {
  time: string
  moves: number
}

export function gameFacts(g: GameSummary): GameFacts {
  const h = pgnHeaders(g.pgn)
  return { time: timeControlLabel(h['TimeControl']), moves: g.hasMoves ? moveCount(g.pgn) : 0 }
}

export const reviewPath = (g: GameSummary, username: string) =>
  g.site === 'lichess'
    ? `/review/lichess/${encodeURIComponent(g.id)}`
    : `/review/chesscom/${encodeURIComponent(username.toLowerCase())}/${encodeURIComponent(g.id)}`

export interface MonthGroup {
  key: string
  label: string
  games: GameSummary[]
}

const monthKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Consecutive games grouped by local calendar month, in input order. */
export function groupByMonth(games: readonly GameSummary[]): MonthGroup[] {
  const out: MonthGroup[] = []
  for (const g of games) {
    const key = monthKey(g.endTime)
    let last = out[out.length - 1]
    if (!last || last.key !== key) {
      last = { key, label: new Date(g.endTime).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), games: [] }
      out.push(last)
    }
    last.games.push(g)
  }
  return out
}

export const shortDate = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** '15 games · Nov–Oct', '1 game · Nov', or '3 games so far' while incomplete after an error. */
export function countLabel(games: readonly GameSummary[], soFar: boolean): string {
  const n = games.length
  const head = `${n} ${n === 1 ? 'game' : 'games'}`
  if (soFar) return `${head} so far`
  if (n === 0) return head
  const first = new Date(games[0]!.endTime)
  const last = new Date(games[n - 1]!.endTime)
  const sameYear = first.getFullYear() === last.getFullYear()
  const fmt = (d: Date) => d.toLocaleDateString('en-US', sameYear ? { month: 'short' } : { month: 'short', year: 'numeric' })
  const a = fmt(first)
  const b = fmt(last)
  return `${head} · ${a === b ? a : `${a}–${b}`}`
}

/** 'October' for a Chess.com archive cursor ('…/games/2026/10'), else null. */
export function cursorMonth(cursor: unknown): string | null {
  if (typeof cursor !== 'string') return null
  const m = /\/(\d{4})\/(\d{2})$/.exec(cursor)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, 15).toLocaleDateString('en-US', { month: 'long' })
}
