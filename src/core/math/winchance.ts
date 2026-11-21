export type Score = { cp: number } | { mate: number }
export type Color = 'white' | 'black'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Win chance (0..100) for `pov`, given a score reported from `sideToMove`'s view. */
export function winPercent(score: Score, pov: Color, sideToMove: Color): number {
  let own: number // from side-to-move's view
  if ('mate' in score) {
    own = score.mate > 0 ? 100 : 0
  } else {
    own = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1)
  }
  return pov === sideToMove ? own : 100 - own
}

/**
 * How fast a move's accuracy falls with win% lost. Lichess uses 0.04354; 0.06 matches Chess.com's
 * accuracies best (fitted on 315 reviewed Chess.com games, 630 player scores from under 800 to
 * over 2300: mean gap 7.9 points with Lichess's formula, 6.2 with this one).
 */
const ACCURACY_DECAY = 0.06

/** Accuracy (0..100) of one move; both inputs from the mover's POV. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const loss = Math.max(0, winBefore - winAfter)
  return clamp(103.1668 * Math.exp(-ACCURACY_DECAY * loss) - 3.1669, 0, 100)
}

function stdDev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length)
}

/**
 * Game accuracy for one colour. `winsWhitePov` has one entry per position
 * (plies + 1). A volatility-weighted mean of the move accuracies: moves in sharp positions count
 * more. (Lichess also blends in a harmonic mean, which pulls one bad move's game further down
 * than Chess.com does.)
 */
export function gameAccuracy(winsWhitePov: number[], color: Color): number {
  const n = winsWhitePov.length
  if (n < 2) return 100
  const windowSize = Math.min(n, clamp(Math.floor(n / 10), 2, 8))
  const start = color === 'white' ? 0 : 1

  const accs: number[] = []
  const weights: number[] = []
  for (let i = start; i < n - 1; i += 2) {
    const pov = (w: number) => (color === 'white' ? w : 100 - w)
    const before = winsWhitePov[i]
    const after = winsWhitePov[i + 1]
    if (before === undefined || after === undefined) break // unreachable: i + 1 < n
    accs.push(moveAccuracy(pov(before), pov(after)))
    // window k starts at max(0, k - (ws - 2)): leading windows repeat the first ws positions
    const from = Math.max(0, i - (windowSize - 2))
    const sd = stdDev(winsWhitePov.slice(from, from + windowSize))
    weights.push(clamp(sd, 0.5, 12))
  }
  if (accs.length === 0) return 100

  const wSum = weights.reduce((a, b) => a + b, 0)
  return accs.reduce((a, acc, k) => a + acc * (weights[k] ?? 0), 0) / wSum
}
