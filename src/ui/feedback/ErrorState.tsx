import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons/Icon'
import './feedback.css'

export interface ErrorStateProps {
  title: string
  line?: ReactNode
  actions?: ReactNode
  /** 0–1: the draining line under the text (rate limits). */
  drain?: number
  /** Text that screen readers hear as it changes. */
  live?: boolean
}

/** State block: heading, one line, optional draining line, action buttons. */
export function ErrorState({ title, line, actions, drain, live }: ErrorStateProps) {
  return (
    <section className="state" aria-labelledby="state-title">
      <h2 id="state-title">{title}</h2>
      {line && (
        <p aria-live={live ? 'polite' : undefined} aria-atomic={live ? true : undefined}>
          {line}
        </p>
      )}
      {drain !== undefined && (
        <div className="drain" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, drain))})` }} />
        </div>
      )}
      {actions && <div className="acts">{actions}</div>}
    </section>
  )
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export interface RateLimitedProps {
  site: string
  /** ms timestamp when retrying is allowed */
  until: number
  /** 'October' when the month being fetched is known */
  month?: string | null
  onRetry: () => void
}

/** Countdown from Retry-After, then retries by itself; "Retry now" is always there. */
export function RateLimited({ site, until, month, onRetry }: RateLimitedProps) {
  const [now, setNow] = useState(() => Date.now())
  const total = useRef(Math.max(1, until - Date.now()))
  const retry = useRef(onRetry)
  useEffect(() => {
    retry.current = onRetry
  }, [onRetry])
  useEffect(() => {
    total.current = Math.max(1, until - Date.now())
    let fired = false
    const tick = () => {
      const t = Date.now()
      setNow(t)
      if (!fired && t >= until) {
        fired = true
        retry.current()
      }
    }
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [until])
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  return (
    <ErrorState
      title={`${site} is limiting requests`}
      line={`Trying ${month ? `${month} ` : ''}again in ${clock(left)}.`}
      live
      drain={(until - now) / total.current}
      actions={
        <button type="button" className="btn" onClick={onRetry}>
          <Icon name="retry" size={18} /> Retry now
        </button>
      }
    />
  )
}
