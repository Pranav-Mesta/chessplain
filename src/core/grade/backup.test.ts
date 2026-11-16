import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../engine/uci'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { backedUpWins } from './backup'

const line = (multipv: number, score: EngineLine['score'], pv: string[]): EngineLine => ({ multipv, depth: 12, score, pv })

const t = parsePgn(fixture('opera'))
const moves = mainline(t)
const fens = [t.rootFen, ...moves.map((m) => m.fen)]

describe('backedUpWins', () => {
  it('a single position reads its best line, for the side to move', () => {
    const [v] = backedUpWins([{ fen: fens[28]!, lines: [line(1, { cp: 0 }, ['g5f6'])] }])
    expect(v).toBeCloseTo(50, 6)
  })

  it('a terminal position reads the result: mated is 0', () => {
    expect(backedUpWins([{ fen: fens[33]!, lines: [] }])).toEqual([0])
  })

  // Real depth-12 lines from the lite engine: after 15.Bxd7+ it prefers 15...Nxd7 (-275),
  // yet the position after 15...Nxd7 is mate in 2 (16.Qb8+ Nxb8 17.Rd8#).
  const afterBxd7 = [
    line(1, { cp: -275 }, ['f6d7', 'b3b7']),
    line(2, { cp: -979 }, ['e6d7', 'b3b8']),
  ]
  const afterNxd7 = [line(1, { mate: 2 }, ['b3b8', 'd7b8', 'd1d8']), line(2, { cp: -200 }, ['b3b7'])]

  it("the game's continuation refutes a line the shallower search preferred", () => {
    const v = backedUpWins([
      { fen: fens[29]!, lines: afterBxd7, played: moves[29]!.uci },
      { fen: fens[30]!, lines: afterNxd7 },
    ])
    expect(v[1]).toBe(100)
    // Black's best is now the second line, 15...Qxd7
    expect(v[0]).toBeLessThan(5)
  })

  it('a played move missing from the lines raises the value when it proves better', () => {
    const before = [line(1, { cp: 776 }, ['g5f6']), line(2, { cp: 535 }, ['b3e6'])]
    const v = backedUpWins([
      { fen: fens[28]!, lines: before, played: moves[28]!.uci },
      { fen: fens[29]!, lines: afterBxd7, played: moves[29]!.uci },
      { fen: fens[30]!, lines: afterNxd7 },
    ])
    expect(v[0]).toBeCloseTo(100 - v[1]!, 6)
    expect(v[0]).toBeGreaterThan(95)
  })

  it("an opponent's later mistake never rescues an earlier blunder", () => {
    // White to move: best keeps 60%; the played move (not in the lines) hangs everything,
    // and black then errs so the game's line ends up winning for white.
    const v = backedUpWins([
      { fen: fens[28]!, lines: [line(1, { cp: 150 }, ['g5f6'])], played: 'b3b7' },
      { fen: fens[29]!, lines: [line(1, { cp: 900 }, ['f6d7']), line(2, { cp: 850 }, ['e6d7'])], played: 'e6e5' },
      { fen: fens[30]!, lines: [line(1, { mate: 1 }, ['d1d8'])] },
    ])
    // black's best line stands: the move lost
    expect(v[1]).toBeGreaterThan(95)
    expect(v[0]).toBeCloseTo(winOf(150), 6)
  })
})

function winOf(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}
