import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Config } from 'chessground/config'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.cburnett.css'
import { chessgroundDests } from 'chessops/compat'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Grade } from '../../core/grade/grade'
import { positionFromFen, type GameTree, type NodeId } from '../../core/tree/tree'
import type { EngineLine } from '../../core/engine/engine'
import { GRADE_LABEL, GradeIcon } from '../icons/grades'
import { EvalBar } from './EvalBar'
import { evalView, heldEval, isPromotion, moveLabel, reportWin, sideToMove } from './model'
import { PromotionPicker, type PromoRole } from './PromotionPicker'
import { review, useReview } from './useReview'

const FILES = 'abcdefgh'

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Chessground state for a node: everything the board shows comes from the store. */
function boardConfig(
  tree: GameTree,
  cursor: NodeId,
  orientation: 'white' | 'black',
  grade: Grade | undefined,
  shapes: DrawShape[],
): Config {
  const node = tree.nodes[cursor]!
  const pos = positionFromFen(node.fen)
  const turn = sideToMove(node.fen)
  const last = node.uci ? ([node.uci.slice(0, 2), node.uci.slice(2, 4)] as Key[]) : undefined
  const custom = new Map<Key, string>()
  if (grade && last) custom.set(last[1]!, `g-${grade}`)
  return {
    fen: node.fen,
    orientation,
    turnColor: turn,
    check: pos?.isCheck() ? turn : false,
    lastMove: last,
    highlight: { lastMove: true, check: true, custom },
    movable: {
      free: false,
      color: pos && !pos.isEnd() ? turn : undefined,
      dests: pos ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
      showDests: true,
    },
    drawable: { autoShapes: shapes },
  }
}

function arrows(lines: EngineLine[], showAlt: boolean): DrawShape[] {
  const out: DrawShape[] = []
  lines.slice(0, showAlt ? 2 : 1).forEach((l, i) => {
    const uci = l.pv[0]
    if (!uci || uci.length < 4) return
    out.push({ orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush: i === 0 ? 'best' : 'alt' })
  })
  // draw the best move on top
  return out.reverse()
}

/** The bordered board: eval band on the left, ranks on the right, files below. */
export function BoardView() {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const orientation = useReview((s) => s.orientation)
  const report = useReview((s) => s.report)
  const live = useReview((s) => s.live)
  const showTop = useReview((s) => s.showTopMoves)

  const host = useRef<HTMLDivElement>(null)
  const cg = useRef<Api | null>(null)
  const prevCursor = useRef<NodeId | null>(null)
  const [promo, setPromo] = useState<{ orig: string; dest: string; color: 'white' | 'black' } | null>(null)

  const node = tree?.nodes[cursor]
  const grade = node?.mainline ? report?.plies[cursor]?.grade : undefined
  const shapes = useMemo(() => arrows(live, showTop), [live, showTop])

  /** Puts the board back to exactly what the store says (after any user move, legal or not). */
  const sync = (animate: boolean) => {
    const s = review.getState()
    if (!cg.current || !s.tree || !s.tree.nodes[s.cursor]) return
    const g = s.tree.nodes[s.cursor]!.mainline ? s.report?.plies[s.cursor]?.grade : undefined
    cg.current.set({
      animation: { enabled: animate && !reducedMotion(), duration: 180 },
      ...boardConfig(s.tree, s.cursor, s.orientation, g, arrows(s.live, s.showTopMoves)),
    })
  }
  const syncRef = useRef(sync)
  syncRef.current = sync

  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const api = Chessground(el, {
      coordinates: false,
      animation: { enabled: !reducedMotion(), duration: 180 },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      selectable: { enabled: true },
      drawable: {
        enabled: true,
        visible: true,
        brushes: {
          green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
          red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
          blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
          yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
          best: { key: 'cb', color: '#1d784e', opacity: 0.85, lineWidth: 12 },
          alt: { key: 'ca', color: '#2f6fc4', opacity: 0.65, lineWidth: 10 },
        },
      },
      movable: {
        events: {
          after: (orig, dest) => {
            const s = review.getState()
            const n = s.tree?.nodes[s.cursor]
            if (!n) return
            if (isPromotion(n.fen, orig, dest)) {
              setPromo({ orig, dest, color: sideToMove(n.fen) })
              return
            }
            s.play(orig + dest)
            syncRef.current(false)
          },
        },
      },
    })
    cg.current = api
    syncRef.current(false)
    return () => {
      api.destroy()
      cg.current = null
    }
  }, [])

  // Every store change the board shows: position, orientation, grade tint, arrows.
  useEffect(() => {
    if (!tree || !node) return
    const prev = prevCursor.current
    prevCursor.current = cursor
    const p = prev === null ? undefined : tree.nodes[prev]
    const adjacent = p !== undefined && (node.parent === p.id || p.parent === node.id)
    syncRef.current(adjacent)
  }, [tree, node, cursor, orientation, grade, shapes])

  // A cursor change elsewhere closes the picker.
  useEffect(() => setPromo(null), [cursor])

  // Any key while the picker is open dismisses it first (the move keys still act).
  useEffect(() => {
    if (!promo) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
        setPromo(null)
        syncRef.current(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [promo])

  const next = node ? evalView(node.fen, live, reportWin(report, node)) : null
  // Last known evaluation of this game, so a position still being searched does not read as level.
  const [held, setHeld] = useState(next?.known ? { view: next, at: cursor } : null)
  if (next?.known && (held?.at !== cursor || held.view.win !== next.win || held.view.text !== next.text))
    setHeld({ view: next, at: cursor })

  if (!tree || !node || !next) return null

  const pick = (role: PromoRole) => {
    const p = promo
    setPromo(null)
    if (!p) return
    review.getState().play(p.orig + p.dest + role)
    syncRef.current(false)
  }
  const cancel = () => {
    setPromo(null)
    syncRef.current(false)
  }

  const heldNode = held ? tree.nodes[held.at] : undefined
  const adjacent = !!heldNode && (heldNode.parent === node.id || node.parent === heldNode.id)
  const ev = heldEval(held?.view ?? null, next, adjacent)
  const files = orientation === 'white' ? FILES : [...FILES].reverse().join('')
  const ranks = orientation === 'white' ? '87654321' : '12345678'
  const dest = node.uci.slice(2, 4)
  const badge = grade && dest ? badgePos(dest, orientation) : null
  const turn = sideToMove(node.fen)
  const described = node.uci
    ? `${moveLabel(node, tree.rootFen)}${grade ? `, ${GRADE_LABEL[grade]}` : ''}. ${turn === 'white' ? 'White' : 'Black'} to move.`
    : `Starting position. ${turn === 'white' ? 'White' : 'Black'} to move.`

  return (
    <div
      className="board"
      data-testid="board"
      data-fen={node.fen}
      data-orientation={orientation}
      role="group"
      aria-label="Board"
      aria-describedby="board-desc"
    >
      <EvalBar view={ev} orientation={orientation} />
      <div className="squares">
        <div ref={host} className="cg-host" />
        {badge && grade && (
          // Keyed by move and grade, so landing on a Brilliant or Great (or its grade arriving)
          // plays the burst once, and stepping away and back plays it again.
          <span
            key={`${node.id} ${grade}`}
            className="sq-badge"
            data-burst={CELEBRATED.has(grade) ? grade : undefined}
            style={{ ['--f' as string]: badge.col, ['--r' as string]: badge.row }}
          >
            {CELEBRATED.has(grade) && <Burst rays={grade === 'brilliant'} />}
            <GradeIcon grade={grade} size={48} title={null} />
          </span>
        )}
        {promo && (
          <PromotionPicker dest={promo.dest} color={promo.color} orientation={orientation} onPick={pick} onCancel={cancel} />
        )}
      </div>
      <div className="band-ranks" aria-hidden="true">
        {[...ranks].map((r) => (
          <span key={r}>{r}</span>
        ))}
      </div>
      <div className="band-files" aria-hidden="true">
        {[...files].map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
      <p id="board-desc" className="visually-hidden" aria-live="polite">
        {described}
        {next.text ? ` Evaluation ${next.text}.` : ''}
      </p>
    </div>
  )
}

const CELEBRATED = new Set<Grade>(['brilliant', 'great'])
const RAYS = Array.from({ length: 12 }, (_, i) => i)

/**
 * The celebration behind a Brilliant or Great badge: the destination square flashes in the grade
 * colour and a ring spreads from it; a Brilliant also throws a ring of sparks from the badge.
 * Purely decorative, drawn once per landing (see review.css, "burst").
 */
function Burst({ rays }: { rays: boolean }) {
  return (
    <span className="burst" aria-hidden="true">
      <span className="burst-flash" />
      <svg className="burst-ring" viewBox="-50 -50 100 100">
        <circle r="40" />
      </svg>
      {rays && (
        <svg className="burst-rays" viewBox="-50 -50 100 100">
          {RAYS.map((i) => (
            <line key={i} x1="0" y1={i % 2 ? -21 : -19} x2="0" y2={i % 2 ? -36 : -46} transform={`rotate(${i * 30 + 15})`} />
          ))}
        </svg>
      )}
    </span>
  )
}

function badgePos(sq: string, orientation: 'white' | 'black') {
  const f = sq.charCodeAt(0) - 97
  const r = Number(sq[1]) - 1
  return orientation === 'white' ? { col: f, row: 7 - r } : { col: 7 - f, row: r }
}
