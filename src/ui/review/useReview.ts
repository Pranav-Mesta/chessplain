import { useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { GameReport } from '../../core/report/analyse'
import { reviewStore, type ReviewStore } from '../../state/review'

/** The review store: the single owner of the cursor. Components read it and call its actions; none keeps a cursor of its own. */
export const review = reviewStore

export function useReview<T>(selector: (s: ReviewStore) => T): T {
  return useStore(reviewStore, selector)
}

/**
 * Ids of the moves whose grade arrived in the latest report update, so their
 * glyph can animate in once. Nothing is fresh on the first report or on revisits.
 */
export function useFreshGrades(): ReadonlySet<string> {
  const report = useReview((s) => s.report)
  const prev = useRef<GameReport | null>(null)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(EMPTY)
  useEffect(() => {
    const p = prev.current
    prev.current = report
    if (!report || !p || p.gameKey !== report.gameKey) return
    const ids = Object.keys(report.plies).filter((id) => !p.plies[id])
    if (ids.length > 0) setFresh(new Set(ids))
  }, [report])
  return fresh
}

const EMPTY: ReadonlySet<string> = new Set()
