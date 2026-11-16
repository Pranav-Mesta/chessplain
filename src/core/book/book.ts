import { parseFen, makeFen } from 'chessops/fen'
import { Chess } from 'chessops/chess'
import data from './openings.json'

const book = data as unknown as Record<string, [string, string] | 0>

/** EPD key: first four FEN fields, with the ep square normalised the way chessops does. */
function toEpd(fen: string): string {
  const setup = parseFen(fen)
  if (setup.isOk) {
    const pos = Chess.fromSetup(setup.value)
    if (pos.isOk) return makeFen(pos.value.toSetup()).split(' ').slice(0, 4).join(' ')
  }
  return fen.trim().split(/\s+/).slice(0, 4).join(' ')
}

export function isBook(fen: string): boolean {
  return Object.hasOwn(book, toEpd(fen))
}

export function openingName(fen: string): { eco: string; name: string } | null {
  const key = toEpd(fen)
  const entry = Object.hasOwn(book, key) ? book[key] : undefined
  return entry ? { eco: entry[0], name: entry[1] } : null
}
