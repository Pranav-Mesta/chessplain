import { EngineError, type EngineClient, type EngineLine } from '../engine/engine'
import { explain } from '../coach/explain'
import { classify, type Grade, type Graded, type MoveContext } from '../grade/grade'
import { gameAccuracy, winPercent, type Color } from '../math/winchance'
import { mainline, playUci, positionFromFen, type GameTree, type NodeId } from '../tree/tree'
import { cache } from './cache'
import { estimateRating, timeClassFromHeaders } from './rating'

export interface PlyReport extends Graded {
  id: NodeId
  explanation: string
  /** multipv 2 lines at the position after this ply (empty when the game is over) */
  lines: EngineLine[]
}

export interface GameReport {
  gameKey: string
  depth: number
  /** lines at the starting position, kept so a resumed run can skip it */
  rootLines: EngineLine[]
  plies: Record<NodeId, PlyReport>
  accuracy: { white: number; black: number }
  counts: Record<Color, Record<Grade, number>>
  /** white win% per position (plies + 1), for graph and bar; unanalysed positions read 50 */
  evals: number[]
  /** number of leading positions analysed (resume restores only these) */
  analysed: number
  complete: boolean
  /** game rating per side (nearest 50); null until complete, or under 10 moves for that side */
  rating: { white: number | null; black: number | null }
}

export interface AnalyseOptions {
  depth: number
  gameKey: string
  signal: AbortSignal
  onProgress: (r: GameReport, done: number, total: number) => void
}

const GRADES: Grade[] = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'miss', 'book',
]
const SAVE_EVERY = 5

const emptyCounts = (): Record<Grade, number> =>
  Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>

function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white'
}

/** White win% of a position: its best line, or the result when the game is over. */
function whiteWin(fen: string, lines: EngineLine[]): number {
  const stm = sideToMove(fen)
  const best = lines[0]
  if (best) return winPercent(best.score, 'white', stm)
  const pos = positionFromFen(fen)
  if (pos?.isCheckmate()) return stm === 'white' ? 0 : 100
  return 50
}

/** gameAccuracy treats even indices as white's moves; mirror the evals when black moves first. */
function accuracyOf(evals: number[], first: Color): { white: number; black: number } {
  if (first === 'white') return { white: gameAccuracy(evals, 'white'), black: gameAccuracy(evals, 'black') }
  const mirrored = evals.map((w) => 100 - w)
  return { white: gameAccuracy(mirrored, 'black'), black: gameAccuracy(mirrored, 'white') }
}

/** SAN of `uci` in `fen`, or '' if it can't be played. */
function sanOf(fen: string, uci: string): string {
  try {
    return playUci(fen, uci).san
  } catch {
    return ''
  }
}

const isTerminal = (fen: string) => positionFromFen(fen)?.isEnd() ?? false

/**
 * Builds the report from the lines known so far. `known` positions (0..known-1)
 * are analysed; moves whose before and after are both known are graded.
 */
function build(
  tree: GameTree,
  opts: AnalyseOptions,
  lines: EngineLine[][],
  known: number,
  total: number,
  /** explanations by ply index, filled once each ply is graded and reused by later snapshots */
  explanations: string[],
): GameReport {
  const moves = mainline(tree)
  const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
  const plies: Record<NodeId, PlyReport> = {}
  const counts = { white: emptyCounts(), black: emptyCounts() }
  const evals: number[] = fens.map((fen, i) => (i < known ? whiteWin(fen, lines[i] ?? []) : 50))

  let prev: Grade | null = null
  for (let i = 0; i + 1 < known; i++) {
    const m = moves[i]
    if (!m) break
    const mover = sideToMove(fens[i] ?? tree.rootFen)
    const ctx: MoveContext = {
      fenBefore: fens[i] ?? tree.rootFen,
      uci: m.uci,
      mover,
      before: lines[i] ?? [],
      after: lines[i + 1] ?? [],
      prevGrade: prev,
    }
    const g = classify(ctx)
    prev = g.grade
    counts[mover][g.grade]++
    const explanation = (explanations[i] ??= explain(ctx, g, sanOf(ctx.fenBefore, g.bestUci)))
    plies[m.id] = { ...g, id: m.id, explanation, lines: lines[i + 1] ?? [] }
  }

  const sofar = evals.slice(0, Math.max(known, 1))
  const accuracy = accuracyOf(sofar, sideToMove(tree.rootFen))
  const complete = known === total
  let rating: GameReport['rating'] = { white: null, black: null }
  if (complete) {
    const tc = timeClassFromHeaders(tree.headers)
    const whiteFirst = sideToMove(tree.rootFen) === 'white'
    const whiteMoves = whiteFirst ? Math.ceil(moves.length / 2) : Math.floor(moves.length / 2)
    rating = {
      white: estimateRating(accuracy.white, tc, whiteMoves),
      black: estimateRating(accuracy.black, tc, moves.length - whiteMoves),
    }
  }
  return {
    gameKey: opts.gameKey,
    depth: opts.depth,
    rootLines: lines[0] ?? [],
    plies,
    accuracy,
    counts,
    evals,
    analysed: known,
    complete,
    rating,
  }
}

export async function analyseGame(
  tree: GameTree,
  engine: EngineClient,
  opts: AnalyseOptions,
): Promise<GameReport> {
  const moves = mainline(tree)
  const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
  const total = fens.length

  // Resume: reuse the lines of every contiguous position already cached.
  const lines: EngineLine[][] = []
  const cached = await cache.get(opts.gameKey, opts.depth)
  const stored = cached?.analysed ?? 0
  if (cached && stored >= 1) {
    lines[0] = cached.rootLines
    for (const [i, m] of moves.entries()) {
      if (i + 2 > stored) break
      const p = cached.plies[m.id]
      if (!p) break
      lines[i + 1] = p.lines
    }
  }

  const onAbort = () => engine.stop()
  opts.signal.addEventListener('abort', onAbort)
  let known = 0
  const explanations: string[] = []
  const snapshot = () => build(tree, opts, lines, known, total, explanations)
  try {
    while (known < total) {
      if (opts.signal.aborted) break
      const fen = fens[known] as string
      if (lines[known] === undefined) {
        if (isTerminal(fen)) lines[known] = []
        else {
          const result = await engine.analyse(fen, { depth: opts.depth, multipv: 2 })
          if (opts.signal.aborted) break // a stopped search is not a finished one
          if (result.length === 0) throw new EngineError('engine returned no lines')
          lines[known] = result
        }
      }
      known++
      const r = snapshot()
      if (known > stored && known % SAVE_EVERY === 0 && known < total) await cache.put(r)
      opts.onProgress(r, known, total)
    }
  } catch (err) {
    await cache.put(snapshot())
    throw err
  } finally {
    opts.signal.removeEventListener('abort', onAbort)
  }
  const report = snapshot()
  await cache.put(report)
  return report
}
