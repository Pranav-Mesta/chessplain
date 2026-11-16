import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkPgn, mainlineTokens } from './pgnCheck'
import { RECENT_KEY, addRecent, closestRecent, readRecent } from './recent'
import { addReview, openedLabel, readReviews, reviewSource } from './reviews'

const opera = readFileSync(new URL('../../../tests/fixtures/pgn/opera.pgn', import.meta.url), 'utf8')

function mem(init?: string) {
  const m = new Map<string, string>()
  if (init !== undefined) m.set(RECENT_KEY, init)
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('recent players', () => {
  it('adds most recent first, dedupes by site and name, caps at 8', () => {
    const s = mem()
    for (let i = 0; i < 10; i++) addRecent({ site: 'chesscom', name: `p${i}` }, s)
    addRecent({ site: 'lichess', name: 'p9' }, s)
    addRecent({ site: 'chesscom', name: 'P5' }, s)
    const r = readRecent(s)
    expect(r).toHaveLength(8)
    expect(r[0]).toEqual({ site: 'chesscom', name: 'p5' })
    expect(r[1]).toEqual({ site: 'lichess', name: 'p9' })
    expect(r.filter((x) => x.name === 'p5')).toHaveLength(1)
    expect(r.filter((x) => x.name === 'p9')).toHaveLength(2)
  })
  it('reads junk as empty and survives storage that throws', () => {
    expect(readRecent(mem('{not json'))).toEqual([])
    expect(readRecent(mem('[{"site":"x","name":"a"},{"site":"lichess","name":"ok"}]'))).toEqual([{ site: 'lichess', name: 'ok' }])
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(readRecent(broken)).toEqual([])
    expect(addRecent({ site: 'lichess', name: 'a' }, broken)).toEqual([{ site: 'lichess', name: 'a' }])
    expect(readRecent(null)).toEqual([])
  })
  it('finds the closest recent name within two edits', () => {
    const recent = [
      { site: 'lichess' as const, name: 'tal_fan' },
      { site: 'chesscom' as const, name: 'northfile' },
    ]
    expect(closestRecent('northfiel', recent)).toEqual({ site: 'chesscom', name: 'northfile' })
    expect(closestRecent('NORTHFILE', recent)).toBeNull()
    expect(closestRecent('magnus', recent)).toBeNull()
  })
})

describe('checkPgn', () => {
  it('accepts a good PGN', () => {
    expect(checkPgn(opera)).toEqual({ ok: true })
  })
  it('finds mainline move tokens, skipping comments, variations and numbers', () => {
    const t = mainlineTokens('[Event "x"]\n1. e4 {best (by test)} e5 (1... c5 2. Nf3) 2.Nf3 $1 Nc6!? 1-0')
    expect(t.map((x) => x.text)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  })
  it('marks a move on a non-square and offers the legal part', () => {
    const bad = opera.replace('12. O-O-O', '12. Nxe9')
    const r = checkPgn(bad)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.message).toBe('Move 12 can’t be read: e9 isn’t a square.')
    expect(bad.slice(r.mark!.start, r.mark!.end)).toBe('Nxe9')
    expect(r.legal!.moves).toBe(11)
    expect(r.legal!.pgn.endsWith('11. Bxb5+ Nbd7')).toBe(true)
  })
  it('counts the half move when Black’s move is illegal', () => {
    const r = checkPgn('1. e4 e5 2. Nf3 Ke3')
    if (r.ok) throw new Error('expected failure')
    expect(r.message).toBe('Move 2 can’t be read: Ke3 isn’t a legal move.')
    expect(r.legal).toEqual({ pgn: '1. e4 e5 2. Nf3', moves: 2 })
  })
  it('has no legal part when the first move is bad', () => {
    const r = checkPgn('1. e5 e5')
    if (r.ok) throw new Error('expected failure')
    expect(r.mark).toEqual({ start: 3, end: 5 })
    expect(r.legal).toBeUndefined()
  })
  it('reports text that is not a PGN', () => {
    const r = checkPgn('hello there')
    expect(r).toEqual({ ok: false, message: 'This isn’t a PGN that can be read.' })
  })
})

describe('recent reviews', () => {
  const r = (path: string, openedAt = 1) => ({ path, white: 'a', black: 'b', result: '1–0', openedAt })
  const memory = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  it('adds newest first, dedupes by route, caps at 20', () => {
    const s = memory()
    for (let i = 0; i < 25; i++) addReview(r(`/review/lichess/g${i}`, i), s)
    addReview(r('/review/lichess/g10', 99), s)
    const out = readReviews(s)
    expect(out).toHaveLength(20)
    expect(out[0]).toMatchObject({ path: '/review/lichess/g10', openedAt: 99 })
    expect(out.filter((x) => x.path === '/review/lichess/g10')).toHaveLength(1)
  })
  it('keeps the hash of a PGN route apart from other PGNs', () => {
    const s = memory()
    addReview(r('/review/pgn#abc'), s)
    addReview(r('/review/pgn#def'), s)
    expect(readReviews(s).map((x) => x.path)).toEqual(['/review/pgn#def', '/review/pgn#abc'])
  })
  it('reads junk as empty, drops bad rows, survives storage that throws', () => {
    expect(readReviews(memory())).toEqual([])
    const bad = { getItem: () => '[{"path":"/x"},{"path":"/review/pgn#a","white":"w","black":"b","result":"","openedAt":5},3]', setItem: () => {} }
    expect(readReviews(bad)).toHaveLength(1)
    expect(readReviews({ getItem: () => '{nope', setItem: () => {} })).toEqual([])
    const boom = () => {
      throw new Error('blocked')
    }
    expect(readReviews({ getItem: boom, setItem: boom })).toEqual([])
    expect(addReview(r('/review/pgn#a'), { getItem: boom, setItem: boom })).toHaveLength(1)
    expect(readReviews(null)).toEqual([])
  })
  it('labels the source and the day opened', () => {
    expect(reviewSource('/review/lichess/x')).toBe('Lichess')
    expect(reviewSource('/review/chesscom/u/1')).toBe('Chess.com')
    expect(reviewSource('/review/pgn#h')).toBe('PGN')
    const now = new Date(2026, 10, 17, 15).getTime()
    expect(openedLabel(new Date(2026, 10, 17, 1).getTime(), now)).toBe('today')
    expect(openedLabel(new Date(2026, 10, 14, 12).getTime(), now)).toBe('Nov 14')
  })
})
