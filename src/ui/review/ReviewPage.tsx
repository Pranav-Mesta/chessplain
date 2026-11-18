import { decompressFromEncodedURIComponent } from 'lz-string'
import { createElement, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import * as chesscom from '../../core/data/chesscom'
import * as lichess from '../../core/data/lichess'
import { DataError, type GameSummary } from '../../core/data/types'
import { PgnError, parsePgn } from '../../core/tree/pgn'
import { clocksAt, formatClock } from '../../core/tree/clock'
import { sideToMove, type GameTree } from '../../core/tree/tree'
import type { Source } from '../../state/review'
import { chesscomKey, goToLine, lineFromSearch, shareUrl, syncUrl, writeCursor } from '../../state/url'
import { Shell } from '../app/Shell'
import { addReview } from '../load/reviews'
import { ErrorState, RateLimited } from '../feedback/ErrorState'
import { useListStore } from '../games/listStore'
import { Icon } from '../icons/Icon'
import { BoardView } from './BoardView'
import { CoachLine } from './CoachLine'
import { Controls } from './Controls'
import { EvalGraph } from './EvalGraph'
import { gameInfo, material, pgnKey, tabTarget, type GameInfo } from './model'
import { MoveList, MoveStrip } from './MoveList'
import { ReportTab } from './ReportTab'
import { boardTheme } from '../settings/boards'
import { playSound } from './sound'
import { TopMoves } from './TopMoves'
import { useKeys } from './useKeys'
import { review, useReview } from './useReview'
import './review.css'

/* ------------------------------------------------------------------ routes */

type Route =
  | { kind: 'lichess'; id: string; key: string }
  | { kind: 'chesscom'; username: string; id: string; key: string }
  | { kind: 'pgn'; hash: string; key: string }

/** The route a review opens from, as the load page links back to it. */
function routePath(r: Route): string {
  if (r.kind === 'lichess') return `/review/lichess/${r.id}`
  if (r.kind === 'chesscom') return `/review/chesscom/${r.username}/${r.id}`
  return `/review/pgn#${r.hash}`
}

const SITE = { lichess: 'Lichess', chesscom: 'Chess.com' } as const

export function ReviewPage() {
  const { gameId, username } = useParams()
  const { pathname, hash, state } = useLocation()
  const route = useMemo<Route>(() => {
    if (pathname.startsWith('/review/lichess/')) return { kind: 'lichess', id: gameId ?? '', key: `l:${gameId}` }
    if (pathname.startsWith('/review/chesscom/')) {
      const u = (username ?? '').toLowerCase()
      return { kind: 'chesscom', username: u, id: gameId ?? '', key: `c:${u}/${gameId}` }
    }
    const h = hash.replace(/^#/, '')
    return { kind: 'pgn', hash: h, key: `p:${h}` }
  }, [pathname, hash, gameId, username])
  // GameRow passes the list's player; on a chess.com route the URL names them too.
  const listed = (state as { username?: string } | null)?.username
  const from = listed ?? (route.kind === 'chesscom' ? route.username : undefined)
  return <Review key={route.key} route={route} player={from?.toLowerCase()} fromList={listed !== undefined} />
}

/* -------------------------------------------------------------------- boot */

type BootError =
  | { kind: 'not_found' | 'network' }
  | { kind: 'rate_limited'; until: number }
  | { kind: 'unsupported'; variant: string }
  | { kind: 'bad_pgn'; message: string }

type Boot =
  | { phase: 'loading' }
  | { phase: 'error'; error: BootError }
  | { phase: 'ready'; info: GameInfo }

class Unsupported extends Error {
  readonly variant: string
  constructor(variant: string) {
    super(variant)
    this.variant = variant
  }
}

const VARIANT_NAME: Record<string, string> = { chess960: 'Chess960', crazyhouse: 'Crazyhouse', threeCheck: 'Three-check' }
const variantName = (v: string) => VARIANT_NAME[v] ?? v[0]!.toUpperCase() + v.slice(1).replace(/([A-Z])/g, ' $1')

/** A summary already loaded by the game list, so arriving from it costs no request. */
function cachedSummary(site: 'lichess' | 'chesscom', id: string): GameSummary | undefined {
  for (const [k, e] of Object.entries(useListStore.getState().lists)) {
    if (!k.startsWith(`${site}/`)) continue
    const hit = e.games.find((g) => g.id === id)
    if (hit) return hit
  }
  return undefined
}

async function resolveGame(route: Route): Promise<{ tree: GameTree; source: Source; summary: GameSummary | null }> {
  if (route.kind === 'pgn') {
    let text: string | null = null
    try {
      text = decompressFromEncodedURIComponent(route.hash)
    } catch {
      text = null
    }
    if (!text) throw new PgnError('The game in this link is incomplete.')
    let tree: GameTree
    try {
      tree = parsePgn(text)
    } catch (e) {
      throw e instanceof PgnError ? e : new PgnError('The game in this link is incomplete.')
    }
    const variant = tree.headers['Variant']
    if (variant && !/^(standard|from position)$/i.test(variant)) throw new Unsupported(variant)
    return { tree, source: { kind: 'pgn', key: pgnKey(tree) }, summary: null }
  }
  const summary =
    cachedSummary(route.kind, route.id) ??
    (route.kind === 'lichess' ? await lichess.getGame(route.id) : await chesscom.findGame(route.username, route.id))
  if (summary.variant !== 'standard' && summary.variant !== 'fromPosition') throw new Unsupported(summary.variant)
  const tree = parsePgn(summary.pgn)
  const key = route.kind === 'lichess' ? route.id : chesscomKey(route.username, route.id)
  return { tree, source: { kind: route.kind, key }, summary }
}

function bootError(e: unknown): BootError {
  if (e instanceof Unsupported) return { kind: 'unsupported', variant: variantName(e.variant) }
  if (e instanceof PgnError) return { kind: 'bad_pgn', message: e.message }
  if (e instanceof DataError) {
    if (e.code === 'rate_limited') return { kind: 'rate_limited', until: Date.now() + (e.retryAfter ?? 60) * 1000 }
    if (e.code === 'not_found') return { kind: 'not_found' }
    if (e.code === 'unsupported') return { kind: 'unsupported', variant: 'This variant' }
  }
  return { kind: 'network' }
}

/**
 * Resolve the game, load it into the store, put the cursor where the URL says,
 * mirror the cursor into the URL, start the report. Unmount stops and resets.
 */
function useBoot(route: Route, player: string | undefined): [Boot, () => void] {
  const [boot, setBoot] = useState<Boot>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    let unsync: (() => void) | null = null
    void (async () => {
      let game
      try {
        game = await resolveGame(route)
      } catch (e) {
        if (live) setBoot({ phase: 'error', error: bootError(e) })
        return
      }
      if (!live) return
      await review.getState().load(game.tree, game.source)
      if (!live) return
      const s = review.getState()
      if (!s.tree) return
      // The store's tree now includes saved side lines, so a reload inside one lands on it; a shared
      // link into a side line the tree lacks replays it.
      goToLine(review, lineFromSearch(window.location.search))
      const black = player !== undefined && game.summary?.black.name.toLowerCase() === player
      if ((s.orientation === 'black') !== black) s.flip()
      // ?line= now names where the cursor is: nothing, or the deepest valid part, of a broken line.
      writeCursor(review.getState(), window.history)
      unsync = syncUrl(review, window.history)
      const info = gameInfo(game.tree.headers, game.summary)
      addReview({ path: routePath(route), white: info.white.name, black: info.black.name, result: info.result, openedAt: Date.now() })
      setBoot({ phase: 'ready', info })
      void review.getState().startAnalysis()
    })()
    return () => {
      live = false
      unsync?.()
      const s = review.getState()
      s.stopAnalysis()
      s.reset()
    }
  }, [route, player, attempt])
  const retry = useCallback(() => {
    setBoot({ phase: 'loading' })
    setAttempt((a) => a + 1)
  }, [])
  return [boot, retry]
}

/** A failed report or live search: reload the game into a fresh engine, keep the cursor and side lines. */
export async function restartEngine() {
  const s = review.getState()
  const { tree, source, cursor } = s
  if (!tree || !source) return
  await s.load(tree, source)
  review.getState().go(cursor)
  void review.getState().startAnalysis()
}

/* ------------------------------------------------------------------- utils */

export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => globalThis.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const mq = globalThis.matchMedia?.(query)
    if (!mq) return
    const on = () => setM(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return m
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

/** Move and capture sounds for single steps, once the page has had a user gesture. */
export function useMoveSounds() {
  useEffect(
    () =>
      review.subscribe((s, p) => {
        if (s.cursor === p.cursor || !s.tree || !s.settings.sound) return
        const n = s.tree.nodes[s.cursor]
        if (!n || n.parent !== p.cursor) return
        const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
        if (ua && !ua.hasBeenActive) return
        playSound(n.san.includes('x') ? 'capture' : 'move')
      }),
    [],
  )
}

/* ------------------------------------------------------------------ pieces */

const ROLE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }

/** The side's clock at the cursor; the side to move's clock is lit, like a running chess clock. */
function PlayerClock({ color }: { color: 'white' | 'black' }) {
  const seconds = useReview((s) => (s.tree ? clocksAt(s.tree, s.cursor)[color] : undefined))
  const toMove = useReview((s) => (s.tree ? sideToMove(s.tree.nodes[s.cursor]?.fen ?? s.tree.rootFen) === color : false))
  if (seconds === undefined) return null
  return (
    <span className="pclock" data-active={toMove || undefined} data-low={seconds < 20 || undefined}>
      <span className="visually-hidden">{color === 'white' ? 'White' : 'Black'} clock </span>
      {formatClock(seconds)}
    </span>
  )
}

export function PlayerStrip({ color, info }: { color: 'white' | 'black'; info: GameInfo }) {
  const fen = useReview((s) => (s.tree ? s.tree.nodes[s.cursor]?.fen : undefined))
  const rootFen = useReview((s) => s.tree?.rootFen)
  const m = useMemo(() => (fen ? material(fen, rootFen) : null), [fen, rootFen])
  const side = info[color]
  const caps = m ? m[color] : []
  const lead = m ? (color === 'white' ? m.diff : -m.diff) : 0
  const other = color === 'white' ? 'black' : 'white'
  return (
    <div className="pstrip">
      <span className={`pdot ${color}`} aria-hidden="true" />
      <span className="pname">{side.name}</span>
      {side.rating !== undefined && <span className="prating">{side.rating}</span>}
      <span className="pcap cg-wrap" aria-hidden="true">
        {caps.map((r, i) => createElement('piece', { key: i, className: `${ROLE[r]} ${other}` }))}
      </span>
      {lead > 0 && <span className="pdiff">+{lead}</span>}
      <PlayerClock color={color} />
    </div>
  )
}

/* ------------------------------------------------------------------- panel */

const TABS = { review: ['Review', 'Report'], analysis: ['Analysis'] } as const
type Tab = (typeof TABS)[keyof typeof TABS][number]

function PanelError() {
  const analysisError = useReview((s) => s.analysisError)
  const liveError = useReview((s) => s.liveError)
  if (!analysisError && !liveError) return null
  return (
    <div className="perr" role="alert">
      <Icon name="alert" size={18} />
      <span>{analysisError ? 'The analysis stopped.' : 'The engine stopped.'}</span>
      <button type="button" className="btn btn-sm" onClick={() => void restartEngine()}>
        <Icon name="retry" size={16} /> Retry
      </button>
    </div>
  )
}

export function Panel({
  mode = 'review',
  info,
  onCopy,
  onShare,
}: {
  /** 'analysis': the free board, with engine lines and moves but no report. */
  mode?: keyof typeof TABS
  info: GameInfo
  onCopy: () => void
  onShare: (() => void) | null
}) {
  const tabs = TABS[mode]
  const mobile = useMedia('(max-width: 767px)')
  const [tab, setTab] = useState<Tab>(tabs[0])
  const [full, setFull] = useState(false)
  const [drag, setDrag] = useState<number | null>(null)
  const sheet = useRef<HTMLElement>(null)
  const start = useRef<{ y: number; h: number } | null>(null)

  const choose = (t: Tab) => {
    setTab(t)
    setFull(t !== tabs[0])
  }
  const tabEls = useRef<(HTMLButtonElement | null)[]>([])
  // Roving tabindex: arrows, Home and End move between tabs and select; the move keys stay out of it.
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const to = tabTarget(e.key, i, tabs.length)
    if (to === null) return
    e.preventDefault()
    choose(tabs[to]!)
    tabEls.current[to]?.focus()
  }

  // The sheet follows the finger, then settles on the nearer detent.
  const onGrabDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!sheet.current) return
    start.current = { y: e.clientY, h: sheet.current.getBoundingClientRect().height }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onGrabMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current
    if (!s) return
    const h = Math.max(160, Math.min(window.innerHeight - 96, s.h + (s.y - e.clientY)))
    if (Math.abs(s.y - e.clientY) > 4) setDrag(h)
  }
  const onGrabUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current
    start.current = null
    if (!s) return
    if (drag === null) return
    const moved = s.y - e.clientY
    setDrag(null)
    if (Math.abs(moved) > 40) setFull(moved > 0)
  }

  return (
    <section
      ref={sheet}
      className="panel rv-panel"
      data-detent={full ? 'full' : 'half'}
      data-dragging={drag !== null || undefined}
      style={drag !== null ? { height: drag } : undefined}
      aria-label={mode === 'analysis' ? 'Analysis panel' : 'Review panel'}
    >
      <div
        className="grab only-m"
        onPointerDown={onGrabDown}
        onPointerMove={onGrabMove}
        onPointerUp={onGrabUp}
        onPointerCancel={() => {
          start.current = null
          setDrag(null)
        }}
      >
        <button
          type="button"
          className="grab-btn"
          aria-label={full ? 'Collapse panel' : 'Expand panel'}
          aria-expanded={full}
          onClick={() => setFull((f) => !f)}
        />
      </div>
      <div className="tabs" role="tablist" aria-label="Panel" hidden={tabs.length < 2}>
        {tabs.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`tab-${t}`}
            className="tab"
            ref={(el) => void (tabEls.current[i] = el)}
            tabIndex={tab === t ? 0 : -1}
            aria-selected={tab === t}
            aria-controls={`tp-${t}`}
            onClick={() => choose(t)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            {t}
          </button>
        ))}
      </div>
      <PanelError />
      <div
        className={`pbody pbody-${tab.toLowerCase()}`}
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        id={`tp-${tab}`}
        aria-labelledby={tabs.length > 1 ? `tab-${tab}` : undefined}
      >
        {tab === 'Review' && (
          <>
            <CoachLine />
            {mobile && <MoveStrip />}
            <div className="graph-wrap">
              <EvalGraph height={mobile ? 44 : 84} />
            </div>
            <TopMoves />
            <MoveList />
          </>
        )}
        {tab === 'Analysis' && (
          <>
            {mobile && <MoveStrip />}
            <TopMoves />
            <MoveList />
          </>
        )}
        {tab === 'Report' && <ReportTab info={info} onCopy={onCopy} onShare={onShare} />}
      </div>
      <Controls keyMoments={mode === 'review'} />
    </section>
  )
}

/* -------------------------------------------------------------------- page */

function Review({ route, player, fromList }: { route: Route; player: string | undefined; fromList: boolean }) {
  const [boot, retry] = useBoot(route, player)
  const navigate = useNavigate()
  const progress = useReview((s) => s.progress)
  const settings = useReview((s) => s.settings)
  const engine = useReview((s) => s.engineFlavor)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const s = review.getState()
  useKeys(s)
  useMoveSounds()
  useEffect(() => () => void (toastTimer.current && clearTimeout(toastTimer.current)), [])

  const say = (msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2200)
  }
  const link = () => shareUrl(review.getState(), window.location.origin)
  const onCopy = async () => say((await copyText(link())) ? 'Link copied' : 'Couldn’t copy the link')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const listTo =
    route.kind === 'chesscom' ? `/chesscom/${route.username}` : route.kind === 'lichess' && player ? `/lichess/${player}` : '/review'
  // Moves step with replaceState, so the entry's index is the one the page opened on.
  const inApp = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
  const back = inApp
    ? {
        // History back: named after the list only when the game was opened from it.
        to: listTo,
        label: fromList ? 'Games' : 'Back',
        onClick: (e: { preventDefault(): void }) => {
          e.preventDefault()
          void navigate(-1)
        },
      }
    : {
        // Opened directly: up to the game's list (or the load page), in place of this entry.
        to: listTo,
        label: listTo === '/review' ? 'Load' : 'Games',
        onClick: (e: { preventDefault(): void }) => {
          e.preventDefault()
          void navigate(listTo, { replace: true })
        },
      }

  if (boot.phase === 'error') {
    const site = route.kind === 'pgn' ? '' : SITE[route.kind]
    const home = (
      <Link className="btn btn-primary" to="/review">
        Load a game
      </Link>
    )
    const err = boot.error
    let body
    if (err.kind === 'rate_limited') body = <RateLimited site={site} until={err.until} onRetry={retry} />
    else if (err.kind === 'network')
      body = (
        <ErrorState
          title={`Couldn’t reach ${site}`}
          actions={
            <button type="button" className="btn" onClick={retry}>
              <Icon name="retry" size={18} /> Retry
            </button>
          }
        />
      )
    else if (err.kind === 'not_found')
      body = (
        <ErrorState
          title="Game not found"
          line={
            route.kind === 'chesscom'
              ? `${route.username} has no Chess.com game ${route.id} in the last 12 months.`
              : `${site} has no public game ${route.kind === 'lichess' ? route.id : ''}.`
          }
          actions={
            <>
              {home}
              {route.kind === 'chesscom' && (
                <Link className="btn" to={`/chesscom/${route.username}`}>
                  {route.username}’s games
                </Link>
              )}
            </>
          }
        />
      )
    else if (err.kind === 'unsupported') body = <ErrorState title={`${err.variant} isn’t supported`} actions={home} />
    else body = <ErrorState title="This game can’t be read" line={err.kind === 'bad_pgn' ? err.message : undefined} actions={home} />
    return (
      <Shell docTitle="Review" back={back}>
        {body}
      </Shell>
    )
  }

  const info = boot.phase === 'ready' ? boot.info : null
  const title = info ? `${info.white.name} – ${info.black.name}` : undefined
  const flip = (
    <button type="button" className="tb-btn" aria-label="Flip board" onClick={() => review.getState().flip()}>
      <Icon name="flip" />
    </button>
  )
  const actions = (
    <>
      {flip}
      <button
        type="button"
        className="tb-btn only-d"
        aria-label={settings.sound ? 'Mute sounds' : 'Turn sounds on'}
        aria-pressed={settings.sound}
        onClick={() => review.getState().setSetting('sound', !settings.sound)}
      >
        <Icon name={settings.sound ? 'sound' : 'mute'} />
      </button>
      <button type="button" className="tb-btn only-d" aria-label="Copy link" onClick={() => void onCopy()}>
        <Icon name="link" />
      </button>
    </>
  )

  return (
    <Shell
      docTitle={title ?? 'Review'}
      back={back}
      title={title}
      heading={
        info && (
          <>
            <span className="tb-title">{title}</span>
            <span className="tb-sub">{[info.sub, info.result].filter(Boolean).join(' · ')}</span>
          </>
        )
      }
      actions={actions}
      busy={boot.phase === 'loading'}
      progress={progress ? { ...progress, label: 'Analysing' } : null}
    >
      <h1 className="visually-hidden">{title ? `Review: ${title}` : 'Review'}</h1>
      <div className="rv" data-board={boardTheme(settings.boardTheme)} data-engine={engine ?? undefined}>
        <div className="rv-board">
          {info ? <PlayerTop info={info} /> : <div className="pstrip" />}
          {info ? <BoardView /> : <BoardSkeleton />}
          {info ? <PlayerBottom info={info} /> : <div className="pstrip" />}
        </div>
        {info && <Panel info={info} onCopy={() => void onCopy()} onShare={canShare ? () => void navigator.share({ title, url: link() }).catch(() => {}) : null} />}
      </div>
      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">
        {toast && (
          <>
            <Icon name="check" size={18} /> {toast}
          </>
        )}
      </div>
    </Shell>
  )
}

function PlayerTop({ info }: { info: GameInfo }) {
  const o = useReview((s) => s.orientation)
  return <PlayerStrip color={o === 'white' ? 'black' : 'white'} info={info} />
}
function PlayerBottom({ info }: { info: GameInfo }) {
  const o = useReview((s) => s.orientation)
  return <PlayerStrip color={o} info={info} />
}

function BoardSkeleton() {
  return (
    <div className="board board-skel" aria-hidden="true">
      <div className="band-eval" />
      <div className="squares">
        <div className="cg-host skel-squares" />
      </div>
    </div>
  )
}
