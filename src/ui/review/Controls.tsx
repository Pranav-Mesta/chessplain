import { useMemo } from 'react'
import { ROOT, mainline } from '../../core/tree/tree'
import { GradeIcon } from '../icons/grades'
import { Icon } from '../icons/Icon'
import { KEY_GRADES, branchPoint, nextKeyMoment } from './model'
import { review, useReview } from './useReview'

/**
 * Move controls. Desktop: the panel foot. Mobile: the thumb bar pinned under the
 * sheet. The buttons call the same store actions as the keys, and stay enabled:
 * at either end of a line they simply do nothing.
 */
export function Controls({ keyMoments = true }: { keyMoments?: boolean }) {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const report = useReview((s) => s.report)
  const a = review.getState()

  const prevKey = useMemo(() => {
    if (!tree || !report) return null
    const ply = tree.nodes[branchPoint(tree, cursor)]?.ply ?? 0
    return (
      mainline(tree).findLast((m) => {
        const g = report.plies[m.id]?.grade
        return m.ply < ply && g !== undefined && KEY_GRADES.has(g)
      }) ?? null
    )
  }, [tree, report, cursor])
  const nextKey = tree ? nextKeyMoment(tree, report, cursor) : null

  const node = tree?.nodes[cursor]
  const atStart = cursor === ROOT
  const atEnd = !node || node.children.length === 0
  const nextGrade = nextKey ? report?.plies[nextKey.id]?.grade : undefined
  const prevGrade = prevKey ? report?.plies[prevKey.id]?.grade : undefined

  return (
    <div className="controls">
      <button type="button" className="cbtn" aria-label="Start" aria-disabled={atStart} onClick={a.start}>
        <Icon name="first" size={22} />
      </button>
      <button type="button" className="cbtn main" aria-label="Previous move" aria-disabled={atStart} onClick={a.back}>
        <Icon name="prev" size={24} />
      </button>
      <button type="button" className="cbtn main next" aria-label="Next move" aria-disabled={atEnd} onClick={a.forward}>
        <Icon name="next" size={24} />
      </button>
      <button type="button" className="cbtn" aria-label="End" aria-disabled={atEnd} onClick={a.end}>
        <Icon name="last" size={22} />
      </button>
      {keyMoments && (
      <div className="kgrp">
        <button
          type="button"
          className="cbtn-pk"
          aria-label="Previous key moment"
          aria-disabled={!prevKey}
          onClick={a.prevKeyMoment}
        >
          <Icon name="prev" size={16} />
          {prevGrade ? <GradeIcon grade={prevGrade} size={16} title={null} /> : <span className="key-dot" />}
        </button>
        <button
          type="button"
          className="cbtn-key"
          aria-label="Next key moment"
          aria-disabled={!nextKey}
          onClick={a.nextKeyMoment}
        >
          {nextGrade ? <GradeIcon grade={nextGrade} size={16} title={null} /> : <span className="key-dot" />}
          <span className="key-text">Next key moment</span>
        </button>
      </div>
      )}
    </div>
  )
}
