export interface RecentReview {
  /** Route of the review, including the hash for a PGN game. */
  path: string
  white: string
  black: string
  /** As shown: '1–0', '½–½', or '' when unfinished. */
  result: string
  /** ms timestamp of the last open. */
  openedAt: number
}

export const REVIEWS_KEY = 'chessplain:reviews'
export const REVIEWS_MAX = 20

type Store = Pick<Storage, 'getItem' | 'setItem'>

function storage(): Store | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Recently opened reviews, newest first. Bad or missing data reads as empty. */
export function readReviews(s: Store | null = storage()): RecentReview[] {
  if (!s) return []
  try {
    const raw = JSON.parse(s.getItem(REVIEWS_KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    const out: RecentReview[] = []
    for (const r of raw) {
      if (
        r &&
        typeof r.path === 'string' &&
        r.path.startsWith('/review/') &&
        typeof r.white === 'string' &&
        typeof r.black === 'string' &&
        typeof r.result === 'string' &&
        typeof r.openedAt === 'number' &&
        Number.isFinite(r.openedAt)
      ) {
        out.push({ path: r.path, white: r.white, black: r.black, result: r.result, openedAt: r.openedAt })
      }
    }
    return out.slice(0, REVIEWS_MAX)
  } catch {
    return []
  }
}

/** Puts the review first (deduped by route), keeps at most 20; returns the new list. */
export function addReview(r: RecentReview, s: Store | null = storage()): RecentReview[] {
  const next = [r, ...readReviews(s).filter((x) => x.path !== r.path)].slice(0, REVIEWS_MAX)
  try {
    s?.setItem(REVIEWS_KEY, JSON.stringify(next))
  } catch {
    // storage full or blocked: the list is a convenience
  }
  return next
}

/** 'Chess.com', 'Lichess' or 'PGN', from the review route. */
export function reviewSource(path: string): string {
  if (path.startsWith('/review/lichess/')) return 'Lichess'
  if (path.startsWith('/review/chesscom/')) return 'Chess.com'
  return 'PGN'
}

/** 'today' for the same local day, else 'Nov 14'. */
export function openedLabel(openedAt: number, now = Date.now()): string {
  const a = new Date(openedAt)
  const b = new Date(now)
  if (a.toDateString() === b.toDateString()) return 'today'
  return a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
