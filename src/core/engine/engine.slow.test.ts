/// <reference types="node" />
import { afterEach, describe, expect, it } from 'vitest'
import type { EngineClient } from './engine'
import { createNodeEngine } from './node-engine'

const MATE_IN_1 = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe.skipIf(!process.env.SLOW)('node engine', () => {
  let engine: EngineClient | undefined
  afterEach(() => {
    engine?.dispose()
    engine = undefined
  })

  it('finds mate in one', async () => {
    engine = createNodeEngine()
    const lines = await engine.analyse(MATE_IN_1, { depth: 10, multipv: 1 })
    expect(lines).toHaveLength(1)
    expect(lines[0]?.score).toEqual({ mate: 1 })
    expect(lines[0]?.pv[0]).toBe('d1d8')
  }, 60_000)

  it('serialises overlapping requests', async () => {
    engine = createNodeEngine()
    const first = engine.analyse(START, { depth: 30, multipv: 1 })
    const second = engine.analyse(MATE_IN_1, { depth: 10, multipv: 2 })
    await first // must not hang
    const lines = await second
    expect(lines[0]?.score).toEqual({ mate: 1 })
    expect(lines[0]?.pv[0]).toBe('d1d8')
    expect(lines.map((l) => l.multipv)).toEqual([1, 2])
  }, 60_000)
})
