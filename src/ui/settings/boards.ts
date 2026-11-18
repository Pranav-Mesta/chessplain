export const BOARD_THEMES = ['club', 'walnut', 'slate', 'ink', 'coral', 'night'] as const
export const boardTheme = (v: string) => ((BOARD_THEMES as readonly string[]).includes(v) ? v : 'club')
