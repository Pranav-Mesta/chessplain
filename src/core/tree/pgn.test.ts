import { describe, expect, it } from 'vitest'
import { fixture } from './test-fixtures'
import { PgnError, parsePgn, toPgn } from './pgn'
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
