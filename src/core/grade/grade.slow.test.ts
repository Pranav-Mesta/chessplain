/// <reference types="node" />
import { afterAll, describe, expect, it } from 'vitest'
import type { EngineClient, EngineLine } from '../engine/engine'
import { createNodeEngine } from '../engine/node-engine'
import { parsePgn } from '../tree/pgn'
import { fixture } from '../tree/test-fixtures'
import { mainline } from '../tree/tree'
import { classify, type Grade } from './grade'

describe.skipIf(!process.env.SLOW)('grading the Opera Game', () => {
  let engine: EngineClient | undefined
  afterAll(() => engine?.dispose())

  it('grades Morphy correctly at depth 14', async () => {
    engine = createNodeEngine()
    const t = parsePgn(fixture('opera'))
    const moves = mainline(t)
    const fens = [t.rootFen, ...moves.map((m) => m.fen)]
    const lines: EngineLine[][] = []
    for (const fen of fens) lines.push(await engine.analyse(fen, { depth: 14, multipv: 2 }))

    const grades: Record<string, Grade> = {}
    let prev: Grade | null = null
    moves.forEach((m, i) => {
      const g = classify({
        fenBefore: fens[i]!,
        uci: m.uci,
        mover: i % 2 === 0 ? 'white' : 'black',
        before: lines[i]!,
        after: lines[i + 1]!,
        prevGrade: prev,
      })
      prev = g.grade
      const label = `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'}${m.san}`
      grades[label] = g.grade
    })
    console.log(JSON.stringify(grades))

    for (const label of ['13.Rxd7', '15.Bxd7+']) {
      expect(['mistake', 'blunder', 'miss']).not.toContain(grades[label])
    }
    expect(grades['17.Rd8#']).toBe('best')
    expect(grades['10.Nxb5']).toBe('brilliant')
    expect(grades['13.Rxd7']).toBe('brilliant')
  }, 300_000)
})
