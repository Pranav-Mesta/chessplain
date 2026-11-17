import { useEffect, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon, Logo } from '../icons/Icon'
import { setTheme, useTheme } from './theme'
import './shell.css'

export interface ShellProps {
  /** Desktop breadcrumb after the wordmark. */
  crumb?: { to: string; label: string }
  /** Mobile back button, shown in place of the wordmark. `onClick` may take over (e.g. history back). */
  back?: { to: string; label: string; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }
  /** Desktop context after the wordmark, in place of a breadcrumb. */
  heading?: ReactNode
  /** Mobile title next to the back button. */
  title?: ReactNode
  actions?: ReactNode
  /** Thin progress line under the bar. */
  busy?: boolean
  /** Determinate progress line under the bar. */
  progress?: { done: number; total: number; label: string } | null
  /** document.title prefix. */
  docTitle?: string
  children: ReactNode
}

function ThemeButton() {
  const [, effective] = useTheme()
  const next = effective === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="tb-btn" aria-label={`Switch to ${next} theme`} onClick={() => setTheme(next)}>
      <Icon name={effective === 'dark' ? 'sun' : 'moon'} />
    </button>
  )
}

/** The two sections: reviewing a loaded game, and the free analysis board. */
function SectionNav({ desktopOnly }: { desktopOnly: boolean }) {
  const { pathname } = useLocation()
  const analysis = pathname.startsWith('/analysis')
  return (
    <nav className={desktopOnly ? 'tb-nav only-d' : 'tb-nav'} aria-label="Sections">
      <Link className="tb-nav-link" to="/" aria-current={analysis ? undefined : 'page'}>
        Review
      </Link>
      <Link className="tb-nav-link" to="/analysis" aria-current={analysis ? 'page' : undefined}>
        Analysis
      </Link>
    </nav>
  )
}

export function Shell({ crumb, back, heading, title, actions, busy, progress, docTitle, children }: ShellProps) {
  useEffect(() => {
    document.title = docTitle ? `${docTitle} · Chessplain` : 'Chessplain'
  }, [docTitle])
  return (
    <>
      <header className="topbar">
        <Link className={back ? 'brand only-d' : 'brand'} to="/">
          <Logo />
          Chessplain
        </Link>
        {back && (
          <Link className="tb-btn tb-back only-m" to={back.to} aria-label={back.label} onClick={back.onClick}>
            <Icon name="back" size={22} />
          </Link>
        )}
        {back && title && <span className="tb-mtitle only-m">{title}</span>}
        <SectionNav desktopOnly={back !== undefined} />
        {crumb && (
          <>
            <span className="tb-sep only-d" />
            <Link className="crumb only-d" to={crumb.to}>
              <Icon name="back" size={16} />
              <span>{crumb.label}</span>
            </Link>
          </>
        )}
        {heading && (
          <>
            <span className="tb-sep only-d" />
            <div className="tb-heading only-d">{heading}</div>
          </>
        )}
        <div className="tb-actions">
          {actions}
          <ThemeButton />
        </div>
        {progress && (
          <div
            className="progress progress-det"
            role="progressbar"
            aria-label={progress.label}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
          >
            <i style={{ transform: `scaleX(${progress.total ? progress.done / progress.total : 0})` }} />
          </div>
        )}
        {busy && !progress && (
          <div className="progress" role="progressbar" aria-label="Loading">
            <i />
          </div>
        )}
      </header>
      <main id="main">{children}</main>
    </>
  )
}
