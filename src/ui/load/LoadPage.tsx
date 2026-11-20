import { compressToEncodedURIComponent } from 'lz-string'
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { detect } from '../../core/data/detect'
import { USERNAME_RE } from '../../core/data/http'
import { pgnGameCount } from '../../core/tree/pgn'
import { Shell } from '../app/Shell'
import { useListStore } from '../games/listStore'
import { SITE_NAME, isSite, type Site } from '../games/model'
import { Icon } from '../icons/Icon'
import { checkPgn, type PgnCheck } from './pgnCheck'
import { closestRecent, readRecent, type RecentPlayer } from './recent'
import { openedLabel, readReviews, reviewSource, type RecentReview } from './reviews'
import './load.css'

type PgnFailure = Extract<PgnCheck, { ok: false }>

const other = (s: Site): Site => (s === 'chesscom' ? 'lichess' : 'chesscom')

function SiteSwitch({ site, onChange, className }: { site: Site; onChange: (s: Site) => void; className: string }) {
  return (
    <div className={`seg ${className}`} role="group" aria-label="Site">
      {(['chesscom', 'lichess'] as const).map((s) => (
        <button key={s} type="button" aria-pressed={site === s} onClick={() => onChange(s)}>
          {SITE_NAME[s]}
        </button>
      ))}
    </div>
  )
}

/** The PGN as typed, header lines dimmed and the bad move marked. */
function PgnView({ text, mark }: { text: string; mark?: { start: number; end: number } }) {
  const out: ReactNode[] = []
  let at = 0
  for (const line of text.split('\n')) {
    const start = at
    const end = at + line.length
    at = end + 1
    if (/^\s*\[.*\]\s*$/.test(line)) {
      out.push(
        <span key={start} className="tag">
          {line}
          {'\n'}
        </span>,
      )
    } else if (mark && mark.start >= start && mark.end <= end) {
      out.push(
        <span key={start}>
          {line.slice(0, mark.start - start)}
          <mark>{line.slice(mark.start - start, mark.end - start)}</mark>
          {line.slice(mark.end - start)}
          {'\n'}
        </span>,
      )
    } else {
      out.push(
        <span key={start}>
          {line}
          {'\n'}
        </span>,
      )
    }
  }
  return <>{out}</>
}

function ErrMsg({ children }: { children: ReactNode }) {
  return (
    <div className="err-msg" role="alert">
      <Icon name="alert" size={20} />
      <p>{children}</p>
    </div>
  )
}

export function LoadPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const recent = useMemo<RecentPlayer[]>(() => readRecent(), [])
  const reviews = useMemo<RecentReview[]>(() => readReviews().slice(0, 5), [])
  const initialSite = params.get('site')
  const [value, setValue] = useState(() => params.get('q') ?? '')
  const [site, setSite] = useState<Site>(() =>
    isSite(initialSite ?? undefined) ? (initialSite as Site) : (recent[0]?.site ?? 'chesscom'),
  )
  const [ccUser, setCcUser] = useState('')
  const [finding, setFinding] = useState(false)
  const [notFound, setNotFound] = useState<{ site: Site; name: string } | null>(null)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [pgnErr, setPgnErr] = useState<PgnFailure | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const ccField = useRef<HTMLInputElement>(null)
  const loadMore = useListStore((s) => s.loadMore)
  const resetList = useListStore((s) => s.reset)

  const detected = detect(value)
  // Stray leading or trailing newlines ("hikaru\n") don't make a PGN; a newline inside the text does.
  const pgnMode = detected.kind === 'pgn' || value.trim().includes('\n')
  // parsePgn reviews the first game of several: say so.
  const games = useMemo(() => (pgnMode ? pgnGameCount(value) : 1), [pgnMode, value])
  const showSite = !pgnMode && (detected.kind === 'username' || detected.kind === 'empty')
  const isGameLink = !pgnMode && (detected.kind === 'lichessGame' || detected.kind === 'chesscomGame')
  const ccGame = !pgnMode && detected.kind === 'chesscomGame'

  // What the field says now, for a search that finishes later.
  const now = useRef({ value, site })
  const mounted = useRef(true)
  useEffect(() => {
    now.current = { value, site }
  })
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const edit = (v: string) => {
    setValue(v)
    setNotFound(null)
    setInvalid(null)
    setPgnErr(null)
  }

  async function findGames(name: string, on: Site) {
    now.current.site = on
    setFinding(true)
    setNotFound(null)
    try {
      // Always the newest games: a list cached earlier in this visit is fetched again.
      resetList(on, name)
      const e = await loadMore(on, name)
      // The user may have edited the field, switched site or left while this ran.
      const d = detect(now.current.value)
      if (!mounted.current || now.current.site !== on || d.kind !== 'username' || d.value !== name) return
      if (!e.started && e.error?.code === 'not_found') {
        setNotFound({ site: on, name })
        field.current?.focus()
        return
      }
      navigate(`/${on}/${name}`)
    } finally {
      setFinding(false)
    }
  }

  function submit(e?: FormEvent) {
    e?.preventDefault()
    if (finding) return
    if (pgnMode) {
      const check = checkPgn(value)
      if (check.ok) navigate({ pathname: '/review/pgn', hash: compressToEncodedURIComponent(value.trim()) })
      else setPgnErr(check)
      return
    }
    switch (detected.kind) {
      case 'username':
        void findGames(detected.value, site)
        return
      case 'lichessGame':
        navigate(`/review/lichess/${detected.id}`)
        return
      case 'chesscomGame': {
        const u = ccUser.trim().toLowerCase()
        if (!USERNAME_RE.test(u)) {
          ccField.current?.focus()
          if (u) setInvalid('That isn’t a Chess.com username.')
          return
        }
        navigate(`/review/chesscom/${u}/${detected.id}`)
        return
      }
      default:
        if (value.trim()) setInvalid('That isn’t a username, game link or PGN.')
        field.current?.focus()
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (!pgnMode || e.ctrlKey || e.metaKey) {
      e.preventDefault()
      submit()
    }
  }

  // Multi-line pastes go in whole (CRLF normalised) and turn the field into the PGN box.
  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (!text.includes('\n')) return
    e.preventDefault()
    // "hikaru\n" is a username with a stray newline: keep only the name.
    const pasted = text.trim().includes('\n') ? text : text.trim()
    const el = e.currentTarget
    const next = value.slice(0, el.selectionStart) + pasted + value.slice(el.selectionEnd)
    edit(next)
  }

  function editPgn() {
    const at = pgnErr?.mark?.start
    setPgnErr(null)
    requestAnimationFrame(() => {
      const el = field.current
      if (!el) return
      el.focus()
      if (at !== undefined) el.setSelectionRange(at, pgnErr?.mark?.end ?? at)
    })
  }

  const closest = notFound ? closestRecent(notFound.name, recent) : null
  const fieldCls = ['field', pgnMode ? 'pgn' : '', notFound || invalid || pgnErr ? 'err' : ''].filter(Boolean).join(' ')
  const showMain = !notFound && !pgnErr

  return (
    <Shell busy={finding}>
      <div className="load">
        <h1>Review a game</h1>
        <form onSubmit={submit} noValidate>
          {pgnErr ? (
            <div className={fieldCls}>
              <div className="pgnview" onClick={editPgn}>
                <PgnView text={value} mark={pgnErr.mark} />
              </div>
            </div>
          ) : (
            <div className={fieldCls}>
              {!pgnMode && <Icon name="search" />}
              <label className="visually-hidden" htmlFor="q">
                Username, game link or PGN
              </label>
              <textarea
                id="q"
                ref={field}
                className="q"
                rows={1}
                wrap={pgnMode ? 'soft' : 'off'}
                value={value}
                placeholder="Username, game link or PGN"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint={pgnMode ? 'enter' : 'go'}
                aria-invalid={notFound || invalid ? true : undefined}
                onChange={(e) => edit(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                autoFocus={params.has('q')}
              />
              {showSite && (
                <SiteSwitch
                  className="only-d"
                  site={site}
                  onChange={(s) => {
                    setSite(s)
                    setNotFound(null)
                  }}
                />
              )}
            </div>
          )}
          {showSite && (
            <SiteSwitch
              className="full only-m site-m"
              site={site}
              onChange={(s) => {
                setSite(s)
                setNotFound(null)
              }}
            />
          )}

          {ccGame && (
            <div className="field field-sm">
              <label className="visually-hidden" htmlFor="ccu">
                Chess.com username
              </label>
              <input
                id="ccu"
                ref={ccField}
                className="q"
                value={ccUser}
                placeholder="Chess.com username"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="go"
                onChange={(e) => {
                  setCcUser(e.target.value)
                  setInvalid(null)
                }}
              />
            </div>
          )}

          {notFound && (
            <>
              <ErrMsg>
                No {SITE_NAME[notFound.site]} player called {notFound.name}.
              </ErrMsg>
              <div className="load-row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const s = other(notFound.site)
                    setSite(s)
                    void findGames(notFound.name, s)
                  }}
                >
                  Search {SITE_NAME[other(notFound.site)]}
                </button>
                {closest && (
                  <Link className="btn" to={`/${closest.site}/${closest.name}`} state={{ fresh: true }}>
                    {closest.name} <Icon name="arrow" size={16} />
                  </Link>
                )}
              </div>
            </>
          )}

          {invalid && <ErrMsg>{invalid}</ErrMsg>}

          {pgnErr && (
            <>
              <ErrMsg>{pgnErr.message}</ErrMsg>
              <div className="load-row">
                {pgnErr.legal && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      navigate({ pathname: '/review/pgn', hash: compressToEncodedURIComponent(pgnErr.legal!.pgn) })
                    }
                  >
                    Review moves 1–{pgnErr.legal.moves}
                  </button>
                )}
                <button type="button" className="btn" onClick={editPgn}>
                  Edit PGN
                </button>
                <button type="button" className="btn btn-ghost only-d" onClick={() => edit('')}>
                  Clear
                </button>
              </div>
            </>
          )}

          {showMain && (
            <div className="load-row">
              <button type="submit" className="btn btn-primary btn-lg" aria-busy={finding} disabled={finding}>
                {pgnMode || isGameLink ? 'Review' : 'Find games'} <Icon name="arrow" size={18} />
              </button>
              {games > 1 && (
                <span className="load-note" role="status">
                  First of {games} games
                </span>
              )}
            </div>
          )}
        </form>

        {!pgnMode && recent.length > 0 && (
          <section className="recent" aria-labelledby="recent-h">
            <h2 id="recent-h">Recent players</h2>
            <ul className="chips">
              {recent.map((r) => (
                <li key={`${r.site}/${r.name}`}>
                  <Link className="chip" to={`/${r.site}/${r.name}`} state={{ fresh: true }}>
                    {r.name} <small>{SITE_NAME[r.site]}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!pgnMode && reviews.length > 0 && (
          <section className="cont" aria-labelledby="cont-h">
            <h2 id="cont-h">Continue</h2>
            <ul>
              {reviews.map((r) => (
                <li key={r.path}>
                  <Link className="crow" to={r.path}>
                    <span className="ct">
                      <span className="t">
                        {r.white} – {r.black}
                      </span>
                      <span className="s">{[reviewSource(r.path), openedLabel(r.openedAt)].join(' · ')}</span>
                    </span>
                    {r.result && <span className="cres">{r.result}</span>}
                    <Icon name="arrow" size={18} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Shell>
  )
}
