import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../engine/uci'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { isSacrifice } from './brilliant'
import { classify, gradeForLoss, type Grade, type MoveContext } from './grade'

const K = 0.00368208
/** Centipawns giving the side to move a win chance of `win`. */
function cpFor(win: number): number {
  const x = (win - 50) / 50
  return -Math.log((1 - x) / (1 + x)) / K
}
const line = (multipv: number, score: EngineLine['score'], pv: string[]): EngineLine => ({
  multipv,
  depth: 14,
  score,
  pv,
})

/** King and pawn: never book, never a sacrifice, several legal moves. */
const QUIET = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'

/** White plays `uci` in QUIET; best is e2e4 at `bestWin`; the move leaves White at bestWin - loss. */
function quiet(uci: string, loss: number, opts: { bestWin?: number; secondWin?: number; prevGrade?: Grade | null } = {}): MoveContext {
  const bestWin = opts.bestWin ?? 60
  const before = [line(1, { cp: cpFor(bestWin) }, ['e2e4', 'e8e7'])]
  if (opts.secondWin !== undefined) before.push(line(2, { cp: cpFor(opts.secondWin) }, ['e2e3', 'e8e7']))
  return {
    fenBefore: QUIET,
    uci,
    mover: 'white',
    before,
    // black to move: black's win is 100 - white's
    after: [line(1, { cp: cpFor(100 - (bestWin - loss)) }, ['e8e7'])],
    prevGrade: opts.prevGrade ?? null,
  }
}

function opera() {
  const t = parsePgn(fixture('opera'))
  const moves = mainline(t)
  const fenBefore = (ply: number) => (ply === 1 ? t.rootFen : moves[ply - 2]!.fen)
  return { moves, fenBefore }
}

describe('gradeForLoss', () => {
  it.each([
    [0, 'excellent'],
    [2.9, 'excellent'],
    [3, 'good'],
    [4.9, 'good'],
    [5, 'inaccuracy'],
    [8.9, 'inaccuracy'],
    [9, 'mistake'],
    [21.9, 'mistake'],
    [22, 'blunder'],
    [60, 'blunder'],
  ] as const)('%d → %s', (loss, grade) => {
    expect(gradeForLoss(loss)).toBe(grade)
  })
})

describe('classify', () => {
  it('best move with a 3% gap to the second line → best', () => {
    const g = classify(quiet('e2e4', 0, { bestWin: 70, secondWin: 67 }))
    expect(g.grade).toBe('best')
    expect(g.bestUci).toBe('e2e4')
  })

  it('best move with a noisy after-eval → best, winLoss 0, raw wins kept', () => {
    const g = classify(quiet('e2e4', 27))
    expect(g.grade).toBe('best')
    expect(g.winLoss).toBe(0)
    expect(g.winBefore).toBeCloseTo(60, 6)
    expect(g.winAfter).toBeCloseTo(33, 6)
  })

  it('best move with a 12% gap to the second line → great', () => {
    expect(classify(quiet('e2e4', 0, { bestWin: 70, secondWin: 58 })).grade).toBe('great')
  })

  it.each([
    [2.9, 'excellent'],
    [4.9, 'good'],
    [8.9, 'inaccuracy'],
    [21.9, 'mistake'],
    [22.5, 'blunder'],
  ] as const)('non-best move losing %d → %s', (loss, grade) => {
    const g = classify(quiet('e1d2', loss))
    expect(g.grade).toBe(grade)
    expect(g.winLoss).toBeCloseTo(loss, 6)
    expect(g.winBefore).toBeCloseTo(60, 6)
    expect(g.winAfter).toBeCloseTo(60 - loss, 6)
  })

  it('book position → book regardless of eval', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const g = classify({
      fenBefore: start,
      uci: 'e2e4',
      mover: 'white',
      before: [line(1, { cp: 30 }, ['d2d4']), line(2, { cp: 28 }, ['e2e4'])],
      after: [line(1, { cp: 900 }, ['e7e5'])],
      prevGrade: null,
    })
    expect(g.grade).toBe('book')
    expect(g.winLoss).toBeGreaterThan(22)
  })

  it('miss: after an opponent blunder, a non-best move losing ≥5 → miss', () => {
    expect(classify(quiet('e1d2', 6, { prevGrade: 'blunder' })).grade).toBe('miss')
    expect(classify(quiet('e1d2', 12, { prevGrade: 'mistake' })).grade).toBe('miss')
  })

  it('miss does not apply below 5, after a non-error, or to a blunder', () => {
    expect(classify(quiet('e1d2', 4, { prevGrade: 'blunder' })).grade).toBe('good')
    expect(classify(quiet('e1d2', 6, { prevGrade: 'inaccuracy' })).grade).toBe('inaccuracy')
    expect(classify(quiet('e1d2', 30, { prevGrade: 'blunder' })).grade).toBe('blunder')
  })

  it('one legal move → best, never great', () => {
    const g = classify({
      fenBefore: '7k/8/8/8/8/8/6q1/7K w - - 0 1',
      uci: 'h1g2',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['h1g2']), line(2, { cp: -900 }, ['h1g2'])],
      after: [line(1, { cp: 0 }, ['h8g7'])],
      prevGrade: 'blunder',
    })
    expect(g.grade).toBe('best')
  })

  it('checkmate leaves no engine lines and counts as a win', () => {
    const { moves, fenBefore } = opera()
    const g = classify({
      fenBefore: fenBefore(33),
      uci: moves[32]!.uci,
      mover: 'white',
      before: [line(1, { mate: 1 }, ['d1d8']), line(2, { cp: -967 }, ['a2a3'])],
      after: [],
      prevGrade: 'blunder',
    })
    expect(g.grade).toBe('best')
    expect(g.winAfter).toBe(100)
  })
})

describe('isSacrifice', () => {
  it('Opera 10.Nxb5 is a sacrifice', () => {
    const { moves, fenBefore } = opera()
    const m = moves[18]!
    expect(m.san).toBe('Nxb5')
    expect(isSacrifice(fenBefore(19), m.uci, ['e7b4', 'b3b4', 'f8b4', 'c2c3', 'c6b5', 'c4b5'])).toBe(true)
  })

  it('Opera 13.Rxd7 and 16.Qb8+ are sacrifices; 15.Bxd7+ is not', () => {
    const { moves, fenBefore } = opera()
    expect(moves[24]!.san).toBe('Rxd7')
    expect(isSacrifice(fenBefore(25), moves[24]!.uci, ['d8d7', 'h1d1', 'e7b4'])).toBe(true)
    // the engine's line: 13...Nxd7? 14.Bxe7 wins the queen elsewhere; still a sacrifice
    expect(isSacrifice(fenBefore(25), moves[24]!.uci, ['f6d7', 'g5e7', 'f8e7'])).toBe(true)
    expect(moves[30]!.san).toBe('Qb8+')
    expect(isSacrifice(fenBefore(31), moves[30]!.uci, ['d7b8', 'd1d8'])).toBe(true)
    expect(moves[28]!.san).toBe('Bxd7+')
    expect(isSacrifice(fenBefore(29), moves[28]!.uci, ['f6d7', 'b3b7'])).toBe(false)
  })

  it('capturing an undefended piece is not a sacrifice', () => {
    expect(isSacrifice('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5', ['e8e7'])).toBe(false)
  })

  it('a piece taken and won straight back in the PV is a trade, not a sacrifice', () => {
    // Qxd5 is attacked twice and defended once, so it looks loose.
    const fen = '3q3k/8/8/r2p4/8/1Q6/8/3R2K1 w - - 0 1'
    expect(isSacrifice(fen, 'b3d5', ['a5d5', 'g1f2'])).toBe(true)
    expect(isSacrifice(fen, 'b3d5', ['d8d5', 'd1d5'])).toBe(false)
  })

  it('a quiet move is not a sacrifice', () => {
    expect(isSacrifice(QUIET, 'e2e4', [])).toBe(false)
  })
})

describe('classify brilliant', () => {
  const { moves, fenBefore } = opera()
  const ctx = (afterCp: number): MoveContext => ({
    fenBefore: fenBefore(19),
    uci: moves[18]!.uci,
    mover: 'white',
    before: [
      line(1, { cp: 432 }, ['c3b5', 'e7b4', 'b3b4', 'f8b4', 'c2c3', 'c6b5']),
      line(2, { cp: 179 }, ['g5f6', 'e7f6', 'c3b5', 'c6b5']),
    ],
    after: [line(1, { cp: afterCp }, ['e7b4', 'b3b4', 'f8b4', 'c2c3', 'c6b5', 'c4b5', 'e8f8', 'c3b4'])],
    prevGrade: 'mistake',
  })

  it('Opera 10.Nxb5 → brilliant', () => {
    expect(classify(ctx(-429)).grade).toBe('brilliant')
  })

  it('a sacrifice that leaves the mover losing is not brilliant', () => {
    expect(classify(ctx(200)).grade).not.toBe('brilliant')
  })

  it('a sacrifice when already winning by more than 97% is not brilliant', () => {
    const { moves: ms, fenBefore: fb } = opera()
    const g = classify({
      fenBefore: fb(31),
      uci: ms[30]!.uci,
      mover: 'white',
      before: [line(1, { mate: 2 }, ['b3b8', 'd7b8', 'd1d8']), line(2, { cp: 275 }, ['b3b7'])],
      after: [line(1, { mate: -1 }, ['d7b8', 'd1d8'])],
      prevGrade: 'blunder',
    })
    expect(g.grade).toBe('great')
  })
})
