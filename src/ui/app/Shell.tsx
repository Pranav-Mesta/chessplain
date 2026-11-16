import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, Logo } from '../icons/Icon'
import { setTheme, useTheme } from './theme'
import './shell.css'

export interface ShellProps {
  /** Desktop breadcrumb after the wordmark. */
  crumb?: { to: string; label: string }
  /** Mobile back button, shown in place of the wordmark. */
  back?: { to: string; label: string }
  /** Mobile title next to the back button. */
  title?: ReactNode
  actions?: ReactNode
  /** Thin progress line under the bar. */
  busy?: boolean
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

export function Shell({ crumb, back, title, actions, busy, docTitle, children }: ShellProps) {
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
          <Link className="tb-btn tb-back only-m" to={back.to} aria-label={back.label}>
            <Icon name="back" size={22} />
          </Link>
        )}
        {back && title && <span className="tb-mtitle only-m">{title}</span>}
        {crumb && (
          <>
            <span className="tb-sep only-d" />
            <Link className="crumb only-d" to={crumb.to}>
              <Icon name="back" size={16} />
              <span>{crumb.label}</span>
            </Link>
          </>
        )}
        <div className="tb-actions">
          {actions}
          <ThemeButton />
        </div>
        {busy && (
          <div className="progress" role="progressbar" aria-label="Loading">
            <i />
          </div>
        )}
      </header>
      <main id="main">{children}</main>
    </>
  )
}
