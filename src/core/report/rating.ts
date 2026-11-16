import data from './rating-table.json'
import { timeClassFromHeaders, type TimeClass } from './timeclass'

export { timeClassFromHeaders, type TimeClass }

/** Accuracy to rating curve per time class: [accuracy, rating] points, accuracy ascending. */
export interface RatingTable {
  tables: Record<TimeClass, [number, number][]>
}

const MIN_MOVES = 10

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Linear interpolation on a curve, clamped to its end points. */
function interpolate(curve: [number, number][], x: number): number | null {
  const first = curve[0]
  const last = curve[curve.length - 1]
  if (!first || !last) return null
  if (x <= first[0]) return first[1]
  if (x >= last[0]) return last[1]
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1] as [number, number]
    const b = curve[i] as [number, number]
    if (x <= b[0]) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
  }
  return last[1]
}

/** Rating for an accuracy under a given table; null when too short a game or an empty curve. */
export function estimateRatingWith(
  table: RatingTable['tables'],
  accuracy: number,
  timeClass: TimeClass,
  movesBySide: number,
): number | null {
  if (movesBySide < MIN_MOVES) return null
  const r = interpolate(table[timeClass], clamp(accuracy, 0, 100))
  return r === null ? null : Math.round(r / 50) * 50
}

/** Game rating (nearest 50) from accuracy, using the Lichess-calibrated table. */
export function estimateRating(accuracy: number, timeClass: TimeClass, movesBySide: number): number | null {
  return estimateRatingWith((data as unknown as RatingTable).tables, accuracy, timeClass, movesBySide)
}
