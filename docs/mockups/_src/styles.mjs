export const CSS = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-ui);font-size:var(--text-md);line-height:var(--leading-ui);letter-spacing:var(--tracking-ui);font-feature-settings:"tnum" 1,"ss01" 1;-webkit-font-smoothing:antialiased}
::selection{background:var(--selection);color:var(--text)}
button{font:inherit;color:inherit;letter-spacing:inherit}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.ic{flex:none;display:block}

/* frames */
.frame{position:relative;overflow:hidden;background:var(--bg);color:var(--text);isolation:isolate}
.frame-d{width:1440px;height:900px;display:flex;flex-direction:column}
.frame-m{width:375px;height:812px;display:flex;flex-direction:column;border-radius:36px;box-shadow:0 0 0 8px var(--surface-3),var(--shadow-2)}

/* top bar (the shell: committed club green) */
.topbar{height:var(--topbar-h);flex:none;display:flex;align-items:center;gap:var(--space-4);padding:0 var(--space-6);background:var(--shell);color:var(--shell-text)}
.brand{display:flex;align-items:center;gap:10px;font-weight:var(--weight-bold);font-size:17px;letter-spacing:-.02em;color:var(--shell-text);text-decoration:none}
.brand svg{color:var(--shell-text)}
.crumb{display:flex;align-items:center;gap:6px;color:var(--shell-text-2);font-weight:var(--weight-medium)}
.crumb b{color:var(--shell-text);font-weight:var(--weight-semibold)}
.tb-sep{width:1px;height:20px;background:var(--shell-2)}
.tb-title{font-weight:var(--weight-semibold);color:var(--shell-text)}
.tb-sub{color:var(--shell-text-2)}
.tb-actions{margin-left:auto;display:flex;gap:2px}
.tb-btn{width:36px;height:36px;display:grid;place-items:center;border:0;background:transparent;color:var(--shell-text-2);border-radius:var(--radius-sm)}
.tb-btn:hover{background:var(--shell-2);color:var(--shell-text)}
.progress{position:absolute;left:0;right:0;top:var(--topbar-h);height:2px;background:var(--shell-2)}
.progress i{display:block;height:100%;background:var(--accent)}

/* buttons */
.btn{height:40px;padding:0 16px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:var(--radius-sm);border:1px solid var(--line-strong);background:var(--surface);color:var(--text);font-weight:var(--weight-semibold);font-size:var(--text-md);white-space:nowrap}
.btn:hover{background:var(--surface-2)}
.btn-primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn-primary:hover{background:var(--accent-hover)}
.btn-ghost{border-color:transparent;background:transparent;color:var(--text-2)}
.btn-lg{height:52px;padding:0 22px;font-size:var(--text-lg)}
.btn[disabled]{opacity:.45}

/* segmented control */
.seg{display:inline-flex;padding:3px;gap:2px;background:var(--surface-2);border-radius:var(--radius-sm)}
.seg button{height:30px;padding:0 12px;border:0;background:transparent;border-radius:4px;color:var(--text-2);font-weight:var(--weight-medium);font-size:var(--text-sm);white-space:nowrap}
.seg button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:var(--shadow-1);font-weight:var(--weight-semibold)}
.seg.full{display:flex}.seg.full button{flex:1}

/* switch */
.sw{width:36px;height:22px;border-radius:999px;background:var(--surface-3);position:relative;flex:none;border:0;padding:0}
.sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--surface);box-shadow:var(--shadow-1);transition:transform var(--dur-instant) var(--ease-out)}
.sw[aria-checked=true]{background:var(--accent)}
.sw[aria-checked=true]::after{transform:translateX(14px);background:var(--accent-ink)}

/* chips */
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{height:32px;padding:0 12px;display:inline-flex;align-items:center;gap:8px;border-radius:var(--radius-pill);border:1px solid var(--line);background:var(--surface);color:var(--text);font-size:var(--text-sm);font-weight:var(--weight-medium)}
.chip small{color:var(--text-3);font-size:var(--text-xs);font-weight:var(--weight-medium)}

/* board */
.board{display:grid;grid-template-columns:var(--bandw) calc(var(--sq)*8) var(--bandw);grid-template-rows:var(--bandw) calc(var(--sq)*8) var(--bandw);background:var(--band);border-radius:var(--radius-board);width:max-content}
.band-eval{grid-column:1;grid-row:2;margin:0 calc(var(--bandw)*.22) 0 calc(var(--bandw)*.22);background:var(--eval-black);position:relative;overflow:hidden;border-radius:2px}
.eval-w{position:absolute;left:0;right:0;bottom:0;background:var(--eval-white);transition:height var(--dur-eval) var(--ease-out)}
.eval-num{position:absolute;left:50%;bottom:6px;transform:translateX(-50%) rotate(-90deg);transform-origin:center;font-size:9px;font-weight:700;color:var(--eval-black);white-space:nowrap;display:block;width:30px;text-align:right;margin-left:-15px;left:50%;transform:rotate(-90deg);bottom:14px}
.squares{grid-column:2;grid-row:2;display:grid;grid-template-columns:repeat(8,var(--sq));grid-template-rows:repeat(8,var(--sq));position:relative}
.sq{position:relative;display:grid;place-items:center}
.sq.l{background:var(--sq-light)}.sq.d{background:var(--sq-dark)}
.sq.last::before{content:"";position:absolute;inset:0;background:var(--sq-last)}
.sq.chk::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,var(--sq-check) 0,transparent 70%)}
.pc{position:relative;font-family:var(--font-pieces);font-size:calc(var(--sq)*.78);line-height:1;user-select:none}
.pw{color:#fbfaf3;-webkit-text-stroke:calc(var(--sq)*.03) #1a201c;paint-order:stroke fill}
.pb{color:#1a201c;-webkit-text-stroke:calc(var(--sq)*.012) rgba(255,255,255,.35)}
.arrows{position:absolute;inset:0;pointer-events:none}
.band-ranks{grid-column:3;grid-row:2;display:grid;grid-template-rows:repeat(8,1fr);place-items:center;color:var(--coord);font-size:calc(var(--bandw)*.6);font-weight:600;opacity:.85}
.band-files{grid-column:2;grid-row:3;display:grid;grid-template-columns:repeat(8,1fr);place-items:center;color:var(--coord);font-size:calc(var(--bandw)*.6);font-weight:600;opacity:.85;text-transform:lowercase}

/* players */
.pstrip{display:flex;align-items:center;gap:10px;height:40px;font-size:var(--text-md)}
.pdot{width:14px;height:14px;border-radius:3px;flex:none;box-shadow:inset 0 0 0 1px var(--line-strong)}
.pdot.white{background:var(--eval-white)}.pdot.black{background:var(--eval-black)}
.pname{font-weight:var(--weight-semibold)}
.pcap{display:flex}.pcap .pc{width:18px;height:18px;margin-right:-6px}
.pdiff{color:var(--text-3);font-size:var(--text-sm);font-weight:600}

/* panel + tabs */
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-md);display:flex;flex-direction:column;overflow:hidden}
.tabs{display:flex;gap:4px;padding:0 var(--space-4);border-bottom:1px solid var(--line);flex:none}
.tab{position:relative;height:48px;padding:0 12px;border:0;background:transparent;color:var(--text-2);font-weight:var(--weight-semibold);font-size:var(--text-md)}
.tab[aria-selected=true]{color:var(--text)}
.tab[aria-selected=true]::after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:2px;border-radius:2px;background:var(--accent)}

/* coach */
.coach{padding:var(--space-5) var(--space-5) var(--space-4)}
.coach-head{display:flex;align-items:center;gap:10px}
.coach-grade{font-weight:var(--weight-bold);font-size:var(--text-lg)}
.coach-move{color:var(--text-2);font-weight:var(--weight-medium);font-size:var(--text-lg)}
.coach-eval{margin-left:auto;height:26px;padding:0 8px;display:inline-flex;align-items:center;border-radius:4px;background:var(--eval-white);color:var(--eval-black);font-weight:700;font-size:var(--text-sm);box-shadow:inset 0 0 0 1px var(--line)}
.coach-line{margin:10px 0 0;font-size:var(--text-lg);line-height:var(--leading-read);text-wrap:pretty}

/* graph */
.graph-wrap{padding:0 var(--space-5) var(--space-4)}
.graph{display:block;border-radius:6px;overflow:hidden}
.graph-wrap .graph{height:84px}

/* top moves */
.top{border-top:1px solid var(--line);padding:var(--space-3) var(--space-5)}
.top-head{display:flex;align-items:center;justify-content:space-between;font-weight:var(--weight-semibold);height:28px}
.line{display:flex;gap:10px;align-items:baseline;padding:5px 0;font-size:var(--text-sm);color:var(--text-2);white-space:nowrap;overflow:hidden}
.line b{min-width:44px;height:22px;display:inline-grid;place-items:center;border-radius:4px;background:var(--eval-white);color:var(--eval-black);font-size:var(--text-xs);box-shadow:inset 0 0 0 1px var(--line)}
.line .pv1{color:var(--text);font-weight:600}

/* scoresheet */
.ss{flex:1;overflow:hidden;border-top:1px solid var(--line);padding:6px var(--space-3)}
.ss-row{display:grid;grid-template-columns:36px 1fr 1fr;align-items:center;height:34px}
.ss-row:nth-child(odd){background:color-mix(in oklab,var(--surface-2) 45%,transparent);border-radius:6px}
.ss-n{color:var(--text-3);font-size:var(--text-sm);text-align:right;padding-right:10px}
.mv{height:30px;margin:0 3px;padding:0 10px;display:flex;align-items:center;justify-content:space-between;border:0;background:transparent;border-radius:5px;font-weight:var(--weight-medium);font-size:var(--text-md);text-align:left}
.mv:hover{background:var(--surface-2)}
.mv.cur{background:var(--accent-soft);color:var(--text);font-weight:var(--weight-bold);box-shadow:inset 0 0 0 1.5px var(--accent)}
.mv.ahead{color:var(--text)}

/* controls */
.controls{flex:none;display:flex;align-items:center;gap:4px;padding:10px var(--space-3);border-top:1px solid var(--line);background:var(--surface)}
.cbtn{height:44px;min-width:48px;display:grid;place-items:center;border:0;background:transparent;border-radius:var(--radius-sm);color:var(--text)}
.cbtn:hover{background:var(--surface-2)}
.cbtn.main{background:var(--surface-2);min-width:64px}
.cbtn.dim{color:var(--text-2)}
.cbtn-key{margin-left:auto;height:40px;padding:0 12px;display:inline-flex;align-items:center;gap:8px;border-radius:var(--radius-sm);border:1px solid var(--line-strong);background:var(--surface);font-weight:600;font-size:var(--text-sm)}

/* report */
.rep{padding:var(--space-5);display:flex;flex-direction:column;gap:var(--space-5);overflow:hidden;flex:1}
.acc{display:grid;grid-template-columns:1fr 1fr;gap:0}
.acc>div{padding:0 var(--space-4) 0 0}.acc>div+div{padding:0 0 0 var(--space-4);border-left:1px solid var(--line)}
.acc-name{display:flex;align-items:center;gap:8px;font-weight:600;font-size:var(--text-sm);color:var(--text-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.acc-num{font-size:var(--text-4xl);font-weight:700;letter-spacing:var(--tracking-display);line-height:1;margin-top:10px}
.acc-num small{font-size:var(--text-xl);font-weight:600;color:var(--text-3);margin-left:2px}
.acc-lbl{color:var(--text-2);font-size:var(--text-sm);margin-top:4px}
.acc-rating{display:flex;align-items:baseline;gap:6px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:var(--text-sm);color:var(--text-2)}
.acc-rating b{font-size:var(--text-xl);color:var(--text);font-weight:700}
.gtable{width:100%;border-collapse:collapse;font-size:var(--text-md)}
.gtable th{font-size:var(--text-xs);color:var(--text-3);font-weight:600;text-align:right;padding:0 8px 6px;text-transform:none}
.gtable th:first-child{text-align:left;padding-left:0}
.gtable td{height:30px;text-align:right;padding:0 8px;font-weight:600;border-top:1px solid var(--line)}
.gtable td:first-child{text-align:left;padding-left:0}
.gtable .gn{display:flex;align-items:center;gap:10px;font-weight:var(--weight-medium)}
.gtable .z{color:var(--text-3);font-weight:400}
.rep-actions{display:flex;gap:8px;margin-top:auto}

/* settings */
.set{padding:var(--space-2) var(--space-5) var(--space-5);overflow:hidden;flex:1}
.set h3{margin:var(--space-5) 0 var(--space-2);font-size:var(--text-md);font-weight:700}
.srow{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;border-top:1px solid var(--line)}
.srow:first-of-type{border-top:0}
.srow span{font-weight:var(--weight-medium)}
.themes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.theme{border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--surface);display:flex;flex-direction:column;gap:6px;font-size:var(--text-sm);font-weight:600}
.theme[aria-checked=true]{border-color:var(--accent);box-shadow:0 0 0 1.5px var(--accent)}
.mini{display:grid;grid-template-columns:repeat(4,1fr);aspect-ratio:2/1;border-radius:3px;overflow:hidden;border:3px solid var(--band)}
.mini i:nth-child(odd){background:var(--sq-light)}.mini i:nth-child(even){background:var(--sq-dark)}
.mini i:nth-child(n+5):nth-child(odd){background:var(--sq-dark)}.mini i:nth-child(n+5):nth-child(even){background:var(--sq-light)}
.pieces{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.pieces .theme{align-items:center}
.pset{display:flex;gap:2px}.pset .pc{width:34px;height:34px}

/* load */
.load{flex:1;display:flex;flex-direction:column;align-items:center;padding-top:150px}
.load-col{width:640px}
.load h1{margin:0 0 var(--space-6);font-size:var(--text-2xl);letter-spacing:var(--tracking-display);font-weight:700;line-height:var(--leading-tight)}
.field{display:flex;align-items:center;gap:10px;height:60px;padding:0 8px 0 18px;border-radius:var(--radius-md);background:var(--surface);border:1px solid var(--line-strong);box-shadow:var(--shadow-1)}
.field:focus-within,.field.focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in oklab,var(--accent) 22%,transparent)}
.field.err{border-color:var(--danger);box-shadow:0 0 0 3px color-mix(in oklab,var(--danger) 18%,transparent)}
.field .ic{color:var(--text-3)}
.field .val{flex:1;font-size:var(--text-lg);font-weight:500}
.field .ph{flex:1;font-size:var(--text-lg);color:var(--text-3)}
.caret{display:inline-block;width:1.5px;height:20px;background:var(--accent);vertical-align:-4px;margin-left:1px}
.load-row{display:flex;gap:10px;margin-top:12px;align-items:center}
.recent{margin-top:var(--space-8)}
.recent h2,.cont h2{margin:0 0 12px;font-size:var(--text-md);font-weight:700}
.cont{margin-top:var(--space-7)}
.crow{display:grid;grid-template-columns:1fr auto auto;gap:16px;align-items:center;height:52px;padding:0 4px;border-top:1px solid var(--line)}
.crow .t{font-weight:600}.crow .s{color:var(--text-3);font-size:var(--text-sm)}
.accs{display:flex;gap:6px}
.accs span{height:24px;min-width:34px;padding:0 6px;display:inline-grid;place-items:center;border-radius:4px;font-size:var(--text-xs);font-weight:700}
.accs .w{background:var(--eval-white);color:var(--eval-black);box-shadow:inset 0 0 0 1px var(--line)}
.accs .b{background:var(--eval-black);color:var(--eval-white)}
.err-msg{margin-top:12px;display:flex;align-items:flex-start;gap:10px;color:var(--danger);font-weight:600}
.err-msg p{margin:0}
.err-msg .sub{color:var(--text-2);font-weight:500;margin-top:2px}
.pgnbox{border-radius:var(--radius-md);background:var(--surface);border:1px solid var(--danger);box-shadow:0 0 0 3px color-mix(in oklab,var(--danger) 18%,transparent);padding:16px 18px;font-size:var(--text-md);line-height:1.7;color:var(--text-2);height:220px;overflow:hidden}
.pgnbox .tag{color:var(--text-3)}
.pgnbox mark{background:var(--danger-soft);color:var(--danger);font-weight:700;border-radius:3px;padding:1px 3px;box-shadow:inset 0 -2px 0 var(--danger)}

/* list */
.list-page{flex:1;display:flex;flex-direction:column;padding:var(--space-7) 0 0;overflow:hidden}
.lp-inner{width:1040px;margin:0 auto;display:flex;flex-direction:column;flex:1;overflow:hidden}
.lp-head{display:flex;align-items:flex-end;gap:16px}
.lp-head h1{margin:0;font-size:var(--text-2xl);font-weight:700;letter-spacing:var(--tracking-display);line-height:1}
.site{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;background:var(--surface-2);font-size:var(--text-sm);font-weight:600;color:var(--text-2)}
.filters{display:flex;gap:12px;align-items:center;margin-top:var(--space-6);padding-bottom:var(--space-4);border-bottom:1px solid var(--line)}
.filters .count{margin-left:auto;color:var(--text-3);font-size:var(--text-sm)}
.tbl{flex:1;overflow:hidden}
.th,.tr{display:grid;grid-template-columns:44px 1.25fr 72px 1.6fr 64px 64px 72px 28px;align-items:center;gap:12px;padding:0 12px}
.th{height:36px;color:var(--text-3);font-size:var(--text-xs);font-weight:600}
.th span:nth-child(n+5),.tr span:nth-child(n+5){text-align:right}
.month{position:sticky;top:0;height:40px;display:flex;align-items:center;padding:0 12px;font-weight:700;background:var(--bg);border-bottom:1px solid var(--line)}
.tr{height:var(--row-h);border-bottom:1px solid var(--line);border-radius:0}
.tr.hover{background:var(--surface);box-shadow:var(--shadow-1);border-radius:var(--radius-sm);border-bottom-color:transparent}
.res{font-size:var(--text-xl);font-weight:700;text-align:center}
.res.w{color:var(--accent)}.res.l{color:var(--danger)}.res.d{color:var(--text-2)}
.opp{display:flex;align-items:center;gap:10px;font-weight:600;min-width:0}
.opp .r{color:var(--text-3);font-weight:500}
.tr .open{color:var(--text-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tr .me{color:var(--text-2)}
.tr .go{color:var(--text-3)}
.tr.hover .go{color:var(--accent)}
.state{margin:var(--space-9) auto 0;width:440px;text-align:left}
.state h2{margin:0;font-size:var(--text-xl);font-weight:700}
.state p{margin:6px 0 0;color:var(--text-2);font-size:var(--text-lg)}
.drain{margin-top:var(--space-5);height:3px;border-radius:3px;background:var(--surface-3);overflow:hidden}
.drain i{display:block;height:100%;width:62%;background:var(--warn)}
.state .acts{display:flex;gap:8px;margin-top:var(--space-5)}

/* review desktop layout */
.rv{flex:1;display:flex;justify-content:center;gap:32px;padding:20px 0 0}
.rv-board{display:flex;flex-direction:column}
.rv-board .pstrip{padding-left:4px}
.rv-panel{width:var(--panel-w);height:828px}

/* mobile */
.m-top{height:52px;flex:none;display:flex;align-items:center;gap:8px;padding:0 8px 0 4px;background:var(--shell);color:var(--shell-text);padding-top:0}
.m-status{height:44px;flex:none;background:var(--shell);color:var(--shell-text);display:flex;align-items:center;justify-content:space-between;padding:0 28px;font-size:14px;font-weight:600}
.m-top .t{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-top .tb-btn{width:44px;height:44px}
.m-board{display:flex;justify-content:center}
.m-ps{padding:0 12px}
.m-ps .pstrip{height:34px;font-size:var(--text-sm)}
.sheet{position:absolute;left:0;right:0;bottom:0;background:var(--surface);border-radius:var(--radius-lg) var(--radius-lg) 0 0;box-shadow:var(--shadow-sheet);display:flex;flex-direction:column;border-top:1px solid var(--line)}
.grab{width:36px;height:5px;border-radius:3px;background:var(--line-strong);margin:8px auto 6px;flex:none}
.sheet .seg{margin:0 12px}
.m-coach{padding:12px 16px 4px}
.m-coach .coach-line{font-size:15px;margin-top:6px}
.strip{display:flex;align-items:center;gap:4px;padding:8px 16px;overflow:hidden;white-space:nowrap;font-size:var(--text-sm)}
.st-n{color:var(--text-3);margin-left:6px}
.st-mv{display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 8px;border-radius:5px;font-weight:600}
.st-mv.cur{background:var(--accent-soft);box-shadow:inset 0 0 0 1.5px var(--accent)}
.m-graph{padding:2px 16px 8px}.m-graph .graph{height:44px}
.thumb{flex:none;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 12px 26px;border-top:1px solid var(--line);background:var(--surface)}
.thumb .cbtn{height:48px;min-width:52px}
.thumb .cbtn.main{min-width:84px;background:var(--accent);color:var(--accent-ink)}
.m-load{flex:1;padding:28px 16px 0;display:flex;flex-direction:column}
.m-load h1{margin:0 0 16px;font-size:var(--text-xl);font-weight:700}
.m-load .field{height:56px}
.m-load .load-row{flex-direction:column;align-items:stretch}
.m-load .btn{width:100%}
.m-list{flex:1;display:flex;flex-direction:column;overflow:hidden}
.m-list .lp-head{padding:20px 16px 0}
.m-filters{display:flex;gap:8px;padding:16px 16px 12px;overflow:hidden;border-bottom:1px solid var(--line)}
.m-row{display:grid;grid-template-columns:28px 1fr auto;gap:2px 10px;padding:12px 16px;border-bottom:1px solid var(--line);align-items:center}
.m-row .res{grid-row:span 2;font-size:var(--text-xl)}
.m-row .a{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-row .a .r{color:var(--text-3);font-weight:500}
.m-row .dt{color:var(--text-3);font-size:var(--text-sm)}
.m-row .b{grid-column:2/4;color:var(--text-2);font-size:var(--text-sm);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-month{height:36px;display:flex;align-items:center;padding:0 16px;font-weight:700;font-size:var(--text-sm);background:var(--bg);border-bottom:1px solid var(--line)}

.rep>*{flex:none}
.frame-m .rep{gap:14px;padding:14px 16px}
.frame-m .acc>div{padding-top:4px}
.frame-m .acc-num{font-size:var(--text-3xl);margin-top:6px}
.frame-m .acc-rating{margin-top:8px;padding-top:8px}
.frame-m .gtable td{height:27px}
.frame-m .gtable th{padding-bottom:4px}
:root[data-theme=dark] .pcap .pc{filter:drop-shadow(0 0 1px rgba(255,255,255,.55))}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .pcap .pc{filter:drop-shadow(0 0 1px rgba(255,255,255,.55))}}

.crow>div{min-width:0}.crow .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.board[style*="--bandw:12px"] .eval-num{display:none}

.sq.graded::before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--tint) var(--grade-tint),transparent)}
.sq-badge{position:absolute;z-index:3;display:block;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35));pointer-events:none}
.sq-badge .glyph{display:block}
.glyph{flex:none}
`
