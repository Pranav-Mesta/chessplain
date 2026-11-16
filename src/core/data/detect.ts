import { USERNAME_RE } from './http'
import type { Detected } from './types'

const LICHESS = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:[/?#]|$)/i
const CHESSCOM =
  /^(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:game\/(?:live|daily)|live\/game|daily\/game|game)\/(\d+)(?:[/?#]|$)/i

export function detect(input: string): Detected {
  const text = input.trim()
  if (text === '') return { kind: 'empty' }
  if (text.startsWith('[') || /^1\s*\./.test(text)) return { kind: 'pgn', text }
  const li = LICHESS.exec(text)
  if (li) return { kind: 'lichessGame', id: li[1]! }
  const cc = CHESSCOM.exec(text)
  if (cc) return { kind: 'chesscomGame', id: cc[1]! }
  const name = text.toLowerCase()
  if (USERNAME_RE.test(name)) return { kind: 'username', value: name }
  return { kind: 'empty' }
}
