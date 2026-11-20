import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../engine/uci'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { isSacrifice } from './brilliant'
import { brilliantTolerance, classify, gradeForLoss, type Grade, type MoveContext } from './grade'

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
function quiet(
  uci: string,
  loss: number,
  opts: { bestWin?: number; secondWin?: number; prevGrade?: Grade | null; prevWinBefore?: number } = {},
): MoveContext {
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
    prevWinBefore: opts.prevWinBefore,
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
    [1.9, 'excellent'],
    [2, 'good'],
    [4.9, 'good'],
    [5, 'inaccuracy'],
    [9.9, 'inaccuracy'],
    [10, 'mistake'],
    [19.9, 'mistake'],
    [20, 'blunder'],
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
    [1.9, 'excellent'],
    [2.5, 'good'],
    [4.9, 'good'],
    [9.9, 'inaccuracy'],
    [19.9, 'mistake'],
    [20.5, 'blunder'],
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

  it('a blunder-sized loss that only gives back the opponent’s error is a miss', () => {
    // Opponent's blunder took White from 55% to 85%; White's slip returns to 55%, or 51% (within 5).
    expect(classify(quiet('e1d2', 30, { bestWin: 85, prevGrade: 'blunder', prevWinBefore: 55 })).grade).toBe('miss')
    expect(classify(quiet('e1d2', 34, { bestWin: 85, prevGrade: 'blunder', prevWinBefore: 55 })).grade).toBe('miss')
    // ...but ending clearly worse than before the error, or after a non-error, stays a blunder.
    expect(classify(quiet('e1d2', 40, { bestWin: 85, prevGrade: 'blunder', prevWinBefore: 55 })).grade).toBe('blunder')
    expect(classify(quiet('e1d2', 30, { bestWin: 85, prevGrade: 'good', prevWinBefore: 55 })).grade).toBe('blunder')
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

describe('great', () => {
  /** `fen`, white plays `uci`: best at 70%, the second line at `secondWin`. */
  const critical = (fen: string, uci: string, extra: Partial<MoveContext> = {}, secondWin = 55): MoveContext => ({
    fenBefore: fen,
    uci,
    mover: 'white',
    before: [line(1, { cp: cpFor(70) }, [uci]), line(2, { cp: cpFor(secondWin) }, ['e1f1'])],
    after: [line(1, { cp: cpFor(30) }, ['e8d8'])],
    prevGrade: null,
    ...extra,
  })
  it('the only good move, a quiet one → great', () => {
    expect(classify(critical(QUIET, 'e2e4')).grade).toBe('great')
  })

  it('the second line still wins comfortably (≥ 60%) → best', () => {
    const ctx = critical(QUIET, 'e2e4', {}, 60)
    ctx.before[0] = line(1, { cp: cpFor(85) }, ['e2e4'])
    expect(classify(ctx).grade).toBe('best')
  })

  it('Chess.com: losing to equal, and equal to winning → great', () => {
    const losingToEqual = critical(QUIET, 'e2e4', {}, 20)
    losingToEqual.before[0] = line(1, { cp: cpFor(50) }, ['e2e4'])
    expect(classify(losingToEqual).grade).toBe('great')
    const equalToWinning = critical(QUIET, 'e2e4', {}, 50)
    equalToWinning.before[0] = line(1, { cp: cpFor(80) }, ['e2e4'])
    expect(classify(equalToWinning).grade).toBe('great')
  })

  it('forcing mate when the second line is merely winning → great; completely winning → best', () => {
    const mating = (secondCp: number) => {
      const ctx = critical(QUIET, 'e2e4')
      ctx.before[0] = line(1, { mate: 4 }, ['e2e4'])
      ctx.before[1] = line(2, { cp: secondCp }, ['e1f1'])
      return classify(ctx).grade
    }
    expect(mating(300)).toBe('great') // about 75%
    expect(mating(900)).toBe('best') // about 93%
  })

  it('getting mated regardless → best', () => {
    const ctx = critical(QUIET, 'e2e4', { values: { before: 40, after: 40 } })
    ctx.before[0] = line(1, { mate: -6 }, ['e2e4'])
    ctx.before[1] = line(2, { cp: -2000 }, ['e1f1'])
    expect(classify(ctx).grade).toBe('best')
  })

  it('a recapture on the square the opponent just captured on → best', () => {
    const fen = '4k3/8/4p3/3p4/4P3/8/8/4K3 w - - 0 1'
    expect(classify(critical(fen, 'e4d5', { prevUci: 'c6d5', prevWasCapture: true })).grade).toBe('best')
    expect(classify(critical(fen, 'e4d5')).grade).toBe('great')
  })

  it('taking a piece that just moved there without capturing is not a recapture', () => {
    const fen = '4k3/8/4p3/3p4/4P3/8/8/4K3 w - - 0 1'
    expect(classify(critical(fen, 'e4d5', { prevUci: 'd7d5', prevWasCapture: false })).grade).toBe('great')
  })

  it('a proven-best move that was not the engine first line is great against that line, when the rules pass', () => {
    // backed up 75% against the engine's first line at 50%: gap 25, alternative below 60%
    const great = critical(QUIET, 'e1d2', { values: { before: 75, after: 75 } })
    great.before[0] = line(1, { cp: cpFor(50) }, ['e2e4'])
    const g = classify(great)
    expect(g.bestUci).toBe('e1d2')
    expect(g.grade).toBe('great')
    // the engine's first line still wins comfortably (70%): best
    const best = critical(QUIET, 'e1d2', { values: { before: 85, after: 85 } })
    best.before[0] = line(1, { cp: cpFor(70) }, ['e2e4'])
    expect(classify(best).grade).toBe('best')
  })

  it('taking a hanging piece (no recapture) → best', () => {
    expect(classify(critical('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5')).grade).toBe('best')
  })

  it('taking a piece worth more than the capturer → best', () => {
    expect(classify(critical('4k3/8/2p5/3n4/4P3/8/8/4K3 w - - 0 1', 'e4d5')).grade).toBe('best')
  })

  it('a promotion → best', () => {
    expect(classify(critical('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q')).grade).toBe('best')
  })

  it('escaping check → best', () => {
    expect(classify(critical('4k3/8/8/8/8/8/8/r3K3 w - - 0 1', 'e1e2')).grade).toBe('best')
  })

  it('a move the continuation proves better than the engine line compares against that line', () => {
    // backed up 75% vs the engine's first line at 70%: proven best, but only 5% better → best
    const ctx = critical(QUIET, 'e1d2', { values: { before: 75, after: 75 } })
    ctx.before[0] = line(1, { cp: cpFor(70) }, ['e2e4'])
    const g = classify(ctx)
    expect(g.bestUci).toBe('e1d2')
    expect(g.grade).toBe('best')
  })
})

describe('classify with backed-up values', () => {
  it('a move the engine ranked lower but the continuation proves better → best, no loss', () => {
    const { moves, fenBefore } = opera()
    // depth-10 lines at 15.Bxd7+: the engine prefers 15.Bxf6; backed up, 15.Bxd7+ wins outright
    const g = classify({
      fenBefore: fenBefore(29),
      uci: moves[28]!.uci,
      mover: 'white',
      before: [line(1, { cp: 776 }, ['g5f6', 'f8d6']), line(2, { cp: 535 }, ['b3e6', 'f7e6'])],
      after: [line(1, { cp: -259 }, ['f6d7', 'b3b7']), line(2, { cp: -1315 }, ['e6d7', 'b3b8'])],
      prevGrade: 'best',
      values: { before: 98.8, after: 98.8 },
    })
    expect(g.grade).toBe('best')
    expect(g.winLoss).toBe(0)
    expect(g.bestUci).toBe(moves[28]!.uci)
  })

  it("the engine's first choice that the continuation refutes → graded by the loss to the next line", () => {
    // best e2e4 (60%), second e2e3 (58%); backed up, e2e4 is only worth 45%
    const g = classify({ ...quiet('e2e4', 0, { secondWin: 58 }), values: { before: 58, after: 45 } })
    expect(g.bestUci).toBe('e2e3')
    expect(g.winLoss).toBeCloseTo(13, 6)
    expect(g.grade).toBe('mistake')
  })

  it("noise below the next line's margin never penalises the engine's first choice", () => {
    const g = classify({ ...quiet('e2e4', 0, { secondWin: 58 }), values: { before: 58, after: 56 } })
    expect(g.grade).toBe('best')
    expect(g.winLoss).toBe(0)
  })

  it('a non-best move is graded by the backed-up values', () => {
    const g = classify({ ...quiet('e1d2', 0), values: { before: 60, after: 50 } })
    expect(g.winLoss).toBeCloseTo(10, 6)
    expect(g.grade).toBe('mistake')
    expect(g.bestUci).toBe('e2e4')
  })

  it('a non-best move only slightly above the best line stays non-best', () => {
    const g = classify({ ...quiet('e1d2', 0), values: { before: 62, after: 62 } })
    expect(g.grade).toBe('excellent')
    expect(g.bestUci).toBe('e2e4')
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

  it('a piece whose capture loses the taker more is still a sacrifice', () => {
    // 20.Nd6+: if ...Rxd6, Re1xe8+ wins the rook back with interest
    const fen = '2k1r3/ppp2ppp/8/5q2/4N3/2Q2B2/PPP3PP/3rR1K1 w - - 0 20'
    expect(isSacrifice(fen, 'e4d6', ['d1d6', 'e1e8', 'c8d7', 'e8e1'])).toBe(true)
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

  describe('near-best sacrifices, by rating', () => {
    // 10.Nxb5 when another move was better: 6% lost, not near enough without a rating.
    const near = (rating?: number): MoveContext => ({
      ...ctx(-429),
      before: [
        line(1, { cp: 600 }, ['g5f6', 'e7f6', 'c3b5', 'c6b5']),
        line(2, { cp: 432 }, ['c3b5', 'e7b4', 'b3b4', 'f8b4', 'c2c3', 'c6b5']),
      ],
      values: { before: 80, after: 74 },
      rating,
    })

    it('is not brilliant for a strong or unknown player', () => {
      expect(classify(near()).grade).not.toBe('brilliant')
      expect(classify(near(2400)).grade).not.toBe('brilliant')
    })

    it('is brilliant for a lower-rated player', () => {
      expect(classify(near(1066)).grade).toBe('brilliant')
    })

    it('the allowance widens from Excellent at 2200 to Inaccuracy at 1000', () => {
      expect(brilliantTolerance()).toBe(2)
      expect(brilliantTolerance(2600)).toBe(2)
      expect(brilliantTolerance(2200)).toBe(2)
      expect(brilliantTolerance(1600)).toBeCloseTo(6)
      expect(brilliantTolerance(1000)).toBe(10)
      expect(brilliantTolerance(400)).toBe(10)
    })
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
