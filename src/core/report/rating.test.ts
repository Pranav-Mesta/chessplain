import { describe, expect, it } from 'vitest'
import table from './rating-table.json'
import { estimateRating, estimateRatingWith, timeClassFromHeaders, type RatingTable } from './rating'

const curve: [number, number][] = [[1000, 60], [1500, 70], [1600, 70], [2000, 90]]
const small: RatingTable['tables'] = { bullet: curve, blitz: curve, rapid: curve, classical: curve }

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
  it('inverts the curve by linear interpolation', () => {
    expect(estimateRatingWith(small, 65, 'blitz', 30)).toBe(1250)
    expect(estimateRatingWith(small, 80, 'blitz', 30)).toBe(1800)
  })
  it('takes the midpoint of a flat segment', () => {
    expect(estimateRatingWith(small, 70, 'blitz', 30)).toBe(1550)
  })
  it('rounds to the nearest 50', () => {
    expect(estimateRatingWith(small, 62.2, 'rapid', 30)).toBe(1100) // 1110
    expect(estimateRatingWith(small, 61, 'rapid', 30)).toBe(1050)
  })
  it('clamps to the end rating bins', () => {
    expect(estimateRatingWith(small, 10, 'bullet', 30)).toBe(1000)
    expect(estimateRatingWith(small, 60, 'bullet', 30)).toBe(1000)
    expect(estimateRatingWith(small, 90, 'bullet', 30)).toBe(2000)
    expect(estimateRatingWith(small, 100, 'bullet', 30)).toBe(2000)
  })
  it('returns null under 10 moves per side', () => {
    expect(estimateRatingWith(small, 70, 'blitz', 9)).toBeNull()
    expect(estimateRatingWith(small, 70, 'blitz', 10)).not.toBeNull()
  })
})

describe('real table', () => {
  it('blitz accuracy spans the rating range', () => {
    expect(estimateRating(95, 'blitz', 30) as number).toBeGreaterThanOrEqual(2000)
    expect(estimateRating(60, 'blitz', 30) as number).toBeLessThanOrEqual(1300)
  })
  it('every curve has rating ascending and accuracy non-decreasing', () => {
    for (const curve of Object.values(table.tables)) {
      expect(curve.length).toBeGreaterThan(2)
      for (let i = 1; i < curve.length; i++) {
        expect(curve[i]![0]).toBeGreaterThan(curve[i - 1]![0]!)
        expect(curve[i]![1]).toBeGreaterThanOrEqual(curve[i - 1]![1]!)
      }
    }
  })
  it('estimates rise with accuracy in every class', () => {
    for (const tc of ['bullet', 'blitz', 'rapid', 'classical'] as const) {
      expect(estimateRating(90, tc, 30) as number).toBeGreaterThan(estimateRating(70, tc, 30) as number)
    }
  })
  it('records its source', () => {
    expect(table.games).toBeGreaterThanOrEqual(15000)
    expect(table.source).toContain('database.lichess.org')
  })
})

