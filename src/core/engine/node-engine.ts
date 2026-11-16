/// <reference types="node" />
import { createRequire } from 'node:module'
import { UciEngine, type EngineClient, type Transport } from './engine'

/** Tests only: runs the npm `stockfish` package (lite-single) in-process. Never import from browser code. */
export function createNodeEngine(): EngineClient {
  const require = createRequire(import.meta.url)
  // The engine factory keeps module-level state; a fresh module per instance
  // lets several engines coexist in one process.
  delete require.cache[require.resolve('stockfish/bin/stockfish-19-lite-single.js')]
  let cb: (line: string) => void = () => {}
  const sf = require('stockfish')('lite-single', (out: unknown) => {
    for (const line of String(out).split('\n')) if (line) cb(line)
  }) as { processCommand(cmd: string): void; terminate(): void }
  const transport: Transport = {
    send: (cmd) => sf.processCommand(cmd),
    onLine: (f) => {
      cb = f
    },
    // The in-process engine has no error channel; synchronous send() throws are
    // caught by UciEngine itself.
    onError: () => {},
    terminate: () => sf.terminate(),
  }
  return new UciEngine(transport, 'lite-single')
}
