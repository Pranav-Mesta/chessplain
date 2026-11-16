import { compressToEncodedURIComponent } from 'lz-string'
import { toPgn } from '../core/tree/pgn'
import { ROOT, pathFromUcis, ucisTo, type GameTree, type NodeId } from '../core/tree/tree'
import type { ReviewState, ReviewStore } from './review'

/** Source key for a chess.com game: '<username lowercased>/<gameId>'. */
export const chesscomKey = (username: string, gameId: string): string =>
  `${username.toLowerCase()}/${gameId}`

export function parseChesscomKey(key: string): { username: string; gameId: string } | null {
  const i = key.indexOf('/')
  if (i <= 0 || i === key.length - 1) return null
  return { username: key.slice(0, i), gameId: key.slice(i + 1) }
}

/** '' for the root, else '?line=uci,uci'. */
export function cursorToSearch(tree: GameTree, id: NodeId): string {
  const ucis = ucisTo(tree, id)
  return ucis.length === 0 ? '' : `?line=${ucis.join(',')}`
}

/** Node named by ?line=..., or ROOT if absent, malformed or not in the tree. */
export function cursorFromUrl(tree: GameTree, search: string): NodeId {
  const line = new URLSearchParams(search).get('line')
  if (!line) return ROOT
  return pathFromUcis(tree, line.split(',')) ?? ROOT
}

/**
 * Shareable link to the cursor. Lichess and chess.com games link to their
 * routes; a pgn game carries the whole tree (side lines included) as lz-string
 * data in the hash, so the link works with no server.
 */
export function shareUrl(
  state: Pick<ReviewState, 'source' | 'tree' | 'cursor'>,
  origin: string,
): string {
  const { source, tree, cursor } = state
  if (!source || !tree) return origin + '/'
  const search = cursorToSearch(tree, cursor)
  if (source.kind === 'pgn') {
    return `${origin}/review/pgn${search}#${compressToEncodedURIComponent(toPgn(tree))}`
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
  getState(): Pick<ReviewStore, 'tree' | 'cursor'>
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
    const search = s.tree ? cursorToSearch(s.tree, s.cursor) : ''
    history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`)
  })
}
