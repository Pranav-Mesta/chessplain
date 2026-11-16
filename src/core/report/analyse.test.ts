import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { EngineClient, EngineLine } from '../engine/engine'
import { EngineError } from '../engine/engine'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { analyseGame, type GameReport } from './analyse'
import { cache } from './cache'

const tree = parsePgn(fixture('opera'))
const plies = mainline(tree).length

function line(cp: number, uci: string): EngineLine {
  return { multipv: 1, depth: 8, score: { cp }, pv: [uci] }
}

class FakeEngine implements EngineClient {
  readonly flavor = 'lite' as const
  readonly defaultDepth = 16 as const
  calls: string[] = []
  stops = 0
  failAt = Infinity
  analyse(fen: string): Promise<EngineLine[]> {
    if (this.calls.length >= this.failAt) return Promise.reject(new EngineError('boom'))
    this.calls.push(fen)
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
})
