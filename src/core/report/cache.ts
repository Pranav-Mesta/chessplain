import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { GameTree } from '../tree/tree'
import type { GameReport } from './analyse'

interface ChessplainDB extends DBSchema {
  reports: { key: string; value: GameReport }
  lines: { key: string; value: SavedLines }
}

let dbPromise: Promise<IDBPDatabase<ChessplainDB>> | undefined

function db() {
  dbPromise ??= openDB<ChessplainDB>('chessplain', 1, {
    upgrade(d) {
      d.createObjectStore('reports')
      d.createObjectStore('lines')
    },
  })
  return dbPromise
}

/** A game's tree with its user side lines, stamped with when it was saved (ms, monotonic per page). */
export type SavedLines = GameTree & { savedAt?: number }

/** Bump when grading or accuracy changes, so reports saved under the old rules are analysed again. */
const GRADING = 4
const reportKey = (gameKey: string, depth: number) => `${gameKey}@${depth}#g${GRADING}`

export const cache = {
  async get(gameKey: string, depth: number): Promise<GameReport | undefined> {
    return (await db()).get('reports', reportKey(gameKey, depth))
  },
  async put(r: GameReport): Promise<void> {
    const d = await db()
    const tx = d.transaction('reports', 'readwrite')
    const key = reportKey(r.gameKey, r.depth)
    const old = await tx.store.get(key)
    // Monotonic: never replace a further-along (or complete) report with a stale one. Reports from
    // before the quick pass have no `refined`: all they analysed was full depth.
    const progress = (x: GameReport) => x.analysed + (x.refined ?? x.analysed)
    if (!old || (!old.complete && progress(old) <= progress(r))) await tx.store.put(r, key)
    await tx.done
  },
  /** User side lines for a game. */
  async getLines(gameKey: string): Promise<SavedLines | undefined> {
    return (await db()).get('lines', gameKey)
  },
  async putLines(gameKey: string, tree: GameTree, savedAt?: number): Promise<void> {
    await (await db()).put('lines', savedAt === undefined ? tree : { ...tree, savedAt }, gameKey)
  },
}
