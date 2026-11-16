import { describe, expect, it, vi } from 'vitest'
import { decompressFromEncodedURIComponent } from 'lz-string'
import { parsePgn } from '../core/tree/pgn'
import { ROOT, addMove, pathFromUcis } from '../core/tree/tree'
import { createReviewStore } from './review'
import { chesscomKey, cursorFromUrl, cursorToSearch, parseChesscomKey, shareUrl, syncUrl } from './url'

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

describe('shareUrl', () => {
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
