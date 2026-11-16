import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import type { EngineClient, EngineLine } from '../engine/engine'
import { longGame } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { analyseGame } from './analyse'

// Count the board-only checks classify runs; behaviour is the real one.
const count = vi.hoisted(() => ({ book: 0, sacrifice: 0, obvious: 0 }))
vi.mock('../book/book', async (orig) => {
  const m = await orig<typeof import('../book/book')>()
  return { ...m, isBook: (fen: string) => (count.book++, m.isBook(fen)) }
})
vi.mock('../grade/brilliant', async (orig) => {
  const m = await orig<typeof import('../grade/brilliant')>()
  return { ...m, isSacrifice: (...a: Parameters<typeof m.isSacrifice>) => (count.sacrifice++, m.isSacrifice(...a)) }
})
vi.mock('../grade/great', async (orig) => {
  const m = await orig<typeof import('../grade/great')>()
  return { ...m, isObvious: (...a: Parameters<typeof m.isObvious>) => (count.obvious++, m.isObvious(...a)) }
})

const PLIES = 120
const tree = longGame(PLIES)
const moves = mainline(tree)
const fens = [tree.rootFen, ...moves.map((m) => m.fen)]

/** The played move is the engine's first line, a strong second line: every check runs. */
class FakeEngine implements EngineClient {
  readonly flavor = 'lite' as const
  readonly defaultDepth = 16 as const
  calls = 0
  analyse(fen: string): Promise<EngineLine[]> {
    this.calls++
    const i = fens.indexOf(fen)
    const cp = ((i * 37) % 200) - 100
    return Promise.resolve([
      { multipv: 1, depth: 10, score: { cp }, pv: [moves[i]?.uci ?? 'a2a3'] },
      { multipv: 2, depth: 10, score: { cp: cp - 300 }, pv: ['h2h4'] },
    ])
  }
  stop() {}
  dispose() {}
}

const reset = () => Object.assign(count, { book: 0, sacrifice: 0, obvious: 0 })

describe('analyseGame on a long game', () => {
  it('runs the board checks about once per ply, and a cached reopen is one quick step', async () => {
    const gameKey = 'long-120'
    const opts = { depth: 10, gameKey, signal: new AbortController().signal }
    reset()
    const fresh = await analyseGame(tree, new FakeEngine(), { ...opts, onProgress: () => {} })
    expect(fresh.complete).toBe(true)
    for (const n of Object.values(count)) expect(n).toBeLessThanOrEqual(PLIES + 2)

    reset()
    const e = new FakeEngine()
    let progress = 0
    const t0 = performance.now()
    const again = await analyseGame(tree, e, { ...opts, onProgress: () => progress++ })
    const ms = performance.now() - t0
    expect(e.calls).toBe(0)
    expect(progress).toBeLessThanOrEqual(1)
    for (const n of Object.values(count)) expect(n).toBeLessThanOrEqual(PLIES + 2)
    expect(ms).toBeLessThan(1000)
    expect(again).toEqual(fresh)
  }, 60_000)
})
