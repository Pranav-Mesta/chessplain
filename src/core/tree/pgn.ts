import type { Position } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import {
  ChildNode,
  Node,
  emptyHeaders,
  makeComment,
  makePgn,
  parseComment,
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

const CONTENT = /[a-h][1-8]|[O0]-[O0]|--|1-0|0-1|1\/2-1\/2/

/**
 * Number of games in `text` (parsePgn reads only the first), counted the way the chessops
 * parser splits them (a blank line after movetext ends a game; games with neither headers nor
 * moves don't count) but without parsing: the load field runs it on every keystroke.
 */
export function pgnGameCount(text: string): number {
  let games = 0
  let state: 'pre' | 'headers' | 'moves' | 'comment' = 'pre'
  let content = false
  const end = () => {
    if (content) games++
    content = false
    state = 'pre'
  }
  /** Movetext: comments skipped, a ';' ends the line. Returns the state the line leaves. */
  const moves = (rest: string): 'moves' | 'comment' => {
    for (;;) {
      const at = rest.search(/[{;]/)
      if (CONTENT.test(at < 0 ? rest : rest.slice(0, at))) content = true
      if (at < 0 || rest[at] === ';') return 'moves'
      const close = rest.indexOf('}', at)
      if (close < 0) return 'comment'
      rest = rest.slice(close + 1)
    }
  }
  for (const line of text.split(/\r?\n/)) {
    if (state === 'comment') {
      const close = line.indexOf('}')
      if (close < 0) continue
      state = moves(line.slice(close + 1))
      continue
    }
    const blank = line.trim() === ''
    if (line.startsWith('%')) continue
    if (state === 'pre') {
      if (blank) continue
      state = 'headers'
    }
    if (state === 'headers') {
      const bare = line.replace(/^(\s*\[[A-Za-z0-9][^\]]*\])+/, '')
      if (bare !== line) content = true
      if (bare.trim() === '') continue
      state = moves(bare)
      continue
    }
    if (blank) end()
    else state = moves(line)
  }
  if (state !== 'pre') end()
  return games
}

/** The [%clk] in a move's comments, in seconds. */
function clockOf(comments: string[] | undefined): number | undefined {
  for (const c of comments ?? []) {
    const clock = parseComment(c).clock
    if (clock !== undefined) return clock
  }
  return undefined
}

/** Parses the first game in `text` into a tree (see pgnGameCount). Clocks ([%clk]) are kept; other comments and annotations are dropped. */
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
      const clock = clockOf(child.data.comments)
      if (clock !== undefined) nodes[id]!.clock = clock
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

/** Serialises the tree (user-added lines included, as variations, and clocks) to PGN. */
export function toPgn(tree: GameTree): string {
  const build = (id: NodeId): ChildNode<PgnNodeData>[] =>
    getNode(tree, id).children.map((c) => {
      const n = getNode(tree, c)
      const node = new ChildNode<PgnNodeData>(
        n.clock === undefined ? { san: n.san } : { san: n.san, comments: [makeComment({ clock: n.clock })] },
      )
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
