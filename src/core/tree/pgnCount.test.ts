import { describe, expect, it, vi } from 'vitest'
import { fixture } from './test-fixtures'
import { pgnGameCount } from './pgn'

// Counted on every keystroke in the load field: it must not run the PGN parser.
const parses = vi.hoisted(() => ({ n: 0 }))
vi.mock('chessops/pgn', async (orig) => {
  const m = await orig<typeof import('chessops/pgn')>()
  return { ...m, parsePgn: (...a: Parameters<typeof m.parsePgn>) => (parses.n++, m.parsePgn(...a)) }
})

describe('pgnGameCount', () => {
  it('counts games without parsing them', () => {
    const three = `${fixture('opera')}\n\n${fixture('immortal')}\n\n${fixture('evergreen')}\n`
    expect(pgnGameCount(three)).toBe(3)
    expect(parses.n).toBe(0)
  })

  it('splits games where the parser does', async () => {
    const { parsePgn, emptyHeaders } = await import('chessops/pgn')
    const parsed = (t: string) =>
      parsePgn(t, emptyHeaders).filter((g) => g.headers.size > 0 || g.moves.children.length > 0).length
    const cases = [
      '',
      '*',
      '1-0',
      '1. e4 e5 *',
      '1. e4 { 1-0 is not a result here } e5 ; nor 0-1\n2. Nf3 *',
      '1. e4 {a comment\n\nover a blank line} e5 *\n\n1. d4 *',
      '[Event "a"]\n1. e4\n[Event "b"]\n1. d4 *',
      '[Event "a"]\n[White "x"]\n\n1. e4 1-0\n\n[Event "b"]\n\n1/2-1/2',
      '1. e4 (1. d4 d5) 1... e5 1-0 1. c4 0-1',
      '1. e4\n\n1. d4\n\n\n% escaped\n1. c4',
      '1. e4 e5 *\r\n\r\n1. d4 d5 *',
      fixture('headers-only'),
      fixture('variations'),
      `${fixture('clocks')}\n\n${fixture('fen-start')}`,
    ]
    for (const t of cases) expect(pgnGameCount(t), JSON.stringify(t)).toBe(parsed(t))
    expect(pgnGameCount('1. e4 e5 *\n\n1. d4 d5 *')).toBe(2)
  })
})
