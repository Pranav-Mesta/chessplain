import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import * as chesscom from './chesscom'
import { openingFrom } from './chesscom'
import * as lichess from './lichess'
import { setFetch } from './http'
import { DataError } from './types'

const fx = (n: string) => readFileSync(new URL(`../../../tests/fixtures/api/${n}`, import.meta.url), 'utf8')
const API = 'https://api.chess.com/pub/player/hikaru/games'

type Route = Response | (() => Response)
function fake(routes: Record<string, Route>, calls: string[] = []) {
  setFetch((async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    const r = routes[url]
    if (!r) return new Response('nope', { status: 404 })
    return typeof r === 'function' ? r() : r.clone()
  }) as typeof fetch)
  return calls
}
const json = (s: string) => new Response(s, { status: 200 })

afterEach(() => setFetch(undefined))

describe('chesscom.listGames', () => {
  it('skips an empty current month and returns previous newest first', async () => {
    const calls = fake({
      [`${API}/archives`]: json(fx('chesscom-archives.json')),
      [`${API}/2026/11`]: json(fx('chesscom-2026-11.json')),
      [`${API}/2026/10`]: json(fx('chesscom-2026-10.json')),
      [`${API}/2026/09`]: json('{"games":[]}'),
    })
    const r = await chesscom.listGames('  Hikaru ')
    expect(calls[0]).toBe(`${API}/archives`)
    const raw = JSON.parse(fx('chesscom-2026-10.json')).games
    expect(r.games.map((g) => g.pgn)).toEqual([...raw].reverse().map((g: { pgn: string }) => g.pgn))
    expect(r.games[0]).toMatchObject({ site: 'chesscom', variant: 'standard', hasMoves: true })
    expect(r.games[0]!.id).toMatch(/^\d+$/)
    expect(r.next).toBe(`${API}/2026/09`)
  })
  it('follows cursor and ends with no next at the oldest archive', async () => {
    fake({ [`${API}/archives`]: json(fx('chesscom-archives.json')), [`${API}/2026/09`]: json('{"games":[]}') })
    const r = await chesscom.listGames('hikaru', `${API}/2026/09`)
    expect(r).toEqual({ games: [] })
  })
  it('stops after 6 empty months in a row', async () => {
    const archives = Array.from({ length: 10 }, (_, i) => `${API}/2026/${String(i + 1).padStart(2, '0')}`)
    const routes: Record<string, Route> = { [`${API}/archives`]: json(JSON.stringify({ archives })) }
    for (const a of archives) routes[a] = json('{"games":[]}')
    const calls = fake(routes)
    const r = await chesscom.listGames('hikaru')
    expect(r.games).toEqual([])
    expect(r.next).toBeUndefined()
    expect(calls.length).toBe(1 + 6)
  })
  it('maps chess960, daily and no-move games', async () => {
    const g = (extra: object, pgn: string) => ({
      url: 'https://www.chess.com/game/live/9', pgn, time_class: 'blitz', rules: 'chess', end_time: 5,
      white: { username: 'A', rating: 1500, result: 'abandoned' }, black: { username: 'B', rating: 1400, result: 'win' },
      ...extra,
    })
    const body = JSON.stringify({
      games: [
        g({ rules: 'chess960' }, '[Result "1-0"]\n\n1. e4 e5 1-0'),
        g({ time_class: 'daily', url: 'https://www.chess.com/game/daily/77' }, '[Result "0-1"]\n\n1. e4 e5 0-1'),
        g({}, '[Event "x"]\n[Result "0-1"]\n\n0-1'),
        g({}, ''),
      ],
    })
    fake({ [`${API}/archives`]: json(`{"archives":["${API}/2026/10"]}`), [`${API}/2026/10`]: json(body) })
    const r = (await chesscom.listGames('hikaru')).games
    expect(r[0]).toMatchObject({ variant: 'chess960', hasMoves: true, result: '1-0' })
    expect(r[1]).toMatchObject({ timeClass: 'daily', id: '77', result: '0-1' })
    expect(r[2]).toMatchObject({ hasMoves: false, result: '0-1' })
    expect(r[3]).toMatchObject({ hasMoves: false, result: '0-1' })
  })
})

describe('chesscom opening', () => {
  it('derives from ECOUrl and falls back to ECO', async () => {
    fake({ [`${API}/archives`]: json(`{"archives":["${API}/2026/10"]}`), [`${API}/2026/10`]: json(fx('chesscom-2026-10.json')) })
    const names = (await chesscom.listGames('hikaru')).games.map((g) => g.opening)
    expect(names.sort()).toEqual(['Caro Kann Defense Two Knights Attack', 'Sicilian Defense Chekhover Variation', 'Vienna Game Max Lange Defense'])
    expect(openingFrom({ ECO: 'C25' })).toBe('C25')
    expect(openingFrom({})).toBeUndefined()
    expect(openingFrom({ ECOUrl: 'https://www.chess.com/openings/Kings-Indian-Defense-8.d5-Nb8' })).toBe('Kings Indian Defense')
  })
})

describe('chesscom.findGame', () => {
  it('finds a game by id', async () => {
    const raw = JSON.parse(fx('chesscom-2026-10.json')).games[1]
    const id = raw.url.split('/').pop()
    fake({
      [`${API}/archives`]: json(fx('chesscom-archives.json')),
      [`${API}/2026/11`]: json(fx('chesscom-2026-11.json')),
      [`${API}/2026/10`]: json(fx('chesscom-2026-10.json')),
    })
    expect((await chesscom.findGame('hikaru', id)).id).toBe(id)
  })
  it('throws not_found after 12 months', async () => {
    const archives = Array.from({ length: 20 }, (_, i) => `${API}/2025/${i + 1}`)
    const routes: Record<string, Route> = { [`${API}/archives`]: json(JSON.stringify({ archives })) }
    for (const a of archives) routes[a] = json('{"games":[]}')
    const calls = fake(routes)
    await expect(chesscom.findGame('hikaru', '1')).rejects.toMatchObject({ code: 'not_found' })
    expect(calls.length).toBe(1 + 12)
  })
})

describe('errors', () => {
  it('404 and 410 become not_found', async () => {
    fake({ [`${API}/archives`]: new Response('', { status: 404 }) })
    await expect(chesscom.listGames('hikaru')).rejects.toBeInstanceOf(DataError)
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'not_found' })
    fake({ [`${API}/archives`]: new Response('', { status: 410 }) })
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'not_found' })
  })
  it('429 reads Retry-After, else 60', async () => {
    fake({ [`${API}/archives`]: new Response('', { status: 429, headers: { 'Retry-After': '30' } }) })
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'rate_limited', retryAfter: 30 })
    fake({ [`${API}/archives`]: new Response('', { status: 429 }) })
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'rate_limited', retryAfter: 60 })
  })
  it('network failures and other statuses become network', async () => {
    setFetch((async () => {
      throw new TypeError('fail')
    }) as typeof fetch)
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'network' })
    fake({ [`${API}/archives`]: new Response('', { status: 500 }) })
    await expect(chesscom.listGames('hikaru')).rejects.toMatchObject({ code: 'network' })
  })
  it('rejects invalid usernames as not_found', async () => {
    fake({})
    await expect(chesscom.listGames('a b')).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('lichess', () => {
  const LI = 'https://lichess.org/api/games/user/penguingim1?max=50'
  it('parses ndjson and sets next to oldest createdAt - 1', async () => {
    const calls = fake({
      [`${LI}&pgnInJson=true&opening=true&clocks=true&evals=false`]: json(fx('lichess-games.ndjson')),
    })
    const r = await lichess.listGames(' Penguingim1 ')
    expect(calls.length).toBe(1)
    expect(r.games).toHaveLength(3)
    expect(r.games[0]).toMatchObject({
      site: 'lichess', id: 'rF6gn01H', url: 'https://lichess.org/rF6gn01H', result: '1/2-1/2',
      timeClass: 'blitz', variant: 'standard', hasMoves: true, opening: 'Modern Defense: Averbakh System',
    })
    expect(r.games[0]!.white).toEqual({ name: 'penguingim1', rating: 2808 })
    expect(r.games[1]!.result).toBe('0-1')
    expect(r.games[0]!.endTime).toBe(1791403169837)
    expect(r.next).toBeUndefined()
  })
  it('sets next to oldest createdAt - 1 on a full page of 50', async () => {
    const one = JSON.parse(fx('lichess-game.json'))
    const lines = Array.from({ length: 50 }, (_, i) => JSON.stringify({ ...one, id: `g${i}`, createdAt: 1000 - i }))
    fake({ [`${LI}&pgnInJson=true&opening=true&clocks=true&evals=false`]: json(lines.join('\n')) })
    expect((await lichess.listGames('penguingim1')).next).toBe(951 - 1)
  })
  it('uses * without result or winner unless drawn', async () => {
    const one = JSON.parse(fx('lichess-game.json'))
    const base = { ...one, pgn: '', winner: undefined }
    fake({
      'https://lichess.org/game/export/aaaaaaaa?pgnInJson=true&opening=true&clocks=true': json(JSON.stringify({ ...base, status: 'started' })),
      'https://lichess.org/game/export/bbbbbbbb?pgnInJson=true&opening=true&clocks=true': json(JSON.stringify({ ...base, status: 'stalemate' })),
    })
    expect((await lichess.getGame('aaaaaaaa')).result).toBe('*')
    expect((await lichess.getGame('bbbbbbbb')).result).toBe('1/2-1/2')
  })
  it('passes until and returns no next on an empty page', async () => {
    const calls = fake({ [`${LI}&until=5&pgnInJson=true&opening=true&clocks=true&evals=false`]: json('') })
    expect(await lichess.listGames('penguingim1', 5)).toEqual({ games: [] })
    expect(calls).toHaveLength(1)
  })
  it('getGame maps a single game; no moves -> hasMoves false; 404 -> not_found', async () => {
    const one = JSON.parse(fx('lichess-game.json'))
    fake({
      'https://lichess.org/game/export/rF6gn01H?pgnInJson=true&opening=true&clocks=true': json(JSON.stringify(one)),
      'https://lichess.org/game/export/zzzzzzzz?pgnInJson=true&opening=true&clocks=true': json(
        JSON.stringify({ ...one, id: 'zzzzzzzz', variant: 'chess960', moves: '', status: 'aborted' }),
      ),
    })
    expect(await lichess.getGame('rF6gn01H')).toMatchObject({ id: 'rF6gn01H', hasMoves: true })
    expect(await lichess.getGame('zzzzzzzz')).toMatchObject({ variant: 'chess960', hasMoves: false })
    await expect(lichess.getGame('nope0000')).rejects.toMatchObject({ code: 'not_found' })
  })
})
