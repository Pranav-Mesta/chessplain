import type { GameResult } from './types'

export function pgnHeaders(pgn: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of pgn.matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) out[m[1]!] = m[2]!
  return out
}

/** True when the PGN movetext holds at least one move. */
export function pgnHasMoves(pgn: string): boolean {
  const body = pgn
    .replace(/^\s*\[.*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}|;[^\n]*|\([^)]*\)|\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/1-0|0-1|1\/2-1\/2|\*/g, ' ')
  return body.trim().length > 0
}

export function asResult(v: string | undefined): GameResult | undefined {
  return v === '1-0' || v === '0-1' || v === '1/2-1/2' || v === '*' ? v : undefined
}
