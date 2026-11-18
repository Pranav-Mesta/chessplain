import { INITIAL_FEN } from 'chessops/fen'
import { describe, expect, it } from 'vitest'
import { EMPTY_PLACEMENT, castlingAvailable, editorFen, editorFromFen, playableFen, setupProblem } from './setup'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

describe('board editor setup', () => {
  it('round-trips a FEN through the editor state', () => {
    expect(editorFromFen(INITIAL_FEN)).toEqual({ placement: START, turn: 'white', castling: ['K', 'Q', 'k', 'q'] })
    expect(editorFen(editorFromFen(INITIAL_FEN))).toBe(INITIAL_FEN)
    const s = editorFromFen('4k3/8/8/8/8/8/8/4K2R b K - 3 40')
    expect(s).toEqual({ placement: '4k3/8/8/8/8/8/8/4K2R', turn: 'black', castling: ['K'] })
    expect(editorFen(s)).toBe('4k3/8/8/8/8/8/8/4K2R b K - 0 1')
  })
  it('falls back to the starting position for a FEN that does not parse', () => {
    expect(editorFromFen('nonsense').placement).toBe(START)
  })
  it('allows castling only with king and rook at home, and drops rights that no longer apply', () => {
    expect([...castlingAvailable(START)]).toEqual(['K', 'Q', 'k', 'q'])
    expect([...castlingAvailable('4k2r/8/8/8/8/8/8/R3K3')]).toEqual(['Q', 'k'])
    expect(editorFen({ placement: '4k3/8/8/8/8/8/8/4K3', turn: 'white', castling: ['K', 'Q', 'k', 'q'] })).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
  })
  it('names what makes a position unplayable', () => {
    expect(setupProblem(INITIAL_FEN)).toBeNull()
    expect(setupProblem(`${EMPTY_PLACEMENT} w - - 0 1`)).toBe('Each side needs one king.')
    expect(setupProblem('4k3/8/8/8/8/8/8/8 w - - 0 1')).toBe('Each side needs one king.')
    expect(setupProblem('4k3/8/8/8/8/8/8/4KK2 w - - 0 1')).toBe('Each side needs one king.')
    expect(setupProblem('4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1')).toBe('The side not to move is in check.')
    expect(setupProblem('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe('Pawns can’t stand on the first or last rank.')
    expect(setupProblem('4k3/8/8/8/8/8/8/4K3 w - -')).toBeNull()
    expect(setupProblem('not a fen')).toBe('This isn’t a valid FEN.')
  })
  it('gives a canonical FEN only for playable positions', () => {
    expect(playableFen(' 4k3/8/8/8/8/8/8/4K3 w - - ')).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
    expect(playableFen('4k3/8/8/8/8/8/8/8 w - - 0 1')).toBeNull()
    expect(playableFen('junk')).toBeNull()
  })
})
