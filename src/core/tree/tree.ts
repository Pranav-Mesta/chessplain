import { Chess, castlingSide, normalizeMove } from 'chessops/chess'
import type { Position } from 'chessops/chess'
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen'
import { makeSanAndPlay } from 'chessops/san'
import type { Move } from 'chessops/types'
import { kingCastlesTo, makeSquare, makeUci, parseUci } from 'chessops/util'
import type { Color } from '../math/winchance'

/** The side to move in `fen`. */
export const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/**
 * Node ids are deterministic: parent id + '/' + uci. The root id is '' so its
 * children are '/e2e4', '/d2d4', ... Same line, same id (stable for URLs/IDB).
 */
export type NodeId = string

export interface MoveNode {
  id: NodeId
  parent: NodeId | null
  children: NodeId[]
  ply: number
  san: string
  uci: string
  fen: string
  mainline: boolean
  userAdded: boolean
  /** The mover's clock after this move, in seconds, when the game recorded it ([%clk]). */
  clock?: number
}

export interface GameTree {
  nodes: Record<NodeId, MoveNode>
  rootFen: string
  headers: Record<string, string>
}

export type Path = NodeId[]

export const ROOT: NodeId = ''

/** Node by id; throws if absent. */
export function getNode(tree: GameTree, id: NodeId): MoveNode {
  const n = tree.nodes[id]
  if (!n) throw new Error(`unknown node: ${id}`)
  return n
}

/** Position for a FEN, or undefined if the FEN is invalid. */
export function positionFromFen(fen: string): Position | undefined {
  const setup = parseFen(fen)
  if (setup.isErr) return undefined
  const pos = Chess.fromSetup(setup.value)
  return pos.isErr ? undefined : pos.value
}

/** Uci in engine notation: standard castling is king-two-squares (e1g1). */
function engineUci(pos: Position, move: Move): string {
  const side = castlingSide(pos, move)
  if ('from' in move && side) {
    return makeSquare(move.from) + makeSquare(kingCastlesTo(pos.turn, side))
  }
  return makeUci(move)
}

export interface Played {
  san: string
  uci: string
  fen: string
}

/** Plays a move (castling may be king-to-rook or king-two-squares) on `pos`, mutating `pos`. Throws if illegal. */
export function playMove(pos: Position, move: Move): Played {
  const m = normalizeMove(pos, move)
  if (!pos.isLegal(m)) throw new Error('illegal move')
  const uci = engineUci(pos, m)
  const san = makeSanAndPlay(pos, m)
  return { san, uci, fen: makeFen(pos.toSetup()) }
}

export function playUci(fen: string, uci: string): Played {
  const pos = positionFromFen(fen)
  if (!pos) throw new Error(`invalid fen: ${fen}`)
  const move = parseUci(uci)
  if (!move) throw new Error(`illegal uci: ${uci}`)
  try {
    return playMove(pos, move)
  } catch {
    throw new Error(`illegal move ${uci} in ${fen}`)
  }
}

export function childId(parent: NodeId, uci: string): NodeId {
  return parent + '/' + uci
}

/** A game with no moves yet, from the standard starting position. */
/** A tree with no moves, from the starting position or any other FEN. */
export function emptyTree(fen: string = INITIAL_FEN): GameTree {
  return { nodes: { [ROOT]: rootNode(fen) }, rootFen: fen, headers: fen === INITIAL_FEN ? {} : { FEN: fen, SetUp: '1' } }
}

export function rootNode(fen: string): MoveNode {
  return {
    id: ROOT,
    parent: null,
    children: [],
    ply: 0,
    san: '',
    uci: '',
    fen,
    mainline: true,
    userAdded: false,
  }
}

/** Move nodes along the main line, excluding the root. */
export function mainline(tree: GameTree): MoveNode[] {
  const out: MoveNode[] = []
  let n = getNode(tree, ROOT)
  for (;;) {
    const first = n.children[0]
    if (first === undefined) break
    const next = getNode(tree, first)
    if (!next.mainline) break
    out.push(next)
    n = next
  }
  return out
}

/**
 * Adds a move after `at`, or returns the existing child with the same uci. Throws on illegal moves.
 * With `extendMainline` (the analysis board), the first move played after the end of the main
 * line continues it; any other move is a side line.
 */
export function addMove(
  tree: GameTree,
  at: NodeId,
  uci: string,
  opts: { extendMainline?: boolean } = {},
): { tree: GameTree; id: NodeId } {
  const parent = tree.nodes[at]
  if (!parent) throw new Error(`unknown node: ${at}`)
  // Normalise first so king-to-rook castling (e1h1) maps to the same node as e1g1.
  const played = playUci(parent.fen, uci)
  const id = childId(at, played.uci)
  if (tree.nodes[id]) return { tree, id }
  const node: MoveNode = {
    id,
    parent: at,
    children: [],
    ply: parent.ply + 1,
    san: played.san,
    uci: played.uci,
    fen: played.fen,
    mainline:
      opts.extendMainline === true && parent.mainline && !parent.children.some((c) => tree.nodes[c]?.mainline),
    userAdded: true,
  }
  return {
    tree: {
      ...tree,
      nodes: {
        ...tree.nodes,
        [at]: { ...parent, children: [...parent.children, id] },
        [id]: node,
      },
    },
    id,
  }
}

/**
 * `base` plus the user-added lines of `saved` (same game, by node id), each after its parent's
 * own children. `base`'s own variations stay; returns `base` itself when there is nothing to add.
 */
export function mergeUserLines(base: GameTree, saved: GameTree): GameTree {
  let nodes: Record<NodeId, MoveNode> | null = null
  const queue: NodeId[] = [ROOT]
  while (queue.length > 0) {
    const id = queue.shift()!
    for (const c of saved.nodes[id]?.children ?? []) {
      const node = saved.nodes[c]
      if (!node) continue
      queue.push(c)
      const have = (nodes ?? base.nodes)[c]
      if (have || !node.userAdded) continue
      const parent = (nodes ?? base.nodes)[id]
      if (!parent) continue
      nodes ??= { ...base.nodes }
      nodes[id] = { ...parent, children: [...parent.children, c] }
      nodes[c] = { ...node, children: [] }
    }
  }
  return nodes ? { ...base, nodes } : base
}

/** Removes a user-added node and all descendants. Anything else returns the tree unchanged. */
export function deleteLine(tree: GameTree, id: NodeId): GameTree {
  const node = tree.nodes[id]
  if (!node || !node.userAdded || node.parent === null) return tree
  const nodes: Record<NodeId, MoveNode> = { ...tree.nodes }
  const stack = [id]
  while (stack.length > 0) {
    const cur = stack.pop()!
    for (const c of getNode(tree, cur).children) stack.push(c)
    delete nodes[cur]
  }
  const parent = getNode(tree, node.parent)
  nodes[parent.id] = { ...parent, children: parent.children.filter((c) => c !== id) }
  return { ...tree, nodes }
}

function sibling(tree: GameTree, id: NodeId, step: 1 | -1): NodeId {
  const node = tree.nodes[id]
  if (!node || node.parent === null) return id
  const sibs = getNode(tree, node.parent).children
  if (sibs.length < 2) return id
  const i = sibs.indexOf(id)
  if (i === -1) return id
  return sibs[(i + step + sibs.length) % sibs.length] ?? id
}

export const nav = {
  start: (): NodeId => ROOT,
  back: (tree: GameTree, id: NodeId): NodeId => tree.nodes[id]?.parent ?? id,
  forward: (tree: GameTree, id: NodeId): NodeId => tree.nodes[id]?.children[0] ?? id,
  siblingNext: (tree: GameTree, id: NodeId): NodeId => sibling(tree, id, 1),
  siblingPrev: (tree: GameTree, id: NodeId): NodeId => sibling(tree, id, -1),
  end: (tree: GameTree, id: NodeId): NodeId => {
    let cur = id
    for (;;) {
      const next = tree.nodes[cur]?.children[0]
      if (next === undefined) return cur
      cur = next
    }
  },
}

/** Ucis from the root to `id`. */
export function ucisTo(tree: GameTree, id: NodeId): string[] {
  const out: string[] = []
  let n = tree.nodes[id]
  while (n && n.parent !== null) {
    out.push(n.uci)
    n = tree.nodes[n.parent]
  }
  return out.reverse()
}

/** Node reached by following `ucis` from the root, or null if the line is not in the tree. */
export function pathFromUcis(tree: GameTree, ucis: string[]): NodeId | null {
  let id = ROOT
  for (const u of ucis) {
    id = childId(id, u)
    if (!tree.nodes[id]) return null
  }
  return id
}
