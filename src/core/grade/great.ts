/**
 * Board checks for the "great" grade: whether the best move was an obvious one.
 *
 * Adapted from WintrCat/wintrchess (GPL-3.0),
 * shared/src/lib/reporter/classification/critical.ts and
 * shared/src/lib/reporter/utils/criticalMove.ts (queen promotions, check
 * escapes and free captures are never critical).
 * https://github.com/WintrCat/wintrchess
 *
 * The evaluation parts (gap to the second line, the second line not still
 * winning, not getting mated) live in classify().
 */
import type { Role } from 'chessops/types'
import { normalizeMove } from 'chessops/chess'
import { parseUci } from 'chessops/util'
import { positionFromFen } from '../tree/tree'

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 }

/**
 * An easy move to find, so never great:
 * - a promotion;
 * - a move out of check;
 * - a recapture: a capture on the square where the opponent's last move (`prevUci`)
 *   itself captured (`prevWasCapture`);
 * - a free capture: the capturing piece cannot be taken back on that square, or the
 *   captured piece is worth more than the capturer.
 */
export function isObvious(fenBefore: string, uci: string, prevUci?: string, prevWasCapture?: boolean): boolean {
  const pos = positionFromFen(fenBefore)
  const parsed = parseUci(uci)
  if (!pos || !parsed || !('from' in parsed)) return false
  const move = normalizeMove(pos, parsed)
  if (!('from' in move)) return false
  if (move.promotion) return true
  if (pos.isCheck()) return true

  const mover = pos.board.getRole(move.from)
  const enPassant = mover === 'pawn' && pos.epSquare === move.to
  // (castling arrives as king-takes-own-rook)
  const captured = enPassant ? 'pawn' : pos.board.getColor(move.to) === pos.turn ? undefined : pos.board.getRole(move.to)
  if (!captured || !mover) return false

  const prev = prevUci ? parseUci(prevUci) : undefined
  if (prevWasCapture && prev && 'from' in prev && prev.to === move.to) return true

  if (VALUE[captured] > VALUE[mover]) return true
  const after = pos.clone()
  after.play(move)
  for (const dests of after.allDests().values()) if (dests.has(move.to)) return false
  return true
}
