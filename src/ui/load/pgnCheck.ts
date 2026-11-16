import { PgnError, parsePgn } from '../../core/tree/pgn'

export type PgnCheck =
  | { ok: true }
  | {
      ok: false
      message: string
      /** Character range of the offending move in the input. */
      mark?: { start: number; end: number }
      /** The readable part before the bad move, when it holds at least one full move. */
      legal?: { pgn: string; moves: number }
    }

interface Tok {
  text: string
  start: number
  end: number
}

/** Mainline SAN tokens with their positions (headers, comments, variations, NAGs, numbers skipped). */
export function mainlineTokens(text: string): Tok[] {
  const out: Tok[] = []
  let depth = 0
  const re = /\[[^\]]*\]|\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|\d+\.(?:\.\.)?|[^\s(){}[\];]+/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const t = m[0]
    if (t === '(') depth++
    else if (t === ')') depth = Math.max(0, depth - 1)
    else if (depth > 0 || /^[[{;$]/.test(t) || /^\d+\.(\.\.)?$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue
    else {
      // "12.Nxe9" written without a space
      const num = /^\d+\.+/.exec(t)
      const off = num ? num[0].length : 0
      const san = t.slice(off).replace(/[!?]+$/, '')
      if (san) out.push({ text: san, start: m.index + off, end: m.index + off + san.length })
    }
  }
  return out
}

function badSquare(san: string): string | null {
  const m = /([a-z])(\d+)(?:=[QRBN])?[+#]?$/.exec(san.replace(/[!?]+$/, ''))
  if (!m) return null
  const sq = m[1]! + m[2]!
  return m[1]! > 'h' || !/^[1-8]$/.test(m[2]!) ? sq : null
}

const SAN_SHAPE =
  /^(?:[KQRBNP]?[a-h]?[1-8]?[x:-]?[a-h][1-8](?:=?[QRBNqrbn])?|[O0]-[O0](?:-[O0])?|--|Z0)[+#]?(?:e\.p\.)?$/

function failure(text: string, toks: Tok[], index: number, message: string, moveNo: number): PgnCheck {
  const tok = toks[index]!
  const res: PgnCheck = { ok: false, message, mark: { start: tok.start, end: tok.end } }
  const moves = index % 2 === 0 ? moveNo - 1 : moveNo
  if (moves > 0) {
    const head = text.slice(0, tok.start).replace(/\d+\.(\.\.)?\s*$/, '').trimEnd()
    try {
      parsePgn(head)
      res.legal = { pgn: head, moves }
    } catch {
      // the bad move sits somewhere a cut can't fix: no partial review
    }
  }
  return res
}

/** Validates a PGN and, when a move can't be read, says where and what is still reviewable. */
export function checkPgn(text: string): PgnCheck {
  const toks = mainlineTokens(text)
  // chessops skips tokens that aren't moves at all; catch those first so the mark lands on them
  const junk = toks.findIndex((t) => !SAN_SHAPE.test(t.text))
  if (junk === 0 && !/\d+\./.test(text)) return { ok: false, message: 'This isn’t a PGN that can be read.' }
  if (junk >= 0) {
    const t = toks[junk]!.text
    const sq = badSquare(t)
    const moveNo = Math.floor(junk / 2) + 1
    return failure(text, toks, junk, `Move ${moveNo} can’t be read: ${sq ? `${sq} isn’t a square` : `${t} isn’t a move`}.`, moveNo)
  }
  try {
    parsePgn(text)
    return { ok: true }
  } catch (e) {
    if (!(e instanceof PgnError)) throw e
    const m = /^Illegal move "(.+)" after ply (\d+)$/.exec(e.message)
    if (!m) {
      return {
        ok: false,
        message: e.message.startsWith('Invalid starting position') ? 'The starting position can’t be read.' : 'This isn’t a PGN that can be read.',
      }
    }
    const san = m[1]!
    const ply = Number(m[2])
    const moveNo = Math.floor(ply / 2) + 1
    const message = `Move ${moveNo} can’t be read: ${san} isn’t a legal move.`
    const index = toks[ply]?.text === san ? ply : toks.findIndex((t) => t.text === san)
    if (index < 0) return { ok: false, message }
    return failure(text, toks, index, message, moveNo)
  }
}
