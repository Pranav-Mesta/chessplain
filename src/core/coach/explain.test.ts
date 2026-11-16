import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../engine/uci'
import { classify, type MoveContext } from '../grade/grade'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { explain } from './explain'
import { detectMotifs, givesUp } from './motifs'

const line = (multipv: number, score: EngineLine['score'], pv: string[]): EngineLine => ({
  multipv,
  depth: 14,
  score,
  pv,
})

function opera() {
  const t = parsePgn(fixture('opera'))
  const moves = mainline(t)
  /** FEN before the move with this ply number (1 = 1.e4). */
  const fenBefore = (ply: number) => (ply === 1 ? t.rootFen : moves[ply - 2]!.fen)
  return { fenBefore }
}

function run(ctx: MoveContext, bestSan: string) {
  const graded = classify(ctx)
  return { graded, text: explain(ctx, graded, bestSan) }
}

describe('explain', () => {
  it('a mating move delivers checkmate', () => {
    const { fenBefore } = opera()
    const ctx: MoveContext = {
      fenBefore: fenBefore(33), // 17.Rd8#
      uci: 'd1d8',
      mover: 'white',
      before: [line(1, { mate: 1 }, ['d1d8'])],
      after: [],
      prevGrade: 'best',
    }
    const { graded, text } = run(ctx, 'Rd8#')
    expect(graded.grade).toBe('best')
    expect(text).toMatch(/delivering checkmate\.$/)
  })

  it('a forced mate names the length and the line', () => {
    const { fenBefore } = opera()
    const ctx: MoveContext = {
      fenBefore: fenBefore(31), // 16.Qb8+
      uci: 'b3b8',
      mover: 'white',
      before: [line(1, { mate: 2 }, ['b3b8', 'd7b8', 'd1d8'])],
      after: [line(1, { mate: -1 }, ['d7b8', 'd1d8'])],
      prevGrade: 'best',
    }
    const { text } = run(ctx, 'Qb8+')
    expect(text).toContain('mate in 2 — 16.Qb8+ Nxb8 17.Rd8#')
  })

  it('a single legal move says so', () => {
    const ctx: MoveContext = {
      fenBefore: 'k7/8/8/8/8/8/1r6/K7 w - - 0 40',
      uci: 'a1b2',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['a1b2', 'a8b7'])],
      after: [line(1, { cp: 0 }, ['a8b7'])],
      prevGrade: null,
    }
    expect(run(ctx, 'Kxb2').text).toBe('The only legal move in the position.')
  })

  it('a pin names both pieces', () => {
    const ctx: MoveContext = {
      fenBefore: '2b1k3/8/8/8/8/5N2/8/K2Q4 b - - 0 20',
      uci: 'c8g4',
      mover: 'black',
      before: [line(1, { cp: 0 }, ['c8g4', 'a1b2'])],
      after: [line(1, { cp: 0 }, ['a1b2'])],
      prevGrade: null,
    }
    const motifs = detectMotifs(ctx, classify(ctx))
    expect(motifs[0]?.kind).toBe('pin')
    expect(run(ctx, 'Bg4').text).toContain('tying down the knight on f3 to the queen on d1')
  })

  it('a hanging piece lets the opponent win it, and names the better move', () => {
    const ctx: MoveContext = {
      fenBefore: '4k3/8/8/3q4/8/8/8/2B1K3 w - - 0 30',
      uci: 'c1g5',
      mover: 'white',
      before: [line(1, { cp: -300 }, ['c1d2', 'd5e5', 'e1f2'])],
      after: [line(1, { cp: 1500 }, ['d5g5', 'e1f2', 'g5f4'])],
      prevGrade: null,
    }
    const { graded, text } = run(ctx, 'Bd2')
    expect(graded.grade).toBe('blunder')
    expect(text).toContain('lets the opponent win the bishop on g5')
    expect(text).toContain('Bd2 was better')
  })

  it('a move that guards an attacked piece defends it', () => {
    const ctx: MoveContext = {
      fenBefore: '4r1k1/8/8/4N3/8/8/3P4/6K1 w - - 0 25',
      uci: 'd2d4',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['d2d4', 'g8f8'])],
      after: [line(1, { cp: 0 }, ['g8f8'])],
      prevGrade: null,
    }
    expect(run(ctx, 'd4').text).toContain('defending the knight on e5')
  })

  it('never claims lost material on a move graded good or better', () => {
    const ctx: MoveContext = {
      fenBefore: '4k3/8/8/3q4/8/8/8/2B1K3 w - - 0 30',
      uci: 'c1g5',
      mover: 'white',
      before: [line(1, { cp: -300 }, ['c1d2', 'd5e5', 'e1f2'])],
      // a tiny loss: the engine thinks the bishop is fine to give
      after: [line(1, { cp: 310 }, ['d5g5', 'e1f2', 'g5f4'])],
      prevGrade: null,
    }
    const { graded, text } = run(ctx, 'Bd2')
    expect(['excellent', 'good']).toContain(graded.grade)
    expect(text).not.toContain('lets the opponent win')
    expect(detectMotifs(ctx, graded).some((m) => m.kind === 'losesMaterial')).toBe(false)
  })

  it('a book move names the opening', () => {
    const { fenBefore } = opera()
    const ctx: MoveContext = {
      fenBefore: fenBefore(1),
      uci: 'e2e4',
      mover: 'white',
      before: [line(1, { cp: 30 }, ['e2e4', 'e7e5'])],
      after: [line(1, { cp: -30 }, ['e7e5'])],
      prevGrade: null,
    }
    const { graded, text } = run(ctx, 'e4')
    expect(graded.grade).toBe('book')
    expect(text).toMatch(/^A (standard )?book move in the .+\.$/)
  })

  it('is deterministic', () => {
    const ctx: MoveContext = {
      fenBefore: '4k3/8/8/3q4/8/8/8/2B1K3 w - - 0 30',
      uci: 'c1g5',
      mover: 'white',
      before: [line(1, { cp: -300 }, ['c1d2', 'd5e5', 'e1f2'])],
      after: [line(1, { cp: 1500 }, ['d5g5', 'e1f2', 'g5f4'])],
      prevGrade: null,
    }
    expect(run(ctx, 'Bd2').text).toBe(run(ctx, 'Bd2').text)
  })

  it('a mate line after a bad grade is parenthesised, not a second dash', () => {
    const { fenBefore } = opera()
    const ctx: MoveContext = {
      fenBefore: fenBefore(31), // 16.Qb8+, but pretend Rd8+ mated faster
      uci: 'b3b8',
      mover: 'white',
      before: [line(1, { mate: 1 }, ['d1d8'])],
      after: [line(1, { mate: -1 }, ['d7b8', 'd1d8'])],
      prevGrade: null,
    }
    const graded = { grade: 'inaccuracy' as const, winLoss: 6, winBefore: 100, winAfter: 94, bestUci: 'd1d8' }
    const text = explain(ctx, graded, 'Rd8+')
    expect(text).toContain('mate in 2 (16.Qb8+ Nxb8 17.Rd8#)')
    expect(text.split('—')).toHaveLength(2)
  })

  it('skips pins on pawns', () => {
    const ctx: MoveContext = {
      fenBefore: '2b1k3/8/8/8/8/5P2/8/K2Q4 b - - 0 20',
      uci: 'c8g4',
      mover: 'black',
      before: [line(1, { cp: 0 }, ['c8g4', 'a1b2'])],
      after: [line(1, { cp: 0 }, ['a1b2'])],
      prevGrade: null,
    }
    const motifs = detectMotifs(ctx, classify(ctx))
    expect(motifs.some((m) => m.kind === 'pin')).toBe(false)
  })

  it('a king move is never said to defend', () => {
    // the knight on e5 is attacked by the rook; Kf4 steps next to it
    const ctx: MoveContext = {
      fenBefore: '4r1k1/8/8/4N3/8/5K2/8/8 w - - 0 25',
      uci: 'f3f4',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['f3f4', 'g8f8'])],
      after: [line(1, { cp: 0 }, ['g8f8'])],
      prevGrade: null,
    }
    expect(detectMotifs(ctx, classify(ctx)).some((m) => m.kind === 'defends')).toBe(false)
  })
})

describe('captures', () => {
  const quietCtx = (fenBefore: string, uci: string): MoveContext => ({
    fenBefore,
    uci,
    mover: 'white',
    before: [line(1, { cp: 0 }, [uci])],
    after: [line(1, { cp: 0 }, ['h8g8'])],
    prevGrade: null,
  })

  it('names what was taken', () => {
    const ctx = quietCtx('7k/8/8/8/8/8/3r4/K2R4 w - - 0 30', 'd1d2')
    expect(run(ctx, 'Rxd2').text).toContain('taking the rook on d2')
    expect(run(ctx, 'Rxd2').text).not.toContain('with check')
  })

  it('castling takes nothing', () => {
    const ctx = quietCtx('7k/8/8/8/8/8/8/R3K3 w Q - 0 30', 'e1c1')
    expect(run(ctx, 'O-O-O').text).not.toContain('taking')
  })

  it('adds "with check" when the capture checks', () => {
    const ctx = quietCtx('3k4/8/8/8/8/8/3r4/K2R4 w - - 0 30', 'd1d2')
    expect(run(ctx, 'Rxd2+').text).toContain('taking the rook on d2 with check')
  })
})

describe('givesUp', () => {
  const sound = { grade: 'best' as const, winLoss: 0, winBefore: 50, winAfter: 50, bestUci: '' }

  it('a piece left for a pawn, not taken back, is a sacrifice', () => {
    const ctx: MoveContext = {
      fenBefore: '6k1/8/4p3/8/8/2N5/8/6K1 w - - 0 30',
      uci: 'c3d5',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['c3d5', 'e6d5'])],
      after: [line(1, { cp: 0 }, ['e6d5', 'g1f2', 'g8f7', 'f2e3'])],
      prevGrade: null,
    }
    expect(givesUp(ctx, { ...sound, bestUci: 'c3d5' })).toEqual({ kind: 'sacrifice', piece: 'knight', square: 'd5' })
  })

  it('winning the exchange while behind is not a sacrifice (white)', () => {
    // white is a queen down; Nxd7 Bxd7 wins a rook for a knight
    const ctx: MoveContext = {
      fenBefore: '3k4/3r4/2b5/2N5/8/8/q7/6K1 w - - 0 30',
      uci: 'c5d7',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['c5d7', 'c6d7'])],
      after: [line(1, { cp: 0 }, ['c6d7', 'g1f1', 'd7e6', 'f1e1'])],
      prevGrade: null,
    }
    expect(givesUp(ctx, { ...sound, bestUci: 'c5d7' })).toBeNull()
    expect(run(ctx, 'Nxd7').text).not.toContain('sacrific')
  })

  it('winning the exchange while behind is not a sacrifice (black)', () => {
    const ctx: MoveContext = {
      fenBefore: '6k1/Q7/8/8/2n5/2B5/3R4/3K4 b - - 0 30',
      uci: 'c4d2',
      mover: 'black',
      before: [line(1, { cp: 0 }, ['c4d2', 'c3d2'])],
      after: [line(1, { cp: 0 }, ['c3d2', 'g8f8', 'd2e3', 'f8e8'])],
      prevGrade: null,
    }
    expect(givesUp(ctx, { ...sound, bestUci: 'c4d2' })).toBeNull()
    expect(run(ctx, 'Nxd2').text).not.toContain('sacrific')
  })

  it('needs a sound grade and a reply that takes the piece', () => {
    const ctx: MoveContext = {
      fenBefore: '6k1/8/4p3/8/8/2N5/8/6K1 w - - 0 30',
      uci: 'c3d5',
      mover: 'white',
      before: [line(1, { cp: 0 }, ['c3d5', 'e6d5'])],
      after: [line(1, { cp: 0 }, ['g8f7', 'g1f2'])],
      prevGrade: null,
    }
    expect(givesUp(ctx, sound)).toBeNull()
    const taken = { ...ctx, after: [line(1, { cp: 0 }, ['e6d5', 'g1f2'])] }
    expect(givesUp(taken, { ...sound, grade: 'mistake', winLoss: 10 })).toBeNull()
  })
})
