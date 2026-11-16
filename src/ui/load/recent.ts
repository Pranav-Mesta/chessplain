import type { Site } from '../games/model'

export interface RecentPlayer {
  site: Site
  name: string
}

export const RECENT_KEY = 'chessplain:recent'
export const RECENT_MAX = 8

type Store = Pick<Storage, 'getItem' | 'setItem'>

function storage(): Store | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Saved players, most recent first. Bad or missing data reads as empty. */
export function readRecent(s: Store | null = storage()): RecentPlayer[] {
  if (!s) return []
  try {
    const raw = JSON.parse(s.getItem(RECENT_KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    const out: RecentPlayer[] = []
    for (const r of raw) {
      if (r && (r.site === 'chesscom' || r.site === 'lichess') && typeof r.name === 'string' && r.name) {
        out.push({ site: r.site, name: r.name })
      }
    }
    return out.slice(0, RECENT_MAX)
  } catch {
    return []
  }
}

/** Puts the player first (deduped by site + name), keeps at most 8; returns the new list. */
export function addRecent(p: RecentPlayer, s: Store | null = storage()): RecentPlayer[] {
  const name = p.name.toLowerCase()
  const next = [{ site: p.site, name }, ...readRecent(s).filter((r) => !(r.site === p.site && r.name === name))].slice(
    0,
    RECENT_MAX,
  )
  try {
    s?.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // storage full or blocked: recents are a convenience
  }
  return next
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]!
}

/** The recent player whose name is nearest to `name` (edit distance ≤ 2, not equal), if any. */
export function closestRecent(name: string, recent: readonly RecentPlayer[]): RecentPlayer | null {
  const n = name.toLowerCase()
  let best: RecentPlayer | null = null
  let bestD = 3
  for (const r of recent) {
    if (r.name === n) continue
    const d = distance(n, r.name)
    if (d < bestD) {
      best = r
      bestD = d
    }
  }
  return best
}
