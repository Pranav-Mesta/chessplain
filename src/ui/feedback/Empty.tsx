import type { ReactNode } from 'react'
import { ErrorState } from './ErrorState'

/** Empty results: same state block, no alarm. */
export function Empty({ title, line, actions }: { title: string; line?: ReactNode; actions?: ReactNode }) {
  return <ErrorState title={title} line={line} actions={actions} />
}
