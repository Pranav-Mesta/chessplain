import { describe, expect, it } from 'vitest'
import type { GameSummary } from '../../core/data/types'
import {
  countLabel,
  cursorMonth,
  filterGames,
  filtersToParams,
  gameFacts,
  groupByMonth,
  isSupported,
  moveCount,
  parseFilters,
  perspective,
  reviewPath,
  timeControlLabel,
  variantName,
} from './model'

const g = (o: Partial<GameSummary>): GameSummary => ({
  site: 'chesscom',
  id: '1',
  url: '',
  white: { name: 'Me', rating: 1800 },
  black: { name: 'opp', rating: 1900 },
  result: '1-0',
  timeClass: 'blitz',
  variant: 'standard',
  endTime: new Date(2026, 10, 16, 12).getTime(),
  hasMoves: true,
  pgn: '',
  ...o,
})

describe('filters', () => {
  it('parse from and write to search params, ignoring junk', () => {
    expect(parseFilters(new URLSearchParams('tc=blitz&r=loss&c=black'))).toEqual({ tc: 'blitz', r: 'loss', c: 'black' })
    expect(parseFilters(new URLSearchParams('tc=hyper&r=won'))).toEqual({ tc: 'all', r: 'all', c: 'all' })
    const p = filtersToParams({ tc: 'rapid', r: 'all', c: 'white' }, new URLSearchParams('r=win&x=1'))
    expect(p.toString()).toBe('x=1&tc=rapid&c=white')
  })
  it('narrow by time class, result and colour from the listed player’s side', () => {
    const games = [
      g({ id: 'a' }),
      g({ id: 'b', white: { name: 'opp' }, black: { name: 'me' }, result: '1-0' }),
      g({ id: 'c', result: '1/2-1/2', timeClass: 'bullet' }),
      g({ id: 'd', result: '0-1' }),
    ]
    const ids = (f: Parameters<typeof filterGames>[1]) => filterGames(games, f, 'ME').map((x) => x.id)
    expect(ids({ tc: 'all', r: 'all', c: 'all' })).toEqual(['a', 'b', 'c', 'd'])
    expect(ids({ tc: 'bullet', r: 'all', c: 'all' })).toEqual(['c'])
    expect(ids({ tc: 'all', r: 'win', c: 'all' })).toEqual(['a'])
    expect(ids({ tc: 'all', r: 'loss', c: 'all' })).toEqual(['b', 'd'])
    expect(ids({ tc: 'all', r: 'draw', c: 'all' })).toEqual(['c'])
    expect(ids({ tc: 'all', r: 'all', c: 'black' })).toEqual(['b'])
  })
  it('perspective picks the listed player’s colour and outcome', () => {
    const p = perspective(g({ white: { name: 'x', rating: 1 }, black: { name: 'Hikaru', rating: 2 }, result: '0-1' }), 'hikaru')
    expect(p).toEqual({ colour: 'black', me: { name: 'Hikaru', rating: 2 }, opponent: { name: 'x', rating: 1 }, outcome: 'win' })
    expect(perspective(g({ result: '*' }), 'me').outcome).toBeNull()
  })
})

describe('facts', () => {
  it('formats time controls', () => {
    expect(timeControlLabel('180')).toBe('3+0')
    expect(timeControlLabel('180+2')).toBe('3+2')
    expect(timeControlLabel('600+0')).toBe('10+0')
    expect(timeControlLabel('30')).toBe('½+0')
    expect(timeControlLabel('90+1')).toBe('1.5+1')
    expect(timeControlLabel('1/86400')).toBe('1 day')
    expect(timeControlLabel('1/259200')).toBe('3 days')
    expect(timeControlLabel('-')).toBe('Daily')
    expect(timeControlLabel(undefined)).toBe('')
    expect(timeControlLabel('weird')).toBe('')
  })
  it('counts full moves in the mainline', () => {
    expect(moveCount('[Event "x"]\n\n1. e4 {c} e5 (1... c5 (1... e6) 2. Nf3) 2. Nf3 $1 Nc6 3. Bb5 1-0')).toBe(3)
    expect(moveCount('1. e4 e5 2. Nf3 Nc6 *')).toBe(2)
    expect(moveCount('[Result "*"]\n\n*')).toBe(0)
  })
  it('reads time and moves from the game PGN', () => {
    expect(gameFacts(g({ pgn: '[TimeControl "180"]\n\n1. e4 e5 2. Nf3 1-0' }))).toEqual({ time: '3+0', moves: 2 })
    expect(gameFacts(g({ hasMoves: false, pgn: '[TimeControl "60"]\n\n*' }))).toEqual({ time: '1+0', moves: 0 })
  })
  it('knows supported variants and names the rest', () => {
    expect(isSupported(g({}))).toBe(true)
    expect(isSupported(g({ variant: 'fromPosition' }))).toBe(true)
    expect(isSupported(g({ variant: 'chess960' }))).toBe(false)
    expect(variantName('chess960')).toBe('Chess960')
    expect(variantName('kingOfTheHill')).toBe('King of the Hill')
    expect(variantName('weird')).toBe('Weird')
  })
  it('builds review paths per site', () => {
    expect(reviewPath(g({ id: '42' }), 'Hikaru')).toBe('/review/chesscom/hikaru/42')
    expect(reviewPath(g({ site: 'lichess', id: 'abcd1234' }), 'x')).toBe('/review/lichess/abcd1234')
  })
})

describe('grouping and labels', () => {
  const nov = new Date(2026, 10, 16, 12).getTime()
  const oct = new Date(2026, 9, 30, 12).getTime()
  it('groups consecutive games by month', () => {
    const groups = groupByMonth([g({ id: 'a', endTime: nov }), g({ id: 'b', endTime: nov }), g({ id: 'c', endTime: oct })])
    expect(groups.map((x) => [x.label, x.games.length])).toEqual([
      ['November 2026', 2],
      ['October 2026', 1],
    ])
  })
  it('summarises the count and month span', () => {
    expect(countLabel([g({ endTime: nov }), g({ endTime: oct })], false)).toBe('2 games · Nov–Oct')
    expect(countLabel([g({ endTime: nov })], false)).toBe('1 game · Nov')
    expect(countLabel([g({ endTime: nov }), g({ endTime: new Date(2025, 11, 2).getTime() })], false)).toBe('2 games · Nov 2026–Dec 2025')
    expect(countLabel([g({}), g({}), g({})], true)).toBe('3 games so far')
    expect(countLabel([], false)).toBe('0 games')
  })
  it('names the month of a Chess.com cursor', () => {
    expect(cursorMonth('https://api.chess.com/pub/player/x/games/2026/10')).toBe('October')
    expect(cursorMonth(123)).toBeNull()
  })
})
