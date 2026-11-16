/// <reference types="node" />
import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import type { EngineClient } from '../engine/engine'
import { createNodeEngine } from '../engine/node-engine'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { analyseGame } from './analyse'

describe.skipIf(!process.env.SLOW)('report for the Opera Game', () => {
  let engine: EngineClient | undefined
  afterAll(() => engine?.dispose())

  it('Morphy outplays the Duke of Brunswick at depth 14', async () => {
    engine = createNodeEngine()
    const t = parsePgn(fixture('opera'))
    const moves = mainline(t)
    const r = await analyseGame(t, engine, {
      depth: 14,
      gameKey: 'opera',
      signal: new AbortController().signal,
      onProgress: () => {},
    })
    console.log(JSON.stringify({ accuracy: r.accuracy, counts: r.counts }))

    expect(r.complete).toBe(true)
    expect(r.accuracy.white).toBeGreaterThan(r.accuracy.black)
    const grade = (san: string) => {
      const m = moves.find((x) => x.san === san)
      return m && r.plies[m.id]?.grade
    }
    expect(['mistake', 'blunder']).not.toContain(grade('Bxd7+'))
    expect(grade('Rd8#')).toBe('best')
  }, 600_000)
})
