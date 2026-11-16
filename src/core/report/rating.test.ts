import { describe, expect, it } from 'vitest'
import table from './rating-table.json'
import { estimateRating, estimateRatingWith, timeClassFromHeaders, type RatingTable } from './rating'

const small: RatingTable['tables'] = {
  bullet: [[50, 800], [90, 2000]],
  blitz: [[50, 800], [60, 1000], [90, 2000]],
  rapid: [[50, 800], [90, 2000]],
  classical: [[50, 800], [90, 2000]],
}

describe('timeClassFromHeaders', () => {
  it('classifies by base + 40*inc', () => {
    expect(timeClassFromHeaders({ TimeControl: '180+2' })).toBe('blitz')
    expect(timeClassFromHeaders({ TimeControl: '600+0' })).toBe('rapid')
    expect(timeClassFromHeaders({ TimeControl: '60+0' })).toBe('bullet')
    expect(timeClassFromHeaders({ TimeControl: '1800+0' })).toBe('classical')
    expect(timeClassFromHeaders({ TimeControl: '180+0' })).toBe('blitz')
  })
  it('defaults to rapid when missing or unusable', () => {
    expect(timeClassFromHeaders({})).toBe('rapid')
    expect(timeClassFromHeaders({ TimeControl: '-' })).toBe('rapid')
    expect(timeClassFromHeaders({ TimeControl: '?' })).toBe('rapid')
  })
})

describe('estimateRatingWith', () => {
  it('interpolates between bins and rounds to 50', () => {
    expect(estimateRatingWith(small, 70, 'blitz', 30)).toBe(1350) // 1000 + (10/30)*1000 = 1333
  })
  it('rounds to nearest 50', () => {
    expect(estimateRatingWith(small, 70, 'rapid', 30)).toBe(1400)
    expect(estimateRatingWith(small, 51, 'rapid', 30)).toBe(850) // 830 -> 850
  })
  it('clamps at both ends', () => {
    expect(estimateRatingWith(small, 10, 'bullet', 30)).toBe(800)
    expect(estimateRatingWith(small, 100, 'bullet', 30)).toBe(2000)
  })
  it('returns null under 10 moves per side', () => {
    expect(estimateRatingWith(small, 70, 'blitz', 9)).toBeNull()
    expect(estimateRatingWith(small, 70, 'blitz', 10)).not.toBeNull()
  })
})

describe('real table', () => {
  it('blitz 95 beats blitz 70', () => {
    const hi = estimateRating(95, 'blitz', 30)
    const lo = estimateRating(70, 'blitz', 30)
    expect(hi).not.toBeNull()
    expect(lo).not.toBeNull()
    expect(hi as number).toBeGreaterThan(lo as number)
  })
  it('every curve is monotone with ascending accuracy', () => {
    for (const curve of Object.values(table.tables)) {
      expect(curve.length).toBeGreaterThan(2)
      for (let i = 1; i < curve.length; i++) {
        expect(curve[i]![0]).toBeGreaterThan(curve[i - 1]![0]!)
        expect(curve[i]![1]).toBeGreaterThanOrEqual(curve[i - 1]![1]!)
      }
    }
  })
  it('records its source', () => {
    expect(table.games).toBeGreaterThanOrEqual(15000)
    expect(table.source).toContain('database.lichess.org')
  })
})

