import { MOVES, EVALS, CURRENT_PLY, GRADES, GRADE_NAME, POSITION, winPct } from './data.mjs'

/* ---------- icons: one 20px grid, 1.75 stroke, round caps ---------- */
const I = {
  first: '<path d="M5 4v12M15 5l-6 5 6 5"/>',
  prev: '<path d="M12.5 5l-5 5 5 5"/>',
  next: '<path d="M7.5 5l5 5-5 5"/>',
  last: '<path d="M15 4v12M5 5l6 5-6 5"/>',
  flip: '<path d="M6 3v13M3 13l3 3 3-3M14 17V4M11 7l3-3 3 3"/>',
  sound: '<path d="M4 8h3l4-3.5v11L7 12H4z"/><path d="M14 7.5a3.5 3.5 0 010 5"/>',
  link: '<path d="M8.5 11.5a3 3 0 004.2 0l2.8-2.8a3 3 0 00-4.2-4.2l-.9.9"/><path d="M11.5 8.5a3 3 0 00-4.2 0l-2.8 2.8a3 3 0 004.2 4.2l.9-.9"/>',
  back: '<path d="M11.5 5l-5 5 5 5"/>',
  arrow: '<path d="M4 10h12M11 5l5 5-5 5"/>',
  search: '<circle cx="9" cy="9" r="5.25"/><path d="M13 13l3.5 3.5"/>',
  sun: '<circle cx="10" cy="10" r="3.25"/><path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1 1M14.3 14.3l1 1M4.7 15.3l1-1M14.3 5.7l1-1"/>',
  moon: '<path d="M15.5 12.2A6 6 0 017.8 4.5a6 6 0 107.7 7.7z"/>',
  more: '<circle cx="5" cy="10" r=".9"/><circle cx="10" cy="10" r=".9"/><circle cx="15" cy="10" r=".9"/>',
  key: '<path d="M10 3l2 4.2 4.5.6-3.3 3.1.8 4.6L10 13.3l-4 2.2.8-4.6L3.5 7.8 8 7.2z"/>',
  ext: '<path d="M8 4H4.5v11.5H16V12M11 4h5v5M16 4l-7 7"/>',
  retry: '<path d="M16 10a6 6 0 11-1.8-4.3M16 3.5v3.5h-3.5"/>',
  share: '<path d="M10 3v9M6.5 6.5L10 3l3.5 3.5M4.5 11v5h11v-5"/>',
  copy: '<rect x="7" y="7" width="9" height="9" rx="1.5"/><path d="M13 7V4.5A1.5 1.5 0 0011.5 3h-7A1.5 1.5 0 003 4.5v7A1.5 1.5 0 004.5 13H7"/>',
  close: '<path d="M5 5l10 10M15 5L5 15"/>',
  alert: '<path d="M10 3l7.5 13h-15z"/><path d="M10 8.5v3.5M10 14.2v.1"/>',
  pgn: '<path d="M5 3h7l3 3v11H5z"/><path d="M8 9h4.5M8 12h4.5"/>',
  down: '<path d="M5 7.5l5 5 5-5"/>',
}
export const icon = (n, s = 20, cls = '') =>
  `<svg class="ic ${cls}" width="${s}" height="${s}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`

/* ---------- logo mark: four squares, one lifted ---------- */
export const logo = (s = 22) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 22 22" aria-hidden="true"><rect x="1" y="1" width="20" height="20" rx="3" fill="currentColor" opacity=".18"/><rect x="1" y="1" width="10" height="10" rx="3" fill="currentColor"/><rect x="11" y="11" width="10" height="10" rx="3" fill="currentColor"/></svg>`

/* ---------- grade glyphs: distinct silhouettes ---------- */
const SHAPE = {
  brilliant: '<path d="M10 .8L19.2 10 10 19.2.8 10z"/>',
  great: '<circle cx="10" cy="10" r="9"/>',
  best: '<path d="M10 .6l2.75 6.05 6.6.7-4.95 4.45 1.4 6.5L10 14.95 4.2 18.3l1.4-6.5L.65 7.35l6.6-.7z"/>',
  excellent: '<path d="M10 .8l8 4.6v9.2l-8 4.6-8-4.6V5.4z"/>',
  good: '<circle cx="10" cy="10" r="8" fill="none" stroke-width="2.2"/>',
  book: '<path d="M3.5 1.5h13v17L10 14l-6.5 4.5z"/>',
  inaccuracy: '<path d="M10 1.2l9 16.6H1z"/>',
  mistake: '<rect x="1.5" y="1.5" width="17" height="17" rx="4"/>',
  blunder: '<path d="M6.3 1h7.4L19 6.3v7.4L13.7 19H6.3L1 13.7V6.3z"/>',
  miss: '<path d="M10 18.8L1 2.2h18z"/>',
}
const MARK = {
  brilliant: '<text x="10" y="13.6" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="-.6">!!</text>',
  great: '<text x="10" y="14" text-anchor="middle" font-size="11" font-weight="800">!</text>',
  best: '',
  excellent: '<path d="M6.3 11.6L10 7.9l3.7 3.7" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  good: '<path d="M6.6 10.2l2.3 2.3 4.6-4.8" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '',
  inaccuracy: '<text x="10" y="16" text-anchor="middle" font-size="8.2" font-weight="800" letter-spacing="-.4">?!</text>',
  mistake: '<text x="10" y="14" text-anchor="middle" font-size="11" font-weight="800">?</text>',
  blunder: '<text x="10" y="13.7" text-anchor="middle" font-size="9.5" font-weight="800" letter-spacing="-.6">??</text>',
  miss: '<path d="M7.6 5.4l4.8 4.8M12.4 5.4l-4.8 4.8" fill="none" stroke-width="2" stroke-linecap="round"/>',
}
export const glyph = (g, s = 18) => {
  if (!g) return ''
  const hollow = g === 'good'
  return `<svg class="glyph" width="${s}" height="${s}" viewBox="0 0 20 20" role="img" aria-label="${GRADE_NAME[g]}">` +
    `<g style="fill:${hollow ? 'none' : `var(--g-${g})`};stroke:var(--g-${g})" stroke-width="0">${SHAPE[g]}</g>` +
    `<g style="fill:${hollow ? `var(--g-${g})` : 'var(--grade-ink)'};stroke:${hollow ? `var(--g-${g})` : 'var(--grade-ink)'}" font-family="var(--font-ui)">${MARK[g]}</g></svg>`
}

/* ---------- pieces ---------- */
const PIECE = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const piece = (ch) => {
  if (ch === '.') return ''
  const white = ch === ch.toUpperCase()
  return `<i class="pc ${white ? 'w' : 'b'}${ch.toLowerCase()}"></i>`
}

/* ---------- board with printed border: left band = eval, bottom = files, right = ranks ---------- */
export const board = ({ sq = 82, band = 18, lastFrom = 'b5', lastTo = 'd7', check = 'e8', evalCp = EVALS[CURRENT_PLY], arrows = [], position = POSITION, evalLabel = '+7.4' } = {}) => {
  const files = 'abcdefgh'
  let cells = ''
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const name = files[f] + (8 - r)
      const light = (r + f) % 2 === 0
      const cls = ['sq', light ? 'l' : 'd']
      if (name === lastFrom || name === lastTo) cls.push('last')
      if (name === check) cls.push('chk')
      cells += `<div class="${cls.join(' ')}">${piece(position[r][f])}</div>`
    }
  }
  const pct = winPct(evalCp)
  const size = sq * 8
  const fileLbl = [...files].map((c) => `<span>${c}</span>`).join('')
  const rankLbl = [8, 7, 6, 5, 4, 3, 2, 1].map((c) => `<span>${c}</span>`).join('')
  const ax = (s) => { const f = files.indexOf(s[0]); const r = 8 - +s[1]; return [(f + 0.5) * sq, (r + 0.5) * sq] }
  const arrowSvg = arrows.length
    ? `<svg class="arrows" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${arrows.map(([a, b, kind]) => {
        const [x1, y1] = ax(a); const [x2, y2] = ax(b); const ang = Math.atan2(y2 - y1, x2 - x1)
        const hs = sq * 0.32; const ex = x2 - Math.cos(ang) * hs * 0.9; const ey = y2 - Math.sin(ang) * hs * 0.9
        const col = kind === 'alt' ? 'var(--arrow-alt)' : 'var(--arrow-best)'
        const p1 = [x2 - Math.cos(ang) * hs - Math.sin(ang) * hs * 0.62, y2 - Math.sin(ang) * hs + Math.cos(ang) * hs * 0.62]
        const p2 = [x2 - Math.cos(ang) * hs + Math.sin(ang) * hs * 0.62, y2 - Math.sin(ang) * hs - Math.cos(ang) * hs * 0.62]
        return `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="${sq * 0.17}" stroke-linecap="round"/><path d="M${x2},${y2} L${p1} L${p2}z" fill="${col}"/>`
      }).join('')}</svg>`
    : ''
  return `<div class="board" style="--sq:${sq}px;--bandw:${band}px">
    <div class="band-eval" aria-label="Evaluation ${evalLabel}"><div class="eval-w" style="height:${pct.toFixed(1)}%"></div><span class="eval-num">${evalLabel}</span></div>
    <div class="squares">${cells}${arrowSvg}</div>
    <div class="band-ranks">${rankLbl}</div>
    <div class="band-files">${fileLbl}</div>
  </div>`
}

/* ---------- eval graph ---------- */
export const graph = ({ w = 400, h = 88, cursor = CURRENT_PLY, marks = true, cls = '' } = {}) => {
  const n = EVALS.length - 1
  const pts = EVALS.map((cp, i) => [(i / n) * w, h - (winPct(cp) / 100) * h])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${w},${h} L0,${h}z`
  const cx = (cursor / n) * w
  const keyGrades = ['brilliant', 'blunder', 'mistake', 'miss', 'inaccuracy', 'great']
  let mk = ''
  if (marks) {
    MOVES.forEach(([, wg, , bg], i) => {
      ;[[wg, 2 * i + 1], [bg, 2 * i + 2]].forEach(([g, ply]) => {
        if (!g || !keyGrades.includes(g)) return
        const [x, y] = pts[ply]
        const s = 13
        mk += `<g transform="translate(${(x - s / 2).toFixed(1)},${Math.min(Math.max(y - s / 2, 1), h - s - 1).toFixed(1)})">${glyph(g, s).replace('<svg ', `<svg x="0" y="0" `)}</g>`
      })
    })
  }
  return `<svg class="graph ${cls}" width="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Evaluation graph">
    <rect width="${w}" height="${h}" fill="var(--graph-black)"/>
    <path d="${area}" fill="var(--graph-white)"/>
    <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="var(--eval-mid)" stroke-width="1" stroke-dasharray="2 3"/>
    <path d="${line}" fill="none" stroke="var(--graph-line)" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <line x1="${cx}" y1="0" x2="${cx}" y2="${h}" stroke="var(--graph-cursor)" stroke-width="2"/>
    <circle cx="${cx}" cy="${pts[cursor][1]}" r="4" fill="var(--graph-cursor)" stroke="var(--surface)" stroke-width="2"/>
    ${mk}
  </svg>`
}

/* ---------- scoresheet move list ---------- */
export const scoresheet = ({ from = 1, cur = CURRENT_PLY } = {}) => {
  let rows = ''
  MOVES.forEach(([w, wg, b, bg], i) => {
    const n = i + 1
    if (n < from) return
    const wp = 2 * i + 1, bp = 2 * i + 2
    const cell = (san, g, ply) => san
      ? `<button class="mv${ply === cur ? ' cur' : ''}${ply > cur ? ' ahead' : ''}"><span class="san">${san}</span>${glyph(g, 16)}</button>`
      : '<span class="mv empty"></span>'
    rows += `<div class="ss-row"><span class="ss-n">${n}</span>${cell(w, wg, wp)}${cell(b, bg, bp)}</div>`
  })
  return `<div class="ss">${rows}</div>`
}

/* ---------- mobile move strip ---------- */
export const strip = () => {
  let out = ''
  MOVES.forEach(([w, wg, b, bg], i) => {
    if (i < 13) return
    const n = i + 1
    out += `<span class="st-n">${n}.</span>`
    out += `<span class="st-mv${2 * i + 1 === CURRENT_PLY ? ' cur' : ''}">${w}${glyph(wg, 14)}</span>`
    if (b) out += `<span class="st-mv">${b}${glyph(bg, 14)}</span>`
  })
  return `<div class="strip">${out}</div>`
}

export const players = {
  white: { name: 'Paul Morphy', acc: 82, rating: 2050 },
  black: { name: 'Duke Karl / Count Isouard', acc: 66, rating: 1350 },
}

export const playerStrip = (side, { captured = '', diff = '' } = {}) => {
  captured = captured ? captured.match(/../g) : []
  const p = players[side]
  return `<div class="pstrip"><span class="pdot ${side}"></span><span class="pname">${p.name}</span><span class="pcap">${[...captured].map((c) => `<i class="pc ${c}"></i>`).join('')}</span>${diff ? `<span class="pdiff">${diff}</span>` : ''}</div>`
}

export const GRADE_LIST = GRADES
