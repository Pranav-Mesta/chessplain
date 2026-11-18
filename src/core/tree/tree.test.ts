import { describe, expect, it } from 'vitest'
import { fixture } from './test-fixtures'
import { PgnError, parsePgn } from './pgn'
import {
  ROOT,
  addMove,
  deleteLine,
  emptyTree,
  mainline,
  nav,
  pathFromUcis,
  ucisTo,
  type GameTree,
} from './tree'

const fx = fixture

const nd = (t: GameTree, id: string) => t.nodes[id]!

const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    Object.values(o).forEach(deepFreeze)
  }
  return o
}

const opera = () => parsePgn(fx('opera'))
const operaUcis = () => mainline(opera()).map((n) => n.uci)

describe('parsePgn', () => {
  it('parses the Opera Game', () => {
    const t = opera()
    const ml = mainline(t)
    expect(ml).toHaveLength(33)
    expect(ml.at(-1)!.san).toBe('Rd8#')
    expect(t.headers.White).toBe('Morphy')
    expect(nd(t, '').san).toBe('')
    expect(nd(t, '').uci).toBe('')
    expect(nd(t, '').parent).toBeNull()
    expect(nd(t, '').ply).toBe(0)
    expect(nd(t, '').mainline).toBe(true)
    expect(ml[0]!.id).toBe('/e2e4')
    expect(ml[1]!.id).toBe('/e2e4/e7e5')
    expect(ml[0]!.ply).toBe(1)
    expect(ml.every((n) => n.mainline && !n.userAdded)).toBe(true)
  })

  it('stores castling as king-two-squares uci', () => {
    const ml = mainline(opera())
    expect(ml[22]!.san).toBe('O-O-O')
    expect(ml[22]!.uci).toBe('e1c1')
  })

  it('parses Immortal and Evergreen games fully', () => {
    const i = mainline(parsePgn(fx('immortal')))
    expect(i).toHaveLength(45)
    expect(i.at(-1)!.san).toBe('Be7#')
    const e = mainline(parsePgn(fx('evergreen')))
    expect(e).toHaveLength(47)
    expect(e.at(-1)!.san).toBe('Bxe7#')
  })

  it('keeps side lines with mainline:false', () => {
    const t = parsePgn(fx('variations'))
    expect(mainline(t).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])
    const e4 = nd(t, '/e2e4')
    expect(e4.children).toEqual(['/e2e4/e7e5', '/e2e4/c7c5'])
    const c5 = nd(t, '/e2e4/c7c5')
    expect(c5.mainline).toBe(false)
    expect(c5.userAdded).toBe(false)
    expect(nd(t, '/e2e4/c7c5/g1f3/d7d6').mainline).toBe(false)
    expect(nd(t, '/e2e4/e7e5/g1f3/b8c6').children).toEqual([
      '/e2e4/e7e5/g1f3/b8c6/f1b5',
    ])
    expect(nd(t, '/e2e4/e7e5/g1f3').children).toEqual([
      '/e2e4/e7e5/g1f3/b8c6',
      '/e2e4/e7e5/g1f3/d7d6',
    ])
  })

  it('uses the header FEN as rootFen', () => {
    const t = parsePgn(fx('fen-start'))
    expect(t.rootFen).toBe('8/4P1k1/8/8/8/8/8/K7 w - - 0 1')
    expect(nd(t, '').fen).toBe(t.rootFen)
    expect(mainline(t)[0]!.san).toBe('e8=Q')
  })

  it('keeps clocks and drops other comments', () => {
    const t = parsePgn(fx('clocks'))
    expect(mainline(t).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    expect(mainline(t).map((n) => n.clock)).toEqual([180, 179, 177, 175])
    expect(nd(t, '').clock).toBeUndefined()
  })

  it('accepts headers-only', () => {
    const t = parsePgn(fx('headers-only'))
    expect(mainline(t)).toHaveLength(0)
    expect(t.headers.White).toBe('A')
  })

  it('throws PgnError on garbage and illegal moves', () => {
    expect(() => parsePgn('this is not chess at all')).toThrow(PgnError)
    expect(() => parsePgn('')).toThrow(PgnError)
    expect(() => parsePgn('1. e4 e5 2. Ke3 *')).toThrow(PgnError)
    expect(() => parsePgn('[FEN "bogus"]\n\n1. e4 *')).toThrow(PgnError)
  })
})

describe('addMove', () => {
  it('extendMainline: the first move after the main line continues it, the rest are side lines', () => {
    const a = addMove(emptyTree(), ROOT, 'e2e4', { extendMainline: true })
    const b = addMove(a.tree, a.id, 'e7e5', { extendMainline: true })
    const side = addMove(b.tree, a.id, 'c7c5', { extendMainline: true })
    const t = side.tree
    expect(mainline(t).map((m) => m.uci)).toEqual(['e2e4', 'e7e5'])
    expect(nd(t, side.id).mainline).toBe(false)
    // a move after a side line stays a side line
    const deeper = addMove(t, side.id, 'g1f3', { extendMainline: true })
    expect(nd(deeper.tree, deeper.id).mainline).toBe(false)
    // every move played is the user's, so it can be deleted
    expect(nd(t, a.id).userAdded).toBe(true)
  })

  it('adds a user side line without touching the mainline', () => {
    const t = opera()
    const before = operaUcis()
    const at = mainline(t)[9]!.id // ply 10
    const { tree, id } = addMove(t, at, 'a2a3')
    const n = nd(tree, id)
    expect(n.userAdded).toBe(true)
    expect(n.mainline).toBe(false)
    expect(n.parent).toBe(at)
    expect(n.ply).toBe(11)
    expect(n.id).toBe(at + '/a2a3')
    expect(nd(tree, at).children).toHaveLength(2)
    expect(mainline(tree).map((m) => m.uci)).toEqual(before)
    expect(operaUcis()).toEqual(before)
  })

  it('reuses an existing child for the same uci', () => {
    const t = opera()
    const at = mainline(t)[9]!.id
    const a = addMove(t, at, 'a2a3')
    const b = addMove(a.tree, at, 'a2a3')
    expect(b.id).toBe(a.id)
    expect(b.tree).toBe(a.tree)
    const existing = mainline(t)[10]!
    const c = addMove(t, at, existing.uci)
    expect(c.id).toBe(existing.id)
    expect(nd(c.tree, c.id).userAdded).toBe(false)
    expect(nd(c.tree, c.id).mainline).toBe(true)
  })

  it('throws on illegal uci', () => {
    const t = opera()
    expect(() => addMove(t, '', 'e2e5')).toThrow()
    expect(() => addMove(t, '', 'zzzz')).toThrow()
    expect(() => addMove(t, 'nope', 'e2e4')).toThrow()
  })

  it('promotion gets =Q', () => {
    const t = parsePgn(fx('fen-start'))
    const { tree, id } = addMove(t, '', 'e7e8q')
    expect(nd(tree, id).san).toContain('=Q')
    const r = addMove(t, '', 'e7e8n')
    expect(nd(r.tree, r.id).san).toContain('=N')
  })

  it('castling e1g1 gives O-O and uci stays e1g1', () => {
    let t: GameTree = parsePgn('*')
    let id = ''
    for (const u of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']) {
      const r = addMove(t, id, u)
      t = r.tree
      id = r.id
    }
    expect(nd(t, id).san).toBe('O-O')
    expect(nd(t, id).uci).toBe('e1g1')
    expect(nd(t, id).fen.split(' ')[0]).toBe(
      'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1',
    )
  })

  it('castling given as king-to-rook maps to the same node (all four castles)', () => {
    const fen = '[FEN "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"]\n\n*'
    const cases: [string, string, string, string][] = [
      ['e1g1', 'e1h1', 'O-O', ''],
      ['e1c1', 'e1a1', 'O-O-O', ''],
      ['e8g8', 'e8h8', 'O-O', 'a1a2'],
      ['e8c8', 'e8a8', 'O-O-O', 'a1a2'],
    ]
    for (const [std, k2r, san, pre] of cases) {
      let t = parsePgn(fen)
      let at = ''
      if (pre) {
        const r = addMove(t, at, pre)
        t = r.tree
        at = r.id
      }
      const a = addMove(t, at, std)
      expect(a.id).toBe(at + '/' + std)
      expect(nd(a.tree, a.id).san).toBe(san)
      const b = addMove(a.tree, at, k2r)
      expect(b.id).toBe(a.id)
      expect(b.tree).toBe(a.tree)
      expect(nd(b.tree, at).children.filter((c) => c.endsWith(std) || c.endsWith(k2r))).toEqual([a.id])
    }
    // king-to-rook first, then standard
    const t = parsePgn(fen)
    const a = addMove(t, '', 'e1h1')
    expect(a.id).toBe('/e1g1')
    expect(addMove(a.tree, '', 'e1g1').id).toBe('/e1g1')
  })

  it('en passant is a capture', () => {
    let t: GameTree = parsePgn('*')
    let id = ''
    for (const u of ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']) {
      const r = addMove(t, id, u)
      t = r.tree
      id = r.id
    }
    expect(nd(t, id).san).toBe('exd6')
    expect(nd(t, id).fen.split(' ')[0]).toBe(
      'rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR',
    )
  })
})

describe('deleteLine', () => {
  it('removes a user line and descendants and unlinks from parent', () => {
    const t = opera()
    const at = mainline(t)[9]!.id
    const a = addMove(t, at, 'a2a3')
    const b = addMove(a.tree, a.id, 'a7a6')
    const c = addMove(b.tree, b.id, 'a3a4')
    const out = deleteLine(c.tree, a.id)
    expect(nd(out, a.id)).toBeUndefined()
    expect(nd(out, b.id)).toBeUndefined()
    expect(nd(out, c.id)).toBeUndefined()
    expect(nd(out, at).children).toEqual(nd(t, at).children)
    expect(Object.keys(out.nodes).sort()).toEqual(Object.keys(t.nodes).sort())
  })

  it('is a no-op on mainline, parsed side lines, and root', () => {
    const t = opera()
    expect(deleteLine(t, mainline(t)[5]!.id)).toBe(t)
    expect(deleteLine(t, '')).toBe(t)
    expect(deleteLine(t, 'missing')).toBe(t)
    const v = parsePgn(fx('variations'))
    expect(deleteLine(v, '/e2e4/c7c5')).toBe(v)
  })
})

describe('nav', () => {
  const t = parsePgn(fx('variations'))
  const c5 = '/e2e4/c7c5'

  it('start/back/forward on the mainline', () => {
    expect(nav.start()).toBe('')
    expect(nav.back(t, '')).toBe('')
    expect(nav.back(t, '/e2e4')).toBe('')
    expect(nav.forward(t, '')).toBe('/e2e4')
    expect(nav.forward(t, '/e2e4')).toBe('/e2e4/e7e5')
    expect(nav.forward(t, mainline(t).at(-1)!.id)).toBe(mainline(t).at(-1)!.id)
    expect(nav.end(t, '')).toBe(mainline(t).at(-1)!.id)
  })

  it('forward inside a side line stays in it; back from its first move returns the branch point', () => {
    expect(nav.forward(t, c5)).toBe('/e2e4/c7c5/g1f3')
    expect(nav.forward(t, '/e2e4/c7c5/g1f3')).toBe('/e2e4/c7c5/g1f3/d7d6')
    expect(nav.forward(t, '/e2e4/c7c5/g1f3/d7d6')).toBe('/e2e4/c7c5/g1f3/d7d6')
    expect(nav.back(t, c5)).toBe('/e2e4')
    expect(nav.end(t, c5)).toBe('/e2e4/c7c5/g1f3/d7d6')
  })

  it('siblings cycle and are stable when alone', () => {
    expect(nav.siblingNext(t, '/e2e4/e7e5')).toBe(c5)
    expect(nav.siblingNext(t, c5)).toBe('/e2e4/e7e5')
    expect(nav.siblingPrev(t, '/e2e4/e7e5')).toBe(c5)
    expect(nav.siblingPrev(t, c5)).toBe('/e2e4/e7e5')
    expect(nav.siblingNext(t, '/e2e4')).toBe('/e2e4')
    expect(nav.siblingPrev(t, '')).toBe('')
  })
})

describe('paths', () => {
  it('pathFromUcis and ucisTo round-trip', () => {
    const t = opera()
    for (const n of mainline(t)) {
      expect(pathFromUcis(t, ucisTo(t, n.id))).toBe(n.id)
    }
    expect(ucisTo(t, '')).toEqual([])
    expect(pathFromUcis(t, [])).toBe('')
    expect(pathFromUcis(t, ['e2e4', 'a7a6'])).toBeNull()
    expect(ucisTo(t, mainline(t)[2]!.id)).toEqual(['e2e4', 'e7e5', 'g1f3'])
  })
})

describe('immutability', () => {
  it('operations never mutate a deep-frozen tree', () => {
    const t = deepFreeze(opera())
    const at = mainline(t)[9]!.id
    expect(() => {
      const a = addMove(t, at, 'a2a3')
      deleteLine(a.tree, a.id)
      deleteLine(t, at)
      nav.back(t, at)
      nav.forward(t, at)
      nav.siblingNext(t, at)
      nav.end(t, '')
      mainline(t)
      pathFromUcis(t, ['e2e4'])
      ucisTo(t, at)
    }).not.toThrow()
  })
})
