import type { EngineLine } from '../engine/uci'
import { winPercent, type Color } from '../math/winchance'
import { positionFromFen } from '../tree/tree'

export interface Analysed {
  fen: string
  /** multipv lines at `fen` (empty when the game is over) */
  lines: EngineLine[]
  /** the move played from `fen` in the game, if the next position is also analysed */
  played?: string
}

export const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/** Side-to-move win% from the best line, or from the result when the game is over. */
function raw(fen: string, lines: EngineLine[]): number {
  const best = lines[0]
  if (best) {
    const stm = sideToMove(fen)
    return winPercent(best.score, stm, stm)
  }
  const pos = positionFromFen(fen)
  if (pos?.isCheckmate()) return 0
  return 50
}

/**
 * Side-to-move win% of each position, backed up along the game's own line.
 *
 * Every position is searched separately to the same depth, and a search can
 * misjudge a line that the next position's search (one move further on) gets
 * right: the lite engine at depth 8–14 rates 15.Bxd7+ Nxd7 at about +2.7, yet
 * searched from after 15...Nxd7 it finds 16.Qb8+ Nxb8 17.Rd8# at once.
 *
 * So, working back from the last position, the played move's value is taken from
 * the next position (one minimax step) and every other line keeps its own score:
 * value = max(other lines, played move). A line the continuation refutes stops
 * counting, a played move that proves better than the lines raises the value,
 * and a later error by the opponent never rescues an earlier mistake (the
 * refuting line still stands among the other lines).
 */
export function backedUpWins(positions: Analysed[]): number[] {
  const out: number[] = new Array<number>(positions.length)
  for (let k = positions.length - 1; k >= 0; k--) {
    const { fen, lines, played } = positions[k]!
    const next = out[k + 1]
    if (lines.length === 0 || played === undefined || next === undefined) {
      out[k] = raw(fen, lines)
      continue
    }
    const stm = sideToMove(fen)
    const others = lines.filter((l) => l.pv[0] !== played).map((l) => winPercent(l.score, stm, stm))
    out[k] = Math.max(100 - next, ...others)
  }
  return out
}
