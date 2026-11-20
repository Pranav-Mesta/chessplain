import { EngineError, type EngineClient, type EngineLine } from '../engine/engine'
import { explain } from '../coach/explain'
import { backedUpWins } from '../grade/backup'
import { BoardFacts, classify, type Grade, type Graded, type MoveContext } from '../grade/grade'
import { gameAccuracy, winPercent, type Color } from '../math/winchance'
import { mainline, playUci, positionFromFen, sideToMove, type GameTree, type MoveNode, type NodeId } from '../tree/tree'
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
  /**
   * number of leading positions analysed at full depth; the rest of the analysed ones come from
   * the quick first pass (see QUICK_DEPTH)
   */
  refined: number
  /** every position analysed at full depth */
  complete: boolean
  /** game rating per side (nearest 50); null until complete, or under 10 moves for that side */
  rating: { white: number | null; black: number | null }
}

export interface AnalyseOptions {
  depth: number
  gameKey: string
  signal: AbortSignal
  onProgress: (r: GameReport, done: number, total: number) => void
  /**
   * More engines for the full-depth pass, each taking the next position not yet searched (a game
   * of 80 positions at depth 16: 29 s on one engine, 15 s on three, 11 s on five).
   */
  helpers?: EngineClient[]
}

const GRADES: Grade[] = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'miss', 'book',
]
const SAVE_EVERY = 5
/**
 * Shallower searches misjudge too many tactics: the lite engine at depth 8 grades
 * Morphy's 15.Bxd7+ a mistake. analyseGame raises any lower depth to this.
 */
export const MIN_DEPTH = 10
/**
 * Deeper runs first sweep the whole game at this depth (about a second for a 40-move game,
 * against most of a minute at 16), so the full report shows at once, then refine it position by
 * position at the requested depth.
 */
export const QUICK_DEPTH = 10
/** The quick pass's share of the progress bar, by its cost against the full-depth pass. */
const QUICK_WEIGHT = 1 / 20
/** During the quick pass, the report is rebuilt at most this often (ms). */
const QUICK_REPORT_MS = 200

const emptyCounts = (): Record<Grade, number> =>
  Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>


/**
 * White win% of a position from its own best line (or the result when the game is over),
 * not backed up. Used only for the game rating: see build().
 */
function rawWhiteWin(fen: string, lines: EngineLine[]): number {
  const stm = sideToMove(fen)
  const best = lines[0]
  if (best) return winPercent(best.score, 'white', stm)
  if (positionFromFen(fen)?.isCheckmate()) return stm === 'white' ? 0 : 100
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

/** What later snapshots of the same run reuse, by ply index. */
interface Memo {
  /**
   * explanations, reused while the Graded values stay the same (a later position can change an
   * earlier ply's values, see backedUpWins)
   */
  explanations: { key: string; text: string }[]
  /** board-only checks: a ply's position, move and lines never change once both sides are known */
  facts: BoardFacts[]
}

/**
 * Builds the report from the lines known so far. `known` positions (0..known-1)
 * are analysed; moves whose before and after are both known are graded.
 */
function build(
  tree: GameTree,
  moves: MoveNode[],
  fens: string[],
  opts: AnalyseOptions,
  lines: EngineLine[][],
  known: number,
  refined: number,
  memo: Memo,
): GameReport {
  const total = fens.length
  const plies: Record<NodeId, PlyReport> = {}
  const counts = { white: emptyCounts(), black: emptyCounts() }
  // One set of values for grades, the graph, accuracy and rating: each position's value backed
  // up from the game's continuation (see backedUpWins). While the report is partial, only the
  // analysed prefix is used, so a position analysed later may still revise earlier evals and grades.
  const backed = backedUpWins(
    fens.slice(0, known).map((fen, i) => ({
      fen,
      lines: lines[i] ?? [],
      played: i + 1 < known ? moves[i]?.uci : undefined,
    })),
  )

  const evals: number[] = fens.map((fen, i) => {
    const v = backed[i]
    if (i >= known || v === undefined) return 50
    return sideToMove(fen) === 'white' ? v : 100 - v
  })

  const elo = (v: string | undefined) => {
    const n = Number(v)
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  const ratings = { white: elo(tree.headers['WhiteElo']), black: elo(tree.headers['BlackElo']) }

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
      prevUci: i > 0 ? moves[i - 1]?.uci : undefined,
      prevWasCapture: i > 0 ? (moves[i - 1]?.san.includes('x') ?? false) : undefined,
      values: { before: backed[i] ?? 50, after: 100 - (backed[i + 1] ?? 50) },
      rating: ratings[mover],
      // backed[i - 1] is the opponent's win% before their move
      prevWinBefore: i > 0 && backed[i - 1] !== undefined ? 100 - backed[i - 1]! : undefined,
    }
    const facts = (memo.facts[i] ??= new BoardFacts(ctx))
    const g = classify(ctx, facts)
    prev = g.grade
    counts[mover][g.grade]++
    // Every Graded field explain() may read, so text from superseded values is never kept.
    const r1 = (x: number) => x.toFixed(1)
    const key = `${g.grade} ${g.bestUci} ${r1(g.winLoss)} ${r1(g.winBefore)} ${r1(g.winAfter)}`
    let cached = memo.explanations[i]
    if (cached?.key !== key) {
      cached = { key, text: explain(ctx, g, sanOf(ctx.fenBefore, g.bestUci), facts) }
      memo.explanations[i] = cached
    }
    const explanation = cached.text
    plies[m.id] = { ...g, id: m.id, explanation, lines: lines[i + 1] ?? [] }
  }

  const sofar = evals.slice(0, Math.max(known, 1))
  const accuracy = accuracyOf(sofar, sideToMove(tree.rootFen))
  const complete = refined === total
  let rating: GameReport['rating'] = { white: null, black: null }
  if (complete) {
    // The rating table was fitted on Lichess evals, one per position from its own search, with
    // no alternative lines to back up from. Rate like for like: accuracy over the raw evals.
    const raw = accuracyOf(
      fens.map((fen, i) => rawWhiteWin(fen, lines[i] ?? [])),
      sideToMove(tree.rootFen),
    )
    const tc = timeClassFromHeaders(tree.headers)
    const whiteFirst = sideToMove(tree.rootFen) === 'white'
    const whiteMoves = whiteFirst ? Math.ceil(moves.length / 2) : Math.floor(moves.length / 2)
    rating = {
      white: estimateRating(raw.white, tc, whiteMoves),
      black: estimateRating(raw.black, tc, moves.length - whiteMoves),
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
    refined,
    complete,
    rating,
  }
}

/**
 * Lets input and rendering run between snapshots of a live run: a macrotask through a
 * MessageChannel, which hidden tabs do not throttle the way they do timers (a setTimeout per
 * position would stall analysis in a background tab). A timer only where there is no channel.
 */
export function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel !== 'function') return new Promise((resolve) => setTimeout(resolve, 0))
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}

/**
 * The report cache is a convenience: when IndexedDB is blocked or full, analysis carries on
 * without it.
 */
async function cachedReport(gameKey: string, depth: number): Promise<GameReport | undefined> {
  try {
    return await cache.get(gameKey, depth)
  } catch {
    return undefined
  }
}
async function saveReport(r: GameReport): Promise<void> {
  try {
    await cache.put(r)
  } catch {
    // not cached; the run itself is unaffected
  }
}

/**
 * Analyses every position of the mainline at `opts.depth`, raised to at least MIN_DEPTH. Above
 * QUICK_DEPTH, a quick pass over the whole game comes first; the full-depth pass then replaces
 * its lines from the start, so the report is whole early and grows more exact.
 */
export async function analyseGame(
  tree: GameTree,
  engine: EngineClient,
  requested: AnalyseOptions,
): Promise<GameReport> {
  const opts = { ...requested, depth: Math.max(MIN_DEPTH, requested.depth) }
  const moves = mainline(tree)
  const fens = [tree.rootFen, ...moves.map((m) => m.fen)]
  const total = fens.length
  const quickDepth = Math.min(QUICK_DEPTH, opts.depth)
  const twoPass = quickDepth < opts.depth

  // Resume: reuse the lines of every contiguous position already cached.
  const lines: EngineLine[][] = []
  const cached = await cachedReport(opts.gameKey, opts.depth)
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

  const engines = [engine, ...(opts.helpers ?? [])]
  const onAbort = () => engines.forEach((e) => e.stop())
  opts.signal.addEventListener('abort', onAbort)
  const memo: Memo = { explanations: [], facts: [] }
  let known = 0
  while (known < total && lines[known] !== undefined) known++
  // Reports from before the quick pass have no `refined`: all they analysed was full depth.
  let refined = Math.min(known, cached?.refined ?? stored)
  let saved = stored + refined
  let last: GameReport | undefined
  const snapshot = () => (last = build(tree, moves, fens, opts, lines, known, refined, memo))
  const fresh = () => (last?.analysed === known && last.refined === refined ? last : snapshot())
  const progress = (r: GameReport) => {
    if (!twoPass) return opts.onProgress(r, known, total)
    const scale = 1 / QUICK_WEIGHT
    opts.onProgress(r, known + refined * (scale - 1), total * scale)
  }
  /** Set when one of the engines has failed: the others are stopped, and what they return is not kept. */
  let failed = false
  /** Search one position; false when stopped. Game-over positions have no lines. */
  const search = async (i: number, depth: number, on = engine): Promise<boolean> => {
    const fen = fens[i] as string
    if (isTerminal(fen)) {
      lines[i] = []
      return true
    }
    // Lines are trusted as EngineClient returns them (no depth check: none ever arrived short).
    const result = await on.analyse(fen, { depth, multipv: 2 })
    if (opts.signal.aborted || failed) return false // a stopped search is not a finished one
    if (result.length === 0) throw new EngineError('engine returned no lines')
    lines[i] = result
    return true
  }
  /** Saved every SAVE_EVERY positions and at the end of the quick pass, while ahead of the cache. */
  const step = async () => {
    const r = snapshot()
    const now = known + refined
    if (!r.complete && now > saved && (now - saved >= SAVE_EVERY || (twoPass && refined === 0 && known === total))) {
      saved = now
      await saveReport(r)
    }
    progress(r)
    if (!r.complete) await yieldToEventLoop()
  }
  try {
    // The cached prefix needs no engine work: one snapshot for all of it.
    if (known > 0 && !opts.signal.aborted) progress(snapshot())
    // Without a quick pass, every position is searched once, at full depth.
    let shown = Date.now()
    while (known < total && !opts.signal.aborted) {
      if (!(await search(known, quickDepth))) break
      known++
      if (!twoPass) refined = known
      // Quick searches take milliseconds: rebuilding and redrawing the report after each one would
      // cost more than the searches themselves.
      if (twoPass && known < total && Date.now() - shown < QUICK_REPORT_MS) continue
      await step()
      shown = Date.now()
    }
    if (twoPass && known === total && refined < total && !opts.signal.aborted) {
      // Each engine takes the next position not yet searched; `refined` advances over the prefix
      // whose searches have all come back.
      const deep: boolean[] = []
      let next = refined
      const work = async (on: EngineClient) => {
        while (next < total && !opts.signal.aborted && !failed) {
          const i = next++
          if (!(await search(i, opts.depth, on))) return
          // New lines at this position: board checks and explanations of the moves into and out
          // of it were built from the quick ones.
          for (const ply of [i - 1, i]) {
            delete memo.facts[ply]
            delete memo.explanations[ply]
          }
          deep[i] = true
          while (deep[refined]) refined++
          await step()
        }
      }
      const runs = engines.map((on) =>
        work(on).catch((e: unknown) => {
          // One engine failing ends the run: stop the others, then report the failure.
          if (!failed) engines.forEach((x) => x !== on && x.stop())
          failed = true
          throw e
        }),
      )
      const results = await Promise.allSettled(runs)
      const err = results.find((r) => r.status === 'rejected')
      if (err) throw (err as PromiseRejectedResult).reason
    }
  } catch (err) {
    await saveReport(fresh())
    throw err
  } finally {
    opts.signal.removeEventListener('abort', onAbort)
  }
  const report = fresh()
  await saveReport(report)
  return report
}
