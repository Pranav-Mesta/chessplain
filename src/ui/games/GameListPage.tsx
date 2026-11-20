import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { NotFound } from '../app/NotFound'
import { Shell } from '../app/Shell'
import { Empty } from '../feedback/Empty'
import { ErrorState, RateLimited } from '../feedback/ErrorState'
import { Icon } from '../icons/Icon'
import { Filters } from './Filters'
import { GameRow } from './GameRow'
import { EMPTY_ENTRY, listKey, useListStore, type ListEntry } from './listStore'
import {
  NO_FILTERS,
  SITE_NAME,
  countLabel,
  cursorMonth,
  filterGames,
  filtersToParams,
  groupByMonth,
  hasFilters,
  isSite,
  parseFilters,
  profileUrl,
  type Filters as FilterValues,
  type Site,
} from './model'
import './games.css'

export function GameListPage() {
  const { site, username = '' } = useParams()
  if (!isSite(site) || username === '') return <NotFound />
  const name = username.toLowerCase()
  return <GameList key={listKey(site, name)} site={site} username={name} />
}

const MAX_DRY = 3

const other = (s: Site): Site => (s === 'chesscom' ? 'lichess' : 'chesscom')

function GameList({ site, username }: { site: Site; username: string }) {
  const key = listKey(site, username)
  const entry: ListEntry = useListStore((s) => s.lists[key]) ?? EMPTY_ENTRY
  const loadMore = useListStore((s) => s.loadMore)
  const more = useCallback(() => void loadMore(site, username), [loadMore, site, username])

  // Opened from the load page (a recent player): drop the cached list so new games show. The flag is
  // cleared from history at once, so Back from a review still finds the cached list and its scroll.
  const location = useLocation()
  const navigate = useNavigate()
  const fresh = (location.state as { fresh?: boolean } | null)?.fresh === true
  useEffect(() => {
    if (!fresh) return
    useListStore.getState().reset(site, username)
    navigate({ search: location.search, hash: location.hash }, { replace: true, state: null, preventScrollReset: true })
    // Only the flag matters here; the URL parts are read as they are now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh])

  // First visit, or a stale non-rate-limit failure: fetch. Cached lists render as they are.
  useEffect(() => {
    const e = useListStore.getState().lists[key]
    if (!e || (!e.loading && ((!e.started && !e.error) || (e.error && e.error.code !== 'rate_limited')))) more()
  }, [key, more])

  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(params), [params])
  const setFilters = (f: FilterValues) =>
    setParams(filtersToParams(f, params), { replace: true, preventScrollReset: true })
  const visible = useMemo(() => filterGames(entry.games, filters, username), [entry.games, filters, username])
  const groups = useMemo(() => groupByMonth(visible), [visible])

  // Pages in a row that added no visible rows. After MAX_DRY the scroll stops fetching on its own
  // (a filter that matches nothing would otherwise walk back month after month) and a button takes over.
  // Counted during render (state adjusted while rendering), not in an effect: the commit that shows
  // the MAX_DRY-th dry page must already be paused, or its observer can fetch one page more.
  const filterKey = params.toString()
  const [dryTrack, setDryTrack] = useState({ games: entry.games.length, visible: visible.length, filterKey, dry: 0 })
  let dry = dryTrack.dry
  if (dryTrack.games !== entry.games.length || dryTrack.visible !== visible.length || dryTrack.filterKey !== filterKey) {
    if (dryTrack.filterKey !== filterKey) dry = 0
    else if (entry.games.length > dryTrack.games) dry = visible.length > dryTrack.visible ? 0 : dry + 1
    setDryTrack({ games: entry.games.length, visible: visible.length, filterKey, dry })
  }
  const paused = dry >= MAX_DRY

  // Infinite scroll: a sentinel below the rows asks for the next page as it nears the viewport.
  const sentinel = useRef<HTMLDivElement>(null)
  const hasMore = entry.started && !entry.done && !entry.error
  const canMore = hasMore && !entry.loading && !paused
  useEffect(() => {
    const el = sentinel.current
    if (!canMore || !el) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more(), {
      rootMargin: '0px 0px 600px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [canMore, entry.games.length, more])

  const siteName = SITE_NAME[site]
  const err = entry.error
  const otherSite = other(site)

  const failure = err ? (
    err.code === 'rate_limited' ? (
      <RateLimited site={siteName} until={entry.retryAt ?? Date.now()} month={cursorMonth(entry.cursor)} onRetry={more} />
    ) : err.code === 'not_found' ? (
      <ErrorState
        title={`No ${siteName} player called ${username}`}
        actions={
          <>
            <Link className="btn" to={`/${otherSite}/${username}`}>
              Search {SITE_NAME[otherSite]}
            </Link>
            <Link className="btn" to={`/review?${new URLSearchParams({ q: username, site })}`}>
              Edit username
            </Link>
          </>
        }
      />
    ) : (
      <ErrorState
        title={`Couldn’t reach ${siteName}`}
        actions={
          <button type="button" className="btn" onClick={more}>
            <Icon name="retry" size={18} /> Retry
          </button>
        }
      />
    )
  ) : null

  const ext = (
    <a
      className="tb-btn only-m"
      href={profileUrl(site, username)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open on ${siteName}`}
    >
      <Icon name="ext" />
    </a>
  )

  let body
  if (!entry.started && err?.code === 'not_found') {
    body = failure
  } else {
    const empty = entry.started && visible.length === 0 && (entry.done || paused)
    body = (
      <div className="lp">
        <div className="lp-head">
          <h1>{username}</h1>
          <a
            className="site only-d"
            href={profileUrl(site, username)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${username} on ${siteName}`}
          >
            {siteName} <Icon name="ext" size={14} />
          </a>
        </div>
        {entry.started && (
          <Filters
            site={site}
            value={filters}
            onChange={setFilters}
            count={countLabel(visible, !!err && !entry.done)}
          />
        )}
        {entry.started && entry.games.length === 0 && entry.done ? (
          <Empty
            title={`${username} has no games on ${siteName}`}
            actions={
              <Link className="btn" to={`/${otherSite}/${username}`}>
                Search {SITE_NAME[otherSite]}
              </Link>
            }
          />
        ) : empty && hasFilters(filters) ? (
          <Empty
            title="No games match these filters"
            actions={
              <button type="button" className="btn" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </button>
            }
          />
        ) : (
          entry.started && (
            <div className="tbl" aria-busy={entry.loading}>
              <div className="th only-d" aria-hidden="true">
                <span />
                <span>Opponent</span>
                <span>You</span>
                <span>Opening</span>
                <span>Time</span>
                <span>Moves</span>
                <span>Date</span>
                <span />
              </div>
              {groups.map((m) => (
                <section key={m.key} aria-labelledby={`m-${m.key}`}>
                  <h2 className="month" id={`m-${m.key}`}>
                    {m.label}
                  </h2>
                  {m.games.map((g) => (
                    <GameRow key={g.id} game={g} username={username} />
                  ))}
                </section>
              ))}
            </div>
          )
        )}
        {paused && hasMore && (
          <div className="more">
            <button type="button" className="btn" disabled={entry.loading} aria-busy={entry.loading} onClick={more}>
              Load more
            </button>
          </div>
        )}
        {failure}
        <div ref={sentinel} className="sentinel" aria-hidden="true" />
      </div>
    )
  }

  return (
    <Shell
      docTitle={username}
      crumb={{ to: '/review', label: 'Load' }}
      back={{ to: '/review', label: 'Load' }}
      title={username}
      actions={ext}
      busy={entry.loading}
    >
      {body}
    </Shell>
  )
}
