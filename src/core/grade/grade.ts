import { isBook } from '../book/book'
import type { EngineLine } from '../engine/uci'
import { winPercent, type Color } from '../math/winchance'
import { playUci, positionFromFen } from '../tree/tree'
import { isSacrifice } from './brilliant'

export type Grade =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'miss'
  | 'book'

export interface MoveContext {
  fenBefore: string
  uci: string
  mover: Color
  /** multipv 2 at fenBefore (mover to move) */
  before: EngineLine[]
  /** at fenAfter (opponent to move); empty when the game is over */
  after: EngineLine[]
  /** the opponent's previous move */
  prevGrade: Grade | null
}

export interface Graded {
  grade: Grade
  winLoss: number
  winBefore: number
  winAfter: number
  bestUci: string
}

/** Grade for a non-best move by win% lost. */
export function gradeForLoss(loss: number): Grade {
  if (loss < 3) return 'excellent'
  if (loss < 5) return 'good'
  if (loss < 9) return 'inaccuracy'
  if (loss < 22) return 'mistake'
  return 'blunder'
}

// Already winning by more than this, a sacrifice is not brilliant (so 16.Qb8+ with mate in 2 is great).
const BRILLIANT_MAX_WIN_BEFORE = 97
const GREAT_GAP = 10
const MISS_MIN_LOSS = 5

function legalMoveCount(fen: string): number {
  const pos = positionFromFen(fen)
  if (!pos) return 0
  let n = 0
  for (const dests of pos.allDests().values()) n += dests.size()
  return n
}

/** Mover's win% when the engine returns no lines (game over after the move). */
function terminalWin(fenAfter: string, fallback: number): number {
  const pos = positionFromFen(fenAfter)
  if (!pos) return fallback
  if (pos.isCheckmate()) return 100
  if (pos.isEnd()) return 50
  return fallback
}

export function classify(ctx: MoveContext): Graded {
  const { mover } = ctx
  const opponent: Color = mover === 'white' ? 'black' : 'white'
  const played = playUci(ctx.fenBefore, ctx.uci)
  const best = ctx.before[0]
  const bestUci = best?.pv[0] ?? played.uci

  const afterLine = ctx.after[0]
  const winBeforeRaw = best ? winPercent(best.score, mover, mover) : undefined
  const winAfter = afterLine
    ? winPercent(afterLine.score, mover, opponent)
    : terminalWin(played.fen, winBeforeRaw ?? 50)
  const winBefore = winBeforeRaw ?? winAfter
  const isBest = played.uci === bestUci
  // Engine noise between the two searches must never penalise the engine's own top move.
  const winLoss = isBest ? 0 : Math.max(0, winBefore - winAfter)
  const out = (grade: Grade): Graded => ({ grade, winLoss, winBefore, winAfter, bestUci })

  if (isBook(played.fen)) return out('book')

  // The only legal move, or checkmate, is best by definition: never great or brilliant
  // (otherwise mate in 1 against a losing second line, like 17.Rd8#, would be great).
  if (legalMoveCount(ctx.fenBefore) === 1 || positionFromFen(played.fen)?.isCheckmate()) return out('best')

  if (
    (isBest || winLoss < 3) &&
    winBefore <= BRILLIANT_MAX_WIN_BEFORE &&
    winAfter >= 50 &&
    isSacrifice(ctx.fenBefore, played.uci, afterLine?.pv ?? [])
  )
    return out('brilliant')

  if (isBest) {
    const second = ctx.before[1]
    if (second && winBefore - winPercent(second.score, mover, mover) >= GREAT_GAP) return out('great')
    return out('best')
  }

  const grade = gradeForLoss(winLoss)
  if (
    (ctx.prevGrade === 'mistake' || ctx.prevGrade === 'blunder') &&
    winLoss >= MISS_MIN_LOSS &&
    (grade === 'inaccuracy' || grade === 'mistake')
  )
    return out('miss')
  return out(grade)
}
