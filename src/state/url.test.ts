import { describe, expect, it, vi } from 'vitest'
import { decompressFromEncodedURIComponent } from 'lz-string'
import { parsePgn } from '../core/tree/pgn'
import { ROOT, addMove, emptyTree, pathFromUcis } from '../core/tree/tree'
import { createReviewStore } from './review'
import { chesscomKey, cursorFromUrl, cursorToSearch, fenFromSearch, goToLine, lineFromSearch, parseChesscomKey, shareUrl, syncUrl, writeCursor } from './url'

const tree = parsePgn('1. e4 e5 2. Nf3 Nc6 *')
const stubEngine = () => ({
  flavor: 'lite' as const,
  defaultDepth: 16 as const,
  analyse: () => Promise.resolve([]),
  stop: () => {},
  dispose: () => {},
})

describe('cursorToSearch / cursorFromUrl', () => {
  it('is empty for the root and ?line= otherwise', () => {
    expect(cursorToSearch(tree, ROOT)).toBe('')
    expect(cursorToSearch(tree, '/e2e4/e7e5')).toBe('?line=e2e4,e7e5')
  })
  it('round-trips, including side lines', () => {
    const { tree: t2, id } = addMove(tree, '/e2e4', 'c7c5')
    expect(cursorFromUrl(t2, cursorToSearch(t2, id))).toBe(id)
    expect(cursorFromUrl(tree, '?line=e2e4,e7e5,g1f3')).toBe('/e2e4/e7e5/g1f3')
  })
  it('falls back to the root for anything invalid', () => {
    expect(cursorFromUrl(tree, '?line=e2e4,zzzz')).toBe(ROOT)
    expect(cursorFromUrl(tree, '?line=e2e5')).toBe(ROOT)
    expect(cursorFromUrl(tree, '?line=')).toBe(ROOT)
    expect(cursorFromUrl(tree, '')).toBe(ROOT)
    expect(cursorFromUrl(tree, '?other=1')).toBe(ROOT)
    expect(pathFromUcis(tree, [])).toBe(ROOT)
  })
})

describe('goToLine', () => {
  const loaded = async () => {
    const store = createReviewStore({ createEngine: stubEngine, storage: null })
    await store.getState().load(tree, { kind: 'pgn', key: 'line' })
    return store
  }
  it('follows the tree, then replays the rest as a side line', async () => {
    const store = await loaded()
    expect(goToLine(store, lineFromSearch('?line=e2e4,e7e5,g1f3,g8f6,f3e5'))).toBe(5)
    const s = store.getState()
    expect(s.cursor).toBe('/e2e4/e7e5/g1f3/g8f6/f3e5')
    expect(s.tree!.nodes['/e2e4/e7e5/g1f3/g8f6']!.userAdded).toBe(true)
    expect(s.tree!.nodes['/e2e4/e7e5/g1f3/b8c6']!.mainline).toBe(true)
  })
  it('stops at the deepest legal prefix', async () => {
    const store = await loaded()
    expect(goToLine(store, ['e2e4', 'c7c5', 'e4e5', 'zzzz', 'g1f3'])).toBe(3)
    expect(store.getState().cursor).toBe('/e2e4/c7c5/e4e5')
    const s2 = await loaded()
    expect(goToLine(s2, ['e2e4', 'e7e5', 'e1e3'])).toBe(2)
    expect(s2.getState().cursor).toBe('/e2e4/e7e5')
  })
  it('resolves nothing for an absent or wholly illegal line', async () => {
    const store = await loaded()
    expect(goToLine(store, [])).toBe(0)
    expect(goToLine(store, ['e2e5'])).toBe(0)
    expect(store.getState().cursor).toBe(ROOT)
  })
})

describe('writeCursor', () => {
  it('clears ?line= at the root and keeps path and hash', () => {
    const history = { state: null, replaceState: vi.fn() }
    writeCursor({ tree, cursor: ROOT }, history, { pathname: '/review/pgn', hash: '#h' })
    expect(history.replaceState).toHaveBeenLastCalledWith(null, '', '/review/pgn#h')
  })
})

describe('shareUrl', () => {
  it('links the analysis board to its line', () => {
    const { tree: t2, id } = addMove(tree, '/e2e4', 'c7c5')
    expect(shareUrl({ source: { kind: 'analysis', key: 'board' }, tree: t2, cursor: id }, 'https://x.y')).toBe(
      'https://x.y/?line=e2e4,c7c5',
    )
  })
  it('carries a set-up position in ?fen=, ahead of the line, on the analysis board only', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const { tree: t, id } = addMove(emptyTree(fen), ROOT, 'e2e4')
    const url = shareUrl({ source: { kind: 'analysis', key: 'board' }, tree: t, cursor: id }, 'https://x.y')
    expect(url).toBe('https://x.y/?fen=4k3/8/8/8/8/8/4P3/4K3_w_-_-_0_1&line=e2e4')
    expect(fenFromSearch(new URL(url).search)).toBe(fen)
    expect(lineFromSearch(new URL(url).search)).toEqual(['e2e4'])
    expect(cursorToSearch(t, ROOT, true)).toBe('?fen=4k3/8/8/8/8/8/4P3/4K3_w_-_-_0_1')
    expect(cursorToSearch(t, ROOT)).toBe('')
    expect(fenFromSearch('?line=e2e4')).toBeNull()
  })
  it('shares a pgn game without side lines; ?line= names the side line', () => {
    const { tree: t2, id } = addMove(tree, '/e2e4', 'c7c5')
    const url = shareUrl({ source: { kind: 'pgn', key: 'k' }, tree: t2, cursor: id }, 'https://x.y')
    expect(url.startsWith('https://x.y/review/pgn?line=e2e4,c7c5#')).toBe(true)
    const shared = parsePgn(decompressFromEncodedURIComponent(url.slice(url.indexOf('#') + 1)))
    expect(shared.nodes).toEqual(tree.nodes)
  })
  it('drops variations the pasted pgn carried too', () => {
    const v = parsePgn('1. e4 (1. d4 d5) 1... e5 *')
    const url = shareUrl({ source: { kind: 'pgn', key: 'k' }, tree: v, cursor: ROOT }, 'https://x.y')
    const shared = parsePgn(decompressFromEncodedURIComponent(url.slice(url.indexOf('#') + 1)))
    expect(Object.keys(shared.nodes).sort()).toEqual(['', '/e2e4', '/e2e4/e7e5'])
  })
  it('puts a pgn source in the hash, lz-compressed', () => {
    const url = shareUrl(
      { source: { kind: 'pgn', key: 'k' }, tree, cursor: '/e2e4' },
      'https://chessplain.test',
    )
    expect(url.startsWith('https://chessplain.test/review/pgn?line=e2e4#')).toBe(true)
    const hash = url.slice(url.indexOf('#') + 1)
    const pgn = decompressFromEncodedURIComponent(hash)
    expect(parsePgn(pgn).nodes).toEqual(tree.nodes)
  })
  it('uses site routes for lichess and chess.com', () => {
    const s = { tree, cursor: '/e2e4/e7e5' }
    expect(shareUrl({ ...s, source: { kind: 'lichess', key: 'abcd1234' } }, 'https://x.y')).toBe(
      'https://x.y/review/lichess/abcd1234?line=e2e4,e7e5',
    )
    expect(shareUrl({ ...s, source: { kind: 'chesscom', key: chesscomKey('SomeUser', '123') } }, 'https://x.y')).toBe(
      'https://x.y/review/chesscom/someuser/123?line=e2e4,e7e5',
    )
  })
})

describe('chesscom key', () => {
  it('pairs with its parser', () => {
    expect(chesscomKey('SomeUser', '9')).toBe('someuser/9')
    expect(parseChesscomKey('someuser/9')).toEqual({ username: 'someuser', gameId: '9' })
    expect(parseChesscomKey('nokey')).toBeNull()
    expect(parseChesscomKey('/9')).toBeNull()
  })
})

describe('syncUrl', () => {
  it('replaceStates on cursor change, keeps path and hash, never pushes', async () => {
    const store = createReviewStore({ createEngine: stubEngine, storage: null })
    await store.getState().load(tree, { kind: 'pgn', key: 'u1' })
    const history = { state: { s: 1 }, replaceState: vi.fn(), pushState: vi.fn() }
    const off = syncUrl(store, history, { pathname: '/review/pgn', hash: '#abc' })
    store.getState().forward()
    expect(history.replaceState).toHaveBeenLastCalledWith({ s: 1 }, '', '/review/pgn?line=e2e4#abc')
    store.getState().forward()
    expect(history.replaceState).toHaveBeenLastCalledWith({ s: 1 }, '', '/review/pgn?line=e2e4,e7e5#abc')
    store.getState().start()
    expect(history.replaceState).toHaveBeenLastCalledWith({ s: 1 }, '', '/review/pgn#abc')
    const n = history.replaceState.mock.calls.length
    store.getState().flip() // not a cursor change
    expect(history.replaceState.mock.calls.length).toBe(n)
    off()
    store.getState().forward()
    expect(history.replaceState.mock.calls.length).toBe(n)
    expect(history.pushState).not.toHaveBeenCalled()
  })
})
