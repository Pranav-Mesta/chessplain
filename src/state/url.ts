import { compressToEncodedURIComponent } from 'lz-string'
import { INITIAL_FEN } from 'chessops/fen'
import { toPgn } from '../core/tree/pgn'
import { ROOT, childId, mainline, pathFromUcis, ucisTo, type GameTree, type MoveNode, type NodeId } from '../core/tree/tree'
import type { ReviewState, ReviewStore } from './review'

/** Source key for a chess.com game: '<username lowercased>/<gameId>'. */
export const chesscomKey = (username: string, gameId: string): string =>
  `${username.toLowerCase()}/${gameId}`

export function parseChesscomKey(key: string): { username: string; gameId: string } | null {
  const i = key.indexOf('/')
  if (i <= 0 || i === key.length - 1) return null
  return { username: key.slice(0, i), gameId: key.slice(i + 1) }
}

/**
 * '' for the root, else '?line=uci,uci'. With `withFen`, a tree that starts from another
 * position also carries it, first: '?fen=<fen, spaces as _>&line=...'.
 */
export function cursorToSearch(tree: GameTree, id: NodeId, withFen = false): string {
  const parts: string[] = []
  if (withFen && tree.rootFen !== INITIAL_FEN) parts.push(`fen=${tree.rootFen.trim().replace(/\s+/g, '_')}`)
  const ucis = ucisTo(tree, id)
  if (ucis.length > 0) parts.push(`line=${ucis.join(',')}`)
  return parts.length === 0 ? '' : `?${parts.join('&')}`
}

/** The FEN named by ?fen= (spaces written as _), or null when absent. */
export function fenFromSearch(search: string): string | null {
  const fen = new URLSearchParams(search).get('fen')
  return fen ? fen.replace(/_/g, ' ').trim() : null
}

/** Ucis named by ?line=..., or [] when absent. */
export function lineFromSearch(search: string): string[] {
  const line = new URLSearchParams(search).get('line')
  return line ? line.split(',') : []
}

/** Node named by ?line=..., or ROOT if absent, malformed or not in the tree. */
export function cursorFromUrl(tree: GameTree, search: string): NodeId {
  const ucis = lineFromSearch(search)
  if (ucis.length === 0) return ROOT
  return pathFromUcis(tree, ucis) ?? ROOT
}

interface LineTarget {
  getState(): Pick<ReviewStore, 'tree' | 'cursor' | 'go' | 'play'>
}

/**
 * Puts the cursor at the end of `ucis`: follows the tree as far as it goes, then plays the
 * rest as a side line, stopping before the first illegal move (so a broken link still lands on
 * its deepest valid position). Returns the number of moves followed.
 */
export function goToLine(store: LineTarget, ucis: string[]): number {
  const s = store.getState()
  if (!s.tree) return 0
  let id = ROOT
  let n = 0
  for (const u of ucis) {
    const next = childId(id, u)
    if (!s.tree.nodes[next]) break
    id = next
    n++
  }
  s.go(id)
  for (const u of ucis.slice(n)) {
    const before = store.getState().cursor
    store.getState().play(u)
    if (store.getState().cursor === before) break
    n++
  }
  return n
}

/** The game alone: headers and mainline, none of the side lines. */
export function mainlineOnly(tree: GameTree): GameTree {
  const line = mainline(tree)
  const nodes: Record<NodeId, MoveNode> = {}
  let parent = tree.nodes[ROOT]!
  for (const m of line) {
    nodes[parent.id] = { ...parent, children: [m.id] }
    parent = m
  }
  nodes[parent.id] = { ...parent, children: [] }
  return { ...tree, nodes }
}

/**
 * Shareable link to the cursor. Lichess and chess.com games link to their
 * routes; a pgn game carries the game (mainline only) as lz-string data in the
 * hash, so the link works with no server. ?line= alone leads to the position:
 * the recipient's page replays any part of it off the mainline.
 */
export function shareUrl(
  state: Pick<ReviewState, 'source' | 'tree' | 'cursor'>,
  origin: string,
): string {
  const { source, tree, cursor } = state
  if (!source || !tree) return origin + '/'
  const search = cursorToSearch(tree, cursor, source.kind === 'analysis')
  if (source.kind === 'analysis') return `${origin}/${search}`
  if (source.kind === 'pgn') {
    return `${origin}/review/pgn${search}#${compressToEncodedURIComponent(toPgn(mainlineOnly(tree)))}`
  }
  if (source.kind === 'chesscom') {
    const k = parseChesscomKey(source.key)
    const path = k
      ? `${encodeURIComponent(k.username)}/${encodeURIComponent(k.gameId)}`
      : encodeURIComponent(source.key)
    return `${origin}/review/chesscom/${path}${search}`
  }
  return `${origin}/review/lichess/${encodeURIComponent(source.key)}${search}`
}

interface Subscribable {
  getState(): Pick<ReviewStore, 'tree' | 'cursor' | 'source'>
  subscribe(listener: (s: ReviewStore, prev: ReviewStore) => void): () => void
}

/**
 * Mirrors the cursor into ?line= with replaceState on every cursor change.
 * Never pushes: back/forward in the browser leave the review page, they do not
 * step through moves. Path and hash are preserved (a pgn share lives in the hash).
 */
export function syncUrl(
  store: Subscribable,
  history: Pick<History, 'replaceState' | 'state'>,
  location: Pick<Location, 'pathname' | 'hash'> = globalThis.location ?? { pathname: '', hash: '' },
): () => void {
  return store.subscribe((s, prev) => {
    if (s.cursor === prev.cursor) return
    writeCursor(s, history, location)
  })
}

/** Replaces ?line= with the cursor's line (dropping it at the root); path and hash kept. */
export function writeCursor(
  s: Pick<ReviewStore, 'tree' | 'cursor'> & Partial<Pick<ReviewStore, 'source'>>,
  history: Pick<History, 'replaceState' | 'state'>,
  location: Pick<Location, 'pathname' | 'hash'> = globalThis.location ?? { pathname: '', hash: '' },
): void {
  // The free board's position lives in the URL; a review's comes from the game itself.
  const search = s.tree ? cursorToSearch(s.tree, s.cursor, s.source?.kind === 'analysis') : ''
  history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`)
}
