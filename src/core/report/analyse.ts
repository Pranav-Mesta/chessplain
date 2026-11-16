import type { EngineClient, EngineLine } from '../engine/engine'
import { classify, type Grade, type Graded } from '../grade/grade'
import { gameAccuracy, winPercent, type Color } from '../math/winchance'
import { mainline, positionFromFen, type GameTree, type NodeId } from '../tree/tree'
import { cache } from './cache'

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
  complete: boolean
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
    const g = classify({
      fenBefore: fens[i] ?? tree.rootFen,
      uci: m.uci,
      mover,
      before: lines[i] ?? [],
      after: lines[i + 1] ?? [],
      prevGrade: prev,
    })
    prev = g.grade
    counts[mover][g.grade]++
    plies[m.id] = { ...g, id: m.id, explanation: '', lines: lines[i + 1] ?? [] }
  }

  const sofar = evals.slice(0, Math.max(known, 1))
  return {
    gameKey: opts.gameKey,
    depth: opts.depth,
    rootLines: lines[0] ?? [],
    plies,
    accuracy: { white: gameAccuracy(sofar, 'white'), black: gameAccuracy(sofar, 'black') },
    counts,
    evals,
    complete: known === total,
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
  if (cached) {
    lines[0] = cached.rootLines
    for (const [i, m] of moves.entries()) {
      const p = cached.plies[m.id]
      if (!p) break
      lines[i + 1] = p.lines
    }
  }

  const onAbort = () => engine.stop()
  opts.signal.addEventListener('abort', onAbort)
  let known = 0
  const snapshot = () => build(tree, opts, lines, known, total)
  try {
    while (known < total) {
      if (opts.signal.aborted) break
      const fen = fens[known] as string
      if (lines[known] === undefined) {
        if (isTerminal(fen)) lines[known] = []
        else {
          const result = await engine.analyse(fen, { depth: opts.depth, multipv: 2 })
          if (opts.signal.aborted) break // a stopped search is not a finished one
          lines[known] = result
        }
      }
      known++
      const r = snapshot()
      if (known % SAVE_EVERY === 0 && known < total) await cache.put(r)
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
