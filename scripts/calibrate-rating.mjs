// Calibrates a rating-from-accuracy line per time class (reduced major axis) from the Lichess open database (CC0).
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

const MIN_CLASS_SAMPLES = 2000 // under this a class borrows the pooled slope and clamp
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

/** Mean, standard deviation and Pearson correlation of accuracy (x) and rating (y). */
function stats(pairs) {
  const n = pairs.length
  const meanA = pairs.reduce((s, p) => s + p[0], 0) / n
  const meanR = pairs.reduce((s, p) => s + p[1], 0) / n
  let saa = 0
  let srr = 0
  let sar = 0
  for (const [a, r] of pairs) {
    saa += (a - meanA) ** 2
    srr += (r - meanR) ** 2
    sar += (a - meanA) * (r - meanR)
  }
  return { n, meanA, meanR, sdA: Math.sqrt(saa / n), sdR: Math.sqrt(srr / n), r: sar / Math.sqrt(saa * srr) }
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d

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
  const pooled = Object.values(samples).flat()
  const pooledStats = stats(pooled)
  const pooledRatings = pooled.map((p) => p[1]).sort((x, y) => x - y)
  const pooledLine = {
    slope: pooledStats.sdR / pooledStats.sdA,
    minR: percentile(pooledRatings, 0.01),
    maxR: percentile(pooledRatings, 0.99),
  }
  const pooledFallback = []
  for (const [tc, pairs] of Object.entries(samples)) {
    const st = stats(pairs)
    if (!(st.r > 0)) throw new Error(`${tc}: accuracy and rating are not positively correlated (r = ${st.r})`)
    const ratings = pairs.map((p) => p[1]).sort((x, y) => x - y)
    let slope = st.sdR / st.sdA
    let minR = percentile(ratings, 0.01)
    let maxR = percentile(ratings, 0.99)
    if (st.n < MIN_CLASS_SAMPLES) {
      // sparse class (classical is rare among eval-annotated games): pooled slope and clamp, own means
      ;({ slope, minR, maxR } = pooledLine)
      pooledFallback.push(tc)
    }
    tables[tc] = {
      meanA: round(st.meanA, 3),
      meanR: round(st.meanR, 1),
      slope: round(slope, 3),
      minR,
      maxR,
      n: st.n,
      r: round(st.r, 3),
    }
    console.log(`${tc}: ${JSON.stringify(tables[tc])}`)
  }
  const json = {
    source: 'https://database.lichess.org/standard/lichess_db_standard_rated_YYYY-MM.pgn.zst',
    license: 'CC0 (Lichess open database)',
    months,
    games: qualifying,
    method:
      'per time class, reduced major axis line through (meanA, meanR) with slope sd(rating) / sd(accuracy) over per-player samples; rating = meanR + slope * (accuracy - meanA), clamped to the 1st and 99th percentile of observed ratings',
    pooledFallback,
    pooledFallbackNote: `classes under ${MIN_CLASS_SAMPLES} samples use the pooled all-class slope and clamp with their own means`,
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
