import { USERNAME_RE } from './http'
import type { Detected } from './types'

const LICHESS = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:[/?#]|$)/i
const NON_GAME = new Set(['analysis', 'practice', 'training', 'insights', 'broadcast', 'tutorial', 'overview', 'streamer', 'tv'])
const SAN = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?[!?]*$/
const isMovetext = (t: string) => {
  const toks = t.split(/\s+/).map((x) => x.replace(/^\d+\.+/, '')).filter(Boolean)
  return toks.length >= 2 && toks.every((x) => SAN.test(x))
}
const CHESSCOM =
  /^(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:game\/(?:live|daily)|live\/game|daily\/game|game)\/(\d+)(?:[/?#]|$)/i

export function detect(input: string): Detected {
  const text = input.trim()
  if (text === '') return { kind: 'empty' }
  if (/^[[{;%]/.test(text) || /^1\s*\./.test(text) || isMovetext(text)) return { kind: 'pgn', text }
  const li = LICHESS.exec(text)
  if (li && !NON_GAME.has(li[1]!.toLowerCase())) return { kind: 'lichessGame', id: li[1]! }
  const cc = CHESSCOM.exec(text)
  if (cc) return { kind: 'chesscomGame', id: cc[1]! }
  const name = text.toLowerCase()
  if (USERNAME_RE.test(name)) return { kind: 'username', value: name }
  return { kind: 'empty' }
}
