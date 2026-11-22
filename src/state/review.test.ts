import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineClient, EngineLine } from '../core/engine/engine'
import type { GameReport, PlyReport } from '../core/report/analyse'
import { cache } from '../core/report/cache'
import { parsePgn } from '../core/tree/pgn'
import { ROOT, addMove, emptyTree, mainline, ucisTo, type GameTree } from '../core/tree/tree'
import { UNSAVED_KEY, analysisEngines, createReviewStore, isMobileDevice, type PageEvents } from './review'

const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *'
let n = 0
const src = () => ({ kind: 'pgn' as const, key: `t${++n}` })
const line = (cp: number, uci = 'a2a3'): EngineLine => ({ multipv: 1, depth: 8, score: { cp }, pv: [uci] })

class FakeEngine implements EngineClient {
  readonly flavor = 'lite' as const
  readonly defaultDepth = 16 as const
  fens: string[] = []
  depths: number[] = []
  stops = 0
  disposed = false
  gate: Promise<void> | null = null
  analyse(fen: string, opts: { depth: number; multipv: number }, onUpdate?: (l: EngineLine[]) => void) {
    this.fens.push(fen)
    this.depths.push(opts.depth)
    const out = [line(this.fens.length * 10)]
    onUpdate?.(out)
    return (this.gate ?? Promise.resolve()).then(() => out)
  }
  stop() {
    this.stops++
  }
  dispose() {
    this.disposed = true
  }
}

function setup(
  opts: {
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null
    saveDelayMs?: number
    page?: PageEvents | null
    analysisEngines?: number
  } = {},
) {
  const engines: FakeEngine[] = []
  const store = createReviewStore({
    createEngine: () => {
      const e = new FakeEngine()
      engines.push(e)
      return e
    },
    storage: opts.storage === undefined ? null : opts.storage,
    saveDelayMs: opts.saveDelayMs ?? 0,
    page: opts.page ?? null,
    analysisEngines: opts.analysisEngines,
  })
  return { store, engines, get: store.getState }
}

const ply = (id: string, grade: PlyReport['grade']): PlyReport =>
  ({ id, grade, explanation: '', lines: [line(5)] }) as unknown as PlyReport

function fakeReport(tree: GameTree, grades: Record<number, PlyReport['grade']>): GameReport {
  const plies: Record<string, PlyReport> = {}
  for (const m of mainline(tree)) plies[m.id] = ply(m.id, grades[m.ply] ?? 'good')
  return {
    gameKey: 'x',
    depth: 16,
    rootLines: [line(1)],
    plies,
    evals: [],
    analysed: 9,
    complete: true,
  } as unknown as GameReport
}

let tree: GameTree
beforeEach(() => {
  tree = parsePgn(PGN)
})
afterEach(() => vi.useRealTimers())

describe('navigation', () => {
  it('starts at the root; forward x3 then back is ply 2', async () => {
    const { get } = setup()
    await get().load(tree, src())
    expect(get().cursor).toBe(ROOT)
    get().forward()
    get().forward()
    get().forward()
    get().back()
    expect(get().tree!.nodes[get().cursor]!.ply).toBe(2)
  })
  it('go ignores unknown ids; start/end work', async () => {
    const { get } = setup()
    await get().load(tree, src())
    get().go('/nope')
    expect(get().cursor).toBe(ROOT)
    get().end()
    expect(get().tree!.nodes[get().cursor]!.ply).toBe(8)
    get().forward()
    expect(get().tree!.nodes[get().cursor]!.ply).toBe(8)
    get().start()
    expect(get().cursor).toBe(ROOT)
  })
  it('cycles siblings', async () => {
    const { get } = setup()
    await get().load(tree, src())
    get().go('/e2e4')
    get().play('e7e6')
    expect(get().cursor).toBe('/e2e4/e7e6')
    get().prevSibling()
    expect(get().cursor).toBe('/e2e4/e7e5')
    get().nextSibling()
    expect(get().cursor).toBe('/e2e4/e7e6')
  })
})

describe('side lines', () => {
  it('play mid-game branches; mainline unchanged; forward at end no-op; backToGame returns to branch point', async () => {
    const { get } = setup()
    await get().load(tree, src())
    const before = mainline(tree).map((m) => m.id)
    get().go('/e2e4/e7e5')
    get().play('g1f3')
    expect(get().cursor).toBe('/e2e4/e7e5/g1f3') // existing mainline move
    get().go('/e2e4/e7e5')
    get().play('f1c4')
    expect(get().cursor).toBe('/e2e4/e7e5/f1c4')
    expect(mainline(get().tree!).map((m) => m.id)).toEqual(before)
    get().forward()
    expect(get().cursor).toBe('/e2e4/e7e5/f1c4')
    get().play('g8f6')
    get().backToGame()
    expect(get().cursor).toBe('/e2e4/e7e5')
    get().backToGame()
    expect(get().cursor).toBe('/e2e4/e7e5')
  })
  it('play of an illegal move is a no-op', async () => {
    const { get } = setup()
    await get().load(tree, src())
    get().play('e2e5')
    expect(get().cursor).toBe(ROOT)
  })
  it('deleteLine moves the cursor to the parent when inside; otherwise leaves it', async () => {
    const { get } = setup()
    await get().load(tree, src())
    get().go('/e2e4/e7e5')
    get().play('f1c4')
    get().play('g8f6')
    get().deleteLine('/e2e4/e7e5/f1c4')
    expect(get().cursor).toBe('/e2e4/e7e5')
    expect(get().tree!.nodes['/e2e4/e7e5/f1c4']).toBeUndefined()
    get().play('f1c4')
    get().go('/e2e4')
    get().deleteLine('/e2e4/e7e5/f1c4')
    expect(get().cursor).toBe('/e2e4')
    get().deleteLine('/e2e4/e7e5') // mainline: untouched
    expect(get().tree!.nodes['/e2e4/e7e5']).toBeDefined()
  })
})

describe('key moments', () => {
  it('skips non-key plies, does not wrap, works from side lines', async () => {
    const { store, get } = setup()
    await get().load(tree, src())
    store.setState({ report: fakeReport(tree, { 2: 'blunder', 5: 'great', 6: 'best' }) })
    const plyOf = () => ucisTo(get().tree!, get().cursor).length
    get().nextKeyMoment()
    expect(plyOf()).toBe(2)
    get().nextKeyMoment()
    expect(plyOf()).toBe(5)
    get().nextKeyMoment()
    expect(plyOf()).toBe(5)
    get().prevKeyMoment()
    expect(plyOf()).toBe(2)
    get().prevKeyMoment()
    expect(plyOf()).toBe(2)
    get().go('/e2e4/e7e5/g1f3/b8c6')
    get().play('d2d4') // side line branching at ply 4
    get().nextKeyMoment()
    expect(plyOf()).toBe(5)
  })
  it('is a no-op without a report', async () => {
    const { get } = setup()
    await get().load(tree, src())
    get().nextKeyMoment()
    expect(get().cursor).toBe(ROOT)
  })
})

describe('analysis and live', () => {
  it('runs the report, tracks progress, serves live from it after', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    expect(engines).toHaveLength(1)
    const p = get().startAnalysis()
    expect(get().progress).not.toBeNull()
    await p
    expect(get().progress).toBeNull()
    expect(get().report?.complete).toBe(true)
    expect(get().live).toEqual(get().report!.rootLines)
    const calls = engines[0]!.fens.length
    get().forward()
    expect(get().live).toEqual(get().report!.plies['/e2e4']!.lines)
    expect(engines[0]!.fens).toHaveLength(calls) // served from the report, no engine call
  })
  it('live analysis uses the engine at settings depth for unanalysed nodes', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    get().setSetting('depth', 10)
    get().go('/e2e4')
    await vi.waitFor(() => expect(get().live.length).toBe(1))
    expect(engines[0]!.depths.at(-1)).toBe(10)
    expect(engines[0]!.fens.at(-1)).toBe(get().tree!.nodes['/e2e4']!.fen)
  })
  it('live is paused while the report runs', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    const e = engines[0]!
    let release!: () => void
    e.gate = new Promise((r) => (release = r))
    const p = get().startAnalysis()
    const calls = e.fens.length
    get().forward()
    expect(get().live).toEqual([])
    expect(e.fens.length).toBe(calls)
    release()
    await p
  })
  it('stopAnalysis aborts and progress is null; setSetting depth does not restart', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    const e = engines[0]!
    let release!: () => void
    e.gate = new Promise((r) => (release = r))
    const before = e.fens.length
    const p = get().startAnalysis()
    await vi.waitFor(() => expect(e.fens.length).toBeGreaterThan(before)) // the run has started
    get().setSetting('depth', 8)
    expect(e.depths).not.toContain(8) // the running report kept its depth
    get().stopAnalysis()
    release()
    await p
    expect(get().progress).toBeNull()
    expect(get().report?.complete).not.toBe(true)
    expect(e.stops).toBeGreaterThan(0)
    expect(get().report).not.toBeNull() // partial report kept
    const calls = e.fens.length
    get().forward() // live analysis resumed, at the new depth
    expect(e.fens.length).toBe(calls + 1)
    expect(e.depths.at(-1)).toBe(8)
  })
  it('a report runs on extra engines, disposed when it ends', async () => {
    const { get, engines } = setup({ analysisEngines: 3 })
    await get().load(tree, src())
    await get().startAnalysis()
    expect(engines).toHaveLength(3)
    expect(get().report?.complete).toBe(true)
    expect(engines[0]!.disposed).toBe(false) // the live engine stays
    expect(engines.slice(1).every((e) => e.disposed)).toBe(true)
  })
  it('one engine per two cores, at most five, two on small-memory devices', () => {
    expect(analysisEngines(12)).toBe(5)
    expect(analysisEngines(8)).toBe(4)
    expect(analysisEngines(2)).toBe(1)
    expect(analysisEngines(0)).toBe(1) // unknown
    expect(analysisEngines(32)).toBe(5)
    expect(analysisEngines(8, 4)).toBe(2)
    expect(analysisEngines(8, 8)).toBe(4)
  })
  it('phones and tablets run two engines, three with 6 GB or more', () => {
    expect(analysisEngines(6, undefined, true)).toBe(2) // an iPhone: no memory reported
    expect(analysisEngines(8, 8, true)).toBe(3)
    expect(analysisEngines(8, 4, true)).toBe(2)
    expect(analysisEngines(2, 8, true)).toBe(1)
  })
  it('recognises phones and tablets', () => {
    const nav = (userAgent: string, maxTouchPoints = 0, mobile?: boolean) =>
      ({ userAgent, maxTouchPoints, userAgentData: mobile === undefined ? undefined : { mobile } }) as unknown as Navigator
    expect(isMobileDevice(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5))).toBe(true)
    expect(isMobileDevice(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5))).toBe(true) // iPad
    expect(isMobileDevice(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0))).toBe(false)
    expect(isMobileDevice(nav('Mozilla/5.0 (Linux; Android 15)', 5, true))).toBe(true)
    expect(isMobileDevice(nav('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10, false))).toBe(false)
  })
  it('reset and load dispose the engine and abort', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    get().reset()
    expect(engines[0]!.disposed).toBe(true)
    expect(get().tree).toBeNull()
    expect(get().cursor).toBe(ROOT)
    await get().load(tree, src())
    await get().load(tree, src())
    expect(engines).toHaveLength(3)
    expect(engines[1]!.disposed).toBe(true)
    expect(engines[2]!.disposed).toBe(false)
  })
})

describe('persistence', () => {
  it('saves side lines after play (debounced) and restores when mainline matches', async () => {
    const { get } = setup({ saveDelayMs: 50 })
    const s = src()
    await get().load(tree, s)
    get().go('/e2e4/e7e5')
    get().play('f1c4')
    get().play('g8f6')
    const key = `${s.kind}:${s.key}`
    expect(await cache.getLines(key)).toBeUndefined()
    await vi.waitFor(async () => expect(await cache.getLines(key)).toBeDefined(), { timeout: 2000 })
    const b = setup()
    await b.get().load(parsePgn(PGN), s)
    expect(b.get().tree!.nodes['/e2e4/e7e5/f1c4/g8f6']).toBeDefined()
  })
  it('flushes a pending save when another game loads', async () => {
    const { get } = setup({ saveDelayMs: 60_000 })
    const s = src()
    await get().load(tree, s)
    get().play('d2d4')
    await get().load(parsePgn(PGN), src())
    await vi.waitFor(async () => expect(await cache.getLines(`${s.kind}:${s.key}`)).toBeDefined())
  })
  it('writes a pending save when the page is hidden or goes away', async () => {
    for (const leave of ['pagehide', 'hidden'] as const) {
      const win = new EventTarget()
      const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
      const { get } = setup({ saveDelayMs: 60_000, page: { window: win, document: doc, session: null } })
      const s = src()
      await get().load(tree, s)
      get().play('d2d4')
      if (leave === 'pagehide') win.dispatchEvent(new Event('pagehide'))
      else {
        doc.visibilityState = 'hidden'
        doc.dispatchEvent(new Event('visibilitychange'))
      }
      await vi.waitFor(async () => {
        const t = await cache.getLines(`${s.kind}:${s.key}`)
        expect(t?.nodes['/d2d4']).toBeDefined()
      })
    }
  })
  it('restores lines written to the session as the page went away, though IndexedDB never got them', async () => {
    const mem = new Map<string, string>()
    const session = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    }
    const win = new EventTarget()
    const page = { window: win, document: Object.assign(new EventTarget(), { visibilityState: 'visible' }), session }
    const put = vi.spyOn(cache, 'putLines').mockReturnValue(new Promise(() => {})) // the unload killed the write
    const s = src()
    try {
      const a = setup({ saveDelayMs: 60_000, page })
      await a.get().load(tree, s)
      a.get().play('d2d4')
      win.dispatchEvent(new Event('pagehide'))
      expect(mem.get(UNSAVED_KEY)).toBeDefined()
    } finally {
      put.mockRestore()
    }
    const b = setup({ page })
    await b.get().load(parsePgn(PGN), s)
    expect(b.get().tree!.nodes['/d2d4']).toBeDefined()
    await vi.waitFor(async () => expect((await cache.getLines(`${s.kind}:${s.key}`))?.nodes['/d2d4']).toBeDefined())
    await vi.waitFor(() => expect(mem.has(UNSAVED_KEY)).toBe(false)) // dropped once IndexedDB has it
  })
  describe('the session copy never beats newer saved lines', () => {
    const pageWithSession = () => {
      const mem = new Map<string, string>()
      const session = {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      }
      const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
      const hide = () => {
        doc.visibilityState = 'hidden'
        doc.dispatchEvent(new Event('visibilitychange'))
        doc.visibilityState = 'visible'
      }
      return { mem, hide, page: { window: new EventTarget(), document: doc, session } }
    }
    const saved = (s: { kind: string; key: string }) => cache.getLines(`${s.kind}:${s.key}`)

    it('hide, show, another move: the newer tree wins on reload', async () => {
      const { mem, hide, page } = pageWithSession()
      const s = src()
      const a = setup({ saveDelayMs: 0, page })
      await a.get().load(tree, s)
      a.get().play('d2d4')
      hide()
      a.get().play('d7d5')
      await vi.waitFor(async () => expect((await saved(s))?.nodes['/d2d4/d7d5']).toBeDefined())
      await vi.waitFor(() => expect(mem.has(UNSAVED_KEY)).toBe(false))
      const b = setup({ page })
      await b.get().load(parsePgn(PGN), s)
      expect(b.get().tree!.nodes['/d2d4/d7d5']).toBeDefined()
    })

    it('a line deleted after a hide stays deleted', async () => {
      const { hide, page } = pageWithSession()
      const s = src()
      const a = setup({ saveDelayMs: 0, page })
      await a.get().load(tree, s)
      a.get().play('d2d4')
      hide()
      a.get().deleteLine('/d2d4')
      await vi.waitFor(async () => expect((await saved(s))?.nodes['/d2d4']).toBeUndefined())
      const b = setup({ page })
      await b.get().load(parsePgn(PGN), s)
      expect(b.get().tree!.nodes['/d2d4']).toBeUndefined()
    })

    it('an older session copy is discarded', async () => {
      const { mem, page } = pageWithSession()
      const s = src()
      const key = `${s.kind}:${s.key}`
      mem.set(UNSAVED_KEY, JSON.stringify({ key, tree: addMove(tree, ROOT, 'c2c4').tree, at: 1 }))
      await cache.putLines(key, addMove(tree, ROOT, 'd2d4').tree, Date.now())
      const b = setup({ page })
      await b.get().load(parsePgn(PGN), s)
      expect(b.get().tree!.nodes['/d2d4']).toBeDefined()
      expect(b.get().tree!.nodes['/c2c4']).toBeUndefined()
      expect(mem.has(UNSAVED_KEY)).toBe(false)
    })
  })
  it('keeps a pasted pgn’s own variations and adds the saved side lines', async () => {
    const withVar = parsePgn('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *')
    const s = src()
    const a = setup()
    await a.get().load(parsePgn(PGN), s)
    a.get().go('/e2e4/e7e5')
    a.get().play('f1c4')
    a.get().play('g8f6')
    await vi.waitFor(async () => expect(await cache.getLines(`${s.kind}:${s.key}`)).toBeDefined())
    const b = setup()
    await b.get().load(withVar, s)
    const nodes = b.get().tree!.nodes
    expect(nodes['/e2e4/c7c5/g1f3']).toBeDefined()
    expect(nodes['/e2e4/c7c5']!.userAdded).toBe(false)
    expect(nodes['/e2e4/e7e5/f1c4/g8f6']!.userAdded).toBe(true)
    expect(nodes['/e2e4/e7e5']!.children).toEqual(['/e2e4/e7e5/g1f3', '/e2e4/e7e5/f1c4'])
    expect(nodes['/e2e4']!.children).toEqual(['/e2e4/e7e5', '/e2e4/c7c5'])
  })
  it('ignores cached lines whose mainline differs', async () => {
    const s = src()
    await cache.putLines(`${s.kind}:${s.key}`, parsePgn('1. d4 d5 *'))
    const { get } = setup()
    await get().load(tree, s)
    expect(get().tree).toBe(tree)
  })
  it('settings persist to storage and survive a throwing storage', () => {
    const mem: Record<string, string> = {}
    const storage = {
      getItem: (k: string) => mem[k] ?? null,
      setItem: (k: string, v: string) => void (mem[k] = v),
    }
    const a = setup({ storage })
    expect(a.get().settings).toEqual({ depth: 12, sound: true, boardTheme: 'default' })
    mem['chessplain:settings'] = JSON.stringify({ pieceSet: 'alpha' }) // a setting that no longer exists
    expect(setup({ storage }).get().settings).not.toHaveProperty('pieceSet')
    delete mem['chessplain:settings']
    a.get().setSetting('sound', false)
    a.get().setSetting('depth', 14)
    expect(JSON.parse(mem['chessplain:settings']!)).toMatchObject({ sound: false, depth: 14 })
    const b = setup({ storage })
    expect(b.get().settings.sound).toBe(false)
    expect(b.get().settings.depth).toBe(14)
    const boom = () => {
      throw new Error('x')
    }
    const c = setup({ storage: { getItem: boom, setItem: boom } })
    expect(() => c.get().setSetting('sound', false)).not.toThrow()
    expect(c.get().settings.sound).toBe(false)
  })
  it('raises a stored depth below the analysis minimum to it, and keeps higher ones', () => {
    const at = (depth: number) =>
      setup({ storage: { getItem: () => JSON.stringify({ depth }), setItem: () => {} } }).get().settings.depth
    expect(at(6)).toBe(10)
    expect(at(10)).toBe(10)
    expect(at(18)).toBe(18)
  })
  it('records the engine flavour on load', async () => {
    const { get } = setup()
    expect(get().engineFlavor).toBeNull()
    await get().load(tree, src())
    expect(get().engineFlavor).toBe('lite')
  })
  it('uses the engine default depth on load unless the user chose one', async () => {
    const a = setup()
    await a.get().load(tree, src())
    expect(a.get().settings.depth).toBe(16)
    const b = setup()
    b.get().setSetting('depth', 9)
    await b.get().load(tree, src())
    expect(b.get().settings.depth).toBe(9)
  })
})

describe('races and errors', () => {
  it('surfaces live engine errors and clears them on the next success', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    const e = engines[0]!
    const orig = e.analyse.bind(e)
    e.analyse = () => Promise.reject(new Error('engine died'))
    get().go('/e2e4')
    await vi.waitFor(() => expect(get().liveError).toBe('engine died'))
    e.analyse = orig
    get().go('/e2e4/e7e5')
    await vi.waitFor(() => expect(get().liveError).toBeNull())
    expect(get().live.length).toBe(1)
  })
  it('keeps a move played while cached lines are loading', async () => {
    const s = src()
    await cache.putLines(`${s.kind}:${s.key}`, parsePgn(PGN))
    const { get } = setup()
    const p = get().load(tree, s)
    get().play('e2e4') // before getLines resolves
    await p
    expect(get().cursor).toBe('/e2e4')
    get().play('e7e6')
    expect(get().tree!.nodes['/e2e4/e7e6']).toBeDefined()
  })
  it('start after stop waits for the previous run to settle', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    const e = engines[0]!
    let release!: () => void
    e.gate = new Promise((r) => (release = r))
    const first = get().startAnalysis()
    get().stopAnalysis()
    const second = get().startAnalysis()
    const calls = e.fens.length
    await Promise.resolve()
    expect(e.fens.length).toBe(calls) // second has not started a search
    e.gate = null
    release()
    await first
    await second
    expect(get().report?.complete).toBe(true)
    expect(get().progress).toBeNull()
  })
  it('a load during an in-flight report leaves the new game untouched', async () => {
    const { get, engines } = setup()
    await get().load(tree, src())
    let release!: () => void
    engines[0]!.gate = new Promise((r) => (release = r))
    const p = get().startAnalysis()
    const other = parsePgn('1. d4 d5 *')
    const s2 = src()
    await get().load(other, s2)
    release()
    await p
    expect(get().source).toEqual(s2)
    expect(get().tree).toBe(other)
    expect(get().report).toBeNull()
    expect(get().progress).toBeNull()
    expect(get().analysisError).toBeNull()
  })
  it('reset flushes the pending save under the old key', async () => {
    const { get } = setup({ saveDelayMs: 60_000 })
    const s = src()
    await get().load(tree, s)
    get().play('d2d4')
    get().reset()
    await vi.waitFor(async () => {
      const t = await cache.getLines(`${s.kind}:${s.key}`)
      expect(t?.nodes['/d2d4']).toBeDefined()
    })
  })
})

describe('analysis board', () => {
  const BOARD = { kind: 'analysis', key: 'board' } as const

  it('moves build the main line, with live lines and no report or saved lines', async () => {
    const { get, engines } = setup()
    const putLines = vi.spyOn(cache, 'putLines')
    await get().load(emptyTree(), BOARD)
    get().play('e2e4')
    get().play('e7e5')
    get().back()
    get().play('c7c5')
    const t = get().tree!
    expect(mainline(t).map((m) => m.uci)).toEqual(['e2e4', 'e7e5'])
    expect(t.nodes['/e2e4/c7c5']?.mainline).toBe(false)
    expect(engines[0]!.fens.length).toBeGreaterThan(0)
    await get().startAnalysis()
    expect(get().progress).toBeNull()
    expect(get().report).toBeNull()
    await new Promise((r) => setTimeout(r, 10))
    expect(putLines).not.toHaveBeenCalled()
    putLines.mockRestore()
  })

  it('a fresh load starts from an empty board', async () => {
    const { get } = setup()
    await get().load(emptyTree(), BOARD)
    get().play('d2d4')
    get().reset()
    await get().load(emptyTree(), BOARD)
    expect(mainline(get().tree!)).toHaveLength(0)
    expect(get().cursor).toBe(ROOT)
  })
})

describe('history', () => {
  it('never calls pushState during navigation', async () => {
    const push = vi.fn()
    vi.stubGlobal('history', { pushState: push, replaceState: vi.fn() })
    const { get } = setup()
    await get().load(tree, src())
    get().forward()
    get().play('e7e5')
    get().back()
    get().end()
    get().start()
    expect(push).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
