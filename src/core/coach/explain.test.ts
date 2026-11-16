import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../engine/uci'
import { classify, type MoveContext } from '../grade/grade'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { explain } from './explain'
import { detectMotifs } from './motifs'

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
})
