import { Icon } from '../icons/Icon'
import { ErrorState } from '../feedback/ErrorState'
import { Shell } from './Shell'

/** A route that failed to load (a lazy chunk that didn't arrive) or to render: retry reloads the page. */
export function RouteError() {
  return (
    <Shell docTitle="Something went wrong">
      <ErrorState
        title="This page didn’t load"
        actions={
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            <Icon name="retry" size={18} /> Retry
          </button>
        }
      />
    </Shell>
  )
}
