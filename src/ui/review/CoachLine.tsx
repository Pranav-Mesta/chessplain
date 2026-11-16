import { GRADE_LABEL, GradeIcon, gradeColor } from '../icons/grades'
import { Icon } from '../icons/Icon'
import { evalView, moveLabel, pvSan, reportWin } from './model'
import { review, useFreshGrades, useReview } from './useReview'

/** The chip that prints an evaluation: white when White is better, black when Black is. */
export function EvalChip({ text, win, className = '' }: { text: string; win: number; className?: string }) {
  if (!text) return null
  return <span className={`eval-chip ${win >= 50 ? 'w' : 'b'} ${className}`}>{text}</span>
}

/**
 * Grade, move and explanation for the cursor's main-line move. In a side line:
 * the move, the live evaluation and the engine's best continuation, with the way
 * back to the game.
 */
export function CoachLine() {
  const tree = useReview((s) => s.tree)
  const cursor = useReview((s) => s.cursor)
  const report = useReview((s) => s.report)
  const live = useReview((s) => s.live)
  const liveError = useReview((s) => s.liveError)
  const fresh = useFreshGrades()

  if (!tree) return null
  const node = tree.nodes[cursor]
  if (!node) return null
  const ply = node.mainline ? report?.plies[cursor] : undefined
  const ev = evalView(node.fen, live, reportWin(report, node))

  const side = !node.mainline
  const best = side && live[0] ? pvSan(node.fen, live[0].pv, 7) : null

  return (
    <div className="coach" data-testid="coach">
      <div className="coach-head">
        {ply && (
          <>
            <GradeIcon grade={ply.grade} size={26} title={null} className={fresh.has(cursor) ? 'reveal' : undefined} />
            <span className="coach-grade" style={{ color: gradeColor(ply.grade) }}>
              {GRADE_LABEL[ply.grade]}
            </span>
          </>
        )}
        <span className="coach-move">{node.uci ? moveLabel(node, tree.rootFen) : 'Starting position'}</span>
        {side && (
          <button type="button" className="btn btn-sm coach-back" onClick={() => review.getState().backToGame()}>
            <Icon name="back" size={16} /> Back to game
          </button>
        )}
        <EvalChip text={ev.text} win={ev.win} className="coach-eval" />
      </div>
      {liveError && side ? (
        <p className="coach-line coach-err" role="alert">
          The engine stopped.
        </p>
      ) : (
        <p className="coach-line">
          {ply?.explanation ??
            (best && best.first ? (
              <>
                <b>{best.first}</b> {best.rest}
              </>
            ) : null)}
        </p>
      )}
    </div>
  )
}
