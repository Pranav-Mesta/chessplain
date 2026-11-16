import { describe, expect, it } from 'vitest'
import { fixture } from './test-fixtures'
import { PgnError, parsePgn, pgnGameCount, toPgn } from './pgn'
import { addMove, mainline } from './tree'

const fx = fixture

describe('toPgn', () => {
  it.each(['opera', 'immortal', 'evergreen', 'variations', 'fen-start', 'clocks', 'headers-only'])(
    'round-trips %s',
    (name) => {
      const a = parsePgn(fx(name))
      const b = parsePgn(toPgn(a))
      expect(b).toEqual(a)
    },
  )

  it('writes headers and variations', () => {
    const out = toPgn(parsePgn(fx('variations')))
    expect(out).toContain('[Event "Variations"]')
    expect(out).toContain('( 1... c5 2. Nf3 d6 )')
  })

  it('includes user-added lines as variations', () => {
    const t = parsePgn(fx('opera'))
    const { tree } = addMove(t, mainline(t)[1]!.id, 'b1c3')
    expect(toPgn(tree)).toContain('( 2. Nc3 )')
  })

  it('exports PgnError', () => {
    expect(new PgnError('x')).toBeInstanceOf(Error)
  })
})

describe('pgnGameCount', () => {
  it('counts the games parsePgn would read the first of', () => {
    const opera = fixture('opera')
    expect(pgnGameCount(opera)).toBe(1)
    expect(pgnGameCount(`${opera}\n\n${fixture('immortal')}\n\n${fixture('evergreen')}\n`)).toBe(3)
    expect(pgnGameCount('1. e4 e5 *')).toBe(1)
    expect(pgnGameCount('')).toBe(0)
  })
})
