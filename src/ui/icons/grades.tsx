import type { Grade } from '../../core/grade/grade'
import { GRADE_GLYPH, GRADE_LABEL, type GradeKey } from './grade-glyphs'

export { GRADE_LABEL }

/** CSS colour for a grade, from tokens.css. */
export const gradeColor = (grade: Grade): string => `var(--g-${grade})`

export interface GradeIconProps {
  grade: Grade
  /** Rendered size in px. 14–16 in lists, 24+ on the board and in the coach line. */
  size?: number
  /** Accessible name. Defaults to the grade label; pass null when a visible label sits next to the icon. */
  title?: string | null
  className?: string
}

/** Filled circle badge in the grade colour with a white glyph. Pure SVG, no font dependency. */
export function GradeIcon({ grade, size = 16, title, className }: GradeIconProps) {
  const key: GradeKey = grade
  const label = title === undefined ? GRADE_LABEL[key] : title
  const fill = gradeColor(grade)
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <circle cx="12" cy="12" r="12" fill={fill} />
      {GRADE_GLYPH[key].map((p, i) => {
        const ink = p.badge ? fill : 'var(--grade-ink, #fff)'
        return p.w ? (
          <path key={i} d={p.d} fill="none" stroke={ink} strokeWidth={p.w} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path key={i} d={p.d} fill={ink} />
        )
      })}
    </svg>
  )
}
