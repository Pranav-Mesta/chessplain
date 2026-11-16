// Calibrates rating -> accuracy curves from the Lichess open database (CC0).
// Streams a monthly .pgn.zst over HTTP, decodes it on the fly with fzstd and
// aborts the request once enough eval-annotated games are collected.
// The server throttles each connection to tens of KB/s, so several months are
// streamed in parallel, each contributing an equal share of the target.
// Per-player samples are cached in .cache/rating-samples.json (git-ignored);
// --refit rebuilds the table from that cache without downloading.
// Usage: node scripts/calibrate-rating.mjs [--refit] [targetGames] [YYYY-MM ...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Decompress } from 'fzstd'
import { gameAccuracy, winPercent } from '../src/core/math/winchance.ts'
import { timeClassFromHeaders } from '../src/core/report/timeclass.ts'

const args = process.argv.slice(2).filter((a) => a !== '--refit')
const refit = process.argv.includes('--refit')
const target = Number(args[0] ?? 40000)
let months = args.length > 1
  ? args.slice(1)
  : ['2026-10', '2026-09', '2026-08', '2026-07', '2026-06', '2026-05', '2026-04', '2026-03']
const urlOf = (month) => `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`
const out = new URL('../src/core/report/rating-table.json', import.meta.url)

const cacheUrl = new URL('../.cache/rating-samples.json', import.meta.url)

const BIN = 100 // rating points per bin
const MIN_SAMPLES = 50
// a class with fewer than MIN_BINS usable bins falls back to wider bins and a lower floor
const MIN_BINS = 6
const SPARSE_BIN = 200
const SPARSE_MIN_SAMPLES = 15
// Lichess omits the eval of the starting position; cp 15 is about 51% for white.
const ROOT_CP = 15

let samples = { bullet: [], blitz: [], rapid: [], classical: [] } // [accuracy, rating]
let qualifying = 0 // games, set from the cache when refitting
let scanned = 0
let totalBytes = 0
const started = Date.now()

/** White-POV win% from a "[%eval x]" comment, or undefined. */
function evalWin(comment) {
  const m = /\[%eval (#?-?\d+(?:\.\d+)?)\]/.exec(comment)
  if (!m) return undefined
  const v = m[1]
  if (v.startsWith('#')) return winPercent({ mate: Number(v.slice(1)) }, 'white', 'white')
  return winPercent({ cp: Math.round(Number(v) * 100) }, 'white', 'white')
}

/** Adds one game's two samples; returns true when it qualified. */
function handleGame(headers, movetext) {
  scanned++
  if (!movetext.includes('[%eval')) return false
  const variant = headers.Variant
  if (variant !== undefined && variant !== 'Standard') return false
  const tc = headers.TimeControl
  if (tc === undefined) return false
  const wElo = Number(headers.WhiteElo)
  const bElo = Number(headers.BlackElo)
  if (!Number.isFinite(wElo) || !Number.isFinite(bElo) || wElo <= 0 || bElo <= 0) return false

  const evals = [winPercent({ cp: ROOT_CP }, 'white', 'white')]
  let lastSan = ''
  let lastHasEval = false
  let moves = 0
  for (const t of movetext.matchAll(/\{([^}]*)\}|([^\s{}]+)/g)) {
    if (t[1] !== undefined) {
      if (moves === 0) continue
      const w = evalWin(t[1])
      if (w !== undefined && evals.length === moves) {
        evals.push(w)
        lastHasEval = true
      }
    } else {
      const tok = t[2]
      if (/^\d+\.+$/.test(tok) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok) || tok.startsWith('$')) continue
      moves++
      lastSan = tok
      lastHasEval = false
    }
  }
  // Lichess leaves the mating move without an eval; its result is known.
  if (evals.length === moves && !lastHasEval && lastSan.endsWith('#')) {
    evals.push(moves % 2 === 1 ? 100 : 0)
  }
  if (evals.length !== moves + 1) return false // some move has no eval
  if (Math.floor(moves / 2) < 10) return false

  const tcls = timeClassFromHeaders({ TimeControl: tc })
  samples[tcls].push([gameAccuracy(evals, 'white'), wElo])
  samples[tcls].push([gameAccuracy(evals, 'black'), bElo])
  qualifying++
  return true
}

/** Pool adjacent violators: weighted isotonic (non-decreasing) regression. */
function isotonic(points) {
  const blocks = []
  for (const p of points) {
    blocks.push({ v: p.v, w: p.w, n: 1 })
    while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
      const b = blocks.pop()
      const a = blocks.pop()
      blocks.push({ v: (a.v * a.w + b.v * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n })
    }
  }
  return blocks.flatMap((b) => Array(b.n).fill(b.v))
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Rating bins of `bin` points; per bin the median accuracy. Result is
 * [binCentreRating, accuracy][] with accuracy forced non-decreasing (weighted PAV).
 */
function buildCurve(pairs, bin, minSamples) {
  const bins = new Map()
  for (const [acc, rating] of pairs) {
    const k = Math.floor(rating / bin)
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k).push(acc)
  }
  const kept = [...bins.entries()]
    .filter(([, a]) => a.length >= minSamples)
    .sort((x, y) => x[0] - y[0])
    .map(([k, a]) => ({ rating: k * bin + bin / 2, v: median(a), w: a.length }))
  const fitted = isotonic(kept)
  return kept.map((p, i) => [p.rating, Math.round(fitted[i] * 100) / 100])
}

async function streamMonth(month, quota) {
  const url = urlOf(month)
  const ctrl = new AbortController()
  let res = await fetch(url, { signal: ctrl.signal })
  for (let tries = 0; res.status === 429 && tries < 20; tries++) {
    await new Promise((r) => setTimeout(r, 15000)) // rate limited: wait and retry
    res = await fetch(url, { signal: ctrl.signal })
  }
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`)

  const text = new TextDecoder()
  let carry = ''
  let headers = {}
  let movetext = ''
  let inMoves = false
  let mine = 0
  let done = false

  const line = (l) => {
    if (l.startsWith('[')) {
      if (inMoves) {
        if (handleGame(headers, movetext)) mine++
        headers = {}
        movetext = ''
        inMoves = false
      }
      const m = /^\[(\w+) "(.*)"\]$/.exec(l)
      if (m) headers[m[1]] = m[2]
    } else if (l.trim() !== '') {
      inMoves = true
      movetext += l + ' '
    }
  }

  const dec = new Decompress((chunk) => {
    if (done) return
    const parts = (carry + text.decode(chunk, { stream: true })).split('\n')
    carry = parts.pop() ?? ''
    for (const l of parts) {
      line(l)
      if (mine >= quota) {
        done = true
        return
      }
    }
  })

  const reader = res.body.getReader()
  while (!done) {
    const { value, done: end } = await reader.read()
    if (end) break
    totalBytes += value.length
    dec.push(value)
  }
  ctrl.abort() // never read the rest of the file
  await reader.cancel().catch(() => {})
  console.log(`${month} finished: ${mine} games`)
}

async function download() {
  console.log(`months ${months.join(' ')}`)
  console.log(`target ${target} qualifying games`)
  const quota = Math.ceil(target / months.length)
  const timer = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000)
    console.log(`${s}s  ${(totalBytes / 1e6).toFixed(0)} MB  scanned ${scanned}  qualifying ${qualifying}/${target}`)
  }, 10000)
  await Promise.all(months.map((m) => streamMonth(m, quota)))
  clearInterval(timer)
  console.log(`stopped: scanned ${scanned}, qualifying ${qualifying}, ${(totalBytes / 1e6).toFixed(0)} MB read`)
  mkdirSync(new URL('../.cache/', import.meta.url), { recursive: true })
  writeFileSync(cacheUrl, JSON.stringify({ months, games: qualifying, samples }))
}

function fit() {
  const tables = {}
  const sparse = []
  for (const [tc, pairs] of Object.entries(samples)) {
    tables[tc] = buildCurve(pairs, BIN, MIN_SAMPLES)
    if (tables[tc].length < MIN_BINS) {
      // sparse class (classical is rare among eval-annotated games): wider bins, lower floor
      tables[tc] = buildCurve(pairs, SPARSE_BIN, SPARSE_MIN_SAMPLES)
      sparse.push(tc)
    }
    console.log(`${tc}: ${pairs.length} samples, ${tables[tc].length} bins`)
  }
  const json = {
    source: 'https://database.lichess.org/standard/lichess_db_standard_rated_YYYY-MM.pgn.zst',
    license: 'CC0 (Lichess open database)',
    months,
    games: qualifying,
    method:
      'per player: game Elo in 100-point bins (bin centre), median gameAccuracy per bin, bins under 50 samples dropped (sparseClasses: 200-point bins, 15 samples), weighted isotonic regression (pool adjacent violators) for a non-decreasing accuracy-vs-rating curve; tables are [rating, accuracy][] and runtime inverts them',
    sparseClasses: sparse,
    tables,
  }
  writeFileSync(out, JSON.stringify(json) + '\n')
  console.log(`wrote ${out.pathname}`)
}

async function main() {
  if (refit) {
    if (!existsSync(cacheUrl)) throw new Error('no cache: run without --refit first')
    const c = JSON.parse(readFileSync(cacheUrl, 'utf8'))
    samples = c.samples
    months = c.months
    qualifying = c.games
    console.log(`refit from cache: ${qualifying} games, months ${months.join(' ')}`)
  } else {
    await download()
  }
  fit()
}

main().then(
  () => process.exit(0), // aborted streams can keep the event loop alive
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
