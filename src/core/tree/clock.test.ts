import { describe, expect, it } from 'vitest'
import { clocksAt, formatClock, initialClock } from './clock'
import { parsePgn } from './pgn'
import { addMove, mainline, ROOT } from './tree'

const PGN = '[TimeControl "180+2"]\n\n1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:59]} 2. Nf3 {[%clk 0:02:57.3]} Nc6 {[%clk 0:02:55]} *'

describe('clocks', () => {
  it('reads the starting time from TimeControl', () => {
    expect(initialClock({ TimeControl: '180+2' })).toBe(180)
    expect(initialClock({ TimeControl: '600' })).toBe(600)
    expect(initialClock({ TimeControl: '-' })).toBeUndefined()
    expect(initialClock({})).toBeUndefined()
  })

  it('gives each side its latest clock on the path, and the starting time before its first move', () => {
    const t = parsePgn(PGN)
    const m = mainline(t)
    expect(clocksAt(t, ROOT)).toEqual({ white: 180, black: 180 })
    expect(clocksAt(t, m[0]!.id)).toEqual({ white: 180, black: 180 })
    expect(clocksAt(t, m[1]!.id)).toEqual({ white: 180, black: 179 })
    expect(clocksAt(t, m[2]!.id)).toEqual({ white: 177.3, black: 179 })
    expect(clocksAt(t, m[3]!.id)).toEqual({ white: 177.3, black: 175 })
  })

  it('a side line keeps the clocks from where it left the game', () => {
    const t = parsePgn(PGN)
    const at = mainline(t)[1]!.id
    const side = addMove(t, at, 'd2d4')
    expect(clocksAt(side.tree, side.id)).toEqual({ white: 180, black: 179 })
  })

  it('a game without clocks has none', () => {
    const t = parsePgn('[TimeControl "180+2"]\n\n1. e4 e5 *')
    expect(clocksAt(t, mainline(t)[1]!.id)).toEqual({ white: undefined, black: undefined })
  })

  it('formats like a chess clock', () => {
    expect(formatClock(185)).toBe('3:05')
    expect(formatClock(3727)).toBe('1:02:07')
    expect(formatClock(8.4)).toBe('0:08.4')
    expect(formatClock(8)).toBe('0:08')
    expect(formatClock(59.9)).toBe('0:59')
  })
})
