import { createStore, type StoreApi } from 'zustand/vanilla'
import { createEngine as realCreateEngine, type EngineClient, type EngineLine } from '../core/engine/engine'
import { MIN_DEPTH, analyseGame, type GameReport } from '../core/report/analyse'
import { cache, type SavedLines } from '../core/report/cache'
import { KEY_GRADES } from '../core/grade/keys'
import {
  ROOT,
  addMove,
  deleteLine as deleteLineFrom,
  mainline,
  mergeUserLines,
  nav,
  type GameTree,
  type NodeId,
} from '../core/tree/tree'

/** Where the tree came from. 'analysis' is the free board: no report, nothing saved, moves extend the main line. */
export type Source = { kind: 'lichess' | 'chesscom' | 'pgn' | 'analysis'; key: string }

export interface Settings {
  depth: number
  sound: boolean
  boardTheme: string
}

export interface ReviewState {
  source: Source | null
  tree: GameTree | null
  cursor: NodeId
  report: GameReport | null
  /** {done,total} while the full report runs, null when idle */
  progress: { done: number; total: number } | null
  /** engine lines for the cursor (report lines, or live engine output) */
  live: EngineLine[]
  orientation: 'white' | 'black'
  showTopMoves: boolean
  settings: Settings
  /** message of the last failed report run, cleared when a new one starts */
  analysisError: string | null
  /** message of the last failed live search, cleared by the next successful live result */
  liveError: string | null
  /** which Stockfish build the loaded game runs on; null before the first load */
  engineFlavor: EngineClient['flavor'] | null
}

export interface ReviewActions {
  /** Resolves once side lines saved for this game have been merged in. */
  load(tree: GameTree, source: Source): Promise<void>
  go(id: NodeId): void
  back(): void
  forward(): void
  nextSibling(): void
  prevSibling(): void
  start(): void
  end(): void
  /** Adds the move after the cursor (or reuses the existing child) and goes to it. Illegal moves are ignored. */
  play(uci: string): void
  deleteLine(id: NodeId): void
  backToGame(): void
  nextKeyMoment(): void
  prevKeyMoment(): void
  flip(): void
  toggleTopMoves(): void
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void
  /** Resolves when the run ends (finished, stopped or failed). */
  startAnalysis(): Promise<void>
  stopAnalysis(): void
  reset(): void
}

export type ReviewStore = ReviewState & ReviewActions

export interface ReviewOptions {
  createEngine: () => EngineClient
  /** Engines a report runs on at once, the live engine included (see analysisEngines). Default 1. */
  analysisEngines?: number
  /** Defaults to globalThis.localStorage (may be unavailable); null disables persistence. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  /** Debounce for saving side lines. Default 300ms; each play/deleteLine restarts the timer. */
  saveDelayMs?: number
  /**
   * Where the page signals it is going away (pagehide, visibilitychange to hidden): a pending
   * side line save is written then, to IndexedDB and, since a write started while the page
   * unloads may never commit, synchronously to `session`. Defaults to window, document and
   * sessionStorage; null to ignore.
   */
  page?: PageEvents | null
}

export interface PageEvents {
  window: Pick<EventTarget, 'addEventListener'>
  document: Pick<EventTarget, 'addEventListener'> & { readonly visibilityState: string }
  session: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
}

/** sessionStorage key of side lines written as the page went away: { key, tree } */
export const UNSAVED_KEY = 'chessplain:unsaved-lines'

function defaultPage(): PageEvents | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  let session: PageEvents['session'] = null
  try {
    session = window.sessionStorage
  } catch {
    session = null
  }
  return { window, document, session }
}

export const SETTINGS_KEY = 'chessplain:settings'


export const gameKey = (s: Source) => `${s.kind}:${s.key}`

function defaultDepth(): number {
  return globalThis.crossOriginIsolated === true ? 16 : 12
}

function getStorage(opt: ReviewOptions['storage']): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (opt !== undefined) return opt
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function readSaved(storage: Pick<Storage, 'getItem'> | null): Partial<Settings> {
  if (!storage) return {}
  try {
    const raw = storage.getItem(SETTINGS_KEY)
    if (!raw) return {}
    const o = JSON.parse(raw) as Record<string, unknown>
    const out: Partial<Settings> = {}
    if (typeof o.depth === 'number' && Number.isInteger(o.depth) && o.depth > 0) out.depth = Math.max(MIN_DEPTH, o.depth)
    if (typeof o.sound === 'boolean') out.sound = o.sound
    if (typeof o.boardTheme === 'string') out.boardTheme = o.boardTheme
    return out
  } catch {
    return {}
  }
}

const mainlineUcis = (t: GameTree) => mainline(t).map((m) => m.uci).join(' ')

/** Nearest mainline node at or above `id`. */
function branchPoint(tree: GameTree, id: NodeId): NodeId {
  let cur = id
  for (;;) {
    const n = tree.nodes[cur]
    if (!n || n.mainline || n.parent === null) return cur
    cur = n.parent
  }
}

export function createReviewStore(opts: ReviewOptions): StoreApi<ReviewStore> {
  const storage = getStorage(opts.storage)
  const saved = readSaved(storage)
  const saveDelay = opts.saveDelayMs ?? 300

  let engine: EngineClient | null = null
  let analysis: AbortController | null = null
  /** settlement (incl. final cache write) of the latest report run; never rejects */
  let lastRun: Promise<void> = Promise.resolve()
  let loadToken = 0
  let liveToken = 0
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let pendingSave: { key: string; tree: GameTree; at: number } | null = null

  const initial = (): ReviewState => ({
    source: null,
    tree: null,
    cursor: ROOT,
    report: null,
    progress: null,
    live: [],
    orientation: 'white',
    showTopMoves: true,
    settings: { depth: defaultDepth(), sound: true, boardTheme: 'default', ...saved },
    analysisError: null,
    liveError: null,
    engineFlavor: null,
  })

  const store = createStore<ReviewStore>()((set, get) => {
    // ---- side line persistence ------------------------------------------
    // A reload or a closed tab right after a move must not lose it: as the page goes away the
    // pending save is also copied to the session (an IndexedDB write started then may never
    // commit). Every save carries a stamp; the copy is dropped once IndexedDB holds that save
    // or a newer one, and a load uses it only when it is newer than what IndexedDB holds.
    const page = opts.page === undefined ? defaultPage() : opts.page
    type Unsaved = { key: string; tree: GameTree; at: number }
    const readUnsaved = (): Unsaved | null => {
      try {
        const raw = page?.session?.getItem(UNSAVED_KEY)
        if (!raw) return null
        const p = JSON.parse(raw) as Partial<Unsaved>
        return typeof p.key === 'string' && typeof p.at === 'number' && p.tree?.nodes ? (p as Unsaved) : null
      } catch {
        return null
      }
    }
    const dropUnsaved = (key: string, upTo: number) => {
      const u = readUnsaved()
      if (!u || (u.key === key && u.at <= upTo)) {
        try {
          page?.session?.removeItem(UNSAVED_KEY)
        } catch {
          // blocked: a stale copy loses to the newer stamp in IndexedDB anyway
        }
      }
    }
    const flushSave = () => {
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = null
      const p = pendingSave
      pendingSave = null
      if (p)
        void cache
          .putLines(p.key, p.tree, p.at)
          .then(() => dropUnsaved(p.key, p.at))
          .catch(() => {})
    }
    const leaving = () => {
      const p = pendingSave
      if (!p) return
      try {
        page?.session?.setItem(UNSAVED_KEY, JSON.stringify(p))
      } catch {
        // full or blocked: IndexedDB may still get it
      }
      flushSave()
    }
    page?.window.addEventListener('pagehide', leaving)
    page?.document.addEventListener('visibilitychange', () => {
      if (page.document.visibilityState === 'hidden') leaving()
    })
    /**
     * Side lines for `key` copied to the session as the page last went away, when newer than
     * the IndexedDB copy stamped `savedAt` (then moved into IndexedDB); a copy for `key` is
     * dropped either way.
     */
    const takeUnsaved = (key: string, savedAt: number): GameTree | undefined => {
      const u = readUnsaved()
      if (!u || u.key !== key) return undefined
      if (u.at <= savedAt) {
        dropUnsaved(key, u.at)
        return undefined
      }
      void cache
        .putLines(key, u.tree, u.at)
        .then(() => dropUnsaved(key, u.at))
        .catch(() => {})
      return u.tree
    }
    let stamp = 0
    /** Save stamps: increasing within the page, and past every earlier page's (wall clock). */
    const nextStamp = () => (stamp = Math.max(stamp + 1, Date.now()))
    const scheduleSave = () => {
      const { source, tree } = get()
      if (!source || !tree || source.kind === 'analysis') return
      pendingSave = { key: gameKey(source), tree, at: nextStamp() }
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSave, saveDelay)
    }

    // ---- live analysis of the cursor ------------------------------------
    /** Lines the report already holds for `id`, or null if it has none. */
    const reportLines = (id: NodeId): EngineLine[] | null => {
      const r = get().report
      if (!r) return null
      if (id === ROOT) return r.analysed >= 1 ? r.rootLines : null
      return r.plies[id]?.lines ?? null
    }
    const refreshLive = () => {
      const token = ++liveToken
      const { tree, cursor, progress, settings } = get()
      const known = reportLines(cursor)
      if (!tree || !engine) return void set({ live: known ?? [] })
      if (known) {
        // Served by the report: drop any search for a position we have left.
        if (!get().progress) engine.stop()
        return void set({ live: known })
      }
      if (progress) return void set({ live: [] }) // the report owns the engine
      const node = tree.nodes[cursor]
      if (!node) return void set({ live: [] })
      set({ live: [] })
      const eng = engine
      eng
        .analyse(node.fen, { depth: settings.depth, multipv: 2 }, (lines) => {
          if (token === liveToken && !get().progress) set({ live: lines, liveError: null })
        })
        .then((lines) => {
          syncFlavor()
          if (token === liveToken && !get().progress && lines.length > 0) set({ live: lines, liveError: null })
        })
        .catch((e: unknown) => {
          syncFlavor()
          if (token === liveToken) set({ liveError: e instanceof Error ? e.message : String(e) })
        })
    }

    /** The engine may have fallen back to another build (see FallbackEngine). */
    const syncFlavor = () => {
      if (engine && get().engineFlavor !== engine.flavor) set({ engineFlavor: engine.flavor })
    }

    const moveTo = (id: NodeId) => {
      const { tree, cursor } = get()
      if (!tree || !tree.nodes[id] || id === cursor) return
      set({ cursor: id })
      refreshLive()
    }

    const disposeEngine = () => {
      liveToken++
      engine?.dispose()
      engine = null
    }

    const mainlinePlyOfCursor = (tree: GameTree, cursor: NodeId) => tree.nodes[branchPoint(tree, cursor)]?.ply ?? 0
    const keyPlies = (tree: GameTree, report: GameReport) =>
      mainline(tree).filter((m) => {
        const g = report.plies[m.id]?.grade
        return g !== undefined && KEY_GRADES.has(g)
      })

    return {
      ...initial(),

      async load(tree, source) {
        const token = ++loadToken
        flushSave()
        get().stopAnalysis()
        disposeEngine()
        engine = opts.createEngine()
        const settings = saved.depth === undefined ? { ...get().settings, depth: engine.defaultDepth } : get().settings
        set({ ...initial(), settings, source, tree, orientation: get().orientation, engineFlavor: engine.flavor })
        let cached: SavedLines | undefined
        try {
          cached = source.kind === 'analysis' ? undefined : await cache.getLines(gameKey(source))
        } catch {
          cached = undefined
        }
        if (token !== loadToken) return
        cached = takeUnsaved(gameKey(source), cached?.savedAt ?? 0) ?? cached
        // Side lines are only valid for the exact same game.
        // ...and only if nothing (a play(), say) changed the tree while the read was pending.
        // The loaded game's own variations stay; the saved user lines join them.
        if (cached && get().tree === tree && mainlineUcis(cached) === mainlineUcis(tree)) set({ tree: mergeUserLines(tree, cached) })
        refreshLive()
      },

      go: (id) => moveTo(id),
      back: () => {
        const { tree, cursor } = get()
        if (tree) moveTo(nav.back(tree, cursor))
      },
      forward: () => {
        const { tree, cursor } = get()
        if (tree) moveTo(nav.forward(tree, cursor))
      },
      nextSibling: () => {
        const { tree, cursor } = get()
        if (tree) moveTo(nav.siblingNext(tree, cursor))
      },
      prevSibling: () => {
        const { tree, cursor } = get()
        if (tree) moveTo(nav.siblingPrev(tree, cursor))
      },
      start: () => {
        if (get().tree) moveTo(nav.start())
      },
      end: () => {
        const { tree, cursor } = get()
        if (tree) moveTo(nav.end(tree, cursor))
      },

      play(uci) {
        const { tree, cursor, source } = get()
        if (!tree) return
        let added: { tree: GameTree; id: NodeId }
        try {
          added = addMove(tree, cursor, uci, { extendMainline: source?.kind === 'analysis' })
        } catch {
          return
        }
        if (added.tree !== tree) {
          set({ tree: added.tree })
          scheduleSave()
        }
        moveTo(added.id)
      },

      deleteLine(id) {
        const { tree, cursor } = get()
        if (!tree) return
        const next = deleteLineFrom(tree, id)
        if (next === tree) return
        // ids are paths, so the subtree is every id under `id + '/'`
        const inside = cursor === id || cursor.startsWith(id + '/')
        const parent = tree.nodes[id]?.parent ?? ROOT
        set({ tree: next, cursor: inside ? parent : cursor })
        scheduleSave()
        if (inside) refreshLive()
      },

      backToGame() {
        const { tree, cursor } = get()
        if (tree) moveTo(branchPoint(tree, cursor))
      },

      nextKeyMoment() {
        const { tree, report, cursor } = get()
        if (!tree || !report) return
        const p = mainlinePlyOfCursor(tree, cursor)
        const hit = keyPlies(tree, report).find((m) => m.ply > p)
        if (hit) moveTo(hit.id)
      },
      prevKeyMoment() {
        const { tree, report, cursor } = get()
        if (!tree || !report) return
        const p = mainlinePlyOfCursor(tree, cursor)
        const hit = keyPlies(tree, report).findLast((m) => m.ply < p)
        if (hit) moveTo(hit.id)
      },

      flip: () => set({ orientation: get().orientation === 'white' ? 'black' : 'white' }),
      toggleTopMoves: () => set({ showTopMoves: !get().showTopMoves }),

      setSetting(key, value) {
        saved[key] = value
        set({ settings: { ...get().settings, [key]: value } })
        try {
          storage?.setItem(SETTINGS_KEY, JSON.stringify(saved))
        } catch {
          /* storage unavailable: the setting still applies for this session */
        }
      },

      async startAnalysis() {
        const { tree, source, settings, report } = get()
        if (!tree || !source || source.kind === 'analysis' || !engine || analysis) return
        if (report?.complete && report.depth === settings.depth) return
        const ctl = new AbortController()
        analysis = ctl
        const eng = engine
        liveToken++ // pause live: the report owns the engine now
        eng.stop()
        set({ progress: { done: 0, total: mainline(tree).length + 1 }, analysisError: null, live: reportLines(get().cursor) ?? [] })
        const myLoad = loadToken
        const finish = (r: GameReport | null, error: string | null) => {
          if (loadToken !== myLoad) return // reset or load already took over
          if (analysis !== null && analysis !== ctl) return // a newer run is active
          analysis = null
          syncFlavor()
          set({ progress: null, analysisError: error, ...(r ? { report: r } : {}) })
          refreshLive()
        }
        const previous = lastRun
        const run = (async () => {
          // A stopped run may still be writing its final report: let it settle first.
          await previous
          if (ctl.signal.aborted || loadToken !== myLoad) return finish(null, null)
          // Extra engines for this run only: started now, they load while the quick pass runs.
          const helpers = Array.from({ length: Math.max(0, (opts.analysisEngines ?? 1) - 1) }, () => opts.createEngine())
          try {
            const r = await analyseGame(tree, eng, {
              depth: settings.depth,
              gameKey: gameKey(source),
              signal: ctl.signal,
              helpers,
              onProgress: (rep, done, total) => {
                if (analysis !== ctl) return
                syncFlavor()
                set({ report: rep, progress: { done, total } })
                set({ live: reportLines(get().cursor) ?? [] })
              },
            })
            finish(r, null)
          } catch (e) {
            finish(null, e instanceof Error ? e.message : String(e))
          } finally {
            for (const h of helpers) h.dispose()
          }
        })()
        lastRun = run
        await run
      },

      stopAnalysis() {
        const ctl = analysis
        if (!ctl) return
        analysis = null
        ctl.abort()
        set({ progress: null })
      },

      reset() {
        loadToken++
        flushSave()
        get().stopAnalysis()
        disposeEngine()
        set({ ...initial(), settings: get().settings, orientation: 'white' })
      },
    }
  })

  return store
}

/**
 * Engines for a report: one per two logical cores (about one per physical core), at most five,
 * past which a game is barely faster (80 positions at depth 16: 11 s on five, 10 s on eight) and
 * each engine costs its own memory: about 150 MB in Chromium and 190 MB in WebKit (whole-browser
 * peaks, measured on a 72-ply review). Two on devices reporting 4 GB of memory or less. Phones and
 * tablets, whose tabs the system closes sooner, run two, or three when they report 6 GB or more:
 * iOS reports no memory at all.
 */
export function analysisEngines(
  cores = globalThis.navigator?.hardwareConcurrency,
  memoryGb?: number,
  mobile = false,
): number {
  const n = Math.max(1, Math.min(5, Math.floor((cores || 2) / 2)))
  if (memoryGb !== undefined && memoryGb <= 4) return Math.min(n, 2)
  if (mobile) return Math.min(n, memoryGb !== undefined && memoryGb >= 6 ? 3 : 2)
  return n
}

/** A phone or tablet: by the browser's own hint where it gives one, else by its user agent. */
export function isMobileDevice(nav: Navigator | undefined = globalThis.navigator): boolean {
  if (!nav) return false
  const hint = (nav as { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile
  if (hint) return true
  const ua = nav.userAgent ?? ''
  // iPadOS asks for desktop sites with a Mac user agent; only the touch screen gives it away.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1)
}

/** The app's store. */
export const reviewStore = createReviewStore({
  createEngine: realCreateEngine,
  analysisEngines: analysisEngines(
    globalThis.navigator?.hardwareConcurrency,
    (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory,
    isMobileDevice(),
  ),
})
