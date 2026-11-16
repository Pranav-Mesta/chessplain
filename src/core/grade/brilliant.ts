/**
 * Sacrifice detection for the "brilliant" grade.
 *
 * Adapted to chessops from WintrCat/wintrchess (GPL-3.0),
 * shared/src/lib/reporter/classification/brilliant.ts and its helpers in
 * shared/src/lib/reporter/utils/ (pieceSafety.ts, attackers.ts, defenders.ts,
 * dangerLevels.ts, pieceTrapped.ts, criticalMove.ts).
 * https://github.com/WintrCat/wintrchess
 *
 * The evaluation-based parts of WintrChess's candidate check (not losing, not
 * already completely winning) live in classify(); this file is the board logic.
 * Chessplain addition: tradedAtOnce() drops same-square recapture trades seen in the PV.
 */
import type { Position } from 'chessops/chess'
import type { Color, NormalMove, Role, Square } from 'chessops/types'
import { kingAttacks } from 'chessops/attacks'
import { normalizeMove } from 'chessops/chess'
import { opposite, parseUci, squareRank } from 'chessops/util'
import { positionFromFen } from '../tree/tree'

const VALUE: Record<Role, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: Infinity,
}

interface BoardPiece {
  square: Square
  role: Role
  color: Color
}

interface RawMove {
  from: Square
  to: Square
  role: Role
  color: Color
  promotion?: Role
}

const sameMove = (a: RawMove, b: RawMove) =>
  a.from === b.from && a.to === b.to && a.role === b.role && a.color === b.color && a.promotion === b.promotion

const toBoardPiece = (m: RawMove): BoardPiece => ({ square: m.from, role: m.role, color: m.color })

/** A copy of `pos` with `color` to move (en passant cleared when the turn changes). */
function withTurn(pos: Position, color: Color): Position {
  const p = pos.clone()
  if (p.turn !== color) {
    p.turn = color
    p.epSquare = undefined
  }
  return p
}

function isPromotion(role: Role, to: Square): boolean {
  const rank = squareRank(to)
  return role === 'pawn' && (rank === 0 || rank === 7)
}

/** Role captured by `move` on `pos`, including en passant. */
function capturedRole(pos: Position, move: NormalMove): Role | undefined {
  const role = pos.board.getRole(move.to)
  if (role) return role
  if (pos.board.getRole(move.from) === 'pawn' && pos.epSquare === move.to) return 'pawn'
  return undefined
}

/** Plays a raw move if it is legal for the side to move. Returns what it captured, or null if illegal. */
function tryPlay(pos: Position, m: RawMove): { captured: Role | undefined } | null {
  if (pos.turn !== m.color) return null
  const move: NormalMove = {
    from: m.from,
    to: m.to,
    promotion: m.promotion ?? (isPromotion(m.role, m.to) ? 'queen' : undefined),
  }
  if (!pos.isLegal(move)) return null
  const captured = capturedRole(pos, move)
  pos.play(move)
  return { captured }
}

/** Legal captures of `piece` by the other side, plus a king attacker even if the capture is illegal. */
function directAttackingMoves(pos: Position, piece: BoardPiece): RawMove[] {
  const color = opposite(piece.color)
  const board = withTurn(pos, color)
  const ctx = board.ctx()
  const out: RawMove[] = []
  for (const from of board.board[color]) {
    const role = board.board.getRole(from)
    if (!role) continue
    if (!board.dests(from, ctx).has(piece.square)) continue
    out.push({ from, to: piece.square, role, color, promotion: isPromotion(role, piece.square) ? 'queen' : undefined })
  }
  const king = board.board.kingOf(color)
  if (king !== undefined && kingAttacks(king).has(piece.square) && !out.some((m) => m.role === 'king')) {
    out.push({ from: king, to: piece.square, role: 'king', color })
  }
  return out
}

/** Attackers of `piece`; with `transitive`, also pieces lined up behind them (batteries). */
function getAttackingMoves(pos: Position, piece: BoardPiece, transitive = true): RawMove[] {
  const attacking = directAttackingMoves(pos, piece)
  if (!transitive) return attacking

  const frontier = attacking.map((m) => ({ pos, square: m.from, role: m.role }))
  for (let next = frontier.pop(); next; next = frontier.pop()) {
    // A king cannot be at the front of a battery
    if (next.role === 'king') continue
    const old = directAttackingMoves(next.pos, piece).filter((m) => m.from !== next.square)
    const removed = next.pos.clone()
    removed.board.take(next.square)
    const now = directAttackingMoves(removed, piece)
    // revealed attackers: symmetric difference of old (front removed) and new
    const revealed = [
      ...old.filter((a) => !now.some((b) => sameMove(a, b))),
      ...now.filter((a) => !old.some((b) => sameMove(a, b))),
    ]
    attacking.push(...revealed)
    frontier.push(...revealed.map((m) => ({ pos: removed, square: m.from, role: m.role })))
  }
  return attacking
}

/** The smallest set of recapturers over every way of taking `piece`, or its supporters if it is not attacked. */
function getDefendingMoves(pos: Position, piece: BoardPiece, transitive = true): RawMove[] {
  let smallest: RawMove[] | undefined
  for (const attack of getAttackingMoves(pos, piece, false)) {
    const board = withTurn(pos, opposite(piece.color))
    if (!tryPlay(board, attack)) continue
    const recapturers = getAttackingMoves(
      board,
      { role: attack.promotion ?? attack.role, color: attack.color, square: attack.to },
      transitive,
    )
    if (!smallest || recapturers.length < smallest.length) smallest = recapturers
  }
  if (smallest) return smallest

  // Not attacked: flip the piece's colour and count its own side's attackers.
  const flipped: BoardPiece = { ...piece, color: opposite(piece.color) }
  const board = pos.clone()
  board.board.set(piece.square, { role: piece.role, color: flipped.color })
  return getAttackingMoves(board, flipped, transitive)
}

/** `captured`: what the move that reached `pos` captured, if any. */
function isPieceSafe(pos: Position, piece: BoardPiece, captured?: Role): boolean {
  const direct = getAttackingMoves(pos, piece, false).map(toBoardPiece)
  const attackers = getAttackingMoves(pos, piece).map(toBoardPiece)
  const defenders = getDefendingMoves(pos, piece).map(toBoardPiece)

  // Favourable, decimal sacrifices (rook for two minor pieces etc.) are safe
  if (
    captured &&
    piece.role === 'rook' &&
    VALUE[captured] === VALUE.knight &&
    attackers.length === 1 &&
    defenders.length > 0 &&
    VALUE[attackers[0]!.role] === VALUE.knight
  )
    return true

  // A piece with a direct attacker of lower value than itself isn't safe
  if (direct.some((a) => VALUE[a.role] < VALUE[piece.role])) return false

  // A piece that does not have more attackers than defenders is safe
  if (attackers.length <= defenders.length) return true

  let lowest: BoardPiece | undefined
  for (const a of direct) if (!lowest || VALUE[a.role] < VALUE[lowest.role]) lowest = a
  if (!lowest) return true

  // Lower in value than every direct attacker, and defended by something lower still
  if (VALUE[piece.role] < VALUE[lowest.role] && defenders.some((d) => VALUE[d.role] < VALUE[lowest.role]))
    return true

  // Defended by a pawn, at this point, is safe
  return defenders.some((d) => d.role === 'pawn')
}

function getUnsafePieces(pos: Position, color: Color, captured?: Role): BoardPiece[] {
  const capturedValue = captured ? VALUE[captured] : 0
  const out: BoardPiece[] = []
  for (const square of pos.board[color]) {
    const role = pos.board.getRole(square)
    if (!role || role === 'pawn' || role === 'king') continue
    if (VALUE[role] <= capturedValue) continue
    const piece = { square, role, color }
    if (!isPieceSafe(pos, piece, captured)) out.push(piece)
  }
  return out
}

/** Attacks on `color`'s unsafe pieces worth at least the threatened piece (excluding it). */
function relativeUnsafePieceAttacks(pos: Position, threatened: BoardPiece, color: Color, captured?: Role): RawMove[] {
  return getUnsafePieces(pos, color, captured)
    .filter((p) => p.square !== threatened.square && VALUE[p.role] >= VALUE[threatened.role])
    .flatMap((p) => getAttackingMoves(pos, p, false))
}

function hasMateInOne(pos: Position): boolean {
  const ctx = pos.ctx()
  for (const [from, dests] of pos.allDests(ctx)) {
    const role = pos.board.getRole(from)
    for (const to of dests) {
      const promos: (Role | undefined)[] =
        role && isPromotion(role, to) ? ['queen', 'rook', 'bishop', 'knight'] : [undefined]
      for (const promotion of promos) {
        const p = pos.clone()
        p.play({ from, to, promotion })
        if (p.isCheckmate()) return true
      }
    }
  }
  return false
}

const lowValueCheckmatePin = (pos: Position, threatened: BoardPiece) =>
  VALUE[threatened.role] < VALUE.queen && hasMateInOne(pos)

/** Acting on the threat with `acting` creates a counterthreat at least as large as the threatened piece. */
function moveCreatesGreaterThreat(pos: Position, threatened: BoardPiece, acting: RawMove): boolean {
  const board = pos.clone()
  const previous = relativeUnsafePieceAttacks(board, threatened, acting.color)
  const played = tryPlay(board, acting)
  if (!played) return false
  const now = relativeUnsafePieceAttacks(board, threatened, acting.color, played.captured)
  if (now.some((a) => !previous.some((b) => sameMove(a, b)))) return true
  return lowValueCheckmatePin(board, threatened)
}

/** After `acting`, the acting side is left with a counterthreat at least as large as the threatened piece. */
function moveLeavesGreaterThreat(pos: Position, threatened: BoardPiece, acting: RawMove): boolean {
  const board = pos.clone()
  if (!tryPlay(board, acting)) return false
  if (relativeUnsafePieceAttacks(board, threatened, acting.color).length > 0) return true
  return lowValueCheckmatePin(board, threatened)
}

/** Every way of taking the piece leaves the taker facing an equal or larger threat. */
function hasDangerLevels(pos: Position, threatened: BoardPiece, acting: RawMove[]): boolean {
  return acting.every((m) => moveLeavesGreaterThreat(pos, threatened, m))
}

/** Unsafe where it stands and on every square it can move to (or moving it concedes a bigger threat). */
function isPieceTrapped(pos: Position, piece: BoardPiece): boolean {
  const board = withTurn(pos, piece.color)
  if (isPieceSafe(board, piece)) return false
  const ctx = board.ctx()
  for (const to of board.dests(piece.square, ctx)) {
    if (board.board.getRole(to) === 'king') return false
    const move: RawMove = { from: piece.square, to, role: piece.role, color: piece.color }
    if (moveCreatesGreaterThreat(board, piece, move)) continue
    const escape = board.clone()
    const captured = capturedRole(escape, move)
    escape.play({ from: move.from, to: move.to })
    if (isPieceSafe(escape, { ...piece, square: to }, captured)) return false
  }
  return true
}

/** Material from `color`'s point of view (kings excluded). */
function material(pos: Position, color: Color): number {
  let sum = 0
  for (const square of pos.board.occupied) {
    const role = pos.board.getRole(square)
    if (!role || role === 'king') continue
    sum += pos.board.getColor(square) === color ? VALUE[role] : -VALUE[role]
  }
  return sum
}

/**
 * The PV's first reply takes material and the mover recaptures on the same
 * square, ending level or better: that is a trade, not a sacrifice. A capture
 * punished elsewhere (13.Rxd7 Nxd7? 14.Bxe7) is not a recapture and stays a sacrifice.
 */
function tradedAtOnce(after: Position, mover: Color, base: number, pvAfter: string[]): boolean {
  const [reply, recapture] = pvAfter.map(parseUci)
  if (!reply || !recapture || !('from' in reply) || !('from' in recapture)) return false
  if (recapture.to !== reply.to) return false
  const pos = after.clone()
  const taken = material(pos, mover)
  for (const move of [reply, recapture]) {
    const m = normalizeMove(pos, move)
    if (!pos.isLegal(m)) return false
    pos.play(m)
    if (move === reply && material(pos, mover) >= taken) return false // the reply took nothing
  }
  return material(pos, mover) >= base
}

/**
 * Whether `uci`, played in `fenBefore`, leaves material en prise that the
 * opponent can take without facing an equal or larger counterthreat.
 * `pvAfter` is the engine's line from the position after the move.
 */
export function isSacrifice(fenBefore: string, uci: string, pvAfter: string[]): boolean {
  const before = positionFromFen(fenBefore)
  const parsed = parseUci(uci)
  if (!before || !parsed || !('from' in parsed)) return false
  const move = normalizeMove(before, parsed)
  if (!('from' in move) || !before.isLegal(move)) return false
  // Promotions cannot be brilliant; nor can moves forced to escape check
  if (move.promotion || before.isCheck()) return false

  const mover = before.turn
  const captured = capturedRole(before, move)
  const after = before.clone()
  after.play(move)

  const previousUnsafe = getUnsafePieces(before, mover)
  const unsafe = getUnsafePieces(after, mover, captured)

  // Moving a piece to safety is not a sacrifice
  if (!after.isCheck() && unsafe.length < previousUnsafe.length) return false

  // Taking any unsafe piece concedes an equal or greater counterthreat
  if (unsafe.every((p) => hasDangerLevels(after, p, getAttackingMoves(after, p, false)))) return false

  const previousTrapped = previousUnsafe.filter((p) => isPieceTrapped(before, p))
  const trapped = unsafe.filter((p) => isPieceTrapped(after, p))
  const movedPieceTrapped = previousTrapped.some((p) => p.square === move.from)
  if (trapped.length === unsafe.length || movedPieceTrapped || trapped.length < previousTrapped.length) return false

  if (unsafe.length === 0) return false
  return !tradedAtOnce(after, mover, material(before, mover), pvAfter)
}
