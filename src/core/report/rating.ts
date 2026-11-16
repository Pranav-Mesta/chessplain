import data from './rating-table.json'
import { timeClassFromHeaders, type TimeClass } from './timeclass'

export { timeClassFromHeaders, type TimeClass }

/**
 * Per time class, the fitted median accuracy at each rating bin centre:
 * [rating, accuracy] points, rating ascending, accuracy non-decreasing.
 */
export interface RatingTable {
  tables: Record<TimeClass, [number, number][]>
}

const MIN_MOVES = 10

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Inverts a [rating, accuracy] curve: the rating whose fitted accuracy equals x.
 * Interpolates linearly, takes the midpoint of a flat span, and clamps to the
 * lowest and highest rating bin centres.
 */
function invert(curve: [number, number][], x: number): number | null {
  const first = curve[0]
  const last = curve[curve.length - 1]
  if (!first || !last) return null
  if (x <= first[1]) return first[0]
  if (x >= last[1]) return last[0]
  const lo = curve.findIndex(([, acc]) => acc >= x)
  const at = curve[lo] as [number, number]
  if (at[1] === x) {
    let hi = lo
    while (hi + 1 < curve.length && (curve[hi + 1] as [number, number])[1] === x) hi++
    return (at[0] + (curve[hi] as [number, number])[0]) / 2
  }
  const prev = curve[lo - 1] as [number, number] // lo >= 1 because x > first accuracy
  return prev[0] + ((x - prev[1]) / (at[1] - prev[1])) * (at[0] - prev[0])
}

/** Rating for an accuracy under a given table; null when too short a game or an empty curve. */
export function estimateRatingWith(
  table: RatingTable['tables'],
  accuracy: number,
  timeClass: TimeClass,
  movesBySide: number,
): number | null {
  if (movesBySide < MIN_MOVES) return null
  const r = invert(table[timeClass], clamp(accuracy, 0, 100))
  return r === null ? null : Math.round(r / 50) * 50
}

/** Game rating (nearest 50) from accuracy, using the Lichess-calibrated table. */
export function estimateRating(accuracy: number, timeClass: TimeClass, movesBySide: number): number | null {
  return estimateRatingWith((data as unknown as RatingTable).tables, accuracy, timeClass, movesBySide)
}
