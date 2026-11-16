import { icon, logo, glyph, board, graph, scoresheet, strip, players, playerStrip } from './parts.mjs'
import { GAMES, GAMES_OCT, GRADES, GRADE_NAME, counts } from './data.mjs'

const topbar = (inner = '', actions = true) => `<header class="topbar"><a class="brand" href="#">${logo()}Chessplain</a>${inner}${actions ? `<div class="tb-actions"><button class="tb-btn" aria-label="Theme">${icon('moon')}</button></div>` : ''}</header>`
const mStatus = () => `<div class="m-status"><span>9:41</span><span>●●● ▮</span></div>`
const mTop = (title, { back = true, actions = '' } = {}) => `<div class="m-top">${back ? `<button class="tb-btn" aria-label="Back">${icon('back', 22)}</button>` : `<span style="width:12px"></span><a class="brand" href="#">${logo(20)}Chessplain</a>`}<span class="t">${title}</span>${actions}</div>`

/* ---------------- LOAD ---------------- */
const recentChips = () => `<div class="chips"><span class="chip">northfile <small>Chess.com</small></span><span class="chip">tal_fan <small>Lichess</small></span><span class="chip">cathedral_c <small>Chess.com</small></span></div>`
const contRows = (n = 3) => {
  const rows = [
    ['Paul Morphy – Duke Karl / Count Isouard', 'Paris 1858 · PGN', 82, 66],
    ['northfile – kestrel_9', 'Blitz 3+0 · Chess.com · today', 74, 69],
    ['tal_fan – vasquez_r', 'Rapid 10+0 · Lichess · Nov 14', 88, 79],
  ].slice(0, n)
  return rows.map(([t, s, w, b]) => `<div class="crow"><div><div class="t">${t}</div><div class="s">${s}</div></div><div class="accs"><span class="w">${w}</span><span class="b">${b}</span></div>${icon('arrow', 18)}</div>`).join('')
}

export const loadD = (state = 'typed') => {
  let field, below = '', btn = 'Find games'
  if (state === 'typed') field = `<div class="field focus">${icon('search')}<span class="val">northfile<span class="caret"></span></span><div class="seg"><button aria-pressed="true">Chess.com</button><button>Lichess</button></div></div>`
  if (state === 'notfound') {
    field = `<div class="field err">${icon('search')}<span class="val">northfiel</span><div class="seg"><button aria-pressed="true">Chess.com</button><button>Lichess</button></div></div>`
    below = `<div class="err-msg">${icon('alert', 20)}<div><p>No Chess.com player called northfiel.</p></div></div><div class="load-row"><button class="btn">Search Lichess</button><button class="btn">northfile ${icon('arrow', 16)}</button></div>`
  }
  if (state === 'pgn') {
    btn = 'Review'
    field = `<div class="pgnbox"><span class="tag">[Event "Casual game"] [Site "Paris"] [Date "1858.??.??"]</span><br>1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. <mark>Nxe9</mark> Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0</div>`
    below = `<div class="err-msg">${icon('alert', 20)}<div><p>Move 12 can’t be read: e9 isn’t a square.</p></div></div><div class="load-row"><button class="btn btn-primary">Review moves 1–11</button><button class="btn">Edit PGN</button><button class="btn btn-ghost">Clear</button></div>`
  }
  const mainRow = state === 'typed' ? `<div class="load-row"><button class="btn btn-primary btn-lg">${btn} ${icon('arrow', 18)}</button></div>` : ''
  return `<div class="frame frame-d">${topbar()}
  <main class="load"><div class="load-col">
    <h1>Review a game</h1>
    ${field}${below}${mainRow}
    ${state === 'pgn' ? '' : `<section class="recent"><h2>Recent players</h2>${recentChips()}</section>`}
    <section class="cont"><h2>Continue</h2>${contRows(state === 'pgn' ? 2 : 3)}</section>
  </div></main></div>`
}

export const loadM = (state = 'typed') => {
  let field, below = '', main = ''
  const seg = `<div class="seg full" style="margin-top:10px"><button aria-pressed="true">Chess.com</button><button>Lichess</button></div>`
  if (state === 'typed') { field = `<div class="field focus">${icon('search')}<span class="val">northfile<span class="caret"></span></span></div>${seg}`; main = `<div class="load-row"><button class="btn btn-primary btn-lg">Find games ${icon('arrow', 18)}</button></div>` }
  if (state === 'notfound') {
    field = `<div class="field err">${icon('search')}<span class="val">northfiel</span></div>${seg}`
    below = `<div class="err-msg">${icon('alert', 20)}<div><p>No Chess.com player called northfiel.</p></div></div><div class="load-row"><button class="btn">Search Lichess</button><button class="btn">northfile ${icon('arrow', 16)}</button></div>`
  }
  if (state === 'pgn') {
    field = `<div class="pgnbox" style="height:200px;font-size:13px;padding:12px 14px">1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. <mark>Nxe9</mark> Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0</div>`
    below = `<div class="err-msg">${icon('alert', 20)}<div><p>Move 12 can’t be read: e9 isn’t a square.</p></div></div><div class="load-row"><button class="btn btn-primary">Review moves 1–11</button><button class="btn">Edit PGN</button></div>`
  }
  return `<div class="frame frame-m">${mStatus()}${mTop('', { back: false })}
  <main class="m-load"><h1>Review a game</h1>${field}${below}${main}
  ${state === 'pgn' ? '' : `<section class="recent" style="margin-top:28px"><h2>Recent players</h2>${recentChips()}</section>`}
  <section class="cont" style="margin-top:24px"><h2>Continue</h2>${contRows(2)}</section></main></div>`
}

/* ---------------- GAME LIST ---------------- */
const resCls = (r) => (r === '1' ? 'w' : r === '0' ? 'l' : 'd')
const listFilters = () => `<div class="seg"><button aria-pressed="true">All</button><button>Bullet</button><button>Blitz</button><button>Rapid</button><button>Daily</button></div><div class="seg"><button aria-pressed="true">Any result</button><button>Won</button><button>Lost</button><button>Drawn</button></div><div class="seg"><button aria-pressed="true">Both colours</button><button>White</button><button>Black</button></div>`
const listHead = () => `<div class="lp-head"><h1>northfile</h1><span class="site">Chess.com ${icon('ext', 14)}</span></div>`

const rowD = (g, hover) => `<div class="tr${hover ? ' hover' : ''}"><span class="res ${resCls(g.r)}">${g.r}</span><span class="opp"><span class="pdot ${g.c === 'w' ? 'black' : 'white'}"></span>${g.opp} <span class="r">${g.oppR}</span></span><span class="me">${g.me}</span><span class="open">${g.open}</span><span>${g.tc}</span><span>${g.moves}</span><span class="me">${g.date}</span><span class="go">${icon('next', 18)}</span></div>`

export const listD = (state = 'ok') => {
  const body = state === 'ok'
    ? `<div class="month">November 2026</div>${GAMES.map((g, i) => rowD(g, i === 2)).join('')}<div class="month">October 2026</div>${GAMES_OCT.map((g) => rowD(g)).join('')}`
    : `<div class="month">November 2026</div>${GAMES.slice(0, 3).map((g) => rowD(g)).join('')}
       <div class="state"><h2>Chess.com is limiting requests</h2><p>Trying October again in 0:24.</p><div class="drain"><i></i></div><div class="acts"><button class="btn">${icon('retry', 18)} Retry now</button></div></div>`
  return `<div class="frame frame-d">${topbar(`<span class="tb-sep"></span><span class="crumb">${icon('back', 16)}<span>Load</span></span>`)}
  <main class="list-page"><div class="lp-inner">${listHead()}
  <div class="filters">${listFilters()}<span class="count">${state === 'ok' ? '15 games · Nov–Oct' : '3 games so far'}</span></div>
  <div class="tbl"><div class="th"><span></span><span>Opponent</span><span>You</span><span>Opening</span><span>Time</span><span>Moves</span><span>Date</span><span></span></div>${body}</div>
  </div></main></div>`
}

const rowM = (g) => `<div class="m-row"><span class="res ${resCls(g.r)}">${g.r}</span><span class="a">${g.opp} <span class="r">${g.oppR}</span></span><span class="dt">${g.date}</span><span class="b">${g.open} · ${g.tc} · ${g.moves} moves</span></div>`

export const listM = (state = 'ok') => {
  const body = state === 'ok'
    ? `<div class="m-month">November 2026</div>${GAMES.slice(0, 9).map(rowM).join('')}`
    : `<div class="m-month">November 2026</div>${GAMES.slice(0, 3).map(rowM).join('')}<div class="state" style="width:auto;margin:32px 16px 0"><h2>Chess.com is limiting requests</h2><p>Trying October again in 0:24.</p><div class="drain"><i></i></div><div class="acts"><button class="btn" style="flex:1">${icon('retry', 18)} Retry now</button></div></div>`
  return `<div class="frame frame-m">${mStatus()}${mTop('northfile', { actions: `<button class="tb-btn" aria-label="Open on Chess.com">${icon('ext')}</button>` })}
  <main class="m-list"><div class="m-filters"><div class="seg"><button aria-pressed="true">All</button><button>Bullet</button><button>Blitz</button><button>Rapid</button></div><div class="seg"><button aria-pressed="true">Any</button><button>Won</button></div></div>${body}</main></div>`
}

/* ---------------- REVIEW ---------------- */
const coach = () => `<div class="coach"><div class="coach-head">${glyph('best', 26)}<span class="coach-grade" style="color:var(--g-best)">Best</span><span class="coach-move">15. Bxd7+</span><span class="coach-eval">+7.4</span></div><p class="coach-line">Spot on, taking the rook on d7 with check.</p></div>`
const topLines = () => `<div class="top"><div class="top-head"><span>Top moves</span><button class="sw" role="switch" aria-checked="true" aria-label="Top moves"></button></div>
  <div class="line"><b>+7.4</b><span class="pv1">15. Bxd7+</span><span>Qxd7 16. Qb8+ Ke7 17. Qxe5+ Kd8</span></div>
  <div class="line"><b>+5.1</b><span class="pv1">15. Bxf6</span><span>gxf6 16. Bxd7+ Qxd7 17. Rxd7</span></div></div>`
const controlsD = () => `<div class="controls"><button class="cbtn" aria-label="Start">${icon('first', 22)}</button><button class="cbtn main" aria-label="Previous">${icon('prev', 24)}</button><button class="cbtn main" aria-label="Next">${icon('next', 24)}</button><button class="cbtn" aria-label="End">${icon('last', 22)}</button><button class="cbtn-key">${glyph('brilliant', 16)} Next key moment</button></div>`

const tabsD = (sel) => `<div class="tabs" role="tablist">${['Review', 'Report', 'Settings'].map((t) => `<button class="tab" role="tab" aria-selected="${t === sel}">${t}</button>`).join('')}</div>`

const report = (compact = false) => {
  const c = counts()
  const rows = GRADES.map((g) => `<tr><td><span class="gn">${glyph(g, 18)}${GRADE_NAME[g]}</span></td><td class="${c.white[g] ? '' : 'z'}">${c.white[g]}</td><td class="${c.black[g] ? '' : 'z'}">${c.black[g]}</td></tr>`).join('')
  return `<div class="rep">
    <div class="acc">
      <div><div class="acc-name"><span class="pdot white"></span>${players.white.name}</div><div class="acc-num">82<small>%</small></div><div class="acc-lbl">Accuracy</div><div class="acc-rating"><b>2050</b> game rating</div></div>
      <div><div class="acc-name"><span class="pdot black"></span>${compact ? 'Duke Karl / Isouard' : players.black.name}</div><div class="acc-num">66<small>%</small></div><div class="acc-lbl">Accuracy</div><div class="acc-rating"><b>1350</b> game rating</div></div>
    </div>
    ${compact ? '' : `<div>${graph({ w: 390, h: 72 })}</div>`}
    <table class="gtable"><thead><tr><th></th><th>White</th><th>Black</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="rep-actions"><button class="btn btn-primary" style="flex:1">${icon('link', 18)} Copy report link</button><button class="btn">${icon('share', 18)} Share</button></div>
  </div>`
}

const settings = () => `<div class="set">
  <h3>Engine</h3>
  <div class="srow"><span>Depth</span><div class="seg"><button>12</button><button aria-pressed="true">16</button><button>20</button><button>24</button></div></div>
  <div class="srow"><span>Top moves</span><div class="seg"><button>1</button><button aria-pressed="true">2</button><button>3</button></div></div>
  <h3>Board</h3>
  <div class="themes">${['club', 'walnut', 'slate', 'ink', 'coral', 'night'].map((b) => `<button class="theme" data-board="${b}" aria-checked="${b === 'club'}"><span class="mini">${'<i></i>'.repeat(8)}</span>${b[0].toUpperCase() + b.slice(1)}</button>`).join('')}</div>
  <div class="pieces" style="margin-top:10px">${['Cburnett', 'Merida', 'Maestro'].map((n, i) => `<button class="theme" aria-checked="${i === 0}"><span class="pset"><i class="pc wn"></i><i class="pc bq"></i></span>${n}</button>`).join('')}</div>
  <h3>Display</h3>
  <div class="srow"><span>Theme</span><div class="seg"><button aria-pressed="true">System</button><button>Light</button><button>Dark</button></div></div>
  <div class="srow"><span>Notation</span><div class="seg"><button aria-pressed="true">Letters</button><button>Figurines</button></div></div>
  <div class="srow"><span>Best-move arrow</span><button class="sw" role="switch" aria-checked="true"></button></div>
  <div class="srow"><span>Coordinates</span><button class="sw" role="switch" aria-checked="true"></button></div>
  <div class="srow"><span>Sound</span><button class="sw" role="switch" aria-checked="true"></button></div>
</div>`

export const reviewD = (tab = 'Review') => {
  let panel
  if (tab === 'Review') panel = `${coach()}<div class="graph-wrap">${graph()}</div>${topLines()}${scoresheet({ from: 7 })}${controlsD()}`
  if (tab === 'Report') panel = `${report()}${controlsD()}`
  if (tab === 'Settings') panel = `${settings()}${controlsD()}`
  return `<div class="frame frame-d">${topbar(`<span class="tb-sep"></span><span class="tb-title">Paul Morphy – Duke Karl / Count Isouard</span><span class="tb-sub">Paris 1858 · 1–0</span>`, false).replace('</header>', `<div class="tb-actions"><button class="tb-btn" aria-label="Flip board">${icon('flip')}</button><button class="tb-btn" aria-label="Sound">${icon('sound')}</button><button class="tb-btn" aria-label="Copy link">${icon('link')}</button><button class="tb-btn" aria-label="Theme">${icon('moon')}</button></div></header>`)}
  <main class="rv"><div class="rv-board">
    ${playerStrip('black', { captured: 'wpwpwpwnwn', diff: '' })}
    ${board({ arrows: tab === 'Review' ? [['d1', 'd7', 'best']] : [] })}
    ${playerStrip('white', { captured: 'bpbpbpbbbnbrbr', diff: '+11' })}
  </div>
  <section class="panel rv-panel">${tabsD(tab)}${panel}</section></main></div>`
}

const thumb = () => `<div class="thumb"><button class="cbtn" aria-label="Start">${icon('first', 22)}</button><button class="cbtn" aria-label="Previous">${icon('prev', 26)}</button><button class="cbtn main" aria-label="Next">${icon('next', 26)}</button><button class="cbtn" aria-label="End">${icon('last', 22)}</button><button class="cbtn" aria-label="Next key moment">${glyph('brilliant', 20)}</button></div>`
const segTabs = (sel) => `<div class="seg full">${['Review', 'Report', 'Settings'].map((t) => `<button aria-pressed="${t === sel}">${t}</button>`).join('')}</div>`

export const reviewM = (tab = 'Review') => {
  const head = `${mStatus()}${mTop('Morphy – Duke Karl / Isouard', { actions: `<button class="tb-btn" aria-label="Flip">${icon('flip')}</button><button class="tb-btn" aria-label="More">${icon('more')}</button>` })}`
  const brd = `<div class="m-ps">${playerStrip('black', { captured: '' })}</div><div class="m-board">${board({ sq: 43, band: 12, arrows: tab === 'Review' ? [['d1', 'd7', 'best']] : [] })}</div><div class="m-ps">${playerStrip('white', { diff: '+11' })}</div>`
  let sheet
  if (tab === 'Review') {
    sheet = `<div class="sheet" style="top:532px"><div class="grab"></div>${segTabs('Review')}
      <div class="m-coach"><div class="coach-head">${glyph('best', 22)}<span class="coach-grade" style="color:var(--g-best);font-size:15px">Best</span><span class="coach-move" style="font-size:15px">15. Bxd7+</span><span class="coach-eval">+7.4</span></div><p class="coach-line">Spot on, taking the rook on d7 with check.</p></div>
      ${strip()}<div class="m-graph">${graph({ w: 343, h: 44, marks: false })}</div><div style="flex:1"></div>${thumb()}</div>`
  } else {
    sheet = `<div class="sheet" style="top:150px"><div class="grab"></div>${segTabs(tab)}<div style="flex:1;overflow:hidden;display:flex;flex-direction:column">${tab === 'Report' ? report(true) : settings()}</div>${thumb()}</div>`
  }
  return `<div class="frame frame-m">${head}${brd}${sheet}</div>`
}
