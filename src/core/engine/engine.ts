import { parseInfo, type EngineLine } from './uci'

export type { EngineLine } from './uci'

export class EngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EngineError'
  }
}

export interface EngineClient {
  analyse(
    fen: string,
    opts: { depth: number; multipv: number },
    onUpdate?: (lines: EngineLine[]) => void,
  ): Promise<EngineLine[]>
  stop(): void
  dispose(): void
  readonly flavor: 'lite' | 'lite-single'
  readonly defaultDepth: 16 | 12
}

/** Minimal line-oriented UCI transport. */
export interface Transport {
  send(cmd: string): void
  onLine(cb: (line: string) => void): void
  /** Called when the engine fails to load or crashes. */
  onError(cb: (message: string) => void): void
  terminate(): void
}

interface Job {
  fen: string
  opts: { depth: number; multipv: number }
  onUpdate?: (lines: EngineLine[]) => void
  resolve: (lines: EngineLine[]) => void
  reject: (err: Error) => void
  /** lines of the depth currently being reported */
  lines: Map<number, EngineLine>
  /** last complete set (all requested multipv) at the deepest such depth */
  best: EngineLine[] | null
  /** `go` has been sent to the engine */
  sent: boolean
  /** stopped or superseded: no more updates */
  quiet: boolean
}

/** Transposition table size, in MB. */
const HASH_MB = 64

const sorted = (m: Map<number, EngineLine>) => [...m.values()].sort((a, b) => a.multipv - b.multipv)
const result = (j: Job) => j.best ?? sorted(j.lines)

interface Waiter {
  line: (line: string) => void
  reject: (err: Error) => void
}

/** All UCI logic, independent of how lines travel. */
export class UciEngine implements EngineClient {
  readonly defaultDepth: 16 | 12
  readonly flavor: 'lite' | 'lite-single'
  private transport: Transport
  private current: Job | null = null
  private pending: Job | null = null
  private waiters: Waiter[] = []
  private ready: Promise<void>
  private disposed = false
  private dead: Error | null = null

  constructor(transport: Transport, flavor: 'lite' | 'lite-single', threads?: number) {
    this.transport = transport
    this.flavor = flavor
    this.defaultDepth = flavor === 'lite' ? 16 : 12
    transport.onLine((line) => this.handleLine(line))
    transport.onError((msg) => this.fail(new EngineError(msg)))
    this.ready = (async () => {
      // Register the waiter before sending: a transport may answer synchronously.
      const uciok = this.waitFor((l) => l === 'uciok')
      this.send('uci')
      await uciok
      if (threads !== undefined) this.send(`setoption name Threads value ${threads}`)
      // Four times Stockfish's default: a game's positions share much of their search
      // (about 17% faster over a whole game).
      this.send(`setoption name Hash value ${HASH_MB}`)
      const readyok = this.waitFor((l) => l === 'readyok')
      this.send('isready')
      await readyok
    })()
    this.ready.catch(() => {}) // surfaced through the jobs, not as an unhandled rejection
  }

  private send(cmd: string) {
    try {
      this.transport.send(cmd)
    } catch (e) {
      this.fail(new EngineError(e instanceof Error ? e.message : String(e)))
    }
  }

  private waitFor(pred: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      const w: Waiter = {
        line: (line) => {
          if (!pred(line)) return
          this.waiters = this.waiters.filter((x) => x !== w)
          resolve()
        },
        reject,
      }
      this.waiters.push(w)
    })
  }

  /** The engine is unusable: reject everything outstanding and every later call. */
  private fail(err: Error) {
    if (this.dead || this.disposed) return
    this.dead = err
    const waiters = this.waiters
    this.waiters = []
    for (const w of waiters) w.reject(err)
    const jobs = [this.current, this.pending]
    this.current = null
    this.pending = null
    try {
      this.transport.terminate()
    } catch {
      /* already gone */
    }
    for (const j of jobs) j?.reject(err)
  }

  private handleLine(raw: string) {
    const line = raw.trim()
    for (const w of [...this.waiters]) w.line(line)
    const job = this.current
    if (!job || !job.sent) return
    if (line.startsWith('bestmove')) {
      this.current = null
      job.resolve(result(job))
      this.pump()
      return
    }
    const info = parseInfo(line)
    if (!info) return
    // A new depth starts at multipv 1: drop the previous depth's lines.
    if (info.multipv === 1) {
      const first = job.lines.get(1)
      if (first && first.depth !== info.depth) job.lines.clear()
    }
    job.lines.set(info.multipv, info)
    if (job.lines.size === job.opts.multipv) job.best = sorted(job.lines)
    if (!job.quiet) job.onUpdate?.(sorted(job.lines))
  }

  /** Start the queued job once the engine is idle. */
  private pump() {
    if (this.current || this.disposed || this.dead || !this.pending) return
    const job = this.pending
    this.pending = null
    this.current = job
    void this.ready.then(
      () => {
        if (this.disposed || this.dead || this.current !== job) return
        job.sent = true
        this.send(`setoption name MultiPV value ${job.opts.multipv}`)
        this.send(`position fen ${job.fen}`)
        this.send(`go depth ${job.opts.depth}`)
      },
      () => {}, // fail() already rejected the job
    )
  }

  analyse(
    fen: string,
    opts: { depth: number; multipv: number },
    onUpdate?: (lines: EngineLine[]) => void,
  ): Promise<EngineLine[]> {
    if (this.dead) return Promise.reject(this.dead)
    if (this.disposed) return Promise.reject(new EngineError('engine disposed'))
    return new Promise((resolve, reject) => {
      // A job still waiting for its turn is superseded and resolves empty.
      this.pending?.resolve([])
      this.pending = {
        fen,
        opts,
        onUpdate,
        resolve,
        reject,
        lines: new Map(),
        best: null,
        sent: false,
        quiet: false,
      }
      // The new `go` is only sent after the running search's `bestmove` arrives
      // (see pump), so a stale bestmove can never resolve the new job.
      this.stop()
      this.pump()
    })
  }

  stop(): void {
    const job = this.current
    if (!job) return
    job.quiet = true
    if (job.sent) {
      this.send('stop')
    } else {
      // Never reached the engine: drop it without waiting for a bestmove.
      this.current = null
      job.resolve([])
      this.pump()
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const jobs = [this.current, this.pending]
    this.current = null
    this.pending = null
    const err = new EngineError('engine disposed')
    for (const w of this.waiters) w.reject(err)
    this.waiters = []
    try {
      this.transport.terminate()
    } catch {
      /* already gone */
    }
    for (const j of jobs) j?.resolve(j.sent ? result(j) : [])
  }
}

export type Flavor = EngineClient['flavor']

/** Browser engine of one flavour in a Web Worker. */
export function workerEngine(flavor: Flavor): EngineClient {
  const worker = new Worker(`/engine/stockfish-19-${flavor}.js`)
  const transport: Transport = {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (cb) => {
      worker.addEventListener('message', (e: MessageEvent) => {
        if (typeof e.data === 'string') cb(e.data)
      })
    },
    onError: (cb) => {
      worker.addEventListener('error', (e: ErrorEvent) => cb(e.message || 'engine worker failed'))
      worker.addEventListener('messageerror', () => cb('engine worker message error'))
    },
    terminate: () => worker.terminate(),
  }
  // One thread, even in the multi-threaded build: every search here stops at a fixed depth, and
  // extra WebAssembly threads reach it slower, not faster (10 middlegame positions to depth 16:
  // 5 s on one thread, 11 s on two, 17 s on four, 49 s on eight). The build is still faster per
  // thread than the single-threaded one (7 s).
  return new UciEngine(transport, flavor, flavor === 'lite' ? 1 : undefined)
}

/**
 * The multi-threaded engine, falling back once to the single-threaded one: when the `lite`
 * engine fails to start or crashes, the failed search reruns on `lite-single`, which serves
 * every later search. A failure of that one surfaces.
 */
export class FallbackEngine implements EngineClient {
  private inner: EngineClient
  private disposed = false
  private readonly make: (flavor: Flavor) => EngineClient
  private readonly onFallback: () => void

  constructor(make: (flavor: Flavor) => EngineClient, onFallback: () => void = () => {}) {
    this.make = make
    this.onFallback = onFallback
    this.inner = make('lite')
  }

  get flavor(): Flavor {
    return this.inner.flavor
  }
  get defaultDepth(): 16 | 12 {
    return this.inner.defaultDepth
  }

  async analyse(
    fen: string,
    opts: { depth: number; multipv: number },
    onUpdate?: (lines: EngineLine[]) => void,
  ): Promise<EngineLine[]> {
    const inner = this.inner
    try {
      return await inner.analyse(fen, opts, onUpdate)
    } catch (e) {
      if (!(e instanceof EngineError) || inner.flavor !== 'lite' || this.disposed) throw e
      if (this.inner === inner) {
        inner.dispose()
        this.inner = this.make('lite-single')
        this.onFallback()
      }
      return this.inner.analyse(fen, opts, onUpdate)
    }
  }

  stop(): void {
    this.inner.stop()
  }

  dispose(): void {
    this.disposed = true
    this.inner.dispose()
  }
}

/** Set once the multi-threaded engine has failed: the rest of the session runs single-threaded. */
let singleForSession = false

/**
 * Browser engine: `lite` when cross-origin isolated (with a fallback to `lite-single`, see
 * FallbackEngine), else `lite-single`. `forced` picks the flavour outright.
 */
export function createEngine(forced?: Flavor, make: (flavor: Flavor) => EngineClient = workerEngine): EngineClient {
  const flavor = forced ?? (globalThis.crossOriginIsolated === true && !singleForSession ? 'lite' : 'lite-single')
  if (flavor === 'lite-single' || forced) return make(flavor)
  return new FallbackEngine(make, () => {
    singleForSession = true
  })
}
