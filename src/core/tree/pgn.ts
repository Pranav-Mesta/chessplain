import type { Position } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import {
  ChildNode,
  Node,
  emptyHeaders,
  makePgn,
  parsePgn as parseChessopsPgn,
  startingPosition,
  type Game,
  type PgnNodeData,
} from 'chessops/pgn'
import { parseSan } from 'chessops/san'
import { ROOT, childId, getNode, playMove, rootNode, type GameTree, type MoveNode, type NodeId } from './tree'

export class PgnError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PgnError'
  }
}

/** Number of games in `text` (parsePgn reads only the first). */
export function pgnGameCount(text: string): number {
  return parseChessopsPgn(text, emptyHeaders).filter((g) => g.headers.size > 0 || g.moves.children.length > 0).length
}

/** Parses the first game in `text` into a tree (see pgnGameCount). Comments and annotations are dropped. */
export function parsePgn(text: string): GameTree {
  if (text.trim() === '') throw new PgnError('Empty PGN')
  const game = parseChessopsPgn(text, emptyHeaders)[0]
  if (!game) throw new PgnError('No game found')

  const hasMoves = game.moves.children.length > 0
  if (!hasMoves && game.headers.size === 0 && !/^\s*(1-0|0-1|1\/2-1\/2|\*)\s*$/.test(text)) {
    throw new PgnError('Not a PGN: no headers or moves found')
  }

  const start = startingPosition(game.headers)
  if (start.isErr) throw new PgnError(`Invalid starting position: ${start.error.message}`)
  const rootFen = makeFen(start.value.toSetup())

  const nodes: Record<NodeId, MoveNode> = { [ROOT]: rootNode(rootFen) }

  const get = (id: NodeId): MoveNode => {
    const n = nodes[id]
    if (!n) throw new PgnError(`internal: unknown node ${id}`)
    return n
  }

  // Adds `child` under `parentId`; merges into an existing node when the same move repeats.
  const attach = (parentId: NodeId, pos: Position, child: ChildNode<PgnNodeData>, main: boolean) => {
    const p = pos.clone()
    const move = parseSan(p, child.data.san)
    if (!move) {
      throw new PgnError(`Illegal move "${child.data.san}" after ply ${get(parentId).ply}`)
    }
    const played = playMove(p, move)
    const id = childId(parentId, played.uci)
    if (!nodes[id]) {
      nodes[id] = {
        id,
        parent: parentId,
        children: [],
        ply: get(parentId).ply + 1,
        san: played.san,
        uci: played.uci,
        fen: played.fen,
        mainline: main,
        userAdded: false,
      }
      const parent = get(parentId)
      nodes[parentId] = { ...parent, children: [...parent.children, id] }
    }
    return { id, pos: p }
  }

  // Walks one line iteratively; recurses only into side lines.
  const walk = (from: Node<PgnNodeData>, fromId: NodeId, fromPos: Position, main: boolean) => {
    let cur = from
    let curId = fromId
    let curPos = fromPos
    while (cur.children.length > 0) {
      const [first, ...variations] = cur.children
      if (!first) break
      const a = attach(curId, curPos, first, main)
      for (const v of variations) {
        const b = attach(curId, curPos, v, false)
        walk(v, b.id, b.pos, false)
      }
      cur = first
      curId = a.id
      curPos = a.pos
    }
  }

  walk(game.moves, ROOT, start.value, true)
  return { nodes, rootFen, headers: Object.fromEntries(game.headers) }
}

/** Serialises the tree (user-added lines included, as variations) to PGN. */
export function toPgn(tree: GameTree): string {
  const build = (id: NodeId): ChildNode<PgnNodeData>[] =>
    getNode(tree, id).children.map((c) => {
      const node = new ChildNode<PgnNodeData>({ san: getNode(tree, c).san })
      node.children = build(c)
      return node
    })
  const game: Game<PgnNodeData> = {
    headers: new Map(Object.entries(tree.headers)),
    moves: new Node<PgnNodeData>(),
  }
  game.moves.children = build(ROOT)
  return makePgn(game)
}
