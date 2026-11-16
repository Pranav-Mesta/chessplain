import { describe, expect, it } from 'vitest'
import { UciEngine, type Transport } from './engine'

function fake() {
  const sent: string[] = []
  let cb: (l: string) => void = () => {}
  const transport: Transport = {
    send: (c) => {
      sent.push(c)
      if (c === 'uci') queueMicrotask(() => cb('uciok'))
      if (c === 'isready') queueMicrotask(() => cb('readyok'))
    },
    onLine: (f) => (cb = f),
    terminate: () => {},
  }
  return { sent, emit: (l: string) => cb(l), transport }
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
})
