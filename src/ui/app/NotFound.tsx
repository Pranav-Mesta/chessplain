import { Link } from 'react-router'
import { ErrorState } from '../feedback/ErrorState'
import { Shell } from './Shell'

export function NotFound() {
  return (
    <Shell docTitle="Page not found">
      <ErrorState
        title="Page not found"
        line="There’s nothing at this address."
        actions={
          <Link className="btn btn-primary" to="/review">
            Review a game
          </Link>
        }
      />
    </Shell>
  )
}
