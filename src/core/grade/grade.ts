import { isBook } from '../book/book'
import type { EngineLine } from '../engine/uci'
import { winPercent, type Color } from '../math/winchance'
import { playUci, positionFromFen, type Played } from '../tree/tree'
import { isSacrifice } from './brilliant'
import { isObvious } from './great'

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
  /** the opponent's previous move (UCI), to recognise recaptures */
  prevUci?: string
  /** whether the opponent's previous move captured */
  prevWasCapture?: boolean
  /**
   * Mover's win% before and after the move, backed up along the game's line
   * (see backedUpWins). When given, these replace the raw first-line wins.
   */
  values?: { before: number; after: number }
  /** the mover's rating (the game's Elo header), which loosens how near best a Brilliant must be */
  rating?: number
  /** the mover's win% before the opponent's previous move: what a blunder-sized Miss is measured against */
  prevWinBefore?: number
}

export interface Graded {
  grade: Grade
  winLoss: number
  winBefore: number
  winAfter: number
  bestUci: string
}

// Chess.com's published bands of expected points lost (support article 8572705), as win%:
// Excellent under 2, Good under 5, Inaccuracy under 10, Mistake under 20, Blunder 20 or more.
const EXCELLENT_MAX = 2
const GOOD_MAX = 5
const INACCURACY_MAX = 10
const MISTAKE_MAX = 20

/** Grade for a non-best move by win% lost. */
export function gradeForLoss(loss: number): Grade {
  if (loss < EXCELLENT_MAX) return 'excellent'
  if (loss < GOOD_MAX) return 'good'
  if (loss < INACCURACY_MAX) return 'inaccuracy'
  if (loss < MISTAKE_MAX) return 'mistake'
  return 'blunder'
}

// Already winning by more than this, a sacrifice is not brilliant (so 16.Qb8+ with mate in 2 is great).
const BRILLIANT_MAX_WIN_BEFORE = 97
// A sacrifice is brilliant when it is best or close to it. "Close" is Excellent (under 2% lost)
// for strong or unknown players, widening linearly to the top of Inaccuracy (under 10%) at 1000
// and below, so lower-rated players see them more often, as on Chess.com.
const BRILLIANT_STRONG_RATING = 2200
const BRILLIANT_WEAK_RATING = 1000

/** Win% a sacrifice may lose against the best move and still be brilliant, for a mover's rating. */
export function brilliantTolerance(rating?: number): number {
  if (rating === undefined || !(rating > 0)) return EXCELLENT_MAX
  const t = (BRILLIANT_STRONG_RATING - rating) / (BRILLIANT_STRONG_RATING - BRILLIANT_WEAK_RATING)
  return EXCELLENT_MAX + (INACCURACY_MAX - EXCELLENT_MAX) * Math.min(1, Math.max(0, t))
}
const GREAT_GAP = 10
// The second line leaving the mover at least this well off means the move was not critical.
// With the gap, this also covers Chess.com's other great moves: losing to equal, and equal
// (at most 60%) to winning, where the best other line would not.
const GREAT_MAX_SECOND_WIN = 60
// ...unless the move forces mate and the second line does not: then only a second line that is
// completely winning (WintrChess's 700 centipawns, about 93%) makes finding the mate uncritical.
const GREAT_MAX_SECOND_WIN_VS_MATE = 93
const MISS_MIN_LOSS = 5
// A blunder-sized loss right after the opponent's error is a Miss, as on Chess.com, when it only
// gives back what that error handed over: the mover ends no worse than before it, within this.
// About a fifth of the blunders in 315 reviewed Chess.com games were of this kind.
const MISS_GIVEBACK_SLACK = 5
// With backed-up values, best changes hands only by more than engine noise (3 win%):
// a move the engine did not rank first is best when the game's continuation shows it beating
// the engine's first line by this much, and the engine's first choice stops being best when
// the continuation shows another line beating it by this much.
const PROVEN_BEST_MARGIN = 3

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

/**
 * The board-only checks behind a grade. They depend only on the position, the move, the PV
 * after it and the previous move, never on values, so a report can keep one set per ply while
 * later positions revise the values. Each check runs at most once, and only when first read.
 */
export class BoardFacts {
  #played?: Played
  #book?: boolean
  #forced?: boolean
  #sacrifice?: boolean
  #obvious?: boolean
  readonly ctx: MoveContext
  constructor(ctx: MoveContext) {
    this.ctx = ctx
  }
  get played(): Played {
    return (this.#played ??= playUci(this.ctx.fenBefore, this.ctx.uci))
  }
  get book(): boolean {
    return (this.#book ??= isBook(this.played.fen))
  }
  /** the only legal move, or checkmate */
  get forced(): boolean {
    return (this.#forced ??=
      legalMoveCount(this.ctx.fenBefore) === 1 || positionFromFen(this.played.fen)?.isCheckmate() === true)
  }
  get sacrifice(): boolean {
    return (this.#sacrifice ??= isSacrifice(this.ctx.fenBefore, this.played.uci, this.ctx.after[0]?.pv ?? []))
  }
  get obvious(): boolean {
    return (this.#obvious ??= isObvious(this.ctx.fenBefore, this.played.uci, this.ctx.prevUci, this.ctx.prevWasCapture))
  }
}

/**
 * Grades the move. `facts` may carry board checks already run for the same move, PV and previous
 * move (see BoardFacts); the grade is the same either way.
 */
export function classify(ctx: MoveContext, facts: BoardFacts = new BoardFacts(ctx)): Graded {
  const { mover } = ctx
  const opponent: Color = mover === 'white' ? 'black' : 'white'
  const played = facts.played
  const best = ctx.before[0]
  const engineBestUci = best?.pv[0] ?? played.uci

  const afterLine = ctx.after[0]
  const winBeforeRaw = best ? winPercent(best.score, mover, mover) : undefined
  const winAfterRaw = afterLine
    ? winPercent(afterLine.score, mover, opponent)
    : terminalWin(played.fen, winBeforeRaw ?? 50)
  const winBefore = ctx.values?.before ?? winBeforeRaw ?? winAfterRaw
  const winAfter = ctx.values?.after ?? winAfterRaw
  // The engine's first choice, or a move the continuation proves clearly better than it.
  const provenBest =
    ctx.values !== undefined &&
    played.uci !== engineBestUci &&
    winAfter >= (winBeforeRaw ?? 100) + PROVEN_BEST_MARGIN
  // The engine's first choice, played, but refuted by the continuation: the best other line wins.
  let refutedBy: EngineLine | undefined
  if (ctx.values !== undefined && played.uci === engineBestUci) {
    for (const l of ctx.before.slice(1)) {
      if (l.pv[0] === played.uci) continue
      const w = winPercent(l.score, mover, mover)
      if (w >= winAfter + PROVEN_BEST_MARGIN && (!refutedBy || w > winPercent(refutedBy.score, mover, mover)))
        refutedBy = l
    }
  }
  const bestUci = provenBest ? played.uci : (refutedBy?.pv[0] ?? engineBestUci)
  const isBest = played.uci === bestUci
  // Engine noise between the two searches must never penalise the engine's own top move.
  const winLoss = isBest ? 0 : Math.max(0, winBefore - winAfter)
  const out = (grade: Grade): Graded => ({ grade, winLoss, winBefore, winAfter, bestUci })

  if (facts.book) return out('book')

  // The only legal move, or checkmate, is best by definition: never great or brilliant
  // (otherwise mate in 1 against a losing second line, like 17.Rd8#, would be great).
  if (facts.forced) return out('best')

  if (
    (isBest || winLoss < brilliantTolerance(ctx.rating)) &&
    winBefore <= BRILLIANT_MAX_WIN_BEFORE &&
    winAfter >= 50 &&
    facts.sacrifice
  )
    return out('brilliant')

  if (isBest) {
    // Great is measured against the best other line. For a proven-best move (not the engine's
    // first line, but the continuation shows it better by PROVEN_BEST_MARGIN) that is the
    // engine's first line; it can be great like any best move when the gap, the alternative's
    // limit and the obviousness rules all pass. Otherwise the best other line is the second.
    const alt = provenBest ? best : ctx.before[1]
    const altWin = alt ? winPercent(alt.score, mover, mover) : undefined
    const mated = best !== undefined && 'mate' in best.score && best.score.mate < 0 && winBefore <= 50
    const mates = (l: EngineLine | undefined) => l !== undefined && 'mate' in l.score && l.score.mate > 0
    const forcesMate = !provenBest && mates(best) && !mates(alt)
    if (
      altWin !== undefined &&
      winBefore - altWin >= GREAT_GAP &&
      altWin < (forcesMate ? GREAT_MAX_SECOND_WIN_VS_MATE : GREAT_MAX_SECOND_WIN) &&
      !mated &&
      !facts.obvious
    )
      return out('great')
    return out('best')
  }

  const grade = gradeForLoss(winLoss)
  const afterError = ctx.prevGrade === 'mistake' || ctx.prevGrade === 'blunder'
  const givesBack =
    grade === 'blunder' && ctx.prevWinBefore !== undefined && winAfter >= ctx.prevWinBefore - MISS_GIVEBACK_SLACK
  if (afterError && winLoss >= MISS_MIN_LOSS && (grade === 'inaccuracy' || grade === 'mistake' || givesBack))
    return out('miss')
  return out(grade)
}
