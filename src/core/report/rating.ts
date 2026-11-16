import data from './rating-table.json'
import { timeClassFromHeaders, type TimeClass } from './timeclass'

export { timeClassFromHeaders, type TimeClass }

/**
 * Reduced major axis line per time class: rating = meanR + slope * (accuracy - meanA),
 * clamped to [minR, maxR]. n and r (accuracy-rating correlation) are provenance only.
 */
export interface RatingLine {
  meanA: number
  meanR: number
  slope: number
  minR: number
  maxR: number
  n: number
  r: number
}

export interface RatingTable {
  tables: Record<TimeClass, RatingLine>
}

const MIN_MOVES = 10

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Rating for an accuracy under a given table; null when too short a game. */
export function estimateRatingWith(
  table: RatingTable['tables'],
  accuracy: number,
  timeClass: TimeClass,
  movesBySide: number,
): number | null {
  if (movesBySide < MIN_MOVES) return null
  const l = table[timeClass]
  const raw = l.meanR + l.slope * (clamp(accuracy, 0, 100) - l.meanA)
  return Math.round(clamp(raw, l.minR, l.maxR) / 50) * 50
}

/** Game rating (nearest 50) from accuracy, using the Lichess-calibrated table. */
export function estimateRating(accuracy: number, timeClass: TimeClass, movesBySide: number): number | null {
  return estimateRatingWith((data as unknown as RatingTable).tables, accuracy, timeClass, movesBySide)
}
