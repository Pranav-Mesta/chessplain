import { describe, expect, it } from 'vitest'
import { Chess } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import { isBook, openingName } from './book'

function fenAfter(sans: string): string {
  const pos = Chess.default()
  for (const san of sans.split(' ')) {
    const move = parseSan(pos, san)
    if (!move) throw new Error(`illegal ${san}`)
    pos.play(move)
  }
  return makeFen(pos.toSetup())
}

describe('opening book', () => {
  it('names the Ruy Lopez', () => {
    const fen = fenAfter('e4 e5 Nf3 Nc6 Bb5')
    expect(openingName(fen)?.name).toContain('Ruy Lopez')
    expect(openingName(fen)?.eco).toMatch(/^C\d\d$/)
    expect(isBook(fen)).toBe(true)
  })

  it('treats intermediate positions as book but unnamed', () => {
    const fen = fenAfter('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7')
    expect(isBook(fen)).toBe(true)
  })

  it('Opera after 2...d6 is book', () => {
    expect(isBook(fenAfter('e4 e5 Nf3 d6'))).toBe(true)
  })

  it('ignores move counters and normalises irrelevant ep squares', () => {
    const fen = fenAfter('e4 e5 Nf3 Nc6 Bb5')
    const parts = fen.split(' ')
    expect(isBook(`${parts.slice(0, 4).join(' ')} 7 30`)).toBe(true)
    // after 1.e4 no black pawn can capture ep, so e3 must not break the lookup
    expect(isBook('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toBe(true)
  })

  it('rejects middlegame positions', () => {
    const fen = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 9'
    expect(isBook(fen)).toBe(false)
    expect(openingName(fen)).toBeNull()
  })
})
