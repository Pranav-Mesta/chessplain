export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical'

/**
 * Time class from a PGN TimeControl header ("base+inc" seconds). Estimated game
 * duration is base + 40 * inc seconds: under 180 bullet, under 480 blitz, under
 * 1500 rapid, otherwise classical. A missing or unusable value counts as rapid.
 */
export function timeClassFromHeaders(headers: Record<string, string>): TimeClass {
  const tc = headers['TimeControl']
  const m = tc === undefined ? null : /^(\d+)(?:\+(\d+))?$/.exec(tc.trim())
  if (!m) return 'rapid'
  const duration = Number(m[1]) + 40 * Number(m[2] ?? 0)
  if (duration < 180) return 'bullet'
  if (duration < 480) return 'blitz'
  if (duration < 1500) return 'rapid'
  return 'classical'
}
