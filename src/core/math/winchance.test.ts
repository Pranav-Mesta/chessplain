import { describe, expect, it } from 'vitest'
import { gameAccuracy, moveAccuracy, winPercent } from './winchance'

describe('winPercent', () => {
  it('is 50 at zero', () => {
    expect(winPercent({ cp: 0 }, 'white', 'white')).toBeCloseTo(50, 5)
  })
  it('maps +100cp to about 59.1', () => {
    expect(winPercent({ cp: 100 }, 'white', 'white')).toBeCloseTo(59.1, 1)
  })
  it('maps -100cp to about 40.9', () => {
    expect(winPercent({ cp: -100 }, 'white', 'white')).toBeCloseTo(40.9, 1)
  })
  it('maps mates to 100 and 0', () => {
    expect(winPercent({ mate: 3 }, 'white', 'white')).toBe(100)
    expect(winPercent({ mate: -2 }, 'white', 'white')).toBe(0)
  })
  it('flips for the other pov', () => {
    expect(winPercent({ cp: 100 }, 'black', 'white')).toBeCloseTo(40.9, 1)
    expect(winPercent({ cp: 100 }, 'white', 'black')).toBeCloseTo(40.9, 1)
    expect(winPercent({ cp: 100 }, 'black', 'black')).toBeCloseTo(59.1, 1)
    expect(winPercent({ mate: 3 }, 'black', 'white')).toBe(0)
  })
})

describe('moveAccuracy', () => {
  it('is ~100 with no loss', () => {
    expect(moveAccuracy(60, 60)).toBeCloseTo(100, 3)
  })
  it('treats gains as no loss', () => {
    expect(moveAccuracy(40, 60)).toBeCloseTo(100, 3)
  })
  it('drops with win% loss', () => {
    expect(moveAccuracy(60, 40)).toBeCloseTo(40.1, 0)
  })
  it('stays within 0..100', () => {
    expect(moveAccuracy(100, 0)).toBeGreaterThanOrEqual(0)
    expect(moveAccuracy(100, 0)).toBeLessThanOrEqual(100)
  })
})

describe('gameAccuracy', () => {
  it('is ~100 with no losses', () => {
    const wins = [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50]
    expect(gameAccuracy(wins, 'white')).toBeGreaterThan(99.9)
    expect(gameAccuracy(wins, 'black')).toBeGreaterThan(99.9)
  })
  it('returns 100 for no moves', () => {
    expect(gameAccuracy([], 'white')).toBe(100)
    expect(gameAccuracy([50], 'white')).toBe(100)
    expect(gameAccuracy([50], 'black')).toBe(100)
  })
  it('is never NaN for one move', () => {
    expect(Number.isNaN(gameAccuracy([50, 55], 'white'))).toBe(false)
    expect(Number.isNaN(gameAccuracy([50, 55], 'black'))).toBe(false)
  })
  it('penalises only the blundering side', () => {
    // white blunders on move 1 (index 0), black plays fine afterwards
    const wins = [50, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20]
    expect(gameAccuracy(wins, 'white')).toBeLessThan(60)
    expect(gameAccuracy(wins, 'black')).toBeGreaterThan(90)
  })
  it('pairs each move with the window starting at its own ply index', () => {
    // n=5 positions, ws=clamp(floor(5/10),2,8)=2, so move k uses window wins[k..k+1].
    // wins (white pov) = [50,50,80,50,50]; black moves are k=1 and k=3.
    // k=1: black pov 50 -> 20, loss 30, acc = 103.1668*exp(-0.04354*30)-3.1669 = 24.776
    //      window [50,80]: sd 15 -> weight 12
    // k=3: 50 -> 50, acc 99.9999; window [50,50]: sd 0 -> weight 0.5
    // weighted = (12*24.776 + 0.5*99.9999)/12.5 = 27.785
    // harmonic = 2/(1/24.776 + 1/99.9999) = 39.713
    // result = (27.785 + 39.713)/2 = 33.749
    // (a centred window would swap the weights and give ~68.4)
    expect(gameAccuracy([50, 50, 80, 50, 50], 'black')).toBeCloseTo(33.75, 1)
  })
})
