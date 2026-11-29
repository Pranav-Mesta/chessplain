import { Icon } from '../icons/Icon'
import { review, useReview } from './useReview'

/**
 * The board's own controls, in a column at its top-left corner (tablet and desktop): edit the
 * position (analysis only) and flip, then sound and copy link. Each is a 44px target with its
 * name shown on hover and keyboard focus. Phones keep edit and flip in the header instead.
 */
export function BoardTools({ onEdit, onCopy }: { onEdit?: () => void; onCopy: () => void }) {
  const sound = useReview((s) => s.settings.sound)
  return (
    <div className="rv-tools" role="group" aria-label="Board tools">
      {onEdit && (
        <button type="button" className="tool" aria-label="Edit position" data-tip="Edit position" onClick={onEdit}>
          <Icon name="edit" />
        </button>
      )}
      <button type="button" className="tool" aria-label="Flip board" data-tip="Flip board" onClick={() => review.getState().flip()}>
        <Icon name="flip" />
      </button>
      <span className="tools-sep" aria-hidden="true" />
      <button
        type="button"
        className="tool"
        aria-label="Sound"
        aria-pressed={sound}
        data-tip={sound ? 'Sound on' : 'Sound off'}
        onClick={() => review.getState().setSetting('sound', !sound)}
      >
        <Icon name={sound ? 'sound' : 'mute'} />
      </button>
      <button type="button" className="tool" aria-label="Copy link" data-tip="Copy link" onClick={onCopy}>
        <Icon name="link" />
      </button>
    </div>
  )
}
