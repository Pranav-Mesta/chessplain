import { describe, expect, it } from 'vitest'
import table from './rating-table.json'
import { estimateRating, estimateRatingWith, timeClassFromHeaders, type RatingTable } from './rating'

const line = { meanA: 75, meanR: 1500, slope: 40, minR: 800, maxR: 2400, n: 1000, r: 0.3 }
const small: RatingTable['tables'] = { bullet: line, blitz: line, rapid: line, classical: line }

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
  it('applies the line exactly', () => {
    expect(estimateRatingWith(small, 75, 'blitz', 30)).toBe(1500)
    expect(estimateRatingWith(small, 80, 'blitz', 30)).toBe(1700)
    expect(estimateRatingWith(small, 70, 'blitz', 30)).toBe(1300)
  })
  it('rounds to the nearest 50', () => {
    expect(estimateRatingWith(small, 76.3, 'rapid', 30)).toBe(1550) // 1552
    expect(estimateRatingWith(small, 76.8, 'rapid', 30)).toBe(1550) // 1572
    expect(estimateRatingWith(small, 77, 'rapid', 30)).toBe(1600) // 1580
  })
  it('clamps at both ends', () => {
    expect(estimateRatingWith(small, 0, 'bullet', 30)).toBe(800)
    expect(estimateRatingWith(small, 100, 'bullet', 30)).toBe(2400)
  })
  it('is monotone in accuracy', () => {
    let prev = -Infinity
    for (let a = 0; a <= 100; a += 0.5) {
      const r = estimateRatingWith(small, a, 'blitz', 30) as number
      expect(r).toBeGreaterThanOrEqual(prev)
      prev = r
    }
  })
  it('returns null under 10 moves per side', () => {
    expect(estimateRatingWith(small, 70, 'blitz', 9)).toBeNull()
    expect(estimateRatingWith(small, 70, 'blitz', 10)).not.toBeNull()
  })
})

describe('real table', () => {
  it('blitz 95 > 80 > 60 with a spread of 600 to 2000 Elo', () => {
    const [a95, a80, a60] = [95, 80, 60].map((a) => estimateRating(a, 'blitz', 30) as number)
    expect(a95).toBeGreaterThan(a80!)
    expect(a80).toBeGreaterThan(a60!)
    expect(a95! - a60!).toBeGreaterThanOrEqual(600)
    expect(a95! - a60!).toBeLessThanOrEqual(2000)
  })
  it('every class has a positive slope, correlation and sane clamp', () => {
    for (const l of Object.values(table.tables)) {
      expect(l.slope).toBeGreaterThan(0)
      expect(l.r).toBeGreaterThan(0)
      expect(l.maxR).toBeGreaterThan(l.minR)
    }
  })
  it('records its source', () => {
    expect(table.games).toBeGreaterThanOrEqual(15000)
    expect(table.source).toContain('database.lichess.org')
  })
})
