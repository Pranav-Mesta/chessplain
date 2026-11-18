import type { EvalView } from './model'

/** The board's left band: White's share fills from White's side; the number sits on the leading side. */
export function EvalBar({ view, orientation }: { view: EvalView & { pending?: boolean }; orientation: 'white' | 'black' }) {
  const whiteLeads = view.win >= 50
  // The number sits on the side that is ahead, inside its colour.
  const atBottom = whiteLeads === (orientation === 'white')
  return (
    <div
      className="band-eval"
      data-flipped={orientation === 'black' || undefined}
      data-pending={view.pending || undefined}
      aria-hidden="true"
    >
      <div className="eval-w" style={{ height: `${view.win.toFixed(1)}%` }} />
      {view.text && (
        <span className={`eval-num ${atBottom ? 'at-bottom' : 'at-top'} ${whiteLeads ? 'on-white' : 'on-black'}`}>
          {view.text}
        </span>
      )}
    </div>
  )
}
