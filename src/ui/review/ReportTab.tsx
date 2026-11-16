import type { Grade } from '../../core/grade/grade'
import { GRADE_LABEL, GradeIcon } from '../icons/grades'
import { Icon } from '../icons/Icon'
import { EvalGraph } from './EvalGraph'
import type { GameInfo } from './model'
import { useReview } from './useReview'

const ORDER: Grade[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']

function Side({ color, name, info, accuracy, rating, done }: {
  color: 'white' | 'black'
  name: string
  info: GameInfo
  accuracy: number | undefined
  rating: number | null | undefined
  done: boolean
}) {
  const real = info[color].rating
  return (
    <div>
      <div className="acc-name">
        <span className={`pdot ${color}`} aria-hidden="true" />
        <span>{name}</span>
      </div>
      <div className="acc-num" data-testid={`accuracy-${color}`}>
        {done && accuracy !== undefined ? (
          <>
            {Math.round(accuracy)}
            <small>%</small>
          </>
        ) : (
          '–'
        )}
      </div>
      <div className="acc-lbl">Accuracy</div>
      {done && rating != null && (
        <div className="acc-rating" data-testid={`rating-${color}`}>
          <b>{rating}</b> game rating
          {real !== undefined && <span className="acc-real">{real} rated</span>}
        </div>
      )}
    </div>
  )
}

/** Accuracy and game rating per side, the eval graph, grade counts and the report link. */
export function ReportTab({ info, onCopy, onShare }: { info: GameInfo; onCopy: () => void; onShare: (() => void) | null }) {
  const report = useReview((s) => s.report)
  const done = report?.complete ?? false
  return (
    <div className="rep">
      <div className="acc">
        <Side color="white" name={info.white.name} info={info} accuracy={report?.accuracy.white} rating={report?.rating.white} done={done} />
        <Side color="black" name={info.black.name} info={info} accuracy={report?.accuracy.black} rating={report?.rating.black} done={done} />
      </div>
      <div className="only-d">
        <EvalGraph height={72} />
      </div>
      <table className="gtable">
        <thead>
          <tr>
            <th>
              <span className="visually-hidden">Grade</span>
            </th>
            <th>White</th>
            <th>Black</th>
          </tr>
        </thead>
        <tbody>
          {ORDER.map((g) => {
            const w = report?.counts.white[g] ?? 0
            const b = report?.counts.black[g] ?? 0
            return (
              <tr key={g}>
                <td>
                  <span className="gn">
                    <GradeIcon grade={g} size={18} title={null} />
                    {GRADE_LABEL[g]}
                  </span>
                </td>
                <td className={w ? '' : 'z'}>{w}</td>
                <td className={b ? '' : 'z'}>{b}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="rep-actions">
        <button type="button" className="btn btn-primary" onClick={onCopy}>
          <Icon name="link" size={18} /> Copy report link
        </button>
        {onShare && (
          <button type="button" className="btn" onClick={onShare}>
            <Icon name="share" size={18} /> Share
          </button>
        )}
      </div>
    </div>
  )
}
