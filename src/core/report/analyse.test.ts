import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineClient, EngineLine } from '../engine/engine'
import { EngineError } from '../engine/engine'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { QUICK_DEPTH, analyseGame, yieldToEventLoop, type GameReport } from './analyse'
import { cache } from './cache'
import { estimateRating, timeClassFromHeaders } from './rating'
import { gameAccuracy } from '../math/winchance'
import { classify, type MoveContext } from '../grade/grade'
import { explain } from '../coach/explain'
import { playUci } from '../tree/tree'

const tree = parsePgn(fixture('opera'))
const plies = mainline(tree).length

function line(cp: number, uci: string): EngineLine {
  return { multipv: 1, depth: 8, score: { cp }, pv: [uci] }
}

class FakeEngine implements EngineClient {
  readonly flavor = 'lite' as const
  readonly defaultDepth = 16 as const
  calls: string[] = []
  depths: number[] = []
  stops = 0
  failAt = Infinity
  script?: (callIndex: number, fen: string) => EngineLine[]
  onCall?: () => void
  analyse(fen: string, opts: { depth: number; multipv: number }): Promise<EngineLine[]> {
    if (this.calls.length >= this.failAt) return Promise.reject(new EngineError('boom'))
    const idx = this.calls.length
    this.calls.push(fen)
    this.depths.push(opts.depth)
    this.onCall?.()
    if (this.script) return Promise.resolve(this.script(idx, fen))
    // deterministic, varies by call position so evals are not flat
    const cp = (fen.length * 7) % 120
    return Promise.resolve([line(cp, 'a2a3'), { ...line(cp - 30, 'b2b3'), multipv: 2 }])
  }
  stop() {
    this.stops++
  }
  dispose() {}
}

const noop = () => {}
let n = 0
const key = () => `k${n++}`

beforeEach(() => {
  n += 1000
})

describe('analyseGame', () => {
  it('reports progress once per position and completes', async () => {
    const e = new FakeEngine()
    const seen: number[] = []
    const r = await analyseGame(tree, e, {
      depth: 10,
      gameKey: key(),
      signal: new AbortController().signal,
      onProgress: (_r, done, total) => {
        seen.push(done)
        expect(total).toBe(plies + 1)
      },
    })
    expect(seen).toHaveLength(plies + 1)
    expect(r.complete).toBe(true)
    expect(r.evals).toHaveLength(plies + 1)
    // opera ends in mate: the terminal position needs no engine call
    expect(e.calls).toHaveLength(plies)
    expect(r.evals.at(-1)).toBe(100)
  })

  it('accuracy and counts cover every ply', async () => {
    const r = await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey: key(),
      signal: new AbortController().signal,
      onProgress: noop,
    })
    const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0)
    expect(sum(r.counts.white)).toBe(Math.ceil(plies / 2))
    expect(sum(r.counts.black)).toBe(Math.floor(plies / 2))
    expect(Object.keys(r.plies)).toHaveLength(plies)
    for (const a of [r.accuracy.white, r.accuracy.black]) {
      expect(a).toBeGreaterThanOrEqual(0)
      expect(a).toBeLessThanOrEqual(100)
    }
  })

  it('rating is null until complete, then set for both sides', async () => {
    const gameKey = key()
    const ac = new AbortController()
    const partial = await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: ac.signal,
      onProgress: (_r, done) => {
        if (done === 10) ac.abort()
      },
    })
    expect(partial.rating).toEqual({ white: null, black: null })
    const full = await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect(full.complete).toBe(true)
    expect(full.rating.white).not.toBeNull()
    expect(full.rating.black).not.toBeNull()
    expect((full.rating.white as number) % 50).toBe(0)
  })

  it('abort halfway caches a partial report and resume analyses only the rest', async () => {
    const gameKey = key()
    const e1 = new FakeEngine()
    const ac = new AbortController()
    const half = 10
    const partial = await analyseGame(tree, e1, {
      depth: 10,
      gameKey,
      signal: ac.signal,
      onProgress: (_r, done) => {
        if (done === half) ac.abort()
      },
    })
    expect(partial.complete).toBe(false)
    expect(e1.calls).toHaveLength(half)
    const cached = await cache.get(gameKey, 10)
    expect(cached?.complete).toBe(false)

    const e2 = new FakeEngine()
    const full = await analyseGame(tree, e2, {
      depth: 10,
      gameKey,
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect(full.complete).toBe(true)
    expect(e2.calls).toHaveLength(plies - half)
    expect(e2.calls.some((f) => e1.calls.includes(f))).toBe(false)

    const reference = await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey: key(),
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect({ ...full, gameKey: '' }).toEqual({ ...reference, gameKey: '' })
  })

  it('a complete cached report needs no engine calls', async () => {
    const gameKey = key()
    const opts = { depth: 10, gameKey, signal: new AbortController().signal, onProgress: noop }
    await analyseGame(tree, new FakeEngine(), opts)
    const e = new FakeEngine()
    const r = await analyseGame(tree, e, opts)
    expect(r.complete).toBe(true)
    expect(e.calls).toHaveLength(0)
  })

  it('caches progress then rejects on engine error', async () => {
    const gameKey = key()
    const e = new FakeEngine()
    e.failAt = 7
    await expect(
      analyseGame(tree, e, { depth: 10, gameKey, signal: new AbortController().signal, onProgress: noop }),
    ).rejects.toBeInstanceOf(EngineError)
    const cached = (await cache.get(gameKey, 10)) as GameReport
    expect(cached.complete).toBe(false)
    expect(Object.keys(cached.plies).length).toBeGreaterThan(0)
  })

  it('keys the cache by depth and stores side lines', async () => {
    const gameKey = key()
    await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect(await cache.get(gameKey, 12)).toBeUndefined()
    await cache.putLines(gameKey, tree)
    expect((await cache.getLines(gameKey))?.rootFen).toBe(tree.rootFen)
    expect(await cache.getLines('nope')).toBeUndefined()
  })

  it('does not swap accuracy for a black-to-move start FEN', async () => {
    const t = parsePgn(
      '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]\n\n1... e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *',
    )
    const e = new FakeEngine()
    // white-POV 0cp at the start, then +600 for white everywhere: only black's first move loses
    e.script = (i) => {
      const whiteMoves = i % 2 === 1
      const cp = i === 0 ? 0 : whiteMoves ? 600 : -600
      return [line(cp, 'a2a3'), { ...line(cp - 30, 'b2b3'), multipv: 2 }]
    }
    const r = await analyseGame(t, e, {
      depth: 10,
      gameKey: key(),
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect(r.complete).toBe(true)
    expect(r.accuracy.white).toBeGreaterThan(r.accuracy.black)
  })

  it('resumes the root when aborted before the first position finished', async () => {
    const gameKey = key()
    const ac = new AbortController()
    const e1 = new FakeEngine()
    e1.onCall = () => ac.abort()
    const partial = await analyseGame(tree, e1, { depth: 10, gameKey, signal: ac.signal, onProgress: noop })
    expect(partial.complete).toBe(false)
    expect((await cache.get(gameKey, 10))?.analysed).toBe(0)
    const e2 = new FakeEngine()
    await analyseGame(tree, e2, {
      depth: 10,
      gameKey,
      signal: new AbortController().signal,
      onProgress: noop,
    })
    expect(e2.calls[0]).toBe(tree.rootFen)
    expect(e2.calls).toHaveLength(plies)
  })

  it('an abort while reopening keeps the longer cache', async () => {
    const gameKey = key()
    const ac1 = new AbortController()
    await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: ac1.signal,
      onProgress: (_r, done) => {
        if (done === 20) ac1.abort()
      },
    })
    expect((await cache.get(gameKey, 10))?.analysed).toBe(20)
    const ac2 = new AbortController()
    await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: ac2.signal,
      onProgress: () => ac2.abort(),
    })
    expect((await cache.get(gameKey, 10))?.analysed).toBe(20)
  })

  it('a stale put does not overwrite a further-along report', async () => {
    const gameKey = key()
    const reports: GameReport[] = []
    const ac = new AbortController()
    await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: ac.signal,
      onProgress: (r, done) => {
        if (done === 10 || done === 20) reports.push(r)
        if (done === 20) ac.abort()
      },
    })
    await cache.put(reports[0] as GameReport)
    expect((await cache.get(gameKey, 10))?.analysed).toBe(20)
  })

  it('never searches below depth 10', async () => {
    const e = new FakeEngine()
    const r = await analyseGame(tree, e, { depth: 8, gameKey: key(), signal: new AbortController().signal, onProgress: noop })
    expect(e.depths.every((d) => d === 10)).toBe(true)
    expect(r.depth).toBe(10)
  })

  it("grades 15.Bxd7+ by the game's continuation, not a search that misses 16.Qb8+", async () => {
    // Real depth-10 lite-engine lines around 15.Bxd7+ (ply index 28); elsewhere the fake's defaults.
    const moves = mainline(tree)
    const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
    const scripted: Record<string, EngineLine[]> = {
      [fens[28]!]: [
        { multipv: 1, depth: 10, score: { cp: 776 }, pv: ['g5f6', 'f8d6'] },
        { multipv: 2, depth: 10, score: { cp: 535 }, pv: ['b3e6', 'f7e6'] },
      ],
      [fens[29]!]: [
        { multipv: 1, depth: 10, score: { cp: -259 }, pv: ['f6d7', 'b3b7'] },
        { multipv: 2, depth: 10, score: { cp: -1315 }, pv: ['e6d7', 'b3b8'] },
      ],
      [fens[30]!]: [
        { multipv: 1, depth: 10, score: { mate: 2 }, pv: ['b3b8', 'd7b8', 'd1d8'] },
        { multipv: 2, depth: 10, score: { cp: -300 }, pv: ['b3b7', 'e8e7'] },
      ],
      [fens[31]!]: [{ multipv: 1, depth: 10, score: { mate: -1 }, pv: ['d7b8', 'd1d8'] }],
      [fens[32]!]: [
        { multipv: 1, depth: 10, score: { mate: 1 }, pv: ['d1d8'] },
        { multipv: 2, depth: 10, score: { cp: -900 }, pv: ['a2a3'] },
      ],
    }
    const e = new FakeEngine()
    e.script = (_i, fen) => scripted[fen] ?? [line(0, 'a2a3'), { ...line(-30, 'b2b3'), multipv: 2 }]
    const r = await analyseGame(tree, e, { depth: 10, gameKey: key(), signal: new AbortController().signal, onProgress: noop })
    const bxd7 = r.plies[moves[28]!.id]!
    expect(moves[28]!.san).toBe('Bxd7+')
    expect(bxd7.grade).toBe('best')
    expect(bxd7.bestUci).toBe(moves[28]!.uci)
    expect(bxd7.explanation).not.toMatch(/Bxf6/)
    // the lines stored for the board stay the engine's own
    expect(bxd7.lines).toEqual(scripted[fens[29]!])
    // the graph and accuracy use the same backed-up values: no dip after 15.Bxd7+
    expect(r.evals[29]!).toBeGreaterThanOrEqual(r.evals[28]! - 0.5)
    expect(r.evals[29]!).toBeGreaterThan(95)
  })

  it('rates the game from the raw per-position evals, like the Lichess calibration', async () => {
    // White plays the engine's move every time; each child search reads 25 cp worse for White
    // than the parent did (search noise). Backed up, nothing is lost; raw, every move costs a little.
    const moves = mainline(tree)
    const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
    const e = new FakeEngine()
    const raw: number[] = []
    e.script = (_i, fen) => {
      const i = fens.indexOf(fen)
      const whiteToMove = i % 2 === 0
      const whiteCp = whiteToMove ? 100 : 75
      const cp = whiteToMove ? whiteCp : -whiteCp
      raw[i] = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1)
      const played = moves[i]?.uci ?? 'a2a3'
      return [
        { multipv: 1, depth: 10, score: { cp }, pv: [played] },
        { multipv: 2, depth: 10, score: { cp: cp - 400 }, pv: ['h2h4'] },
      ]
    }
    const r = await analyseGame(tree, e, { depth: 10, gameKey: key(), signal: new AbortController().signal, onProgress: noop })
    raw[fens.length - 1] = 100 // 17.Rd8# mates
    const rawWhite = gameAccuracy(raw, 'white')
    expect(r.accuracy.white).toBeGreaterThan(rawWhite + 1)
    const tc = timeClassFromHeaders(tree.headers)
    const whiteMoves = Math.ceil(moves.length / 2)
    expect(estimateRating(r.accuracy.white, tc, whiteMoves)).not.toBe(estimateRating(rawWhite, tc, whiteMoves))
    expect(r.rating.white).toBe(estimateRating(rawWhite, tc, whiteMoves))
  })

  it('a final explanation is never left over from superseded values', async () => {
    // 1.Nd2 blocks check and is taken. Until 2.Kxd2 is analysed, 1...Bxd2+ reads +2 for Black,
    // so winAfter < 50 and the knight is not "given up"; backed up from 2.Kxd2 it is.
    const t = parsePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/1b6/5N2/8/4K2R w - - 0 1"]\n\n1. Nd2 Bxd2+ 2. Kxd2 *')
    const moves = mainline(t)
    const fens = [t.rootFen, ...moves.map((m) => m.fen)]
    const scripted: EngineLine[][] = [
      [{ multipv: 1, depth: 10, score: { cp: 300 }, pv: ['f3d2'] }],
      [{ multipv: 1, depth: 10, score: { cp: 200 }, pv: ['b4d2', 'e1f1'] }],
      [{ multipv: 1, depth: 10, score: { cp: 400 }, pv: ['e1d2'] }],
      [{ multipv: 1, depth: 10, score: { cp: -400 }, pv: ['e8e7'] }],
    ]
    const e = new FakeEngine()
    e.script = (_i, fen) => scripted[fens.indexOf(fen)]!
    const id = moves[0]!.id
    let early: { winAfter: number; explanation: string } | undefined
    const r = await analyseGame(t, e, {
      depth: 10,
      gameKey: key(),
      signal: new AbortController().signal,
      onProgress: (rep, done) => {
        const p = rep.plies[id]
        if (done === 2 && p) early = { winAfter: p.winAfter, explanation: p.explanation }
      },
    })
    const p = r.plies[id]!
    expect(early!.winAfter).toBeLessThan(50)
    expect(p.winAfter).toBeGreaterThan(50)
    expect(p.grade).toBe('best')
    const ctx: MoveContext = {
      fenBefore: fens[0]!,
      uci: moves[0]!.uci,
      mover: 'white',
      before: scripted[0]!,
      after: scripted[1]!,
      prevGrade: null,
      values: { before: p.winBefore, after: p.winAfter },
    }
    const g = classify(ctx)
    expect(g).toEqual({ grade: p.grade, winLoss: p.winLoss, winBefore: p.winBefore, winAfter: p.winAfter, bestUci: p.bestUci })
    expect(p.explanation).toBe(explain(ctx, g, playUci(ctx.fenBefore, g.bestUci).san))
    expect(p.explanation).not.toBe(early!.explanation)
  })

  it('a move the parent liked but the continuation refutes is graded as a loss', async () => {
    // 9.Bg5 (ply index 16): the parent ranks it first at +300; after it, Black's search
    // (one move deeper) finds a reply worth +900 for Black, which Black did not play.
    const moves = mainline(tree)
    const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
    expect(moves[16]!.san).toBe('Bg5')
    const scripted: Record<string, EngineLine[]> = {
      [fens[16]!]: [
        { multipv: 1, depth: 10, score: { cp: 300 }, pv: [moves[16]!.uci] },
        { multipv: 2, depth: 10, score: { cp: 250 }, pv: ['a2a3'] },
      ],
      [fens[17]!]: [
        { multipv: 1, depth: 10, score: { cp: 900 }, pv: ['h7h6'] },
        { multipv: 2, depth: 10, score: { cp: 0 }, pv: [moves[17]!.uci] },
      ],
    }
    const e = new FakeEngine()
    e.script = (_i, fen) => scripted[fen] ?? [line(0, 'a2a3'), { ...line(-30, 'b2b3'), multipv: 2 }]
    const r = await analyseGame(tree, e, { depth: 10, gameKey: key(), signal: new AbortController().signal, onProgress: noop })
    const bg5 = r.plies[moves[16]!.id]!
    expect(['mistake', 'blunder']).toContain(bg5.grade)
    expect(bg5.bestUci).toBe('a2a3')
    expect(bg5.winLoss).toBeGreaterThan(9)
    // the graph shows the drop, from the alternative's value
    expect(r.evals[16]! - r.evals[17]!).toBeGreaterThan(9)
  })

  it('a cached prefix is reported once, then each new position', async () => {
    const gameKey = key()
    const ac = new AbortController()
    await analyseGame(tree, new FakeEngine(), {
      depth: 10,
      gameKey,
      signal: ac.signal,
      onProgress: (_r, done) => {
        if (done === 20) ac.abort()
      },
    })
    const seen: number[] = []
    const e = new FakeEngine()
    await analyseGame(tree, e, { depth: 10, gameKey, signal: new AbortController().signal, onProgress: (_r, done) => seen.push(done) })
    expect(seen).toEqual(Array.from({ length: plies + 1 - 19 }, (_, i) => 20 + i))
    expect(e.calls).toHaveLength(plies - 20)
  })

  it('carries on without the cache when IndexedDB fails', async () => {
    const get = vi.spyOn(cache, 'get').mockRejectedValue(new DOMException('blocked', 'InvalidStateError'))
    const put = vi.spyOn(cache, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    try {
      const r = await analyseGame(tree, new FakeEngine(), {
        depth: 10,
        gameKey: key(),
        signal: new AbortController().signal,
        onProgress: noop,
      })
      expect(r.complete).toBe(true)
      expect(put).toHaveBeenCalled()
      expect(get).toHaveBeenCalled()
    } finally {
      get.mockRestore()
      put.mockRestore()
    }
  })

  it('treats an empty result for a live position as an engine failure', async () => {
    const e = new FakeEngine()
    e.script = () => []
    await expect(
      analyseGame(tree, e, { depth: 10, gameKey: key(), signal: new AbortController().signal, onProgress: noop }),
    ).rejects.toBeInstanceOf(EngineError)
  })
})

describe('yieldToEventLoop', () => {
  it('yields through a MessageChannel, not a timer that a hidden tab throttles', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout')
    try {
      await yieldToEventLoop()
      expect(timer).not.toHaveBeenCalled()
    } finally {
      timer.mockRestore()
    }
  })
  it('falls back to a timer without MessageChannel', async () => {
    vi.stubGlobal('MessageChannel', undefined)
    const timer = vi.spyOn(globalThis, 'setTimeout')
    try {
      await yieldToEventLoop()
      expect(timer).toHaveBeenCalledTimes(1)
    } finally {
      timer.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

describe('analyseGame above the quick depth', () => {
  const deep = (gameKey: string, onProgress: (r: GameReport, done: number, total: number) => void = noop, signal = new AbortController().signal) =>
    ({ depth: 16, gameKey, signal, onProgress })

  it('sweeps the game at the quick depth, then refines every position at full depth', async () => {
    const e = new FakeEngine()
    const reports: GameReport[] = []
    const progress: [number, number][] = []
    const r = await analyseGame(tree, e, deep(key(), (rep, done, total) => {
      reports.push(rep)
      progress.push([done, total])
    }))
    // opera ends in mate: the terminal position needs no engine call in either pass
    expect(e.depths).toEqual([...Array<number>(plies).fill(QUICK_DEPTH), ...Array<number>(plies).fill(16)])
    const whole = reports.find((x) => x.analysed === plies + 1)!
    expect(whole.refined).toBe(0)
    expect(whole.complete).toBe(false)
    expect(Object.keys(whole.plies)).toHaveLength(plies) // every move graded after the quick pass
    expect(r.complete).toBe(true)
    expect(r.refined).toBe(plies + 1)
    expect(r.rating.white).not.toBeUndefined()
    // progress only rises, and ends full
    for (let i = 1; i < progress.length; i++) expect(progress[i]![0]).toBeGreaterThan(progress[i - 1]![0])
    const [done, total] = progress.at(-1)!
    expect(done).toBe(total)
  })

  it('grades the same as a single full-depth pass', async () => {
    const flat = new FakeEngine()
    const two = await analyseGame(tree, new FakeEngine(), deep(key()))
    // A fake answers every depth alike, so both runs end with the same lines.
    const one = await analyseGame(tree, flat, { depth: 10, gameKey: key(), signal: new AbortController().signal, onProgress: noop })
    expect(Object.values(two.plies).map((p) => p.grade)).toEqual(Object.values(one.plies).map((p) => p.grade))
    expect(Object.values(two.plies).map((p) => p.explanation)).toEqual(Object.values(one.plies).map((p) => p.explanation))
  })

  it('stopped in the full-depth pass, resumes where it stopped and searches nothing twice', async () => {
    const gameKey = key()
    const e1 = new FakeEngine()
    const ac = new AbortController()
    await analyseGame(tree, e1, deep(gameKey, (r) => {
      if (r.refined === 12) ac.abort()
    }, ac.signal))
    const cached = await cache.get(gameKey, 16)
    expect(cached?.analysed).toBe(plies + 1)
    expect(cached?.refined).toBe(12)

    const e2 = new FakeEngine()
    const full = await analyseGame(tree, e2, deep(gameKey))
    expect(full.complete).toBe(true)
    expect(e2.depths.every((d) => d === 16)).toBe(true)
    expect(e2.calls).toHaveLength(plies - 12)
  })
})

describe('analyseGame with helper engines', () => {
  const opts = (gameKey: string, helpers: EngineClient[], signal = new AbortController().signal) =>
    ({ depth: 16, gameKey, signal, onProgress: noop, helpers })

  it('shares the full-depth pass and grades the same as one engine', async () => {
    const main = new FakeEngine()
    const helpers = [new FakeEngine(), new FakeEngine()]
    const r = await analyseGame(tree, main, opts(key(), helpers))
    const one = await analyseGame(tree, new FakeEngine(), opts(key(), []))
    expect(r.complete).toBe(true)
    // the quick pass stays on the main engine; every helper took part in the full-depth one
    for (const h of helpers) {
      expect(h.depths.length).toBeGreaterThan(0)
      expect(h.depths.every((d) => d === 16)).toBe(true)
    }
    const deep = [main, ...helpers].reduce((n, e) => n + e.depths.filter((d) => d === 16).length, 0)
    expect(deep).toBe(plies)
    expect(Object.values(r.plies).map((p) => p.grade)).toEqual(Object.values(one.plies).map((p) => p.grade))
  })

  it('one engine failing stops the others and keeps nothing it did not finish', async () => {
    const gameKey = key()
    const main = new FakeEngine()
    const bad = new FakeEngine()
    bad.failAt = 3
    await expect(analyseGame(tree, main, opts(gameKey, [bad]))).rejects.toThrow('boom')
    expect(main.stops).toBeGreaterThan(0)
    const cached = await cache.get(gameKey, 16)
    expect(cached?.analysed).toBe(plies + 1)
    expect(cached?.complete).toBe(false)
    expect(cached!.refined).toBeLessThan(plies + 1)
  })
})
