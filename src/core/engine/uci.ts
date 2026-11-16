import type { Score } from '../math/winchance'

export interface EngineLine {
  multipv: number
  depth: number
  score: Score
  /** UCI moves */
  pv: string[]
}

/** Parse a UCI `info` line into an EngineLine, or null if it carries no usable result. */
export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ')) return null
  const t = line.trim().split(/\s+/)
  if (t[1] === 'string') return null
  let multipv = 1
  let depth: number | undefined
  let score: Score | undefined
  let pv: string[] | undefined
  for (let i = 1; i < t.length; i++) {
    const k = t[i]
    if (k === 'depth') depth = Number(t[++i])
    else if (k === 'multipv') multipv = Number(t[++i])
    else if (k === 'score') {
      const kind = t[++i]
      const v = Number(t[++i])
      if (Number.isNaN(v)) return null
      if (kind === 'cp') score = { cp: v }
      else if (kind === 'mate') score = { mate: v }
      else return null
    } else if (k === 'lowerbound' || k === 'upperbound') return null
    else if (k === 'pv') {
      pv = t.slice(i + 1)
      break
    }
  }
  if (depth === undefined || Number.isNaN(depth) || !score || !pv || pv.length === 0) return null
  if (Number.isNaN(multipv)) return null
  return { multipv, depth, score, pv }
}
