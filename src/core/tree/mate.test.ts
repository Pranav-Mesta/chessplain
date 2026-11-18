import { describe, expect, it } from 'vitest'
import { shortMate } from './mate'
import { positionFromFen } from './tree'

const pos = (fen: string) => positionFromFen(fen)!

describe('shortMate', () => {
  it('finds a mate in one for the side to move', () => {
    // Opera Game before 17.Rd8#
    expect(shortMate(pos('1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 17'))).toBe(1)
    // a promotion that mates is a mate in one
    expect(shortMate(pos('7k/4P1pp/8/8/8/8/8/K5R1 w - - 0 1'))).toBe(1)
  })
  it('finds a side whose every move allows a mate in one', () => {
    // Opera Game after 16.Qb8+: only Nxb8, then Rd8#
    expect(shortMate(pos('1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16'))).toBe(-1)
  })
  it('says nothing about quiet positions or finished games', () => {
    expect(shortMate(pos('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'))).toBeUndefined()
    expect(shortMate(pos('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toBeUndefined() // stalemate
  })
})
