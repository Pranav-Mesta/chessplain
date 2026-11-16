import { afterEach, describe, expect, it } from 'vitest'
import { EngineError, FallbackEngine, UciEngine, createEngine, type Flavor, type Transport } from './engine'

function fake() {
  const sent: string[] = []
  let cb: (l: string) => void = () => {}
  let errCb: (m: string) => void = () => {}
  let terminated = 0
  const transport: Transport = {
    send: (c) => {
      sent.push(c)
      if (c === 'uci') queueMicrotask(() => cb('uciok'))
      if (c === 'isready') queueMicrotask(() => cb('readyok'))
    },
    onLine: (f) => (cb = f),
    onError: (f) => (errCb = f),
    terminate: () => {
      terminated++
    },
  }
  return { sent, emit: (l: string) => cb(l), error: (m: string) => errCb(m), transport, terminated: () => terminated }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('UciEngine', () => {
  it('does not let a stale bestmove resolve the next search', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    await tick()
    f.emit('info depth 3 multipv 1 score cp 10 pv e2e4')
    let bDone = false
    const b = e.analyse('fenB', { depth: 5, multipv: 2 }).then((l) => ((bDone = true), l))
    expect(f.sent.at(-1)).toBe('stop')
    expect(f.sent).not.toContain('position fen fenB')
    f.emit('bestmove e2e4')
    expect((await a)[0]?.pv).toEqual(['e2e4'])
    await tick()
    expect(f.sent.at(-1)).toBe('go depth 5')
    expect(bDone).toBe(false)
    f.emit('info depth 5 multipv 2 score cp -5 pv d7d5')
    f.emit('info depth 5 multipv 1 score cp 7 pv c2c4')
    f.emit('bestmove c2c4')
    expect((await b).map((l) => l.multipv)).toEqual([1, 2])
  })

  it('picks default depth by flavor', () => {
    expect(new UciEngine(fake().transport, 'lite').defaultDepth).toBe(16)
    expect(new UciEngine(fake().transport, 'lite-single').defaultDepth).toBe(12)
  })

  it('rejects when the engine errors before uciok, and stays dead', async () => {
    const f = fake()
    f.transport.send = () => {} // never answers
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    const b = e.analyse('fenB', { depth: 5, multipv: 1 })
    f.error('failed to load')
    await expect(b).rejects.toBeInstanceOf(EngineError)
    await expect(a).resolves.toEqual([]) // superseded before it ever ran
    await expect(e.analyse('fenC', { depth: 5, multipv: 1 })).rejects.toThrow('failed to load')
    expect(f.terminated()).toBe(1)
  })

  it('rejects the running and pending jobs when the engine crashes mid-search', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    await tick()
    const b = e.analyse('fenB', { depth: 5, multipv: 1 })
    f.error('oom')
    await expect(a).rejects.toBeInstanceOf(EngineError)
    await expect(b).rejects.toBeInstanceOf(EngineError)
    await expect(e.analyse('fenC', { depth: 5, multipv: 1 })).rejects.toThrow('oom')
  })

  it('rejects when send throws', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    await tick()
    f.transport.send = () => {
      throw new Error('boom')
    }
    await expect(e.analyse('fenA', { depth: 5, multipv: 1 })).rejects.toThrow('boom')
  })

  it('returns lines of one consistent depth', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 9, multipv: 2 })
    await tick()
    f.emit('info depth 7 multipv 1 score cp 10 pv e2e4')
    f.emit('info depth 7 multipv 2 score cp 5 pv d2d4')
    f.emit('info depth 8 multipv 1 score cp 12 pv e2e4')
    f.emit('bestmove e2e4') // stopped before depth 8 multipv 2
    const lines = await a
    expect(lines.map((l) => [l.multipv, l.depth])).toEqual([
      [1, 7],
      [2, 7],
    ])
  })

  it('falls back to partial lines when no depth was complete', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 9, multipv: 3 })
    await tick()
    f.emit('info depth 3 multipv 1 score cp 10 pv e2e4')
    f.emit('bestmove e2e4')
    expect((await a).map((l) => l.depth)).toEqual([3])
  })

  it('drops stale-depth lines when a new depth starts', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const seen: number[][] = []
    const a = e.analyse('fenA', { depth: 9, multipv: 2 }, (l) => seen.push(l.map((x) => x.depth)))
    await tick()
    f.emit('info depth 7 multipv 1 score cp 10 pv e2e4')
    f.emit('info depth 7 multipv 2 score cp 5 pv d2d4')
    f.emit('info depth 8 multipv 1 score cp 12 pv e2e4')
    expect(seen.at(-1)).toEqual([8])
    f.emit('bestmove e2e4')
    await a
  })

  it('handles three rapid analyse calls; only the last keeps firing onUpdate', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const u1: number[] = [], u2: number[] = [], u3: number[] = []
    const a = e.analyse('fenA', { depth: 5, multipv: 1 }, (l) => u1.push(l.length))
    await tick()
    f.emit('info depth 1 multipv 1 score cp 1 pv e2e4')
    const b = e.analyse('fenB', { depth: 5, multipv: 1 }, (l) => u2.push(l.length))
    const c = e.analyse('fenC', { depth: 5, multipv: 1 }, (l) => u3.push(l.length))
    f.emit('info depth 2 multipv 1 score cp 2 pv e2e4') // late line from the stopped search
    expect(u1).toEqual([1]) // nothing after supersession
    f.emit('bestmove e2e4')
    expect((await a)[0]?.depth).toBe(2)
    expect(await b).toEqual([])
    await tick()
    expect(f.sent.filter((s) => s.startsWith('position'))).toEqual(['position fen fenA', 'position fen fenC'])
    f.emit('info depth 1 multipv 1 score cp 3 pv c2c4')
    f.emit('bestmove c2c4')
    expect((await c)[0]?.pv).toEqual(['c2c4'])
    expect(u2).toEqual([])
    expect(u3).toEqual([1])
  })

  it('dispose mid-search resolves the running job and rejects later calls', async () => {
    const f = fake()
    const e = new UciEngine(f.transport, 'lite-single')
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    await tick()
    f.emit('info depth 2 multipv 1 score cp 2 pv e2e4')
    const b = e.analyse('fenB', { depth: 5, multipv: 1 })
    e.dispose()
    expect((await a)[0]?.depth).toBe(2)
    expect(await b).toEqual([])
    expect(f.terminated()).toBe(1)
    await expect(e.analyse('fenC', { depth: 5, multipv: 1 })).rejects.toBeInstanceOf(EngineError)
  })
})

describe('FallbackEngine', () => {
  /** A maker that records each flavour and keeps its fake transport. */
  function maker(failing: Flavor[]) {
    const made: { flavor: Flavor; f: ReturnType<typeof fake> }[] = []
    const make = (flavor: Flavor) => {
      const f = fake()
      if (failing.includes(flavor)) f.transport.send = () => queueMicrotask(() => f.error(`${flavor} failed to load`))
      made.push({ flavor, f })
      return new UciEngine(f.transport, flavor)
    }
    return { make, made }
  }

  it('reruns a search on lite-single when lite fails to start, and stays there', async () => {
    const m = maker(['lite'])
    let fellBack = 0
    const e = new FallbackEngine(m.make, () => fellBack++)
    expect(e.flavor).toBe('lite')
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    await tick()
    await tick()
    expect(m.made.map((x) => x.flavor)).toEqual(['lite', 'lite-single'])
    expect(e.flavor).toBe('lite-single')
    expect(e.defaultDepth).toBe(12)
    const single = m.made[1]!.f
    single.emit('info depth 5 multipv 1 score cp 10 pv e2e4')
    single.emit('bestmove e2e4')
    expect((await a)[0]?.pv).toEqual(['e2e4'])
    expect(fellBack).toBe(1)
    expect(m.made[0]!.f.terminated()).toBeGreaterThan(0)
  })

  it('recovers from a crash mid-search the same way', async () => {
    const m = maker([])
    const e = new FallbackEngine(m.make)
    const a = e.analyse('fenA', { depth: 5, multipv: 1 })
    await tick()
    m.made[0]!.f.error('oom')
    await tick()
    expect(e.flavor).toBe('lite-single')
    const single = m.made[1]!.f
    expect(single.sent).toContain('position fen fenA')
    single.emit('info depth 5 multipv 1 score cp 3 pv d2d4')
    single.emit('bestmove d2d4')
    expect((await a)[0]?.pv).toEqual(['d2d4'])
  })

  it('falls back only once: a failing lite-single surfaces', async () => {
    const m = maker(['lite', 'lite-single'])
    const e = new FallbackEngine(m.make)
    await expect(e.analyse('fenA', { depth: 5, multipv: 1 })).rejects.toThrow('lite-single failed to load')
    expect(m.made).toHaveLength(2)
    await expect(e.analyse('fenB', { depth: 5, multipv: 1 })).rejects.toBeInstanceOf(EngineError)
    expect(m.made).toHaveLength(2)
  })
})

describe('createEngine', () => {
  const g = globalThis as { crossOriginIsolated?: boolean }
  const was = g.crossOriginIsolated
  afterEach(() => void (g.crossOriginIsolated = was))

  it('honours a forced flavour, and runs single-threaded for the session after a fallback', async () => {
    g.crossOriginIsolated = true
    const flavors: Flavor[] = []
    const make = (flavor: Flavor) => {
      flavors.push(flavor)
      const f = fake()
      if (flavor === 'lite') f.transport.send = () => queueMicrotask(() => f.error('no threads'))
      return new UciEngine(f.transport, flavor)
    }
    expect(createEngine('lite-single', make).flavor).toBe('lite-single')
    const e = createEngine(undefined, make)
    expect(e.flavor).toBe('lite')
    void e.analyse('fenA', { depth: 5, multipv: 1 }).catch(() => {})
    await tick()
    await tick()
    expect(e.flavor).toBe('lite-single')
    expect(createEngine(undefined, make).flavor).toBe('lite-single') // a Retry stays single-threaded
    expect(flavors).toEqual(['lite-single', 'lite', 'lite-single', 'lite-single'])
  })
})
