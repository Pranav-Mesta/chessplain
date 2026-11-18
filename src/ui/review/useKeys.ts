import { useEffect, useRef } from 'react'
import type { ReviewActions } from '../../state/review'

type Nav = Pick<
  ReviewActions,
  'back' | 'forward' | 'prevSibling' | 'nextSibling' | 'start' | 'end' | 'flip' | 'nextKeyMoment' | 'prevKeyMoment'
>

const KEYS: Record<string, keyof Nav> = {
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  ArrowUp: 'prevSibling',
  ArrowDown: 'nextSibling',
  Home: 'start',
  End: 'end',
  f: 'flip',
  F: 'flip',
  n: 'nextKeyMoment',
  N: 'nextKeyMoment',
  p: 'prevKeyMoment',
  P: 'prevKeyMoment',
}

/** Text entry and native controls that own their own keys. */
function ownsKeys(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Move keys for the review page. One listener on window, so the keys work
 * whatever has focus (board, buttons, move list, nothing) and keep working
 * after the user plays a move: they call the same store actions as the
 * buttons. `before` runs first (e.g. to dismiss the promotion picker). Off while `enabled` is
 * false (the board editor has no moves to step through).
 */
export function useKeys(actions: Nav, before?: () => void, enabled = true): void {
  const ref = useRef({ actions, before, enabled })
  useEffect(() => {
    ref.current = { actions, before, enabled }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ref.current.enabled || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      const name = KEYS[e.key]
      if (!name) return
      if (ownsKeys(document.activeElement)) return
      e.preventDefault()
      ref.current.before?.()
      ref.current.actions[name]()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
