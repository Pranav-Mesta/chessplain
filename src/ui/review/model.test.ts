import { describe, expect, it } from 'vitest'
import { fixture } from '../../core/tree/test-fixtures'
import { parsePgn } from '../../core/tree/pgn'
import { addMove, mainline } from '../../core/tree/tree'
import {
  branchPoint,
  tabTarget,
  currentLine,
  evalView,
  heldEval,
  gameInfo,
  isPromotion,
  material,
  moveLabel,
  pgnKey,
  plyInfo,
  pvSan,
  scoreText,
} from './model'

const opera = parsePgn(fixture('opera'))
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('pgnKey', () => {
  it('is stable for the same game and ignores headers and side lines', () => {
    const withHeaders = parsePgn(`[Event "Other"]\n[WhiteElo "2600"]\n\n${fixture('opera').split('\n\n')[1]}`)
    expect(pgnKey(opera)).toBe(pgnKey(withHeaders))
    const side = addMove(opera, mainline(opera)[4]!.id, 'g8f6').tree
    expect(pgnKey(side)).toBe(pgnKey(opera))
    expect(pgnKey(opera)).toMatch(/^[0-9a-z]{6,12}$/)
  })
  it('differs between games', () => {
    expect(pgnKey(parsePgn(fixture('immortal')))).not.toBe(pgnKey(opera))
  })
})

describe('labels', () => {
  it('numbers white and black moves', () => {
    const m = mainline(opera)
    expect(moveLabel(m[28]!)).toBe('15. Bxd7+')
    expect(moveLabel(m[29]!)).toBe('15… Nxd7')
  })
  it('honours a black-to-move start', () => {
    expect(plyInfo(1, '8/8/8/8/8/8/8/k6K b - - 0 1')).toEqual({ n: 1, white: false })
    expect(plyInfo(2, '8/8/8/8/8/8/8/k6K b - - 0 1')).toEqual({ n: 2, white: true })
  })
  it('writes engine lines in SAN with numbers', () => {
    expect(pvSan(START, ['e2e4', 'e7e5', 'g1f3'])).toEqual({ first: '1. e4', rest: 'e5 2. Nf3' })
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    expect(pvSan(afterE4, ['e7e5', 'g1f3'])).toEqual({ first: '1… e5', rest: '2. Nf3' })
    expect(pvSan(START, ['e2e5'])).toEqual({ first: '', rest: '' })
  })
})

describe('evaluations', () => {
  it('prints scores from white’s side', () => {
    expect(scoreText({ score: { cp: 74 } }, START)).toBe('+0.7')
    const black = START.replace(' w ', ' b ')
    expect(scoreText({ score: { cp: 740 } }, black)).toBe('−7.4')
    expect(scoreText({ score: { mate: 2 } }, START)).toBe('M2')
    expect(scoreText({ score: { mate: 2 } }, black)).toBe('−M2')
    expect(scoreText({ score: { cp: 0 } }, START)).toBe('0.0')
  })
  it('reads a mate on the board without lines', () => {
    const last = mainline(opera).at(-1)!
    expect(evalView(last.fen, [])).toEqual({ win: 100, text: '1–0', known: true })
    expect(evalView(START, [])).toEqual({ win: 50, text: '', known: false })
    expect(evalView(START, [], 61).win).toBe(61)
    const v = evalView(START, [{ multipv: 1, depth: 10, score: { cp: 0 }, pv: [] }])
    expect(v.win).toBeCloseTo(50)
  })
  it('holds the last known evaluation while the next is pending, instead of showing an even game', () => {
    const known = { win: 82, text: '+2.1', known: true }
    const unknown = { win: 50, text: '', known: false }
    expect(heldEval(known, unknown, true)).toEqual({ ...known, pending: true })
    expect(heldEval(known, { win: 30, text: '−1.0', known: true }, true)).toEqual({ win: 30, text: '−1.0', known: true, pending: false })
    expect(heldEval(null, unknown, true)).toEqual({ ...unknown, pending: true })
    expect(heldEval(unknown, unknown, true)).toEqual({ ...unknown, pending: true })
  })
  it('reads a short mate off the board before any engine line', () => {
    const ml = mainline(opera)
    expect(evalView(ml.at(-2)!.fen, [])).toEqual({ win: 100, text: 'M1', known: true }) // before Rd8#
    expect(evalView(ml.at(-3)!.fen, [])).toEqual({ win: 100, text: 'M1', known: true }) // after Qb8+, Black to move
  })
  it('keeps only the fill when the held number belongs elsewhere: a jump, or a finished game', () => {
    const unknown = { win: 50, text: '', known: false }
    expect(heldEval({ win: 82, text: '+2.1', known: true }, unknown, false)).toEqual({ win: 82, text: '', known: true, pending: true })
    // stepping back from the final mate must not label the mating position '1–0'
    expect(heldEval({ win: 100, text: '1–0', known: true }, unknown, true)).toEqual({ win: 100, text: '', known: true, pending: true })
    expect(heldEval({ win: 100, text: 'M1', known: true }, unknown, true).text).toBe('') // a mate count changes every move
    expect(heldEval({ win: 30, text: '−1.0', known: true }, unknown, true).text).toBe('−1.0')
  })
})

describe('lines', () => {
  it('finds the branch point and the line the cursor is in', () => {
    const at = mainline(opera)[4]!.id
    const a = addMove(opera, at, 'g8f6')
    const b = addMove(a.tree, a.id, 'd4e5')
    expect(branchPoint(b.tree, b.id)).toBe(at)
    const line = currentLine(b.tree, a.id).map((n) => n.san)
    expect(line).toEqual(['e4', 'e5', 'Nf3', 'd6', 'd4', 'Nf6', 'dxe5'])
  })
  it('spots promotions', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1'
    expect(isPromotion(fen, 'a7', 'a8')).toBe(true)
    expect(isPromotion(fen, 'a1', 'a2')).toBe(false)
  })
})

describe('material', () => {
  it('lists captures and the balance', () => {
    expect(material(START)).toEqual({ white: [], black: [], diff: 0 })
    const m = material(mainline(opera).at(-1)!.fen)
    expect(m.diff).toBeLessThan(0) // Morphy mates a queen down
    expect(m.black[0]).toBe("q")
  })
  it('counts captures from a set-up starting position', () => {
    const root = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
    expect(material(root, root)).toEqual({ white: [], black: [], diff: 5 })
    expect(material('6k1/5pp1/8/8/8/8/5PPP/3R2K1 w - - 0 2', root)).toEqual({ white: ['p'], black: [], diff: 6 })
  })
})

describe('gameInfo', () => {
  it('reads PGN headers', () => {
    const info = gameInfo(opera.headers)
    expect(info.white).toEqual({ name: 'Morphy' })
    expect(info.black.name).toBe('Duke Karl / Count Isouard')
    expect(info.result).toBe('1–0')
    expect(info.sub).toBe('Paris 1858')
  })
  it('prefers the site summary and keeps ratings', () => {
    const info = gameInfo(
      { White: 'x', WhiteElo: '1500' },
      {
        site: 'chesscom',
        id: '1',
        url: '',
        white: { name: 'northfile', rating: 1874 },
        black: { name: 'kestrel_9' },
        result: '0-1',
        timeClass: 'blitz',
        variant: 'standard',
        endTime: 0,
        hasMoves: true,
        pgn: '',
      },
    )
    expect(info.white).toEqual({ name: 'northfile', rating: 1874 })
    expect(info.black).toEqual({ name: 'kestrel_9' })
    expect(info.result).toBe('0–1')
    expect(info.sub).toBe('Blitz · Chess.com')
  })
  it('falls back to headers for ratings', () => {
    expect(gameInfo({ White: 'A', WhiteElo: '2100', BlackElo: '?' }).white).toEqual({ name: 'A', rating: 2100 })
  })
})

describe('tabTarget', () => {
  it('moves with arrows (wrapping), Home and End, and ignores other keys', () => {
    expect(tabTarget('ArrowRight', 0, 3)).toBe(1)
    expect(tabTarget('ArrowRight', 2, 3)).toBe(0)
    expect(tabTarget('ArrowLeft', 0, 3)).toBe(2)
    expect(tabTarget('ArrowLeft', 2, 3)).toBe(1)
    expect(tabTarget('Home', 2, 3)).toBe(0)
    expect(tabTarget('End', 0, 3)).toBe(2)
    expect(tabTarget('ArrowDown', 0, 3)).toBeNull()
    expect(tabTarget('f', 0, 3)).toBeNull()
    expect(tabTarget('End', 0, 0)).toBeNull()
  })
})

describe('one definition', () => {
  it('sideToMove and the key grades come from core', async () => {
    const model = await import('./model')
    const tree = await import('../../core/tree/tree')
    const keys = await import('../../core/grade/keys')
    expect(model.sideToMove).toBe(tree.sideToMove)
    expect(model.KEY_GRADES).toBe(keys.KEY_GRADES)
    expect('sideToMove' in (await import('../../core/grade/backup'))).toBe(false)
  })
})
