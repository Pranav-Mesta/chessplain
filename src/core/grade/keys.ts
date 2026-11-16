import type { Grade } from './grade'

/** Grades worth stopping at: the key moments. */
export const KEY_GRADES: ReadonlySet<Grade> = new Set<Grade>(['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder', 'miss'])
