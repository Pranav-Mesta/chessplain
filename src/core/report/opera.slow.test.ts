/// <reference types="node" />
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createNodeEngine } from '../engine/node-engine'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { analyseGame } from './analyse'

const BAD = ['inaccuracy', 'mistake', 'blunder', 'miss']

describe.skipIf(!process.env.SLOW)('report for the Opera Game', () => {
  // The lite engine misses 15...Nxd7 16.Qb8+ from the position after 15.Bxd7+ at every one
  // of these depths; grading must still never call Morphy's combination an error.
  it.each([10, 12, 14])('Morphy outplays the Duke of Brunswick at depth %d', async (depth) => {
    const engine = createNodeEngine()
    try {
      const t = parsePgn(fixture('opera'))
      const moves = mainline(t)
      const r = await analyseGame(t, engine, {
        depth,
        gameKey: `opera-${depth}`,
        signal: new AbortController().signal,
        onProgress: () => {},
      })
      const grade = (san: string) => {
        const m = moves.find((x) => x.san === san)
        return m && r.plies[m.id]?.grade
      }
      const white = moves
        .filter((_, i) => i % 2 === 0)
        .map((m, i) => `${i + 1}.${m.san}:${r.plies[m.id]?.grade}`)
        .join(' ')
      console.log(JSON.stringify({ depth, accuracy: r.accuracy, counts: r.counts }), '\n', white)

      expect(r.complete).toBe(true)
      expect(r.accuracy.white).toBeGreaterThan(r.accuracy.black)
      expect(BAD).not.toContain(grade('Bxd7+'))
      expect(BAD).not.toContain(grade('Rxd7'))
      expect(['brilliant', 'great']).toContain(grade('Qb8+'))
      expect(grade('Rd8#')).toBe('best')
      // the graph uses the backed-up values too: no dip after 15.Bxd7+ (positions 28 → 29)
      expect(moves[28]!.san).toBe('Bxd7+')
      expect(r.evals[29]!).toBeGreaterThanOrEqual(r.evals[28]! - 0.5)
      // recaptures are never great, and great stays rare
      expect(grade('Bxb5+')).not.toBe('great')
      expect(grade('Nxd7')).not.toBe('great')
      expect(r.counts.white.great).toBeLessThanOrEqual(2)
      expect(r.counts.black.great).toBe(0)
    } finally {
      engine.dispose()
    }
  }, 600_000)
})
