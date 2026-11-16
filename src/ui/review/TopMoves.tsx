import { EvalChip } from './CoachLine'
import { pvSan, scoreText } from './model'
import { winPercent } from '../../core/math/winchance'
import { review, useReview } from './useReview'
import { sideToMove } from './model'

export function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: () => void }) {
  return <button type="button" className="sw" role="switch" aria-checked={checked} aria-label={label} onClick={onChange} />
}

/** The engine's lines for the cursor position, in SAN. */
export function TopMoves() {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const live = useReview((s) => s.live)
  const show = useReview((s) => s.showTopMoves)
  const node = tree?.nodes[cursor]
  if (!node) return null
  return (
    <section className="top" aria-labelledby="top-h">
      <div className="top-head">
        <h2 id="top-h">Top moves</h2>
        <Switch checked={show} label="Top moves" onChange={() => review.getState().toggleTopMoves()} />
      </div>
      {show && (
        <ol className="lines" aria-live="off">
          {live.slice(0, 3).map((l) => {
            const san = pvSan(node.fen, l.pv, 8)
            if (!san.first) return null
            return (
              <li className="line" key={l.multipv}>
                <EvalChip text={scoreText(l, node.fen)} win={winPercent(l.score, 'white', sideToMove(node.fen))} />
                <span className="pv1">{san.first}</span>
                <span className="pv">{san.rest}</span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
