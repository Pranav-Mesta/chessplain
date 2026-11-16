import { memo, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import type { GameReport } from '../../core/report/analyse'
import { ROOT, mainline, type GameTree, type MoveNode, type NodeId } from '../../core/tree/tree'
import { GradeIcon } from '../icons/grades'
import { Icon } from '../icons/Icon'
import { currentLine, plyInfo } from './model'
import { review, useFreshGrades, useReview } from './useReview'

interface Row {
  n: number
  white?: MoveNode
  black?: MoveNode
  /** side lines that branch at this row, shown under it */
  vars: MoveNode[]
}

/** Main line in numbered rows; each side line sits under the row of the move it replaces. */
function rows(tree: GameTree): Row[] {
  const moves = mainline(tree)
  const out: Row[] = []
  const alternatives = (m: MoveNode) =>
    (tree.nodes[m.parent ?? ROOT]?.children ?? []).map((c) => tree.nodes[c]!).filter((c) => c && !c.mainline)
  for (const m of moves) {
    const { n, white } = plyInfo(m.ply, tree.rootFen)
    let row = out.at(-1)
    if (!row || row.n !== n || (white && row.white)) {
      row = { n, vars: [] }
      out.push(row)
    }
    if (white) row.white = m
    else row.black = m
    row.vars.push(...alternatives(m))
  }
  // Lines played after the last move (or in a game with no moves) branch from its end.
  const end = moves.at(-1) ?? tree.nodes[ROOT]!
  const tail = end.children.map((c) => tree.nodes[c]!).filter((c) => c && !c.mainline)
  if (tail.length > 0) {
    if (out.length === 0) out.push({ n: 0, vars: tail })
    else out.at(-1)!.vars.push(...tail)
  }
  return out
}

interface CellProps {
  node: MoveNode
  current: boolean
  report: GameReport | null
  fresh: boolean
  label?: string
}

const Move = memo(function Move({ node, current, report, fresh, label }: CellProps) {
  const grade = node.mainline ? report?.plies[node.id]?.grade : undefined
  return (
    <button
      type="button"
      className={`mv${current ? ' cur' : ''}`}
      data-id={node.id}
      data-ply={node.ply}
      aria-current={current ? 'true' : undefined}
      onClick={() => review.getState().go(node.id)}
    >
      <span className="san">
        {label}
        {node.san}
      </span>
      {grade && <GradeIcon grade={grade} size={16} className={fresh ? 'reveal' : undefined} />}
    </button>
  )
})

/** A side line inline: numbered moves, nested lines in parentheses, a delete control on lines the user played. */
function Line({ tree, start, cursor, depth }: { tree: GameTree; start: MoveNode; cursor: NodeId; depth: number }) {
  const parts: ReactNode[] = []
  let node: MoveNode | undefined = start
  let first = true
  while (node) {
    const { n, white } = plyInfo(node.ply, tree.rootFen)
    const label = white ? `${n}. ` : first ? `${n}… ` : ''
    parts.push(<Move key={node.id} node={node} current={node.id === cursor} report={null} fresh={false} label={label} />)
    const parent: MoveNode | undefined = node.parent === null ? undefined : tree.nodes[node.parent]
    // Siblings of a line move (other than the line's own start) nest here.
    if (!first && parent) {
      for (const sib of parent.children.slice(1)) {
        const s = tree.nodes[sib]
        if (s)
          parts.push(
            <span key={`(${sib}`} className="var-nest">
              (<Line tree={tree} start={s} cursor={cursor} depth={depth + 1} />)
            </span>,
          )
      }
    }
    first = false
    const next: NodeId | undefined = node.children[0]
    node = next === undefined ? undefined : tree.nodes[next]
  }
  return <>{parts}</>
}

function SideLine({ tree, start, cursor }: { tree: GameTree; start: MoveNode; cursor: NodeId }) {
  return (
    <div className="var">
      <div className="var-moves">
        <Line tree={tree} start={start} cursor={cursor} depth={0} />
      </div>
      {start.userAdded && (
        <button
          type="button"
          className="var-del"
          aria-label="Delete line"
          title="Delete line"
          onClick={() => review.getState().deleteLine(start.id)}
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  )
}

/** Keeps the current move visible inside the list's own scroll area (never scrolls the page). */
function useKeepVisible(box: RefObject<HTMLElement | null>, key: string, axis: 'y' | 'x') {
  useEffect(() => {
    const el = box.current
    const cur = el?.querySelector<HTMLElement>('[aria-current="true"], .cur')
    if (!el || !cur) {
      if (el && axis === 'y' && key === ROOT) el.scrollTop = 0
      return
    }
    const a = el.getBoundingClientRect()
    const b = cur.getBoundingClientRect()
    if (axis === 'y') {
      if (el.scrollHeight <= el.clientHeight) return
      const pad = 40
      if (b.top < a.top + pad) el.scrollTop += b.top - a.top - pad
      else if (b.bottom > a.bottom - pad) el.scrollTop += b.bottom - a.bottom + pad
    } else {
      if (el.scrollWidth <= el.clientWidth) return
      el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2)
    }
  }, [box, key, axis])
}

/** The scoresheet: numbered rows, White and Black columns, grade badges, side lines under their branch. */
export function MoveList() {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const report = useReview((s) => s.report)
  const fresh = useFreshGrades()
  const box = useRef<HTMLDivElement>(null)
  const data = useMemo(() => (tree ? rows(tree) : []), [tree])
  useKeepVisible(box, cursor, 'y')
  if (!tree) return null

  const cell = (m: MoveNode | undefined) =>
    m ? (
      <Move node={m} current={m.id === cursor} report={report} fresh={fresh.has(m.id)} />
    ) : (
      <span className="mv empty" />
    )

  return (
    <div className="ss" ref={box} role="list" aria-label="Moves">
      {data.map((r) => (
        <div key={`${r.n}-${r.white?.id ?? r.black?.id ?? 'start'}`} role="listitem">
          {(r.white || r.black) && (
            <div className="ss-row">
              <span className="ss-n">{r.n}</span>
              {cell(r.white)}
              {cell(r.black)}
            </div>
          )}
          {r.vars.map((v) => (
            <SideLine key={v.id} tree={tree} start={v} cursor={cursor} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Mobile: the line the cursor is in, as one scrolling strip. */
export function MoveStrip() {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const report = useReview((s) => s.report)
  const box = useRef<HTMLDivElement>(null)
  const line = useMemo(() => (tree ? currentLine(tree, cursor) : []), [tree, cursor])
  useKeepVisible(box, cursor, 'x')
  if (!tree) return null
  return (
    <div className="strip" ref={box} aria-hidden="true">
      {line.map((m) => {
        const { n, white } = plyInfo(m.ply, tree.rootFen)
        const grade = m.mainline ? report?.plies[m.id]?.grade : undefined
        return (
          <span key={m.id} className="st-item">
            {(white || m === line[0]) && <span className="st-n">{white ? `${n}.` : `${n}…`}</span>}
            <button
              type="button"
              tabIndex={-1}
              className={`st-mv${m.id === cursor ? ' cur' : ''}${m.mainline ? '' : ' side'}`}
              onClick={() => review.getState().go(m.id)}
            >
              {m.san}
              {grade && <GradeIcon grade={grade} size={14} title={null} />}
            </button>
          </span>
        )
      })}
    </div>
  )
}
