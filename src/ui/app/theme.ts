import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
export const THEME_KEY = 'chessplain:theme'

const listeners = new Set<() => void>()

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

let choice: ThemeChoice = typeof window === 'undefined' ? 'system' : read()

const media = () => (typeof window === 'undefined' ? null : window.matchMedia('(prefers-color-scheme: dark)'))

/** The theme actually on screen. */
export const effectiveTheme = (): 'light' | 'dark' =>
  choice === 'system' ? (media()?.matches ? 'dark' : 'light') : choice

/** Applies the saved choice to <html data-theme>; call once before rendering. */
export function applyTheme(): void {
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
  media()?.addEventListener('change', () => listeners.forEach((l) => l()))
}

export function setTheme(next: ThemeChoice): void {
  choice = next
  try {
    if (next === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, next)
  } catch {
    // not saved; still applied for this visit
  }
  const root = document.documentElement
  if (next === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', next)
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** [choice, effective] kept in sync with setTheme and the system preference. */
export function useTheme(): readonly [ThemeChoice, 'light' | 'dark'] {
  const c = useSyncExternalStore(subscribe, () => choice)
  const e = useSyncExternalStore(subscribe, effectiveTheme)
  return [c, e] as const
}
