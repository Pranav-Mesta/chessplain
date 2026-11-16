import type { Position } from 'chessops/chess'
import { attacks, between } from 'chessops/attacks'
import { normalizeMove } from 'chessops/chess'
import { makeSanAndPlay } from 'chessops/san'
import type { Color, NormalMove, Role, Square } from 'chessops/types'
import { makeSquare, opposite, parseUci, squareRank } from 'chessops/util'
import { isSacrifice } from '../grade/brilliant'
import type { BoardFacts, Graded, MoveContext } from '../grade/grade'
import { playUci, positionFromFen } from '../tree/tree'

export type Motif =
  | { kind: 'checkmate' }
  | { kind: 'mateIn'; n: number; line: string[] /* san */ }
  | { kind: 'onlyLegal' }
  | { kind: 'sacrifice'; piece: Role; square: string }
  | { kind: 'defends'; piece: Role; square: string }
  | { kind: 'pin'; pinned: Role; pinnedSq: string; behind: Role; behindSq: string }
  | { kind: 'captures'; piece: Role; square: string; check: boolean }
  | { kind: 'develops' }
  | { kind: 'losesMaterial'; piece: Role; square: string; by: string /* san */ }

const PRIORITY: Motif['kind'][] = [
  'checkmate', 'mateIn', 'onlyLegal', 'sacrifice', 'losesMaterial', 'defends', 'pin', 'captures', 'develops',
]

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 }

/** Minimum win% lost before a move may be said to lose material. */
const LOSS_MIN = 5
/** Plies of the after-PV played out when checking for lost material. */
const LOSS_PLIES = 4

function material(pos: Position, color: Color): number {
  let sum = 0
  for (const sq of pos.board.occupied) {
    const role = pos.board.getRole(sq)
    if (!role || role === 'king') continue
    sum += pos.board.getColor(sq) === color ? VALUE[role] : -VALUE[role]
  }
  return sum
}

/** Parses and plays one uci move on `pos` (mutating it); returns the normalised move, or null if illegal. */
function play(pos: Position, uci: string): NormalMove | null {
  const parsed = parseUci(uci)
  if (!parsed || !('from' in parsed)) return null
  const move = normalizeMove(pos, parsed)
  if (!('from' in move) || !pos.isLegal(move)) return null
  pos.play(move)
  return move
}

function legalMoveCount(pos: Position): number {
  let n = 0
  for (const dests of pos.allDests().values()) n += dests.size()
  return n
}

const attacked = (pos: Position, sq: Square, by: Color) => pos.kingAttackers(sq, by, pos.board.occupied).nonEmpty()

/** Played move + after-PV as SAN, cut at mate. */
function sanLine(fenBefore: string, ucis: string[]): string[] {
  const out: string[] = []
  let fen = fenBefore
  for (const uci of ucis) {
    try {
      const p = playUci(fen, uci)
      out.push(p.san)
      fen = p.fen
      if (p.san.endsWith('#')) break
    } catch {
      break
    }
  }
  return out
}

function mateIn(ctx: MoveContext): Motif | null {
  const score = ctx.after[0]?.score
  // after the move the opponent is to move: a negative mate means the opponent is getting mated
  if (!score || !('mate' in score) || score.mate >= 0) return null
  const n = -score.mate + 1
  const line = sanLine(ctx.fenBefore, [ctx.uci, ...(ctx.after[0]?.pv ?? []).slice(0, 2 * n - 2)])
  return { kind: 'mateIn', n, line }
}

/** The mover's piece most worth naming as given up: the moved piece if it can be taken, else the most valuable attacked one. */
function sacrificed(after: Position, to: Square, mover: Color): { piece: Role; square: string } | null {
  const enemy = opposite(mover)
  const moved = after.board.getRole(to)
  if (moved && attacked(after, to, enemy)) return { piece: moved, square: makeSquare(to) }
  let best: { role: Role; sq: Square } | undefined
  for (const sq of after.board[mover]) {
    const role = after.board.getRole(sq)
    if (!role || role === 'king' || !attacked(after, sq, enemy)) continue
    if (!best || VALUE[role] > VALUE[best.role]) best = { role, sq }
  }
  return best ? { piece: best.role, square: makeSquare(best.sq) } : null
}

const SOUND: Graded['grade'][] = ['brilliant', 'great', 'best', 'excellent', 'good']
/** Material (pawns) a move must give up, net over the horizon, to read as a sacrifice. */
const GIVE_MIN = 3

/**
 * A sound move whose piece the engine's reply takes, without a recapture, and which
 * leaves the mover at least GIVE_MIN below its pre-move material after the move plus
 * LOSS_PLIES plies of the after-PV: the piece is given up as part of an attack, even
 * when it captured something first and so isn't a sacrifice in isSacrifice's sense.
 * Measured against the mover's own balance before the move, so winning the exchange
 * while already behind is not a sacrifice.
 */
export function givesUp(ctx: MoveContext, graded: Graded): Motif | null {
  if (!SOUND.includes(graded.grade) || graded.winAfter < 50) return null
  const before = positionFromFen(ctx.fenBefore)
  if (!before) return null
  const mover = before.turn
  const pos = before.clone()
  const move = play(pos, ctx.uci)
  if (!move) return null
  const role = before.board.getRole(move.from)
  if (!role || role === 'king') return null
  const pv = ctx.after[0]?.pv ?? []
  const [reply, next] = pv
  const r = reply ? play(pos, reply) : null
  if (!r || r.to !== move.to) return null
  const recapture = next ? parseUci(next) : undefined
  if (recapture && 'from' in recapture && recapture.to === move.to) return null
  for (const uci of pv.slice(1, LOSS_PLIES)) if (!play(pos, uci)) break
  if (material(before, mover) - material(pos, mover) < GIVE_MIN) return null
  return { kind: 'sacrifice', piece: role, square: makeSquare(move.to) }
}

/**
 * Lost material: the move lost at least LOSS_MIN win%, and playing out the after-PV
 * for LOSS_PLIES plies leaves the mover down material both against the best line
 * (played to the same depth) and against the position before the move.
 * Names the most valuable piece the opponent takes that the deficit covers, so a
 * queen trade inside the line is not reported as losing the queen.
 */
function losesMaterial(ctx: MoveContext, graded: Graded, before: Position): Motif | null {
  if (graded.winLoss < LOSS_MIN) return null
  const mover = before.turn
  const bestPv = ctx.before[0]?.pv ?? []
  if (bestPv.length === 0) return null

  const bestPos = before.clone()
  for (const uci of bestPv.slice(0, LOSS_PLIES + 1)) if (!play(bestPos, uci)) break

  const pos = before.clone()
  if (!play(pos, ctx.uci)) return null
  const taken: { role: Role; sq: Square; by: string }[] = []
  for (const uci of (ctx.after[0]?.pv ?? []).slice(0, LOSS_PLIES)) {
    const parsed = parseUci(uci)
    if (!parsed || !('from' in parsed)) break
    const m = normalizeMove(pos, parsed)
    if (!('from' in m) || !pos.isLegal(m)) break
    const victim = pos.board.get(m.to)
    const byOpponent = pos.turn !== mover
    const san = makeSanAndPlay(pos, m)
    if (byOpponent && victim && victim.color === mover && victim.role !== 'king')
      taken.push({ role: victim.role, sq: m.to, by: san })
  }
  const end = material(pos, mover)
  const deficit = Math.min(material(bestPos, mover), material(before, mover)) - end
  if (taken.length === 0 || deficit <= 0) return null
  const byValue = [...taken].sort((a, b) => VALUE[b.role] - VALUE[a.role])
  const named = byValue.find((t) => VALUE[t.role] <= deficit) ?? byValue[byValue.length - 1]!
  return { kind: 'losesMaterial', piece: named.role, square: makeSquare(named.sq), by: named.by }
}

/** An attacked piece of the mover's that the moved piece now guards. */
function defends(before: Position, after: Position, move: NormalMove, mover: Color): Motif | null {
  const enemy = opposite(mover)
  const piece = after.board.get(move.to)
  // a king stepping next to a piece (often out of check) isn't defending it in any useful sense
  if (!piece || piece.role === 'king') return null
  // guards: squares the moved piece would attack if they held an enemy piece
  const guards = attacks(piece, move.to, after.board.occupied)
  let best: { role: Role; sq: Square } | undefined
  for (const sq of guards.intersect(after.board[mover])) {
    const role = after.board.getRole(sq)
    if (!role || role === 'king') continue
    if (!attacked(before, sq, enemy) || !attacked(after, sq, enemy)) continue
    if (!best || VALUE[role] > VALUE[best.role]) best = { role, sq }
  }
  return best ? { kind: 'defends', piece: best.role, square: makeSquare(best.sq) } : null
}

/** The moved slider now pins an enemy piece to a more valuable one behind it. */
function pin(after: Position, move: NormalMove, mover: Color): Motif | null {
  const piece = after.board.get(move.to)
  if (!piece || !['bishop', 'rook', 'queen'].includes(piece.role)) return null
  const enemy = opposite(mover)
  const occ = after.board.occupied
  for (const sq of attacks(piece, move.to, occ).intersect(after.board[enemy])) {
    const pinned = after.board.getRole(sq)
    // a pinned pawn is rarely the point of a move
    if (!pinned || pinned === 'king' || pinned === 'pawn') continue
    const revealed = attacks(piece, move.to, occ.without(sq)).diff(attacks(piece, move.to, occ))
    for (const b of revealed.intersect(after.board[enemy])) {
      const behind = after.board.getRole(b)
      if (!behind || !between(move.to, b).has(sq)) continue
      if (VALUE[behind] > VALUE[pinned])
        return { kind: 'pin', pinned, pinnedSq: makeSquare(sq), behind, behindSq: makeSquare(b) }
    }
  }
  return null
}

/** Role taken by `move`, including en passant. Castling (king onto its own rook) takes nothing. */
function capturedPiece(before: Position, move: NormalMove): Role | undefined {
  const target = before.board.get(move.to)
  if (target) return target.color === before.turn ? undefined : target.role
  if (before.board.getRole(move.from) === 'pawn' && before.epSquare === move.to) return 'pawn'
  return undefined
}

function develops(before: Position, move: NormalMove, mover: Color): Motif | null {
  const role = before.board.getRole(move.from)
  const home = mover === 'white' ? 0 : 7
  if ((role === 'knight' || role === 'bishop') && squareRank(move.from) === home && squareRank(move.to) !== home)
    return { kind: 'develops' }
  return null
}

/** Every motif found for the move, highest priority first. `facts`: classify's checks for the same move. */
export function detectMotifs(ctx: MoveContext, graded: Graded, facts?: BoardFacts): Motif[] {
  const before = positionFromFen(ctx.fenBefore)
  const parsed = parseUci(ctx.uci)
  if (!before || !parsed || !('from' in parsed)) return []
  const move = normalizeMove(before, parsed)
  if (!('from' in move) || !before.isLegal(move)) return []
  const mover = before.turn
  const after = before.clone()
  after.play(move)

  const found: Motif[] = []
  if (after.isCheckmate()) found.push({ kind: 'checkmate' })
  const mate = mateIn(ctx)
  if (mate) found.push(mate)
  if (legalMoveCount(before) === 1) found.push({ kind: 'onlyLegal' })

  const lost = losesMaterial(ctx, graded, before)
  if (lost) found.push(lost)
  else if (facts ? facts.sacrifice : isSacrifice(ctx.fenBefore, ctx.uci, ctx.after[0]?.pv ?? [])) {
    const s = sacrificed(after, move.to, mover)
    if (s) found.push({ kind: 'sacrifice', ...s })
  } else {
    const g = givesUp(ctx, graded)
    if (g) found.push(g)
  }

  const victim = capturedPiece(before, move)
  const captures: Motif | null = victim
    ? { kind: 'captures', piece: victim, square: makeSquare(move.to), check: after.isCheck() }
    : null
  for (const m of [defends(before, after, move, mover), pin(after, move, mover), captures, develops(before, move, mover)])
    if (m) found.push(m)

  return found.sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind))
}
