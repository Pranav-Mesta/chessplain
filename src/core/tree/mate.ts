import type { Position } from 'chessops/chess'
import { squareRank } from 'chessops/util'
import type { NormalMove, Role } from 'chessops/types'

const PROMOTIONS: Role[] = ['queen', 'knight', 'rook', 'bishop']

function legalMoves(pos: Position): NormalMove[] {
  const out: NormalMove[] = []
  for (const [from, dests] of pos.allDests()) {
    const pawn = pos.board.get(from)?.role === 'pawn'
    for (const to of dests) {
      const last = squareRank(to) === 0 || squareRank(to) === 7
      if (pawn && last) for (const promotion of PROMOTIONS) out.push({ from, to, promotion })
      else out.push({ from, to })
    }
  }
  return out
}

function mateInOne(pos: Position): boolean {
  for (const m of legalMoves(pos)) {
    const p = pos.clone()
    p.play(m)
    if (p.isCheckmate()) return true
  }
  return false
}

/**
 * Mates read off the board without an engine, as a UCI-style score for the side to move:
 * 1 when it mates in one, -1 when every move it has allows a mate in one, else undefined.
 * Lets the eval bar show a mate at once, before any engine line arrives.
 */
export function shortMate(pos: Position): 1 | -1 | undefined {
  if (pos.isEnd()) return undefined
  if (mateInOne(pos)) return 1
  const moves = legalMoves(pos)
  for (const m of moves) {
    const p = pos.clone()
    p.play(m)
    if (!mateInOne(p)) return undefined
  }
  return -1
}
