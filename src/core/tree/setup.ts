import { Chess } from 'chessops/chess'
import { INITIAL_FEN, makeFen, parseBoardFen, parseFen } from 'chessops/fen'
import { parseSquare } from 'chessops/util'

/** Castling rights in FEN letters. */
export type Castle = 'K' | 'Q' | 'k' | 'q'
export const CASTLES: readonly Castle[] = ['K', 'Q', 'k', 'q']

/** What the board editor edits: piece placement, side to move and castling rights. */
export interface EditorState {
  /** FEN piece placement, e.g. 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR' */
  placement: string
  turn: 'white' | 'black'
  castling: Castle[]
}

export const EMPTY_PLACEMENT = '8/8/8/8/8/8/8/8'

/** Editor state for a full FEN; the starting position when the FEN does not parse. */
export function editorFromFen(fen: string): EditorState {
  const parts = fen.trim().split(/\s+/)
  if (parseFen(fen).isErr) return editorFromFen(INITIAL_FEN)
  const castling = CASTLES.filter((c) => (parts[2] ?? '').includes(c))
  return { placement: parts[0]!, turn: parts[1] === 'b' ? 'black' : 'white', castling }
}

const HOME: Record<Castle, { king: string; rook: string; k: string; r: string }> = {
  K: { king: 'e1', rook: 'h1', k: 'K', r: 'R' },
  Q: { king: 'e1', rook: 'a1', k: 'K', r: 'R' },
  k: { king: 'e8', rook: 'h8', k: 'k', r: 'r' },
  q: { king: 'e8', rook: 'a8', k: 'k', r: 'r' },
}

const letterAt = (placement: string, sq: string): string | undefined => {
  const board = parseBoardFen(placement)
  if (board.isErr) return undefined
  const p = board.value.get(parseSquare(sq)!)
  if (!p) return undefined
  const l = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }[p.role]
  return p.color === 'white' ? l.toUpperCase() : l
}

/** Castling rights the placement allows: king and rook still on their home squares. */
export function castlingAvailable(placement: string): Set<Castle> {
  return new Set(
    CASTLES.filter((c) => letterAt(placement, HOME[c].king) === HOME[c].k && letterAt(placement, HOME[c].rook) === HOME[c].r),
  )
}

/** Full FEN for the editor state; castling rights the placement no longer allows are dropped. */
export function editorFen(s: EditorState): string {
  const ok = castlingAvailable(s.placement)
  const castling = CASTLES.filter((c) => s.castling.includes(c) && ok.has(c)).join('') || '-'
  return `${s.placement} ${s.turn === 'white' ? 'w' : 'b'} ${castling} - 0 1`
}

/** Why the position can't be analysed, or null when it can. */
export function setupProblem(fen: string): string | null {
  const setup = parseFen(fen)
  if (setup.isErr) return 'This isn’t a valid FEN.'
  const pos = Chess.fromSetup(setup.value)
  if (pos.isOk) return null
  switch (pos.error.message) {
    case 'ERR_EMPTY':
    case 'ERR_KINGS':
      return 'Each side needs one king.'
    case 'ERR_OPPOSITE_CHECK':
      return 'The side not to move is in check.'
    case 'ERR_PAWNS_ON_BACKRANK':
      return 'Pawns can’t stand on the first or last rank.'
    default:
      return 'This position isn’t legal.'
  }
}

/** The FEN in canonical form when the position can be analysed, else null. */
export function playableFen(fen: string): string | null {
  const setup = parseFen(fen.trim())
  if (setup.isErr || setupProblem(fen.trim()) !== null) return null
  return makeFen(setup.value)
}
