import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ROOT, mainline } from '../../core/tree/tree'
import { GradeIcon } from '../icons/grades'
import { KEY_GRADES, branchPoint, moveLabel } from './model'
import { review, useReview } from './useReview'

const MARK = 13

/**
 * White's win% across the game: white area over black, a dashed midline, key
 * moments pinned on the line and an accent cursor. Click or drag to jump; it is
 * a slider for assistive tech (the move keys move it).
 */
export function EvalGraph({ height }: { height: number }) {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const report = useReview((s) => s.report)
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const dragging = useRef(false)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const moves = useMemo(() => (tree ? mainline(tree) : []), [tree])
  const n = moves.length
  const evals = report?.evals
  const pts = useMemo(() => {
    if (!w || n === 0) return []
    return Array.from({ length: n + 1 }, (_, i) => {
      const win = evals?.[i] ?? 50
      return [(i / n) * w, height - (win / 100) * height] as const
    })
  }, [w, n, evals, height])

  if (!tree) return null
  const ply = tree.nodes[branchPoint(tree, cursor)]?.ply ?? 0

  const goTo = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (n === 0 || r.width === 0) return
    const p = Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n)))
    review.getState().go(p === 0 ? ROOT : moves[p - 1]!.id)
  }

  // The graph is a slider: its own keys move the cursor once and keep the page-wide move keys out of it.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const s = review.getState()
    const act = { ArrowLeft: s.back, ArrowRight: s.forward, Home: s.start, End: s.end }[e.key as 'Home']
    if (!act) return
    e.preventDefault()
    act()
  }

  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = pts.length ? `${line} L${w},${height} L0,${height}z` : ''
  const cur = pts[ply]
  const curMove = ply > 0 ? moves[ply - 1] : undefined

  return (
    <div
      ref={box}
      className="graph"
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label="Evaluation graph"
      aria-valuemin={0}
      aria-valuemax={n}
      aria-valuenow={ply}
      aria-valuetext={curMove ? moveLabel(curMove, tree.rootFen) : 'Start'}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        goTo(e)
      }}
      onPointerMove={(e) => dragging.current && goTo(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      {w > 0 && (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} aria-hidden="true" focusable="false">
          <rect width={w} height={height} fill="var(--graph-black)" />
          {area && <path d={area} fill="var(--graph-white)" />}
          <line
            x1="0"
            y1={height / 2}
            x2={w}
            y2={height / 2}
            stroke="var(--eval-mid)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          {line && <path d={line} fill="none" stroke="var(--graph-line)" strokeWidth="1.5" strokeLinejoin="round" />}
          {cur && (
            <g className="graph-cursor" style={{ transform: `translateX(${cur[0]}px)` }}>
              <line x1="0" y1="0" x2="0" y2={height} stroke="var(--graph-cursor)" strokeWidth="2" />
              <circle cx="0" cy={cur[1]} r="4" fill="var(--graph-cursor)" stroke="var(--surface)" strokeWidth="2" />
            </g>
          )}
          {height >= 60 &&
            report &&
            moves.map((m, i) => {
              const g = report.plies[m.id]?.grade
              const p = pts[i + 1]
              if (!g || !p || !KEY_GRADES.has(g)) return null
              const x = Math.max(0, Math.min(w - MARK, p[0] - MARK / 2))
              const y = Math.max(1, Math.min(height - MARK - 1, p[1] - MARK / 2))
              return (
                <g key={m.id} transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
                  <GradeIcon grade={g} size={MARK} title={null} />
                </g>
              )
            })}
        </svg>
      )}
    </div>
  )
}
