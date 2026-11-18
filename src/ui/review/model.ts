import type { GameSummary } from '../../core/data/types'
import type { EngineLine } from '../../core/engine/engine'
import type { GameReport } from '../../core/report/analyse'
import { KEY_GRADES } from '../../core/grade/keys'
import { winPercent } from '../../core/math/winchance'
import { shortMate } from '../../core/tree/mate'
import { ROOT, mainline, playUci, positionFromFen, sideToMove, type GameTree, type MoveNode, type NodeId } from '../../core/tree/tree'

/** cyrb53: a short, stable, non-cryptographic hash. */
function cyrb53(str: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * Source key of a pasted game: a hash of the game itself (start position and
 * main line), so a shared link that also carries side lines, or the same game
 * pasted with other headers or comments, finds the same cached report.
 */
export const pgnKey = (tree: GameTree): string =>
  cyrb53(`${tree.rootFen}|${mainline(tree).map((m) => m.uci).join(' ')}`)

export { sideToMove }

/** '15. Bxd7+' or '15… Nxd7'. */
export function moveLabel(node: Pick<MoveNode, 'ply' | 'san'>, rootFen?: string): string {
  const offset = rootFen && sideToMove(rootFen) === 'black' ? 1 : 0
  const p = node.ply + offset
  const n = Math.ceil(p / 2)
  return p % 2 === 1 ? `${n}. ${node.san}` : `${n}… ${node.san}`
}

/** Full-move number and colour of a ply, honouring a black-to-move start. */
export function plyInfo(ply: number, rootFen: string): { n: number; white: boolean } {
  const p = ply + (sideToMove(rootFen) === 'black' ? 1 : 0)
  return { n: Math.ceil(p / 2), white: p % 2 === 1 }
}

/** SAN of an engine line from `fen`, with move numbers ('16. Qb8+ Nxb8 17. Rd8#'). */
export function pvSan(fen: string, pv: string[], max = 8): { first: string; rest: string } {
  const out: string[] = []
  let cur = fen
  for (const [i, uci] of pv.slice(0, max).entries()) {
    let played
    try {
      played = playUci(cur, uci)
    } catch {
      break
    }
    const [, turn, , , , full] = cur.split(' ')
    const n = Number(full) || 1
    if (turn === 'w') out.push(`${n}. ${played.san}`)
    else out.push(i === 0 ? `${n}… ${played.san}` : played.san)
    cur = played.fen
  }
  return { first: out[0] ?? '', rest: out.slice(1).join(' ') }
}

/** '+0.3', '−1.2', 'M3', '−M3'; White's point of view. */
export function scoreText(line: Pick<EngineLine, 'score'>, fen: string): string {
  const white = sideToMove(fen) === 'white'
  const s = line.score
  if ('mate' in s) {
    const m = white ? s.mate : -s.mate
    if (m === 0) return '#'
    return m > 0 ? `M${m}` : `−M${-m}`
  }
  const cp = white ? s.cp : -s.cp
  const v = (Math.abs(cp) / 100).toFixed(1)
  return cp > 0 ? `+${v}` : cp < 0 ? `−${v}` : '0.0'
}

export interface EvalView {
  /** White win% 0..100 */
  win: number
  text: string
  /** true when the position has an evaluation (a line, a result or a report value) */
  known: boolean
}

/** Evaluation shown in the eval bar and coach chip for a position. */
export function evalView(fen: string, lines: EngineLine[], reportWin?: number): EvalView {
  const best = lines[0]
  if (best) return { win: winPercent(best.score, 'white', sideToMove(fen)), text: scoreText(best, fen), known: true }
  const pos = positionFromFen(fen)
  if (pos?.isCheckmate()) {
    const whiteWon = pos.turn === 'black'
    return { win: whiteWon ? 100 : 0, text: whiteWon ? '1–0' : '0–1', known: true }
  }
  if (pos?.isEnd()) return { win: 50, text: '½–½', known: true }
  const mate = pos && shortMate(pos)
  if (mate) {
    const score = { mate }
    return { win: winPercent(score, 'white', sideToMove(fen)), text: scoreText({ score }, fen), known: true }
  }
  if (reportWin !== undefined) return { win: reportWin, text: '', known: true }
  return { win: 50, text: '', known: false }
}

/** A pawn score ('+2.1'): close enough to carry to the next position for a moment, unlike a mate count or a result. */
const PAWNS = /^[+−]?\d+\.\d$/

/**
 * What the eval bar shows: the new evaluation once it is known. Until then the bar keeps the last
 * known fill, marked pending, instead of snapping to an even game; its number carries over only
 * from the position one move away, and only a pawn score: never a mate count or a result ('1–0').
 */
export function heldEval(held: EvalView | null, next: EvalView, adjacent: boolean): EvalView & { pending: boolean } {
  if (next.known || !held?.known) return { ...next, pending: !next.known }
  return { win: held.win, text: adjacent && PAWNS.test(held.text) ? held.text : '', known: true, pending: true }
}

/** Nearest main-line node at or above `id`. */
export function branchPoint(tree: GameTree, id: NodeId): NodeId {
  let cur = id
  for (;;) {
    const n = tree.nodes[cur]
    if (!n || n.mainline || n.parent === null) return cur
    cur = n.parent
  }
}

export const onMainline = (tree: GameTree, id: NodeId) => tree.nodes[id]?.mainline ?? false

/** Root to `id`, then on by first children: the line the cursor is in. */
export function currentLine(tree: GameTree, id: NodeId): MoveNode[] {
  const back: MoveNode[] = []
  let n = tree.nodes[id]
  while (n && n.id !== ROOT) {
    back.push(n)
    n = n.parent === null ? undefined : tree.nodes[n.parent]
  }
  back.reverse()
  let next = tree.nodes[id]?.children[0]
  while (next !== undefined) {
    const c = tree.nodes[next]
    if (!c) break
    back.push(c)
    next = c.children[0]
  }
  return back
}

/** Is `uci`'s move (orig→dest) a pawn reaching the last rank in `fen`? */
export function isPromotion(fen: string, orig: string, dest: string): boolean {
  const pos = positionFromFen(fen)
  if (!pos) return false
  const sq = (s: string) => (s.charCodeAt(0) - 97) + 8 * (Number(s[1]) - 1)
  const piece = pos.board.get(sq(orig))
  return piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const ORDER = ['q', 'r', 'b', 'n', 'p']
const INITIAL_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

function countPieces(fen: string): Record<'w' | 'b', Record<string, number>> {
  const counts: Record<'w' | 'b', Record<string, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  }
  for (const ch of fen.split(' ')[0] ?? '') {
    const l = ch.toLowerCase()
    if (!(l in VALUE)) continue
    counts[ch === l ? 'b' : 'w'][l]!++
  }
  return counts
}

/**
 * Pieces each side has captured (by role letter, strongest first) and the material balance.
 * Captures count from `fromFen`, the position the game started in (a set-up position has fewer
 * pieces to begin with); the balance is the whole board's.
 */
export function material(fen: string, fromFen: string = INITIAL_PLACEMENT): { white: string[]; black: string[]; diff: number } {
  const counts = countPieces(fen)
  const start = countPieces(fromFen)
  const taken = (side: 'w' | 'b') =>
    ORDER.flatMap((r) => Array<string>(Math.max(0, start[side][r]! - counts[side][r]!)).fill(r))
  const score = (side: 'w' | 'b') => ORDER.reduce((s, r) => s + counts[side][r]! * VALUE[r]!, 0)
  // white's captures are black pieces missing, and the reverse
  return { white: taken('b'), black: taken('w'), diff: score('w') - score('b') }
}

export interface Side {
  name: string
  rating?: number
}

export interface GameInfo {
  white: Side
  black: Side
  result: string
  /** 'Paris 1858', 'Blitz · Chess.com', ... */
  sub: string
}

const RESULT: Record<string, string> = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½' }
const TC_NAME: Record<GameSummary['timeClass'], string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  daily: 'Daily',
}

const known = (v: string | undefined) => (v && !/^\?*$/.test(v) ? v : undefined)
const rating = (v: string | undefined) => {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/** Players, result and a short subtitle, from the site summary when there is one, else the PGN headers. */
export function gameInfo(headers: Record<string, string>, summary?: GameSummary | null): GameInfo {
  const side = (c: 'White' | 'Black'): Side => {
    const p = summary?.[c === 'White' ? 'white' : 'black']
    const name = p?.name ?? known(headers[c]) ?? c
    const r = p?.rating ?? rating(headers[`${c}Elo`])
    return r === undefined ? { name } : { name, rating: r }
  }
  const res = summary?.result ?? headers['Result'] ?? '*'
  let sub: string
  if (summary) {
    sub = [TC_NAME[summary.timeClass], summary.site === 'lichess' ? 'Lichess' : 'Chess.com'].join(' · ')
  } else {
    const place = known(headers['Site']) ?? known(headers['Event'])
    const year = known(headers['Date']?.split('.')[0])
    sub = [place?.split(/\s+/)[0], year].filter(Boolean).join(' ')
  }
  return { white: side('White'), black: side('Black'), result: RESULT[res] ?? '', sub }
}

/** The tab (by index) a roving-tabindex tablist moves to for a key, or null when the key isn't one of its own. */
export function tabTarget(key: string, index: number, count: number): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowRight':
      return (index + 1) % count
    case 'ArrowLeft':
      return (index - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

export { KEY_GRADES }

/** First key moment after the cursor's main-line ply, for the button's glyph. */
export function nextKeyMoment(tree: GameTree, report: GameReport | null, cursor: NodeId): MoveNode | null {
  if (!report) return null
  const ply = tree.nodes[branchPoint(tree, cursor)]?.ply ?? 0
  for (const m of mainline(tree)) {
    if (m.ply <= ply) continue
    const g = report.plies[m.id]?.grade
    if (g && KEY_GRADES.has(g)) return m
  }
  return null
}

/** The report's white win% for a main-line position, once that position is analysed. */
export function reportWin(report: GameReport | null, node: Pick<MoveNode, 'mainline' | 'ply'>): number | undefined {
  if (!report || !node.mainline || node.ply >= report.analysed) return undefined
  return report.evals[node.ply]
}
