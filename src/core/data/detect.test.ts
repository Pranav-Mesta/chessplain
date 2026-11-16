import { describe, expect, it } from 'vitest'
import { detect } from './detect'

describe('detect', () => {
  it('trims and lowercases usernames', () => {
    expect(detect('  Hikaru ')).toEqual({ kind: 'username', value: 'hikaru' })
  })
  it('rejects invalid usernames', () => {
    expect(detect('a')).toEqual({ kind: 'empty' })
    expect(detect('has space')).toEqual({ kind: 'empty' })
    expect(detect('x'.repeat(31))).toEqual({ kind: 'empty' })
  })
  it('empty', () => {
    expect(detect('')).toEqual({ kind: 'empty' })
    expect(detect('   \n ')).toEqual({ kind: 'empty' })
  })
  it('lichess game urls', () => {
    for (const u of [
      'https://lichess.org/abcdEFGH',
      'https://lichess.org/abcdEFGH/black',
      'lichess.org/abcdEFGH',
      'https://lichess.org/abcdEFGH1234',
      'http://www.lichess.org/abcdEFGH?x=1#y',
    ]) {
      expect(detect(u)).toEqual({ kind: 'lichessGame', id: 'abcdEFGH' })
    }
  })
  it('chess.com game urls', () => {
    for (const u of [
      'https://www.chess.com/game/live/123456',
      'https://www.chess.com/game/daily/123456',
      'https://www.chess.com/live/game/123456',
      'chess.com/game/123456?tab=review',
    ]) {
      expect(detect(u)).toEqual({ kind: 'chesscomGame', id: '123456' })
    }
  })
  it('pgn', () => {
    expect(detect('[Event "x"]\n\n1. e4 e5').kind).toBe('pgn')
    expect(detect('1. e4 e5 2. Nf3').kind).toBe('pgn')
    expect(detect('  1.e4 e5')).toEqual({ kind: 'pgn', text: '1.e4 e5' })
  })
  it('ignores lichess non-game paths', () => {
    for (const u of ['https://lichess.org/analysis', 'lichess.org/practice', 'https://lichess.org/training/x', 'lichess.org/tv']) {
      expect(detect(u).kind).not.toBe('lichessGame')
    }
  })
  it('more pgn shapes', () => {
    expect(detect('{ a comment } 1. e4').kind).toBe('pgn')
    expect(detect('; note\n1. e4').kind).toBe('pgn')
    expect(detect('%escape').kind).toBe('pgn')
    expect(detect('e4 e5 Nf3').kind).toBe('pgn')
    expect(detect('e4').kind).toBe('username')
  })
})
