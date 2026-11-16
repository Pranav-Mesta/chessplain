import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { CSS } from './styles.mjs'
import * as S from './screens.mjs'
import { glyph, board } from './parts.mjs'
import { GRADES, GRADE_NAME } from './data.mjs'

const ROOT = process.argv[2]
const OUT = ROOT + '/docs/mockups'
mkdirSync(OUT, { recursive: true })
const tokens = readFileSync(ROOT + '/src/ui/tokens.css', 'utf8')
const cb = readFileSync(ROOT + '/node_modules/chessground/assets/chessground.cburnett.css', 'utf8')
const ROLE = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }
let PIECES = '/* Pieces: cburnett by Colin M.L. Burnett (GPLv2+), from chessground 9.2.1 */ '
for (const m of cb.matchAll(/piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('([^']+)'\)/g)) PIECES += `.pc.${m[2][0]}${ROLE[m[1]]}{background-image:url('${m[3]}')} `
const fix = `.eval-num{position:absolute;left:0;right:0;bottom:5px;top:auto;margin:0;width:auto;transform:rotate(180deg);writing-mode:vertical-rl;font-size:11px;font-weight:700;color:var(--eval-black);display:flex;align-items:center}
.m-status span:last-child{display:none}
.pc{display:block;width:100%;height:100%;background-size:cover;font-size:0}`

const VIEWER = `
.vw{min-height:100vh;background:var(--bg)}
.vw-head{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;padding:14px max(16px,3vw);background:color-mix(in oklab,var(--bg) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.vw-head h1{margin:0;font-size:18px;font-weight:700;letter-spacing:-.02em}
.vw-ctl{display:flex;flex-wrap:wrap;gap:10px;margin-left:auto}
.vw-nav{display:flex;flex-wrap:wrap;gap:4px;width:100%}
.vw-nav a{height:30px;padding:0 10px;display:inline-flex;align-items:center;border-radius:6px;color:var(--text-2);text-decoration:none;font-weight:600;font-size:13px}
.vw-nav a:hover{background:var(--surface-2);color:var(--text)}
.vw-sec{padding:40px max(16px,3vw) 24px;border-bottom:1px solid var(--line);scroll-margin-top:110px}
.vw-sec>h2{margin:0 0 20px;font-size:22px;letter-spacing:-.02em}
.vw-row{display:flex;gap:40px;align-items:flex-start;overflow-x:auto;padding:8px 8px 24px}
.vw-row figure{margin:0;flex:none}
.vw-row figcaption{margin-top:10px;color:var(--text-3);font-size:12px;font-weight:600}
.vw .frame-d{border-radius:12px;box-shadow:0 0 0 1px var(--line-strong),var(--shadow-2)}
.zd{zoom:.62}
@media (max-width:1400px){.zd{zoom:.5}}
@media (max-width:1000px){.zd{zoom:.3}}
.sys{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:32px}
.sys h3{margin:0 0 12px;font-size:15px}
.glist{display:grid;grid-template-columns:repeat(5,1fr);gap:16px 8px}
.glist div{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--text-2)}
.swl{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.swl div{font-size:11px;color:var(--text-2);font-weight:600}
.swl i{display:block;height:44px;border-radius:6px;box-shadow:inset 0 0 0 1px var(--line);margin-bottom:4px}
.bthemes{display:flex;flex-wrap:wrap;gap:16px}
.bthemes figure{margin:0}.bthemes figcaption{font-size:12px;font-weight:600;color:var(--text-2);margin-top:6px}
.typeramp p{margin:0 0 8px;line-height:1.2}
`
const SCRIPT = `<script>
(function(){var r=document.documentElement;
document.querySelectorAll('[data-set-theme]').forEach(function(b){b.addEventListener('click',function(){var v=b.getAttribute('data-set-theme');if(v==='system')r.removeAttribute('data-theme');else r.setAttribute('data-theme',v);document.querySelectorAll('[data-set-theme]').forEach(function(x){x.setAttribute('aria-pressed',x===b)})})});
document.querySelectorAll('[data-set-board]').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll('.frame,.vw-board').forEach(function(f){f.setAttribute('data-board',b.getAttribute('data-set-board'))});document.querySelectorAll('[data-set-board]').forEach(function(x){x.setAttribute('aria-pressed',x===b)})})});
})();
</script>`

const controls = `<div class="vw-ctl"><div class="seg"><button data-set-theme="system" aria-pressed="true">System</button><button data-set-theme="light">Light</button><button data-set-theme="dark">Dark</button></div><div class="seg">${['club', 'walnut', 'slate', 'ink', 'coral', 'night'].map((b, i) => `<button data-set-board="${b}" aria-pressed="${i === 0}">${b[0].toUpperCase() + b.slice(1)}</button>`).join('')}</div></div>`

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
${tokens}
${CSS}
${fix}
${PIECES}
${VIEWER}
</style></head><body><div class="vw">${body}</div>${SCRIPT}</body></html>`

const SCREENS = [
  ['load', 'Load', () => S.loadD('typed'), () => S.loadM('typed')],
  ['list', 'Game list', () => S.listD('ok'), () => S.listM('ok')],
  ['review', 'Review', () => S.reviewD('Review'), () => S.reviewM('Review')],
  ['report', 'Report', () => S.reviewD('Report'), () => S.reviewM('Report')],
  ['settings', 'Settings', () => S.reviewD('Settings'), () => S.reviewM('Settings')],
  ['error-user', 'User not found', () => S.loadD('notfound'), () => S.loadM('notfound')],
  ['error-rate', 'Rate limited', () => S.listD('rate'), () => S.listM('rate')],
  ['error-pgn', 'Bad PGN', () => S.loadD('pgn'), () => S.loadM('pgn')],
]

const section = ([id, name, d, m], zoomD = true) => `<section class="vw-sec" id="${id}"><h2>${name}</h2><div class="vw-row">
  <figure><div class="${zoomD ? 'zd' : ''}">${d()}</div><figcaption>Desktop 1440</figcaption></figure>
  <figure>${m()}<figcaption>Mobile 375</figcaption></figure></div></section>`

const sys = () => {
  const sw = (v, n) => `<div><i style="background:var(${v})"></i>${n}</div>`
  return `<section class="vw-sec" id="system"><h2>System</h2><div class="sys">
  <div><h3>Grades</h3><div class="glist">${GRADES.map((g) => `<div>${glyph(g, 32)}${GRADE_NAME[g]}</div>`).join('')}</div></div>
  <div><h3>Colour</h3><div class="swl">${sw('--bg', 'bg')}${sw('--surface', 'surface')}${sw('--surface-2', 'surface-2')}${sw('--line', 'line')}${sw('--text', 'text')}${sw('--text-2', 'text-2')}${sw('--accent', 'accent')}${sw('--accent-soft', 'accent-soft')}${sw('--shell', 'shell')}${sw('--danger', 'danger')}${sw('--warn', 'warn')}${sw('--eval-white', 'eval white')}</div></div>
  <div class="typeramp"><h3>Type · Hanken Grotesk</h3><p style="font-size:56px;font-weight:700;letter-spacing:-.025em">82<span style="font-size:20px;color:var(--text-3)">%</span></p><p style="font-size:28px;font-weight:700;letter-spacing:-.025em">northfile</p><p style="font-size:16px">Spot on, taking the rook on d7 with check.</p><p style="font-size:14px;font-weight:500">15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#</p><p style="font-size:12px;color:var(--text-3);font-weight:600">a b c d e f g h</p></div>
  </div>
  <h3 style="margin:32px 0 12px;font-size:15px">Board themes</h3><div class="bthemes">${['club', 'walnut', 'slate', 'ink', 'coral', 'night'].map((b) => `<figure><div class="vw-board-fixed" data-board="${b}">${board({ sq: 26, band: 10, arrows: [], grade: null })}</div><figcaption>${b[0].toUpperCase() + b.slice(1)}</figcaption></figure>`).join('')}</div>
  </section>`
}

// per-screen files
for (const s of SCREENS) {
  const body = `<header class="vw-head"><h1>${s[1]}</h1>${controls}<nav class="vw-nav"><a href="index.html">All screens</a></nav></header>${section(s, false)}`
  writeFileSync(`${OUT}/${s[0]}.html`, page(`${s[1]} · Chessplain`, body))
}
// index
const nav = `<nav class="vw-nav">${SCREENS.map((s) => `<a href="#${s[0]}">${s[1]}</a>`).join('')}<a href="#system">System</a></nav>`
writeFileSync(`${OUT}/index.html`, page('Chessplain mockups', `<header class="vw-head"><h1>Chessplain</h1>${controls}${nav}</header>${SCREENS.map((s) => section(s)).join('')}${sys()}`))
console.log('ok')
