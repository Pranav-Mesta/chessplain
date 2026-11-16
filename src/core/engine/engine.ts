import { parseInfo, type EngineLine } from './uci'

export type { EngineLine } from './uci'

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
  terminate(): void
}

interface Job {
  fen: string
  opts: { depth: number; multipv: number }
  onUpdate?: (lines: EngineLine[]) => void
  resolve: (lines: EngineLine[]) => void
  lines: Map<number, EngineLine>
  /** `go` has been sent to the engine */
  sent: boolean
}

const sorted = (m: Map<number, EngineLine>) => [...m.values()].sort((a, b) => a.multipv - b.multipv)

/** All UCI logic, independent of how lines travel. */
export class UciEngine implements EngineClient {
  readonly defaultDepth: 16 | 12
  readonly flavor: 'lite' | 'lite-single'
  private transport: Transport
  private current: Job | null = null
  private pending: Job | null = null
  private waiters: ((line: string) => void)[] = []
  private ready: Promise<void>
  private disposed = false

  constructor(transport: Transport, flavor: 'lite' | 'lite-single', threads?: number) {
    this.transport = transport
    this.flavor = flavor
    this.defaultDepth = flavor === 'lite' ? 16 : 12
    transport.onLine((line) => this.handleLine(line))
    this.ready = (async () => {
      // Register the waiter before sending: a transport may answer synchronously.
      const uciok = this.waitFor((l) => l === 'uciok')
      transport.send('uci')
      await uciok
      if (threads !== undefined) transport.send(`setoption name Threads value ${threads}`)
      const readyok = this.waitFor((l) => l === 'readyok')
      transport.send('isready')
      await readyok
    })()
  }

  private waitFor(pred: (line: string) => boolean): Promise<void> {
    return new Promise((resolve) => {
      const w = (line: string) => {
        if (!pred(line)) return
        this.waiters = this.waiters.filter((x) => x !== w)
        resolve()
      }
      this.waiters.push(w)
    })
  }

  private handleLine(raw: string) {
    const line = raw.trim()
    for (const w of [...this.waiters]) w(line)
    const job = this.current
    if (!job || !job.sent) return
    if (line.startsWith('bestmove')) {
      this.current = null
      job.resolve(sorted(job.lines))
      this.pump()
      return
    }
    const info = parseInfo(line)
    if (info) {
      job.lines.set(info.multipv, info)
      job.onUpdate?.(sorted(job.lines))
    }
  }

  /** Start the queued job once the engine is idle. */
  private pump() {
    if (this.current || this.disposed || !this.pending) return
    const job = this.pending
    this.pending = null
    this.current = job
    void this.ready.then(() => {
      if (this.disposed || this.current !== job) return
      job.sent = true
      this.transport.send(`setoption name MultiPV value ${job.opts.multipv}`)
      this.transport.send(`position fen ${job.fen}`)
      this.transport.send(`go depth ${job.opts.depth}`)
    })
  }

  analyse(
    fen: string,
    opts: { depth: number; multipv: number },
    onUpdate?: (lines: EngineLine[]) => void,
  ): Promise<EngineLine[]> {
    if (this.disposed) return Promise.reject(new Error('engine disposed'))
    return new Promise((resolve) => {
      // A job still waiting for its turn is superseded and resolves empty.
      this.pending?.resolve([])
      this.pending = { fen, opts, onUpdate, resolve, lines: new Map(), sent: false }
      // The new `go` is only sent after the running search's `bestmove` arrives
      // (see pump), so a stale bestmove can never resolve the new job.
      this.stop()
      this.pump()
    })
  }

  stop(): void {
    const job = this.current
    if (!job) return
    if (job.sent) {
      this.transport.send('stop')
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
    this.transport.terminate()
    for (const j of jobs) j?.resolve(j.lines.size ? sorted(j.lines) : [])
  }
}

/** Browser engine in a Web Worker. */
export function createEngine(): EngineClient {
  const multi = globalThis.crossOriginIsolated === true
  const flavor = multi ? 'lite' : 'lite-single'
  const worker = new Worker(`/engine/stockfish-19-${flavor}.js`)
  const transport: Transport = {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (cb) => {
      worker.addEventListener('message', (e: MessageEvent) => {
        if (typeof e.data === 'string') cb(e.data)
      })
    },
    terminate: () => worker.terminate(),
  }
  const threads = multi
    ? Math.max(1, Math.min((navigator.hardwareConcurrency || 2) - 1, 4))
    : undefined
  return new UciEngine(transport, flavor, threads)
}
