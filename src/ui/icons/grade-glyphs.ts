// Grade badge geometry: one source for the React icons and the mockup generator.
// Original artwork drawn for Chessplain (GPL-3.0). A filled circle in the grade colour
// (--g-<grade> in tokens.css) with a white glyph on a 24×24 grid.

export type GradeKey =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

/** A glyph part. `w` = stroke width (round caps/joins), otherwise filled. `badge` inks it in the badge colour. */
export interface GlyphPart {
  d: string
  w?: number
  badge?: boolean
}

export const GRADE_LABEL: Record<GradeKey, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
}

const dot = (cx: number, cy: number, r: number): GlyphPart => ({
  d: `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`,
})

const star = (cx: number, cy: number, ro: number, ri: number): string => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? ro : ri
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`)
  }
  return `M${pts.join('L')}z`
}

// Question-mark hook, drawn from its top-left start point at scale s.
const hook = (x: number, y: number, s: number, w: number): GlyphPart => ({
  d: `M${x} ${y}a${2.7 * s} ${2.7 * s} 0 1 1 ${3.8 * s} ${2.5 * s}c${-0.8 * s} ${0.35 * s} ${-1.2 * s} ${0.9 * s} ${-1.2 * s} ${1.6 * s}v${0.3 * s}`,
  w,
})

export const GRADE_GLYPH: Record<GradeKey, GlyphPart[]> = {
  brilliant: [{ d: 'M8.6 6.2v7.2', w: 3.2 }, { d: 'M15.4 6.2v7.2', w: 3.2 }, dot(8.6, 17.6, 1.8), dot(15.4, 17.6, 1.8)],
  great: [{ d: 'M12 6v7.4', w: 3.4 }, dot(12, 17.6, 1.95)],
  best: [{ d: star(12, 12.6, 7.4, 3.1), w: 1.4 }, { d: star(12, 12.6, 7.4, 3.1) }],
  excellent: [
    { d: 'M5.8 11.2h2.4v7.2H5.8z', w: 1.2 },
    { d: 'M5.8 11.2h2.4v7.2H5.8z' },
    {
      d: 'M10 18.4v-7.2l2.6-4.5c.4-.7 1.5-.5 1.6.3l.2 1.2-.6 2.5h3.5c1 0 1.7.9 1.4 1.9l-1.4 4.8c-.2.6-.8 1-1.4 1z',
      w: 1.2,
    },
    { d: 'M10 18.4v-7.2l2.6-4.5c.4-.7 1.5-.5 1.6.3l.2 1.2-.6 2.5h3.5c1 0 1.7.9 1.4 1.9l-1.4 4.8c-.2.6-.8 1-1.4 1z' },
  ],
  good: [{ d: 'M7.1 12.6l3.4 3.4 6.4-7.3', w: 3.2 }],
  book: [
    { d: 'M12 8C10.3 6.9 8 6.5 5.5 6.7v10.1c2.5-.2 4.8.2 6.5 1.3 1.7-1.1 4-1.5 6.5-1.3V6.7C16 6.5 13.7 6.9 12 8z' },
    { d: 'M12 8.6v9', w: 1.3, badge: true },
  ],
  inaccuracy: [hook(5.4, 9.3, 1.05, 2.8), dot(8.2, 17.6, 1.65), { d: 'M16.3 6.4v7', w: 2.9 }, dot(16.3, 17.6, 1.65)],
  mistake: [hook(8.4, 8.7, 1.25, 3.1), dot(11.7, 17.8, 1.85)],
  miss: [{ d: 'M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6', w: 3.3 }],
  blunder: [hook(4.6, 9.4, 0.98, 2.6), dot(7.2, 17.6, 1.55), hook(12.6, 9.4, 0.98, 2.6), dot(15.2, 17.6, 1.55)],
}
