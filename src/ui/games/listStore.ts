import { create } from 'zustand'
import * as chesscom from '../../core/data/chesscom'
import * as lichess from '../../core/data/lichess'
import { DataError, type GameSummary } from '../../core/data/types'
import { addRecent } from '../load/recent'
import type { Site } from './model'

/**
 * Loaded game lists per site/username, kept for the whole visit so Back from a
 * review shows the list instantly (no refetch) at the same length and scroll.
 */
export interface ListEntry {
  games: GameSummary[]
  /** next-page cursor: archive URL (Chess.com) or ms timestamp (Lichess) */
  cursor: string | number | undefined
  /** at least one page has loaded */
  started: boolean
  done: boolean
  loading: boolean
  error: DataError | null
  /** ms timestamp when a rate-limited request may be retried */
  retryAt: number | null
}

export const EMPTY_ENTRY: ListEntry = {
  games: [],
  cursor: undefined,
  started: false,
  done: false,
  loading: false,
  error: null,
  retryAt: null,
}

export const listKey = (site: Site, username: string) => `${site}/${username.toLowerCase()}`

interface ListStore {
  lists: Record<string, ListEntry>
  /** Fetches the next page; no-op while loading or when done. Resolves with the updated entry. */
  loadMore(site: Site, username: string): Promise<ListEntry>
  /** Forgets a loaded list so the next load starts again from the newest games; no-op while it loads. */
  reset(site: Site, username: string): void
}

const inflight = new Map<string, Promise<ListEntry>>()

async function fetchPage(site: Site, username: string, cursor: ListEntry['cursor']) {
  if (site === 'chesscom') return chesscom.listGames(username, typeof cursor === 'string' ? cursor : undefined)
  return lichess.listGames(username, typeof cursor === 'number' ? cursor : undefined)
}

export const useListStore = create<ListStore>((set, get) => {
  const patch = (key: string, p: Partial<ListEntry>) =>
    set((s) => ({ lists: { ...s.lists, [key]: { ...(s.lists[key] ?? EMPTY_ENTRY), ...p } } }))

  return {
    lists: {},
    reset(site, username) {
      const key = listKey(site, username)
      if (inflight.has(key) || !get().lists[key]) return
      set((s) => {
        const { [key]: _gone, ...lists } = s.lists
        return { lists }
      })
    },
    loadMore(site, username) {
      const key = listKey(site, username)
      const running = inflight.get(key)
      if (running) return running
      const cur = get().lists[key] ?? EMPTY_ENTRY
      if (cur.done) return Promise.resolve(cur)
      patch(key, { loading: true, error: null, retryAt: null })
      const run = (async () => {
        try {
          const page = await fetchPage(site, username, cur.cursor)
          const seen = new Set(cur.games.map((g) => g.id))
          const fresh = page.games.filter((g) => !seen.has(g.id))
          if (!cur.started) addRecent({ site, name: username })
          patch(key, {
            games: [...cur.games, ...fresh],
            cursor: page.next,
            started: true,
            done: page.next === undefined,
            loading: false,
          })
        } catch (e) {
          const err = e instanceof DataError ? e : new DataError('network')
          patch(key, {
            loading: false,
            error: err,
            retryAt: err.code === 'rate_limited' ? Date.now() + (err.retryAfter ?? 60) * 1000 : null,
          })
        } finally {
          inflight.delete(key)
        }
        return get().lists[key]!
      })()
      inflight.set(key, run)
      return run
    },
  }
})
