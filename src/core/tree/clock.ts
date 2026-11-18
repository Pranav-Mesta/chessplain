import { ROOT, sideToMove, type GameTree, type NodeId } from './tree'
import type { Color } from '../math/winchance'

export type Clocks = Record<Color, number | undefined>

/** Starting time in seconds from a TimeControl header ('180+2', '600'), or undefined. */
export function initialClock(headers: Record<string, string>): number | undefined {
  const m = /^(\d+)(?:\+\d+)?$/.exec(headers['TimeControl']?.trim() ?? '')
  return m ? Number(m[1]) : undefined
}

/**
 * Each side's clock at `id`: the clock after that side's latest move on the path to `id`, or the
 * starting time before its first move. Moves without a clock (side lines) are skipped, so a side
 * line shows the clocks from where it left the game. Undefined when the game has no clocks.
 */
export function clocksAt(tree: GameTree, id: NodeId): Clocks {
  const out: Clocks = { white: undefined, black: undefined }
  let cur = tree.nodes[id]
  while (cur && cur.id !== ROOT && (out.white === undefined || out.black === undefined)) {
    const parent = cur.parent === null ? undefined : tree.nodes[cur.parent]
    if (cur.clock !== undefined && parent) {
      const mover = sideToMove(parent.fen)
      if (out[mover] === undefined) out[mover] = cur.clock
    }
    cur = parent
  }
  const start = initialClock(tree.headers)
  const recorded = Object.values(tree.nodes).some((n) => n.clock !== undefined)
  if (recorded && start !== undefined) {
    out.white ??= start
    out.black ??= start
  }
  return out
}

/** '3:05', '1:02:07', or '0:08.4' under 20 seconds when the clock has tenths. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const whole = Math.floor(s % 60)
  const tenths = Math.round((s - Math.floor(s)) * 10) % 10
  const ss = String(whole).padStart(2, '0')
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`
  if (s < 20 && s !== Math.floor(s)) return `${m}:${ss}.${tenths}`
  return `${m}:${ss}`
}
