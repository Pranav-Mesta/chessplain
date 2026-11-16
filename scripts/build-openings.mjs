// Builds src/core/book/openings.json from lichess-org/chess-openings (CC0).
// Format: { [epd]: [eco, name] | 0 }. 0 = book position with no named line ending there.
import { writeFileSync } from 'node:fs'
import { Chess } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'

const SOURCE_SHA = '3ba6b20d31b2e6125cb0e6a2e792f400717d9d39'
const BASE = `https://raw.githubusercontent.com/lichess-org/chess-openings/${SOURCE_SHA}`
const OUT = new URL('../src/core/book/openings.json', import.meta.url)

const epd = (pos) => makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ')

const book = {}
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${BASE}/${file}.tsv`)
  if (!res.ok) throw new Error(`${file}.tsv: HTTP ${res.status}`)
  const [header, ...rows] = (await res.text()).split('\n').filter((l) => l.trim() !== '')
  if (header.trim() !== 'eco\tname\tpgn') throw new Error(`${file}.tsv: unexpected header ${header}`)
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const pos = Chess.default()
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)
    for (const san of sans) {
      const move = parseSan(pos, san)
      if (!move) throw new Error(`${eco} ${name}: illegal move ${san}`)
      pos.play(move)
      const key = epd(pos)
      if (!(key in book)) book[key] = 0
    }
    // Line ends here; if two lines transpose, the later file entry wins.
    book[epd(pos)] = [eco, name]
  }
}

writeFileSync(OUT, JSON.stringify(book))
console.log(`wrote ${Object.keys(book).length} positions`)
