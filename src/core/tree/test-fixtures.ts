import { makeUci } from 'chessops/util'
import { ROOT, addMove, getNode, positionFromFen, rootNode, type GameTree } from './tree'

const raw = import.meta.glob('../../../tests/fixtures/pgn/*.pgn', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** Text of tests/fixtures/pgn/<name>.pgn. */
export function fixture(name: string): string {
  const hit = Object.entries(raw).find(([p]) => p.endsWith(`/${name}.pgn`))
  if (!hit) throw new Error(`missing fixture: ${name}`)
  return hit[1]
}

/** A deterministic mainline of `plies` pseudo-random legal moves that never ends the game early. */
export function longGame(plies: number, seed = 1): GameTree {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  let tree: GameTree = { nodes: { [ROOT]: rootNode(start) }, rootFen: start, headers: {} }
  let at = ROOT
  let s = seed
  const rand = () => (s = (s * 1103515245 + 12345) & 0x7fffffff)
  for (let i = 0; i < plies; i++) {
    const pos = positionFromFen(getNode(tree, at).fen)!
    const ucis: string[] = []
    for (const [from, dests] of pos.allDests()) for (const to of dests) ucis.push(makeUci({ from, to }))
    ucis.sort()
    const first = rand()
    let next: { tree: GameTree; id: string } | undefined
    for (let k = 0; k < ucis.length && !next; k++) {
      try {
        const r = addMove(tree, at, ucis[(first + k) % ucis.length]!)
        if (!positionFromFen(getNode(r.tree, r.id).fen)!.isEnd()) next = r
      } catch {
        // a promotion without a piece: try the next move
      }
    }
    if (!next) throw new Error('longGame: no move')
    tree = next.tree
    tree.nodes[next.id] = { ...getNode(tree, next.id), mainline: true, userAdded: false }
    at = next.id
  }
  return tree
}
