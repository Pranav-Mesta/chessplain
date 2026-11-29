import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon, Logo, type IconName } from '../icons/Icon'
import './shell.css'

export interface ShellProps {
  /** Breadcrumb at the start of the desktop header. */
  crumb?: { to: string; label: string }
  /** Mobile back button, shown in place of the menu. `onClick` may take over (e.g. history back). */
  back?: { to: string; label: string; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }
  /** Desktop header context, after the breadcrumb. */
  heading?: ReactNode
  /** Mobile title next to the back button. */
  title?: ReactNode
  actions?: ReactNode
  /** Thin progress line under the header. */
  busy?: boolean
  /** Determinate progress line under the header. */
  progress?: { done: number; total: number; label: string } | null
  /** document.title prefix. */
  docTitle?: string
  children: ReactNode
}

/* ------------------------------------------------------------- sections */

type Section = { to: string; label: string; icon: IconName; match: (path: string) => boolean }

/** Analysis first: it is the home screen. Review covers loading, game lists and reviews. */
const SETTINGS: Section = { to: '/settings', label: 'Settings', icon: 'settings', match: (p) => p.startsWith('/settings') }

function NavItem({ s, here, onNavigate }: { s: Section; here: boolean; onNavigate?: () => void }) {
  return (
    <Link className="sn-item" to={s.to} aria-current={here ? 'page' : undefined} onClick={onNavigate}>
      <span className="sn-icon">
        <Icon name={s.icon} />
      </span>
      <span className="sn-label">{s.label}</span>
    </Link>
  )
}

const SECTIONS: Section[] = [
  { to: '/', label: 'Analysis', icon: 'analysis', match: (p) => p === '/' || p.startsWith('/analysis') },
  {
    to: '/review',
    label: 'Review',
    icon: 'review',
    match: (p) => p.startsWith('/review') || /^\/(chesscom|lichess)\/[^/]+\/?$/.test(p),
  },
]

/** The side navigation: a rail on tablets and laptops, a full sidebar on wide screens, a drawer on phones. */
function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  return (
    <nav className="sn" aria-label="Sections">
      <Link className="sn-brand" to="/" aria-label="Chessplain" onClick={onNavigate}>
        <Logo size={24} />
        <span className="sn-word">Chessplain</span>
      </Link>
      <ul className="sn-list">
        {SECTIONS.map((s) => (
          <li key={s.to}>
            <NavItem s={s} here={s.match(pathname)} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
      <div className="sn-foot">
        <NavItem s={SETTINGS} here={SETTINGS.match(pathname)} onNavigate={onNavigate} />
      </div>
    </nav>
  )
}

/** Phones: the same navigation in a modal drawer from the left. */
function NavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    // The drawer itself takes focus on opening, not its first link: phones draw a focus ring
    // round whatever is focused, and the logo would open ringed. Tab still reaches the links.
    if (open && !d.open) {
      d.showModal()
      d.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-label="Menu"
      tabIndex={-1}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <SideNav onNavigate={onClose} />
    </dialog>
  )
}

/* ---------------------------------------------------------------- shell */

export function Shell({ crumb, back, heading, title, actions, busy, progress, docTitle, children }: ShellProps) {
  useEffect(() => {
    document.title = docTitle ? `${docTitle} · Chessplain` : 'Chessplain'
  }, [docTitle])
  const { pathname } = useLocation()
  const [menu, setMenu] = useMenu(pathname)
  // Desktop shows the header only when it has something to say.
  const bare = !crumb && !heading && !actions && !busy && !progress

  return (
    <div className="app">
      <div className="app-nav">
        <SideNav />
      </div>
      <div className="app-main">
        <header className="topbar" data-bare={bare || undefined}>
          {back ? (
            <Link className="tb-btn tb-back only-m" to={back.to} aria-label={back.label} onClick={back.onClick}>
              <Icon name="back" size={22} />
            </Link>
          ) : (
            <button
              type="button"
              className="tb-btn tb-menu only-m"
              aria-label="Menu"
              aria-haspopup="dialog"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Icon name="menu" size={22} />
            </button>
          )}
          {back && title ? (
            <span className="tb-mtitle only-m">{title}</span>
          ) : (
            !back && (
              <Link className="brand only-m" to="/">
                <Logo />
                Chessplain
              </Link>
            )
          )}
          {crumb && (
            <Link className="crumb only-d" to={crumb.to}>
              <Icon name="back" size={16} />
              <span>{crumb.label}</span>
            </Link>
          )}
          {crumb && heading && <span className="tb-sep only-d" />}
          {heading && <div className="tb-heading only-d">{heading}</div>}
          <div className="tb-actions">{actions}</div>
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
      </div>
      <NavDrawer open={menu} onClose={() => setMenu(false)} />
    </div>
  )
}

/** Drawer state, closed again whenever the route changes. */
function useMenu(pathname: string): [boolean, (open: boolean) => void] {
  const [state, setState] = useState({ pathname, open: false })
  return [state.pathname === pathname && state.open, (open) => setState({ pathname, open })]
}
