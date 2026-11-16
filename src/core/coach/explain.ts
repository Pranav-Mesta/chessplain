import type { Role } from 'chessops/types'
import { parseSquare } from 'chessops/util'
import { openingName } from '../book/book'
import type { BoardFacts, Grade, Graded, MoveContext } from '../grade/grade'
import { playUci, positionFromFen } from '../tree/tree'
import { detectMotifs, type Motif } from './motifs'

/** Lead phrases per grade; one is picked by ply. */
export const GRADE_PHRASES: Record<Grade, readonly string[]> = {
  brilliant: ['Brilliant', 'A brilliant move', 'Brilliant play'],
  great: ['A great move', 'Great find', 'A strong find'],
  best: ['Best play', 'The best move', 'Spot on'],
  excellent: ['Excellent', 'A strong choice', 'Very nearly best'],
  good: ['Good', 'Reasonable', 'A solid move'],
  book: ['A book move', 'A standard book move'],
  inaccuracy: ['An inaccuracy', 'Slightly imprecise'],
  mistake: ['Mistake', 'A mistake'],
  blunder: ['Blunder', 'A serious blunder'],
  miss: ['A missed opportunity', 'A missed chance'],
}

/** The only wording used for lost material (tests check it never appears on a sound move). */
export const LOSES_MATERIAL = 'lets the opponent win'

const POSITIVE: Grade[] = ['brilliant', 'great', 'best', 'book']
const NEAR_BEST: Grade[] = ['excellent', 'good']

/** Ply number of the move about to be played in `fen` (1 = White's first move). */
function plyOf(fen: string): number {
  const [, turn, , , , full] = fen.split(' ')
  const n = Number(full)
  return (Number.isFinite(n) && n > 0 ? (n - 1) * 2 : 0) + (turn === 'b' ? 2 : 1)
}

function pick<T>(xs: readonly T[], ply: number): T {
  return xs[ply % xs.length]!
}

/** "16.Qb8+ Nxb8 17.Rd8#" from a SAN line starting at `ply`. */
function numbered(line: string[], ply: number): string {
  return line
    .map((san, i) => {
      const p = ply + i
      const white = p % 2 === 1
      if (white) return `${(p + 1) / 2}.${san}`
      return i === 0 ? `${p / 2}...${san}` : san
    })
    .join(' ')
}

function movedRole(ctx: MoveContext): Role | undefined {
  const from = parseSquare(ctx.uci.slice(0, 2))
  return from === undefined ? undefined : positionFromFen(ctx.fenBefore)?.board.getRole(from)
}

function clause(m: Motif, ctx: MoveContext, ply: number, bad: boolean, sacrifice?: Motif): string {
  switch (m.kind) {
    case 'checkmate':
      return 'delivering checkmate'
    case 'mateIn': {
      // after a bad grade's dash, a second dash would read badly: parenthesise the line
      const moves = numbered(m.line, ply)
      const line = bad ? `mate in ${m.n} (${moves})` : `mate in ${m.n} — ${moves}`
      if (sacrifice?.kind === 'sacrifice') return `sacrificing the ${sacrifice.piece} on ${sacrifice.square} to force ${line}`
      return `forcing ${line}`
    }
    case 'onlyLegal':
      return 'the only legal move in the position'
    case 'sacrifice':
      return `sacrificing the ${m.piece} on ${m.square}${bad ? ", but it doesn't hold up" : ''}`
    case 'losesMaterial':
      return `this ${LOSES_MATERIAL} the ${m.piece} on ${m.square} with ${m.by}`
    case 'defends':
      return `defending the ${m.piece} on ${m.square}`
    case 'pin':
      return `tying down the ${m.pinned} on ${m.pinnedSq} to the ${m.behind} on ${m.behindSq}`
    case 'captures':
      return `taking the ${m.piece} on ${m.square}${m.check ? ' with check' : ''}`
    case 'develops':
      return `developing the ${movedRole(ctx) ?? 'piece'}`
  }
}

/** One plain-English sentence for a graded move: grade phrase, one motif, and the better move when it wasn't best. */
export function explain(ctx: MoveContext, graded: Graded, bestSan: string, facts?: BoardFacts): string {
  const ply = plyOf(ctx.fenBefore)
  const { grade } = graded

  if (grade === 'book') {
    let name: string | undefined
    try {
      name = openingName(playUci(ctx.fenBefore, ctx.uci).fen)?.name
    } catch {
      name = undefined
    }
    const lead = pick(GRADE_PHRASES.book, ply)
    return name ? `${lead} in the ${name}.` : `${lead}.`
  }

  const motifs = detectMotifs(ctx, graded, facts)
  // Never describe lost material on a move graded good or better.
  const usable = motifs.filter((m) => m.kind !== 'losesMaterial' || !(POSITIVE.includes(grade) || NEAR_BEST.includes(grade)))
  const primary = usable[0]
  if (primary?.kind === 'onlyLegal') return 'The only legal move in the position.'

  const lead = pick(GRADE_PHRASES[grade], ply)
  const bad = !POSITIVE.includes(grade) && !NEAR_BEST.includes(grade)
  const sacrifice = usable.find((m) => m.kind === 'sacrifice')
  const text = primary ? clause(primary, ctx, ply, bad, sacrifice) : undefined
  let playedSan = ''
  try {
    playedSan = playUci(ctx.fenBefore, ctx.uci).san
  } catch {
    playedSan = ''
  }
  const alt = bestSan && bestSan !== playedSan && !POSITIVE.includes(grade) ? bestSan : undefined

  if (!bad) {
    const head = text ? `${lead}, ${text}` : lead
    return alt ? `${head}, though ${alt} was slightly stronger.` : `${head}.`
  }
  const better = grade === 'miss' ? 'was much stronger' : 'was better'
  if (!text) return alt ? `${lead} — ${alt} ${better}.` : `${lead}.`
  return alt ? `${lead} — ${text}; ${alt} ${better}.` : `${lead} — ${text}.`
}
