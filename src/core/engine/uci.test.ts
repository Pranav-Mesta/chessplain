import { describe, expect, it } from 'vitest'
import { parseInfo } from './uci'

describe('parseInfo', () => {
  it('parses a centipawn line', () => {
    expect(
      parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3'),
    ).toEqual({ multipv: 2, depth: 12, score: { cp: -35 }, pv: ['e7e5', 'g1f3'] })
  })

  it('parses a mate score', () => {
    expect(parseInfo('info depth 8 multipv 1 score mate -3 nodes 5 pv e2e4')).toEqual({
      multipv: 1,
      depth: 8,
      score: { mate: -3 },
      pv: ['e2e4'],
    })
  })

  it('defaults multipv to 1', () => {
    expect(parseInfo('info depth 5 score cp 10 pv e2e4')?.multipv).toBe(1)
  })

  it('ignores info string lines', () => {
    expect(parseInfo('info string NNUE evaluation using nn.nnue')).toBeNull()
  })

  it('ignores bound scores', () => {
    expect(parseInfo('info depth 9 multipv 1 score cp 40 lowerbound pv e2e4')).toBeNull()
    expect(parseInfo('info depth 9 multipv 1 score cp 40 upperbound pv e2e4')).toBeNull()
  })

  it('ignores lines without a pv or score, and non-info lines', () => {
    expect(parseInfo('info depth 1 currmove e2e4 currmovenumber 1')).toBeNull()
    expect(parseInfo('bestmove e2e4 ponder e7e5')).toBeNull()
  })
})
