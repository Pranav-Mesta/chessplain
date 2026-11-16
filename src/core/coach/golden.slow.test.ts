/// <reference types="node" />
import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import type { EngineClient } from '../engine/engine'
import { createNodeEngine } from '../engine/node-engine'
import { analyseGame, type GameReport } from '../report/analyse'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline, type MoveNode } from '../tree/tree'
import { GRADE_PHRASES, LOSES_MATERIAL } from './explain'

const label = (m: MoveNode) => `${Math.ceil(m.ply / 2)}${m.ply % 2 === 1 ? '.' : '...'}${m.san}`

async function review(engine: EngineClient, name: string) {
  const t = parsePgn(fixture(name))
  const moves = mainline(t)
  const r: GameReport = await analyseGame(t, engine, {
    depth: 14,
    gameKey: `golden-${name}`,
    signal: new AbortController().signal,
    onProgress: () => {},
  })
  const rows = moves.map((m) => ({ label: label(m), ...r.plies[m.id]! }))
  console.log(`--- ${name}\n` + rows.map((x) => `${x.label} [${x.grade}] ${x.explanation}`).join('\n'))
  return new Map(rows.map((x) => [x.label, x]))
}

const BETTER_THAN_INACCURACY = ['brilliant', 'great', 'best', 'excellent', 'good', 'book']

describe.skipIf(!process.env.SLOW)('coach explanations on famous games', () => {
  let engine: EngineClient | undefined
  afterAll(() => engine?.dispose())

  it('Opera, Immortal and Evergreen at depth 14', async () => {
    engine = createNodeEngine()

    const opera = await review(engine, 'opera')
    const bxd7 = opera.get('15.Bxd7+')!.explanation
    expect(bxd7).toContain('d7')
    expect(bxd7).not.toContain(LOSES_MATERIAL)
    expect(['mistake', 'blunder']).not.toContain(opera.get('15.Bxd7+')!.grade)
    expect(bxd7).not.toMatch(/mistake/i)
    const nxb5 = opera.get('10.Nxb5')!.explanation
    expect(GRADE_PHRASES.brilliant.some((p) => nxb5.startsWith(p))).toBe(true)
    for (const x of opera.values()) expect(x.explanation).not.toBe('')

    for (const name of ['immortal', 'evergreen']) {
      const game = await review(engine, name)
      for (const x of game.values()) {
        if (BETTER_THAN_INACCURACY.includes(x.grade)) expect(x.explanation, x.label).not.toContain(LOSES_MATERIAL)
      }
    }
  }, 1_800_000)
})
