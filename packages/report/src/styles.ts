// The report's stylesheet, inlined in the HTML. Colors follow the Albion Rage brand.

export const CSS = `
:root{
  --font-display:'Saira','Bahnschrift','Segoe UI',sans-serif;
  --font-body:'Figtree','Segoe UI',system-ui,sans-serif;
  --bg:#0e1015;--bg-2:#13161c;--surface:#181b22;--surface-2:#1f232b;
  --line:#2c3039;--grid:#22262e;
  --text:#f3f4f6;--text-2:#b0b3ba;--text-3:#7d818b;
  --accent:#ff2b5e;
  --good:#2ee6d6;--warn:#f6c46a;--bad:#ff5a3c;--neutral:#7d818b;
  --series-1:#3ea6ff;--series-2:#ff7a45;
  --radius:12px;--cut:10px;
  color-scheme:dark;
}
:root[data-theme="light"]{
  --bg:#f4f5f8;--bg-2:#eceef2;--surface:#ffffff;--surface-2:#f0f1f5;
  --line:#d6d9e0;--grid:#e6e8ee;
  --text:#14161c;--text-2:#3d414b;--text-3:#646874;
  --accent:#d90036;
  --good:#00897e;--warn:#9a6400;--bad:#c8361c;--neutral:#646874;
  --series-1:#1f6fc4;--series-2:#d25a1c;
  color-scheme:light;
}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;color:var(--text);font:15px/1.5 var(--font-body);font-variant-numeric:tabular-nums;
  background:radial-gradient(1200px 500px at 85% -10%,color-mix(in oklch,var(--accent) 7%,transparent),transparent 60%),var(--bg)}
h1,h2,.kind-tag,.phase-index,.phase-time,.ring,.label,.brand,th{font-family:var(--font-display)}
a{color:inherit}
code{font-size:13px;background:var(--surface-2);padding:1px 5px;border-radius:4px}
.ico{width:15px;height:15px;fill:currentColor;flex:none}
.dim{color:var(--text-3)}.mono{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:13px}
.t-accent{color:var(--accent)}.t-help{color:var(--series-1)}.t-taken{color:var(--series-2)}.t-good{color:var(--good)}.t-bad{color:var(--bad)}.t-warn{color:var(--warn)}

.topbar{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;padding:12px clamp(16px,4vw,48px);
  background:color-mix(in oklch,var(--bg) 86%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--grid)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:13px}
.brand svg{display:block}
.ai-menu>summary::-webkit-details-marker{display:none}
.ai-menu-body{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:264px;display:flex;flex-direction:column;gap:2px;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--surface,var(--bg));box-shadow:0 12px 32px rgba(0,0,0,.35)}
.ai-menu-body a,.ai-menu-body button{all:unset;cursor:pointer;padding:7px 10px;border-radius:6px;font:500 13px var(--font-body);color:var(--text)}
.ai-menu-body a:hover,.ai-menu-body button:hover,.ai-menu-body a:focus-visible,.ai-menu-body button:focus-visible{background:color-mix(in srgb,var(--accent) 14%,transparent)}
.ai-menu-body p{margin:6px 10px 4px;padding-top:8px;border-top:1px solid var(--line);font:400 12px/1.45 var(--font-body);color:var(--text-3)}
/* a phone: the menu never leaves the screen (264 px from the button's right edge went 46 px past a 360 px screen) */
@media (max-width:600px){.ai-menu-body{position:fixed;left:8px;right:8px;top:auto;width:auto;max-width:calc(100vw - 16px);margin-top:6px}}
.pb-share{font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text-2);cursor:pointer;white-space:nowrap}
.pb-share:hover{color:var(--text);border-color:var(--text-3)}
.search .ico{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--text-3);pointer-events:none}
.search input{width:100%;font:500 14px var(--font-body);color:var(--text);background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px 30px 6px 32px}
.search input::placeholder{color:var(--text-3)}
.search input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in oklch,var(--accent) 22%,transparent)}
.search input::-webkit-search-cancel-button{display:none}
.search kbd{position:absolute;right:8px;top:50%;transform:translateY(-50%);font:600 11px var(--font-display);color:var(--text-3);border:1px solid var(--line);border-radius:4px;padding:0 5px;pointer-events:none}
.search input:focus~kbd,.search input:not(:placeholder-shown)~kbd{display:none}
.toggle{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--text-2);cursor:pointer;white-space:nowrap;user-select:none}
.toggle input{appearance:none;flex:none;width:30px;height:16px;margin:0;border-radius:999px;background:var(--line);position:relative;cursor:pointer;transition:background .2s}
.toggle input::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--text);transition:transform .25s cubic-bezier(.22,1,.36,1)}
.toggle input:checked{background:var(--accent)}.toggle input:checked::after{transform:translateX(14px);background:var(--bg)}
.toggle input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.is-hidden{display:none!important}
.conf{display:inline-flex;align-items:center;gap:4px;margin-left:10px;padding:1px 8px;border-radius:4px;font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;vertical-align:middle}
.conf .ico{width:12px;height:12px}
.conf-call{color:var(--accent);background:color-mix(in oklch,var(--accent) 16%,transparent)}
.phase-time .badge{margin-left:8px;vertical-align:middle}
.filter-empty{margin:0;padding:16px 10px;color:var(--text-3);font-size:14px}
.phase>summary:focus-visible,.grid-table thead th:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

main{max-width:1480px;margin:0 auto;padding:clamp(20px,4vw,40px) clamp(16px,4vw,48px) 64px}
.battle+.battle{margin-top:64px}

h1{margin:0;font-size:clamp(28px,4.2vw,46px);line-height:1.05;font-weight:700;letter-spacing:-.01em}

.ring{--size:44px;--c:var(--neutral);position:relative;display:inline-grid;place-items:center;width:var(--size);height:var(--size);border-radius:50%;flex:none;
  background:conic-gradient(var(--c) calc(var(--p)*1%),var(--grid) 0)}
.ring::before{content:"";position:absolute;inset:4px;border-radius:50%;background:var(--surface)}
.ring>span{position:relative;font-weight:700;font-size:14px;color:var(--text)}.ring small{font-size:.6em;color:var(--text-3)}
.ring.tone-good{--c:var(--good)}.ring.tone-warn{--c:var(--warn)}.ring.tone-bad{--c:var(--bad)}
.ring-spacer{width:44px}

/* header: where and when, us × them with the score between, the numbers to read first */
.fight-head{margin-bottom:18px}
.matchup-band{position:relative;overflow:hidden;border-radius:var(--radius-l,16px);padding:20px clamp(16px,3vw,32px) 0;background:var(--surface);border:1px solid var(--line)}
.fh-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 20px;margin:0 0 18px}
.fh-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0;font-size:13px;color:var(--text-3)}
.fh-meta b{color:var(--text-2);font-weight:500}
.matchup{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:16px 32px;align-items:start}
.team{display:flex;flex-direction:column;gap:8px;min-width:0}
.team-theirs{text-align:right;align-items:flex-end}
.team-label{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--text-3)}
.team-theirs .team-label{flex-direction:row-reverse}
.side-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--series-1);flex:none}
.team-theirs .side-dot,.fm-theirs .side-dot{background:var(--series-2)}
.team-name{font:600 clamp(24px,3vw,36px)/1.1 var(--font-display);letter-spacing:-.03em;color:var(--text);overflow-wrap:anywhere}
.team-name i{font-style:normal;color:var(--text-3);margin:0 .3em;font-weight:400}
.team-name small{font-size:.45em;color:var(--text-3);margin-left:.4em;vertical-align:middle;letter-spacing:0}
.team-guilds{display:flex;flex-direction:column;gap:6px;margin-top:2px}
.team-theirs .team-guilds{align-items:flex-end}
.ally{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12.5px}
.team-theirs .ally{justify-content:flex-end}
.ally>b{font-weight:500;color:var(--text-2);margin-right:2px}
.guild-chip{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 3px 0 9px;border:1px solid var(--line);border-radius:999px;color:var(--text-2);white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.guild-n{padding:0 5px;font:500 11px 'JetBrains Mono',ui-monospace,monospace;color:var(--text-3)}
.guild-more{font-size:12px;color:var(--text-3)}
.fh-score{align-self:center;display:flex;flex-direction:column;align-items:center;gap:8px;padding:0 4px}
.fh-score b{font:600 clamp(34px,4vw,48px)/1 var(--font-display);letter-spacing:-.04em;color:var(--text);font-variant-numeric:tabular-nums;white-space:nowrap}
.fh-score b i,.fm-score i{font-style:normal;font-weight:400;color:var(--text-3);margin:0 .25em;font-size:.62em;vertical-align:.16em}
.fh-score span{font-size:12px;font-weight:500;padding:2px 10px;border-radius:999px;color:var(--tone);border:1px solid color-mix(in srgb,var(--tone) 35%,transparent);white-space:nowrap}
.fh-score,.fm-score,.fm-verdict{--tone:var(--neutral)}
:is(.fh-score,.fm-score,.fm-verdict).tone-good{--tone:var(--good)}:is(.fh-score,.fm-score,.fm-verdict).tone-warn{--tone:var(--warn)}:is(.fh-score,.fm-score,.fm-verdict).tone-bad{--tone:var(--bad)}
.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:22px calc(-1 * clamp(16px,3vw,32px)) 0;border-top:1px solid var(--line)}
.kpi{display:flex;flex-direction:column;gap:4px;min-width:0;padding:14px clamp(16px,3vw,32px) 16px;border-left:1px solid var(--line)}
.kpi:first-child{border-left:0}
.kpi b{font:600 22px/1.15 var(--font-display);letter-spacing:-.02em;color:var(--text)}
.kpi-row{display:flex;align-items:center;gap:10px}
.kpi-label{font:600 11px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--text-3)}
.kpi-sub{font-size:12.5px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis}
.kinds-line{display:flex;flex-wrap:wrap;gap:2px 10px}
.kinds-line .kind-attack,.kinds-line .kind-counter{color:var(--accent)}.kinds-line .kind-defense{color:#ec835a}
/* the header folded: a slim bar under the top bar while the battle scrolls; the tabs sit under it */
.battle{scroll-margin-top:calc(var(--top-h) + 4px)}
/* the sticky top bar's height; on narrow screens it wraps into several rows and scrolls away instead */
:root{--top-h:57px}
@media (max-width:860px){:root{--top-h:0px}.topbar{position:relative}}
.fight-mini-wrap{position:sticky;top:var(--top-h);z-index:6;height:0}
.fight-mini{position:absolute;left:0;right:0;top:-3px;height:49px;display:flex;align-items:center;gap:16px;padding:0 8px 0 16px;
  background:color-mix(in srgb,var(--bg-2) 95%,transparent);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  border:1px solid var(--line);border-top:0;border-radius:0 0 12px 12px;
  opacity:0;transform:translateY(-6px);pointer-events:none;transition:opacity .2s ease,transform .2s ease}
.battle.compact .fight-mini{opacity:1;transform:none;pointer-events:auto}
/* the whole bar takes you back up, not only its arrow */
.fight-mini{cursor:pointer}
.fight-mini:hover{background:color-mix(in srgb,var(--surface-2) 95%,transparent)}
.fight-mini:hover .fm-top{color:var(--text);border-color:var(--text-3)}
.tabs{transition:top .2s ease}
.battle.compact .tabs{top:calc(var(--top-h) + 46px)}
.fm-match{display:flex;align-items:center;gap:12px;min-width:0;flex:1}
.fm-side{display:inline-flex;align-items:center;gap:7px;min-width:0}
.fm-side b{font-size:14px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-side small{font:500 11.5px 'JetBrains Mono',ui-monospace,monospace;color:var(--text-3)}
.fm-score{font:600 17px var(--font-display);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.fm-verdict{font-size:12px;font-weight:500;color:var(--tone);white-space:nowrap}
.fm-where{font-size:12.5px;color:var(--text-3);white-space:nowrap}
.fm-top{flex:none;width:28px;height:28px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--text-2);font-size:13px;cursor:pointer}
@media (max-width:900px){
  .matchup{grid-template-columns:1fr}
  .team-theirs{text-align:left;align-items:flex-start}.team-theirs .team-label{flex-direction:row}
  .team-theirs .team-guilds{align-items:flex-start}.team-theirs .ally{justify-content:flex-start}
  .fh-score{order:3;flex-direction:row;align-self:flex-start;padding:0}
  .team-theirs{order:2}
  .kpis{grid-template-columns:1fr}.kpi{border-left:0;border-top:1px solid var(--line)}.kpi:first-child{border-top:0}
}
@media (max-width:720px){.fm-where,.fm-verdict,.fm-side small{display:none}.fight-mini{gap:10px}}

/* tabs */
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--line);margin:0 0 18px;overflow-x:auto;position:sticky;top:var(--top-h);z-index:5;background:var(--bg)}
.tab{all:unset;cursor:pointer;padding:11px 16px;font:600 13px var(--font-display);letter-spacing:.08em;text-transform:uppercase;color:var(--text-3);border-bottom:2px solid transparent;white-space:nowrap}
.tab:hover{color:var(--text)}.tab[aria-selected="true"]{color:var(--text);border-bottom-color:var(--accent)}
.tab:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.tab-count{margin-left:4px;color:var(--text-3);font-weight:500}
.tab-short{display:none}
.tab-panel[hidden]{display:none}
.phase-filters{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.chip-btn{all:unset;cursor:pointer;padding:6px 12px;border-radius:999px;background:var(--surface);color:var(--text-2);font-size:13px}
.chip-btn span{color:var(--text-3);margin-left:4px}
.chip-btn[aria-pressed="true"]{background:var(--accent);color:#fff}.chip-btn[aria-pressed="true"] span{color:#fff;opacity:.8}
.chip-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.phase.kind-hidden,.phase.range-hidden{display:none}
.range-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:-8px 0 14px;padding:10px 14px;
  border-radius:var(--radius);background:color-mix(in oklch,var(--accent) 16%,var(--surface));border:1px solid color-mix(in oklch,var(--accent) 45%,transparent);font-size:14px}
.range-bar[hidden]{display:none}

/* us × them */
.versus-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.versus-table th,.versus-table td{padding:7px 10px;border-bottom:1px solid var(--grid)}
.versus-table thead th{font:600 11px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--text-3);border-bottom-color:var(--line)}
.versus-table tbody th{text-align:left;font:500 14px var(--font-body);color:var(--text-2);width:22%;white-space:nowrap}
.versus-table tbody th[title]{text-decoration:underline dotted var(--text-3);text-underline-offset:3px;cursor:help}
.versus-table .num{width:11%;font:600 16px var(--font-display);color:var(--text-2)}
.versus-table .v-ours,.versus-table thead th:nth-child(2){text-align:right}.versus-table .v-theirs,.versus-table thead th:nth-child(4){text-align:left}
.versus-table .v-ours{color:var(--series-1)}.versus-table .v-theirs{color:var(--series-2)}
.versus-table tr.win-ours .v-ours,.versus-table tr.win-theirs .v-theirs{font-weight:800;font-size:18px}
.versus-table tr.win-ours .v-ours::before{content:'▲ ';font-size:10px;vertical-align:2px}.versus-table tr.win-theirs .v-theirs::after{content:' ▲';font-size:10px;vertical-align:2px}
.duel-panel{margin-top:16px}
.stale-note{margin:0 0 14px;padding:9px 14px;border:1px solid color-mix(in oklch,var(--warn) 40%,transparent);border-radius:10px;background:color-mix(in oklch,var(--warn) 10%,transparent);color:var(--text-2);font-size:13.5px}
.side-ours{color:var(--series-1)}.side-theirs{color:var(--series-2)}
.duel-read{margin:2px 0 10px;font-size:14px;color:var(--text-2)}.duel-read .v-ours{color:var(--series-1);font-weight:600}.duel-read .v-theirs{color:var(--series-2);font-weight:600}
.duel-read .dot-sep{display:inline-block;width:4px;height:4px;margin:0 10px 2px;border-radius:50%;background:var(--text-3)}
.duel-table .duel-head th{padding:16px 10px 6px;border-bottom:1px solid var(--line);text-align:left;width:auto;white-space:normal}
.duel-table tbody:first-of-type .duel-head th{padding-top:8px}
.duel-head th{display:table-cell}
.duel-name{font:700 13px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text)}
.duel-count{margin-left:10px;font:600 13px var(--font-display);color:var(--text-3)}
.duel-verdict{display:inline-block;margin:0 10px 0 12px;padding:2px 9px;border-radius:999px;font:600 12px var(--font-body);background:var(--surface-2);color:var(--text-2)}
.duel-verdict.tone-ours{background:color-mix(in oklch,var(--series-1) 16%,transparent);color:var(--series-1)}
.duel-verdict.tone-theirs{background:color-mix(in oklch,var(--series-2) 16%,transparent);color:var(--series-2)}
.duel-head .card-btn{vertical-align:middle}
.duel-table tbody th.has-tip{font-size:13.5px}
/* a phone: the line's name wraps and the bars go (the two numbers and the ▲ say it) */
@media (max-width:600px){.duel-table tbody th{white-space:normal;width:auto}.duel-table td.vs-bar,.duel-table thead th:nth-child(3){display:none}.duel-table .num{width:auto;font-size:15px;white-space:nowrap}.duel-table tr.win-ours .v-ours,.duel-table tr.win-theirs .v-theirs{font-size:16px}.duel-verdict{margin:4px 8px 0 0}}
.vs-bar{display:flex;align-items:center;gap:3px}
.vb{display:block;height:10px;width:var(--w);min-width:2px;border-radius:3px}
.vb-ours{background:var(--series-1)}.vb-theirs{background:var(--series-2)}
.vb-zero{width:100%;background:var(--grid)}
/* a context line (no winner): the split still drawn, faded */
.vb.vb-muted{opacity:.35}
/* the unit of a share line (% of what), next to its name */
.duel-unit{margin-left:6px;font-size:11.5px;color:var(--text-3);white-space:nowrap}
/* players: dense rows, the name column stays while scrolling sideways */
.grid-table.compact.sticky-first td{padding:4px 8px;white-space:nowrap}.grid-table.compact.sticky-first th{padding:6px 8px}
.grid-table.sticky-first td:first-child,.grid-table.sticky-first th:first-child{position:sticky;left:0;z-index:2;background:var(--surface);box-shadow:1px 0 0 var(--line)}
.grid-table.sticky-first thead th:first-child{z-index:3}
.grid-table.sticky-first .who .sub{font-size:11.5px}
.grid-table.sticky-first .badge{padding:1px 6px;font-size:11px}

.panel{background:var(--surface);border-radius:var(--radius);padding:20px 22px;margin-bottom:22px}
.panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;margin-bottom:12px}
h2{margin:0;font-size:15px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.hint{margin:0;color:var(--text-3);font-size:13px;font-family:var(--font-body);font-weight:400;letter-spacing:0;text-transform:none}.hint.t-warn{color:var(--warn)}


.chart-rhythm{height:460px}
.phase.flash{animation:phase-flash 1.6s ease-out}
@keyframes phase-flash{0%,30%{box-shadow:0 0 0 2px var(--accent)}100%{box-shadow:0 0 0 0 transparent}}

.phases{display:flex;flex-direction:column;gap:10px;margin-bottom:28px}
.phase{background:var(--surface);border-radius:var(--radius);scroll-margin-top:80px;transition:opacity .2s}
.phase.phase-miss{opacity:.38}.phase.phase-miss:hover{opacity:.7}
.phase>summary{list-style:none;display:grid;grid-template-columns:auto auto auto minmax(240px,1fr) auto auto;align-items:center;gap:14px;padding:14px 18px;cursor:pointer;border-radius:var(--radius)}
.phase>summary::-webkit-details-marker{display:none}
.phase>summary:hover{background:color-mix(in oklch,var(--surface-2) 50%,transparent)}
.phase[open]>summary{border-bottom:1px solid var(--grid);border-radius:var(--radius) var(--radius) 0 0}
.phase-index{color:var(--text-3);font-size:13px;font-weight:600}
.wave{margin-left:6px;padding:1px 7px;border-radius:999px;background:color-mix(in oklch,var(--accent) 18%,transparent);color:var(--accent);font-size:10px;letter-spacing:.08em}
.kind-tag{display:inline-flex;align-items:center;gap:7px;padding:5px 12px 5px 10px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;
  background:var(--surface-2);clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)}
.kind-tag.kind-attack,.kind-tag.kind-counter{color:var(--accent)}
.kind-tag.kind-defense{color:#ec835a}.kind-tag.kind-trade{color:var(--text)}
:root[data-theme="light"] .kind-tag.kind-defense{color:#b5501f}
.phase-time{font-size:15px;font-weight:600}
.phase-facts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;color:var(--text-2);font-size:14px;min-width:0}
.dot-sep{width:3px;height:3px;border-radius:50%;background:var(--text-3)}
.chev{width:9px;height:9px;border-right:2px solid var(--text-3);border-bottom:2px solid var(--text-3);transform:rotate(45deg);transition:transform .25s cubic-bezier(.22,1,.36,1);margin:0 4px}
.phase[open] .chev{transform:rotate(225deg)}
.phase-body{padding:18px 18px 20px}

.badge{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;
  color:var(--tone);background:color-mix(in oklch,var(--tone) 15%,transparent);margin:0 4px 2px 0}
.badge::before{content:"";width:7px;height:7px;background:currentColor;flex:none}
.badge.tone-good{--tone:var(--good)}.badge.tone-good::before{border-radius:50%}
.badge.tone-warn{--tone:var(--warn)}.badge.tone-warn::before{clip-path:polygon(50% 0,100% 100%,0 100%)}
.badge.tone-bad{--tone:var(--bad)}.badge.tone-bad::before{clip-path:polygon(15% 0,50% 35%,85% 0,100% 15%,65% 50%,100% 85%,85% 100%,50% 65%,15% 100%,0 85%,35% 50%,0 15%)}
.badge.tone-neutral{--tone:var(--neutral)}.badge.tone-neutral::before{border-radius:50%;background:transparent;border:1.5px solid currentColor;width:5px;height:5px}
.badge.tone-accent{--tone:var(--accent)}.badge.tone-accent::before{clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}

.phase-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}
.ps{background:color-mix(in oklch,var(--bg-2) 70%,transparent);border-radius:var(--radius);padding:10px 14px;display:flex;flex-direction:column;gap:4px;min-width:0}
.ps-wide{grid-column:span 2}
.feats{margin-top:20px}
.feats-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.feat-card{background:color-mix(in oklch,var(--bg-2) 70%,transparent);border-radius:var(--radius);padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.feat-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.feat-title{font:600 11px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)}
.feat-score{display:flex;align-items:baseline;gap:8px;font-size:20px;font-variant-numeric:tabular-nums}.feat-score .dim{font-size:13px}
.feat-bar{display:flex;gap:2px;height:4px;border-radius:2px;overflow:hidden}.feat-bar i{display:block;width:var(--w);height:100%}
.feat-bar .vb-ours{background:var(--series-1)}.feat-bar .vb-theirs{background:var(--series-2)}
.feat-sides{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.feat-side-label{display:block;font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
.feat-ours .feat-side-label{color:var(--series-1)}.feat-theirs .feat-side-label{color:var(--series-2)}
.feat-side>ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.feat-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}.feat-row .who{min-width:0}.feat-row .who b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.feat-count{display:flex;align-items:center;gap:6px;flex:none}
.feat-fold{border:1px solid var(--line);border-radius:8px;background:color-mix(in oklch,var(--bg) 40%,transparent)}
.feat-fold>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:7px;min-width:0}.feat-fold>summary::-webkit-details-marker{display:none}
.feat-fold>summary .who{flex:1;min-width:0}.feat-fold>summary .who b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.feat-fold>summary:hover,.feat-fold>summary:focus-visible{background:color-mix(in oklch,var(--bg-2) 70%,var(--text) 8%);outline:none}
.feat-fold[open]>summary{border-bottom:1px solid var(--line);border-radius:7px 7px 0 0}
.feat-chev{width:14px;height:14px;flex:none;fill:none;stroke:var(--text-2);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .15s}.feat-fold[open] .feat-chev{transform:rotate(90deg)}
.feat-pill{flex:none;font-size:12px;font-weight:600;padding:2px 8px;border-radius:10px;background:color-mix(in oklch,var(--bg-2) 60%,var(--text) 10%);color:var(--text);font-variant-numeric:tabular-nums}
.feat-enemies{list-style:none;margin:0;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.feat-enemy{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;min-width:0}.feat-enemy .who{min-width:0}.feat-enemy .who b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.feat-icon{display:inline-flex;cursor:help}
.feat-at{display:inline-flex;align-items:center;gap:4px;flex:none;font-size:12px;color:var(--text-2);font-variant-numeric:tabular-nums;cursor:help}
.feat-clock{width:13px;height:13px;fill:none;stroke:var(--text-3);stroke-width:2;stroke-linecap:round}
.feat-shared.tip{width:auto;padding:0 5px;border-radius:9px;color:var(--warn);border-color:color-mix(in oklch,var(--warn) 50%,transparent);font-size:10px;margin-left:0}
.feat-val{font-variant-numeric:tabular-nums;font-size:14px}
.feat-none{font-size:12px;color:var(--text-3)}
.ps-label{font:600 11px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)}
.ps-value{font-size:16px;font-weight:600;color:var(--text)}
.ps-sub{font-size:12px;color:var(--text-2)}
.ps-roles{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:500}
.ps-roles li{display:flex;align-items:center;gap:8px}.ps-roles b{margin-left:auto;font-variant-numeric:tabular-nums}
.ps-dot{width:8px;height:8px;border-radius:50%;background:var(--tone,var(--text-3));flex:none}
.ps-dot.tone-good{--tone:var(--good)}.ps-dot.tone-warn{--tone:var(--warn)}.ps-dot.tone-bad{--tone:var(--bad)}
@media (max-width:620px){.phase-summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ps{padding:8px 10px}.ps-wide{grid-column:span 2}.feats-grid{grid-template-columns:1fr}}
@media (max-width:420px){.feat-sides{grid-template-columns:1fr}}
.label{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--text-3);margin-right:4px}

.viz{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;margin-bottom:4px}
.panel-inset{margin:0 0 14px;background:var(--bg-2);border-radius:8px;padding:12px 12px 4px}
.panel-inset figcaption{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);display:flex;gap:10px;flex-wrap:wrap;align-items:baseline}
.chart-timeline,.chart-defense{height:calc(var(--lanes)*24px + 74px);min-height:128px}
.chart-scroll{max-height:560px;overflow-y:auto;overscroll-behavior:contain}
.chart-radar{aspect-ratio:1;max-height:320px;width:100%;margin:0 auto;cursor:grab}
.panel-inset:fullscreen .chart-radar{width:min(88vh,96vw);max-height:none}
.panel-inset:fullscreen .chart-scroll{width:96vw;overflow:auto}
.panel-inset:fullscreen .chart-timeline,.panel-inset:fullscreen .chart-defense{width:100%;height:calc(var(--lanes)*34px + 90px);max-height:88vh}
.legend{position:relative;display:inline-flex;align-items:center;gap:5px;padding:2px 9px 2px 7px;border-radius:999px;background:var(--surface-2);color:var(--text-2);
  font:600 10px var(--font-display);letter-spacing:.1em;text-transform:uppercase;cursor:help;outline:none;vertical-align:middle}
.legend .ico{width:13px;height:13px;fill:currentColor}
.legend:hover,.legend:focus-visible{color:var(--text)}
.zero-tip{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font:500 12px var(--font-body);color:var(--warn);align-self:center}
.zero-tip .ico{width:13px;height:13px}
.legend-pop{position:absolute;z-index:30;top:calc(100% + 8px);left:0;width:max-content;max-width:min(380px,86vw);padding:12px 14px;border-radius:10px;
  background:var(--surface);border:1px solid var(--line);box-shadow:0 12px 32px rgba(0,0,0,.35);color:var(--text);
  font:400 13px/1.45 var(--font-body);letter-spacing:0;text-transform:none;display:none;flex-direction:column;gap:10px}
.legend:hover .legend-pop,.legend:focus-within .legend-pop{display:flex}
.legend-pop::before{content:'';position:absolute;left:0;right:0;top:-10px;height:10px}
.legend.flip .legend-pop{left:auto;right:0}
.legend-note{color:var(--text-2);font-size:12px}
.legend-layers{display:flex;flex-direction:column;gap:5px;padding-top:8px;border-top:1px solid var(--line)}
.legend-map{width:16px;height:16px;border-radius:4px;background:linear-gradient(135deg,#cdb98e 0 38%,#4b4766 38% 52%,#e4e2f2 52% 70%,#3a78b4 70%);box-shadow:0 0 0 1px var(--line)}
.legend-toggle{display:flex;align-items:center;gap:7px;color:var(--text);font-size:12px;cursor:pointer}
.legend-toggle input{accent-color:var(--accent);margin:0}
.legend-list{display:flex;flex-direction:column;gap:7px}
.legend-item{display:grid;grid-template-columns:30px 1fr;align-items:center;gap:8px}
.legend-sym{display:inline-flex;align-items:center;justify-content:center;font-weight:700;color:var(--text-2)}
.legend-icon{width:16px;height:16px;border-radius:4px;background:linear-gradient(135deg,#c7843a,#7a3b1d);box-shadow:0 0 0 1px var(--line)}
.legend-icon.faded{opacity:.35}
.legend-icon.setup{width:13px;height:13px;box-shadow:0 0 0 1.5px var(--warn)}
.legend-icon.small{width:11px;height:11px;opacity:.55;filter:grayscale(1)}
/* the rest of the combo on the drop timeline (client.ts: its icons load at size=32, the drop skill's at 56):
   grey and faint, in color when hovered */
.chart-timeline image[href$="size=32"]{filter:grayscale(1);opacity:.45;transition:filter .12s,opacity .12s}
.chart-timeline image[href$="size=32"]:hover{filter:none;opacity:.9}
.legend-num{width:16px;height:16px;border-radius:50%;background:#cfcfd8;color:#101014;font-size:10px;display:inline-flex;align-items:center;justify-content:center}
.legend-num.enemy{background:var(--bg-2);color:var(--text);box-shadow:0 0 0 1.5px var(--series-2)}
.legend-area{width:18px;height:18px;border-radius:50%;background:color-mix(in oklch,var(--series-1) 18%,transparent);box-shadow:0 0 0 1px var(--series-1)}
.sw-block{width:14px;height:10px;border-radius:2px;background:var(--warn);opacity:.8}
.panel-head .legend{margin-left:auto}
.panel-head .legend .legend-pop{left:auto;right:0}
.chart-empty{color:var(--text-3);font-size:14px;padding:40px 0;text-align:center;margin:0}

.table-scroll{overflow:auto;max-height:480px;overscroll-behavior:contain}.table-scroll.tall{max-height:640px}
.grid-table thead th{position:sticky;top:0;z-index:1;background:var(--surface)}
.panel-inset .grid-table thead th{background:var(--bg-2)}
.grid-table{width:100%;border-collapse:collapse;font-size:14px}
.grid-table th{text-align:left;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--text-3);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.grid-table td{padding:9px 10px;border-bottom:1px solid var(--grid);vertical-align:top}
.grid-table tbody tr:hover td{background:color-mix(in oklch,var(--surface-2) 60%,transparent)}
.grid-table .num{text-align:right;white-space:nowrap}
.grid-table thead th{cursor:pointer;user-select:none}.grid-table thead th:hover{color:var(--text)}.grid-table thead th::after{content:"↕";display:inline-block;width:1em;margin-left:2px;text-align:center;opacity:0}.grid-table thead th:not([data-dir]):hover::after{opacity:.5}
.grid-table thead th[data-dir]{color:var(--accent)}.grid-table thead th[data-dir="desc"]::after{content:"▾";opacity:1}.grid-table thead th[data-dir="asc"]::after{content:"▴";opacity:1}
.sub{color:var(--text-3);font-size:12px;margin-top:2px}
.swatch{display:inline-block;width:9px;height:9px;margin-right:8px;background:var(--c);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.barcell{position:relative;min-width:88px}
.players td:first-child{min-width:170px;white-space:nowrap}.players td:nth-child(2){white-space:nowrap}.players td:first-child .sub{max-width:200px;overflow:hidden;text-overflow:ellipsis}
.bar{position:absolute;left:10px;right:10px;bottom:5px;height:3px;border-radius:2px;background:var(--grid)}
.bar::after{content:"";position:absolute;inset:0 auto 0 0;width:var(--w);border-radius:2px;background:var(--bar)}
.focus-bar{margin:0 0 16px;padding:10px 16px;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
.focus-inner{display:flex;justify-content:center;align-items:center;gap:14px}
@media (max-width:860px){.focus-inner{flex-wrap:wrap;justify-content:center}}
.focus-side{display:flex;align-items:center;gap:10px}
.focus-label{font:700 11px var(--font-display);letter-spacing:.14em;text-transform:uppercase}
.focus-ours .focus-label{color:var(--series-1)}.focus-theirs .focus-label{color:var(--series-2)}
.focus-vs{font:800 22px var(--font-display);color:var(--text-3)}
.dd{position:relative}
.dd-btn{display:flex;align-items:center;gap:14px;min-width:240px;max-width:360px;padding:8px 14px;border-radius:12px;border:2px solid var(--line);background:var(--bg);color:var(--text-1);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,background .15s}
.dd-btn:hover{background:var(--surface)}
.focus-ours .dd-btn{border-color:var(--series-1)}.focus-theirs .dd-btn{border-color:var(--series-2)}
.dd-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.dd-main b{font:700 15px var(--font-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dd-main small,.dd-item small,.dd-group small{font-size:12px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dd-chev{flex:none;color:var(--text-3);transition:transform .15s}
.dd.open .dd-chev{transform:rotate(180deg)}
.dd-menu{position:absolute;left:0;top:calc(100% + 6px);z-index:30;min-width:100%;width:max-content;max-width:420px;max-height:420px;scrollbar-width:thin;overflow:auto;padding:6px;border-radius:12px;background:var(--surface);border:1px solid var(--line);box-shadow:0 16px 40px rgb(0 0 0 / .45)}
.dd-menu[hidden]{display:none}
.dd-item{display:flex;align-items:baseline;justify-content:space-between;gap:18px;width:100%;padding:7px 12px 7px 14px;border:0;border-radius:8px;background:transparent;color:var(--text-1);font:inherit;text-align:left;cursor:pointer;position:relative}
.dd-item b{font:600 14px var(--font-body)}
.dd-item:hover,.dd-item:focus-visible{background:var(--bg);outline:none}
.dd-item[aria-selected="true"]::before{content:"";position:absolute;left:4px;top:8px;bottom:8px;width:3px;border-radius:2px}
.focus-ours .dd-item[aria-selected="true"]::before{background:var(--series-1)}.focus-theirs .dd-item[aria-selected="true"]::before{background:var(--series-2)}
.dd-sub{padding-left:26px}.dd-sub[aria-selected="true"]::before{left:16px}
.dd-group{display:flex;align-items:baseline;gap:8px;margin:8px 0 2px;padding:8px 12px 4px;border-top:1px solid var(--line)}
.dd-group span{font:700 11px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--series-2)}
.pick-fixed{padding:9px 14px;border-radius:10px;border:2px solid var(--line);font:600 14px var(--font-body)}
.focus-ours .pick-fixed{border-color:var(--series-1);color:var(--series-1)}.focus-theirs .pick-fixed{border-color:var(--series-2);color:var(--series-2)}
.grp-list{display:grid;gap:8px;min-width:0}
.grp-side{margin:6px 0 0;font:600 11px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--text-3)}
.grp{display:block;box-sizing:border-box;width:100%;padding:10px 14px;border-radius:10px;background:var(--surface);border:1px solid transparent;text-align:left;color:var(--text-1);font:inherit}
.grp-cols{display:grid;grid-template-columns:minmax(150px,1fr) 100px 140px repeat(3,88px) 76px 116px 80px;gap:10px;align-items:baseline}
.grp-cols .num{text-align:right;font-variant-numeric:tabular-nums}
.grp-header{padding:0 15px 4px;border-bottom:1px solid var(--line);font:600 11px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)}
.grp-header .num{display:inline-flex;justify-content:flex-end;align-items:center;gap:4px;white-space:nowrap}
.grp-title{display:flex;align-items:baseline;gap:8px;min-width:0}
.g-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--series-2);align-self:center}
.grp-ours .g-dot{background:var(--series-1)}
.grp-ours .grp-name{color:var(--series-1)}.grp-theirs .grp-name{color:var(--series-2)}
.grp-passing{background:transparent;border:1px dashed var(--line);color:var(--text-3)}
.grp-passing .g-dot{background:var(--text-3)}
.grp-guilds{list-style:none;margin:6px 0 0 18px;padding:0;display:grid;gap:3px}
.grp-guilds{margin-left:0}.grp-guilds li{font-size:13px;color:var(--text-2)}
.grp-guilds li span:first-child{padding-left:18px}
.grp-guilds li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kd{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.b-dealt{--bar:var(--series-1)}.b-heal{--bar:var(--good)}.b-taken{--bar:var(--series-2)}
.bar-val{position:relative}
.grid-table.compact td{padding:6px 10px}
.grid-table.sequence td{padding:2px 8px;font-size:13px;white-space:nowrap}.grid-table.sequence th{padding-top:4px;padding-bottom:4px}
.survival{margin-top:18px}
.rc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:10px;align-items:start}
.rc-card{border:1px solid var(--line);border-radius:8px;min-width:0;background:color-mix(in oklch,var(--bg-2) 50%,transparent)}
.rc-head{display:flex;align-items:center;gap:8px;padding:10px 12px;font-size:13px;font-weight:600;cursor:pointer;list-style:none;border-radius:8px}.rc-head::-webkit-details-marker{display:none}
.rc-head:hover,.rc-head:focus-visible{background:color-mix(in oklch,var(--bg-2) 70%,var(--text) 8%);outline:none}
.rc-card[open]{grid-column:1/-1}.rc-card[open]>.rc-head{border-bottom:1px solid var(--grid);border-radius:8px 8px 0 0}
.rc-chev{width:14px;height:14px;flex:none;fill:none;stroke:var(--text-2);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .15s}.rc-card[open] .rc-chev{transform:rotate(90deg)}
.rc-head .swatch{margin:0}
.rc-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rc-score{margin-left:auto;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--tone,var(--text-2))}
.rc-score.tone-good{--tone:var(--good)}.rc-score.tone-warn{--tone:var(--warn)}.rc-score.tone-bad{--tone:var(--bad)}.rc-score.tone-neutral{--tone:var(--text-3);font-weight:500}
.rc-list{list-style:none;margin:0;padding:0;max-height:252px;overflow-y:auto;overscroll-behavior:contain}
.rc-row{padding:8px 12px;border-top:1px solid var(--grid)}.rc-row:first-child{border-top:0}
.rc-line{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:10px}
.rc-line .badge{margin:0}
.rc-who{display:flex;align-items:baseline;gap:8px;min-width:0;font-size:14px}
.rc-who b{white-space:nowrap}
.rc-spell{font-size:12px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rc-time{font-size:12px;color:var(--text-2);min-width:56px;text-align:right}
.rc-why{margin-top:3px;font-size:12px;line-height:1.4;color:var(--text-3)}
.rc-card:not(:has(.rc-row:not(.is-hidden):not(.pick-hidden))){display:none}
.rc-grid>.filter-empty{grid-column:1/-1}
@media (max-width:620px){.rc-head{flex-wrap:wrap}.rc-title{white-space:normal}.rc-line{grid-template-columns:auto minmax(0,1fr);gap:4px 10px}.rc-who{grid-column:1/-1}.rc-who b{overflow:hidden;text-overflow:ellipsis}.rc-time{min-width:0;text-align:left}.rc-line .badge{justify-self:start}}
.def-part{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-3);margin:22px 0 10px;display:flex;align-items:center;gap:10px}
.def-part::after{content:'';flex:1;height:1px;background:var(--grid)}
.sequence tr.outside td{opacity:.6}
.enemy-attack-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:14px}
/* the defense card (html/defense.ts): one rhythm, 14px between blocks, 28px before a part */
.def{display:flex;flex-direction:column;gap:14px}
.def>*{margin:0}
.def>.def-part{margin-top:14px}
.def .panel-inset{padding:14px 14px 10px}
.def .panel-inset>figcaption{margin-bottom:10px}
@media (min-width:861px){.def .enemy-attack-grid{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}}
.def .enemy-attack-grid>.panel-inset{margin:0;display:flex;flex-direction:column}
.def .enemy-attack-grid .chart-enemy-map{flex:1;max-height:560px}
.def .enemy-attack-grid .table-scroll{margin-bottom:12px}
.deaths-panel .deaths{grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:10px;padding:0;font-size:13px}
.deaths-panel .deaths>li{border:1px solid var(--line);border-radius:8px;padding:10px 12px}
.deaths-panel .death-sources{margin:6px 0 0 32px}
@media (max-width:620px){.deaths-panel .death-sources{margin-left:0}}
.enemy-totals{margin-top:auto;padding-top:12px;border-top:1px solid var(--grid);display:flex;flex-direction:column;gap:8px}
.enemy-totals ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;max-height:64px;overflow-y:auto;overscroll-behavior:contain}
.enemy-totals li{display:inline-flex;align-items:center;gap:8px;padding:3px 10px 3px 4px;border:1px solid var(--line);border-radius:999px;font-size:13px;white-space:nowrap;max-width:100%}
.enemy-totals .num{font-variant-numeric:tabular-nums;color:var(--text-2)}
.table-scroll.short{max-height:300px}
.attack-tables{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin-top:14px}
.phase-part{font:600 12px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--text-2);margin:4px 0 12px;display:flex;align-items:center;gap:10px}
.phase-part::after{content:'';flex:1;height:1px;background:var(--grid)}
.phase-part+*{margin-top:0}
.attack-tables+.phase-part{margin-top:28px}
.boost{color:var(--accent);font-weight:700;cursor:help}
@media (max-width:860px){.enemy-attack-grid{grid-template-columns:minmax(0,1fr)}}
.chart-enemy-map{aspect-ratio:1;max-height:520px;width:100%;margin:0 auto;cursor:grab}
.panel-inset:fullscreen{display:flex;flex-direction:column;align-items:center;justify-content:center;margin:0;border-radius:0;padding:16px}
.panel-inset:fullscreen .chart-enemy-map{width:min(88vh,96vw);max-height:none}
.game-icon{flex:none;border-radius:4px;background:var(--surface)}
.who,.skill{display:inline-flex;align-items:center;gap:6px;vertical-align:middle}
.who .sub{display:block;white-space:nowrap}.who b{white-space:nowrap}
.skill kbd{font:700 11px ui-monospace,Consolas,monospace;border:1px solid var(--line);border-radius:4px;padding:0 4px;color:var(--text-2)}
.skill-line{margin:2px 0}
.pick-hidden{display:none}
.lane-filter{font:500 12px var(--font-body);letter-spacing:0;text-transform:none;color:var(--text);background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:3px 8px;max-width:220px}
.legend-slow{width:12px;height:12px;border-radius:50%;background:var(--series-1);box-shadow:0 0 0 2px var(--warn)}
.help-list{display:inline-flex;gap:6px 12px;flex-wrap:wrap;align-items:center}
.helper{display:inline-flex;align-items:center;gap:5px}
.helper-text{display:flex;flex-direction:column;line-height:1.15;font-size:11px;color:var(--text-2)}
.helper-text small{font-size:10px;color:var(--text-3);font-variant-numeric:tabular-nums}
.skills-inline{display:inline-flex;align-items:center;gap:6px 14px;flex-wrap:wrap}
.deaths{list-style:none;margin:0;padding:0 0 8px;display:grid;gap:10px}
.death-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.death-sources{margin:4px 0 0 32px}
.used{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;margin-right:8px;color:var(--text);font-weight:500}
.used .game-icon{border-radius:4px;box-shadow:0 0 0 1.5px var(--good)}
.used.off .game-icon{box-shadow:0 0 0 1.5px var(--warn)}
.help-skills{display:inline-flex;gap:2px;vertical-align:middle}
.help-skills .game-icon{border-radius:4px}

.callout{border-radius:8px;padding:12px 16px;margin:0 0 22px;font-size:14px;background:color-mix(in oklch,var(--tone) 12%,var(--surface));color:var(--text)}
.callout p{margin:4px 0}.callout.good{--tone:var(--good)}.callout.warn{--tone:var(--warn)}
.quiet{color:var(--text-3);font-size:13px}
.foot{margin-top:40px;color:var(--text-3);font-size:12px;border-top:1px solid var(--grid);padding-top:14px}
.site-foot{border-top:1px solid var(--grid)}
.site-foot-inner{max-width:1200px;margin:0 auto;padding:56px clamp(16px,4vw,32px) 72px;display:grid;grid-template-columns:1.2fr repeat(3,minmax(0,1fr));gap:32px;font-size:13.5px}
.site-foot-brand{display:flex;flex-direction:column;gap:14px;color:var(--text-3)}.site-foot-brand p{margin:0}
.site-foot-col{display:flex;flex-direction:column;gap:10px}.site-foot-col span{color:var(--text);font-weight:510}
.site-foot-col a,.site-foot-col p{margin:0;color:var(--text-3);text-decoration:none}.site-foot-col a:hover{color:var(--text)}.site-foot-col b{color:var(--text-2);font-weight:510}
.copy-text{align-self:flex-start;display:inline-flex;align-items:center;gap:10px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--text);font:500 13px ui-monospace,"Cascadia Mono",Consolas,monospace;cursor:pointer}
.copy-text small{font:400 11.5px var(--font-body);color:var(--text-3)}.copy-text.copied small{color:var(--good)}
@media (max-width:1000px){.site-foot-inner{grid-template-columns:1fr 1fr}}
.empty{padding:80px 0}.empty p{color:var(--text-2);max-width:640px}

@media (prefers-reduced-motion:no-preference){
  .reveal{animation:rise .6s cubic-bezier(.22,1,.36,1) both}
  .phases .reveal:nth-child(2){animation-delay:.04s}.phases .reveal:nth-child(3){animation-delay:.08s}.phases .reveal:nth-child(4){animation-delay:.12s}
  .phases .reveal:nth-child(5){animation-delay:.16s}.phases .reveal:nth-child(n+6){animation-delay:.2s}
  @keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
}
@media (max-width:860px){
    .phase>summary{grid-template-columns:auto 1fr auto;grid-template-areas:"tag time ring" "facts facts facts"}
  .phase-index,.chev{display:none}.kind-tag{grid-area:tag}.phase-time{grid-area:time}.phase-facts{grid-area:facts}
  .phase>summary>.ring,.ring-spacer{grid-area:ring}
}
@media (max-width:720px){.used.off{color:var(--warn)}}
.embedded .topbar .tb-logo{display:none}

/* One player's fight: the button by the name and the dialog (client.ts openBreakdown). */
/* fight styles: the switch above the tabs, the Brawl tab, the setup of a mixed fight */
.mode-hidden,.tab[hidden]{display:none!important}
/* the style switch: at the top of the battle's header, where it changes everything below */
.mode-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.mode-label{display:inline-flex;align-items:center;font-size:13px;font-weight:500;color:var(--text-2)}
.mode-seg{display:inline-flex;flex-wrap:wrap;gap:2px;padding:3px;border:1px solid var(--line);border-radius:999px;background:var(--surface-2)}
.mode-seg .chip-btn{height:30px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--text-2);font:500 13px var(--font-body);letter-spacing:0;text-transform:none;cursor:pointer}
.mode-seg .chip-btn:hover{color:var(--text)}
.mode-seg .chip-btn[aria-pressed="true"]{background:var(--text);color:var(--bg)}
.mode-seg .chip-btn[aria-pressed="true"] .mode-detected{color:var(--bg);opacity:.6}
.mode-detected{margin-left:6px;padding:1px 6px;border-radius:999px;border:1px solid currentColor;font-size:10.5px;font-weight:500;opacity:.55}
.fm-mode{font-size:12px;color:var(--text-3);white-space:nowrap}
@media (max-width:720px){.mode-bar{width:100%}.mode-seg{width:100%}.mode-seg .chip-btn{flex:1;padding:0 8px}.fm-mode{display:none}}
.brawl-warn{margin:0 0 12px}

.lens-tag{margin-left:6px;padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:600;white-space:nowrap}
.lens-count{color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent)}
.lens-brawl{color:var(--warn);background:color-mix(in srgb,var(--warn) 14%,transparent)}
.brawl-small{margin:10px 2px 0}
/* a mixed fight: the big notice at the top, until the reader says the setup is checked */
.mixed-alert{margin:0 0 16px}
/* several sides recorded: whose reading this is, and the others' */
.sides-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 20px;margin:0 0 16px;padding:12px 16px;border-radius:14px;border:1px solid var(--line);background:var(--surface)}
.sides-bar p{margin:0;flex:1 1 380px;color:var(--text-2);font-size:13.5px;line-height:1.55}
.sides-bar p b{color:var(--text)}
.sides-pick{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12.5px}
.sides-pick .dim{margin-right:2px}
.side-pill{display:inline-flex;align-items:baseline;gap:6px;padding:5px 12px;border-radius:999px;border:1px solid var(--line);color:var(--text);font-weight:600;text-decoration:none}
.side-pill span{color:var(--text-3);font-weight:400;font-size:11.5px}
a.side-pill:hover,a.side-pill:focus-visible{border-color:var(--text-3);background:color-mix(in srgb,var(--text) 6%,transparent)}
.side-pill.current{background:var(--text);border-color:var(--text);color:var(--bg)}
.side-pill.current span{color:var(--bg);opacity:.65}
.mx-box{padding:18px 20px;border-radius:14px;border:1px solid color-mix(in srgb,var(--warn) 45%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface))}
.mx-head{display:flex;gap:14px;align-items:flex-start}
.mx-head h2{margin:0 0 6px;font-size:17px;font-weight:600;letter-spacing:-.01em;color:var(--text)}
.mx-head p{margin:0;color:var(--text-2);font-size:14px;line-height:1.55}
.mx-head p b{color:var(--text)}
.mx-icon{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:var(--warn);color:#1b1c20;font:700 16px var(--font-body)}
.mx-why{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:16px 0 0 44px;font-size:13.5px;color:var(--text-2);line-height:1.55}
.mx-why b{display:block;margin-bottom:6px;color:var(--text);font-weight:600}
.mx-why ul,.mx-why ol{margin:0;padding-left:18px}
.mx-why li{margin:0 0 5px}
.mx-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:16px 0 0 44px}
.btn-cfg{height:34px;padding:0 16px;border:0;border-radius:999px;background:var(--text);color:var(--bg);font:600 13.5px var(--font-body);cursor:pointer}
.btn-cfg:hover{opacity:.9}
.mx-slim{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--warn) 35%,transparent);background:color-mix(in srgb,var(--warn) 6%,var(--surface));font-size:13.5px;color:var(--text-2)}
.mx-slim .mx-icon{width:22px;height:22px;font-size:13px}
.mx-slim b{color:var(--text)}
@media (max-width:720px){.mx-why{grid-template-columns:1fr;margin-left:0}.mx-actions{margin-left:0}}
/* Eventos: where each fall happened, and the filters */
.front-tag{display:inline-block;margin-left:10px;padding:1px 8px;border-radius:6px;font-size:11.5px;font-weight:600;color:var(--text-2);border:1px solid var(--line);white-space:nowrap;cursor:help}
.front-filters{align-items:center}.front-label{font-size:12px;color:var(--text-3);margin-right:2px}
details.phase.front-hidden{display:none}
.setup-tag{display:inline-block;padding:1px 6px;border-radius:6px;font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--accent,var(--text-2));background:color-mix(in oklch,var(--bg-2) 60%,var(--text) 8%);cursor:help}
.setup-skill{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}.setup-effect{font-size:11.5px;font-weight:600;padding:1px 7px;border-radius:9px;color:var(--text-2);border:1px solid var(--line)}
.ev-filters{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 12px}
.ev-search{margin-left:auto;display:flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:999px;background:var(--surface);border:1px solid var(--line);min-width:220px}.ev-search:focus-within{border-color:var(--text-3)}
.ev-search svg{width:15px;height:15px;flex:none;fill:none;stroke:var(--text-3);stroke-width:2;stroke-linecap:round}
.ev-search input{all:unset;flex:1;min-width:0;font-size:13px;color:var(--text)}.ev-search input::placeholder{color:var(--text-3)}
@media (max-width:620px){.ev-search{margin-left:0;flex:1 1 100%;min-width:0}}
.ev-hidden{display:none!important}
.ev-ctx{display:inline-flex;align-items:center;height:20px;margin-left:8px;padding:0 8px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--text-3);font:500 11px var(--font-body);letter-spacing:0;text-transform:none;white-space:nowrap;cursor:help;vertical-align:1px}
button.ev-ctx{cursor:pointer;color:var(--text-2)}
button.ev-ctx:hover{color:var(--text);border-color:var(--text-3)}
.ev-ctx.ctx-defense,.ev-ctx.ctx-trade{border-color:color-mix(in srgb,#ec835a 45%,transparent)}
.ev-ctx.ctx-attack,.ev-ctx.ctx-counter{border-color:color-mix(in srgb,var(--accent) 45%,transparent)}
/* without a count our "drops" are not shown: their tag would lead nowhere */
section[data-fight-mode="brawl"] .ev-ctx.ctx-attack,section[data-fight-mode="brawl"] .ev-ctx.ctx-counter{display:none}
.control-table tr.cc-kind th{padding-left:22px;font-weight:500;color:var(--text-2)}
.brawl-group{margin:22px 0 10px;font-size:16px;font-weight:600;letter-spacing:-.01em}.brawl-group:first-child{margin-top:0}
.brawl-sub{display:flex;align-items:center;margin:18px 0 8px;font-size:13.5px;font-weight:600}
.brawl-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.brawl-kpis .kpi{border-left:1px solid var(--line);padding:12px 14px}.brawl-kpis .kpi:first-child{border-left:0}
.brawl-kpis .kpi-wide{grid-column:span 2}
.armor-bar{display:flex;height:10px;margin:8px 0 6px;border-radius:999px;overflow:hidden;background:var(--surface-2)}
.armor-bar span{width:var(--w)}
.armor-cloth{background:#e0b85a}.armor-leather{background:#4cb7a5}.armor-plate{background:#7d8aa0}.armor-other{background:var(--text-3)}
.armor-legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:var(--text-3)}
.armor-legend i{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:2px}
.armor-legend b{color:var(--text);font-weight:600}
.config-panel .panel-head{flex-wrap:wrap;gap:8px}
.cfg-actions{display:flex;flex-wrap:wrap;gap:6px}
.config-table select,.config-table input{height:28px;padding:0 8px;border-radius:7px;border:1px solid var(--line);background:var(--surface-2);color:var(--text);font:500 12.5px var(--font-body);min-width:0}
.config-table input{width:160px}
.config-table select:focus,.config-table input:focus{outline:none;border-color:var(--text-3)}
.config-table .cfg-guild th,.config-table .cfg-guild td{background:var(--surface-2);font-weight:600}
@media (max-width:720px){.brawl-kpis{grid-template-columns:1fr 1fr}.brawl-kpis .kpi-wide{grid-column:span 2}.config-table input{width:110px}}
/* hover info: a small "i" (or a dotted label) whose text shows in one floating box (client.ts) */
.tip{display:inline-grid;place-items:center;width:15px;height:15px;margin-left:6px;border-radius:50%;border:1px solid var(--line);color:var(--text-3);font:600 9.5px/1 var(--font-body);font-style:normal;letter-spacing:0;text-transform:none;vertical-align:1px;cursor:help;flex:none;transition:color .15s,border-color .15s}
.tip:hover,.tip:focus-visible{color:var(--text);border-color:var(--text-3);outline:none}
.has-tip{cursor:help;text-decoration:underline dotted color-mix(in srgb,var(--text-3) 70%,transparent);text-underline-offset:3px}
.kind-tag[data-tip]{cursor:help}
.tipbox{position:fixed;z-index:100;max-width:min(340px,calc(100vw - 16px));padding:9px 11px;border-radius:9px;background:#1b1c20;border:1px solid rgb(255 255 255 / .1);color:#e6e6e6;font:450 12.5px/1.5 var(--font-body);letter-spacing:normal;text-transform:none;white-space:pre-line;box-shadow:0 12px 32px rgb(0 0 0 / .5);pointer-events:none}
.tipbox.rich{max-width:min(400px,calc(100vw - 16px));max-height:min(520px,calc(100vh - 16px));padding:0;white-space:normal;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin;scrollbar-color:rgb(255 255 255 / .2) transparent}
.tipbox.rich .tc-head{position:sticky;top:0;z-index:1;padding-bottom:6px;background:#1b1c20}
:root[data-theme="light"] .tipbox.rich .tc-head{background:#fff}
.tc-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:11px 13px 0}
.tc-head b{font-size:13.5px;font-weight:600;color:#fff;letter-spacing:-.01em}
.tc-head span{font-size:12px;color:#a4a6ad;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.tc-vs{font-weight:600;color:#e6e6e6}.tc-vs em{font-style:normal;color:#6b6e76;margin:0 2px}.tc-vs.t-good{color:var(--good)}.tc-vs.t-warn{color:var(--warn)}
.tc-desc{margin:5px 13px 9px;font-size:12px;line-height:1.45;color:#a4a6ad}
.tc-sec{padding:9px 13px 10px;border-top:1px solid rgb(255 255 255 / .07)}
.tc-sec-head{display:flex;align-items:center;gap:7px;margin-bottom:6px;font-size:11.5px;font-weight:600;color:#c9cbd1}
.tc-total{margin-left:auto;font-weight:500;color:#8a8d95}
.tc-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex:none;background:#8a8d95}
.tc-dot.tc-ours{background:var(--series-1)}.tc-dot.tc-theirs{background:var(--series-2)}
.tc-row{display:grid;grid-template-columns:minmax(0,1fr) auto 78px;align-items:center;gap:10px;padding:3px 0}
.tc-who{display:flex;align-items:center;gap:8px;min-width:0}
.tc-who>span{min-width:0}
.tc-who b{display:block;font-size:12.5px;font-weight:500;color:#e6e6e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-who small{display:block;font-size:11px;color:#8a8d95;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-noicon{display:inline-block;flex:none;border-radius:4px;background:rgb(255 255 255 / .06)}
.tc-val{font-size:12.5px;font-weight:600;color:#fff;font-variant-numeric:tabular-nums;white-space:nowrap}
.tc-share{display:flex;align-items:center;gap:6px}
.tc-share small{min-width:28px;text-align:right;font-size:11px;color:#8a8d95;font-variant-numeric:tabular-nums}
.tc-bar{flex:1;height:4px;border-radius:2px;--c:#8a8d95;background:linear-gradient(90deg,var(--c) var(--w),rgb(255 255 255 / .08) var(--w))}
.tc-bar.tc-ours{--c:var(--series-1)}.tc-bar.tc-theirs{--c:var(--series-2)}
.tc-empty,.tc-more{margin:2px 0 0;font-size:11.5px;color:#8a8d95}
/* one scroll, the card's own: each side's head stays on top while its list goes by */
.tc-stick{position:sticky;top:0;z-index:1;margin:-9px -13px 4px;padding:9px 13px 4px;background:#1b1c20}
:root[data-theme="light"] .tc-stick{background:#fff}
:root[data-theme="light"] .tipbox.rich .tc-sec-head{color:#3d414b}
:root[data-theme="light"] .tipbox.rich .tc-row.tc-best .tc-val{color:var(--good)}:root[data-theme="light"] .tipbox.rich .tc-row.tc-low .tc-val{color:var(--warn)}
.tc-time{display:flex;align-items:center;justify-content:flex-end;gap:4px;font-size:11px;color:#8a8d95;font-variant-numeric:tabular-nums}
.tc-dead{position:relative;display:inline-flex;align-items:center;color:var(--bad)}
.tc-dead svg{width:12px;height:12px}
.tc-dead b{position:absolute;top:-8px;left:8px;min-width:15px;height:12px;padding:0 3px;border-radius:999px;background:var(--bad);color:#fff;font:700 8.5px/12px var(--font-body);text-align:center;box-shadow:0 0 0 1.5px #1b1c20}
.tc-time .tc-dead:has(b){margin-right:14px}
:root[data-theme="light"] .tc-dead b{box-shadow:0 0 0 1.5px #fff}
.tc-row.tc-cols{padding:0 0 2px;font-size:10.5px;color:#8a8d95}.tc-cols span:nth-child(2){text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px}.tc-cols span:last-child{text-align:right}
.tc-row.tc-best .tc-val{color:var(--good)}.tc-row.tc-low .tc-val{color:var(--warn)}.tc-row.tc-brief{opacity:.5}
.tc-sub{margin:6px 0 2px;font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#8a8d95}
.tc-val small{font-weight:500;color:#8a8d95;margin-left:1px}
/* the "who did it" button at the right edge of the first cell: one aligned column in every table */
.barcell.has-card{cursor:help}
.with-card{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-width:0}
.with-card>.who,.with-card>.mono{min-width:0}
.control-table th .with-card{font-weight:inherit}
.control-table tr.cc-kind th .with-card{padding-left:0}
.card-btn{display:inline-grid;place-items:center;flex:none;width:24px;height:24px;padding:0;border-radius:7px;border:1px solid var(--line);background:var(--surface-2);color:var(--text-3);cursor:pointer;transition:color .15s,border-color .15s,background .15s}
.card-btn:hover,.card-btn:focus-visible{color:var(--text);border-color:var(--text-3);background:var(--surface);outline:none}
.armor-tag{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.armor-tag i{display:inline-block;width:8px;height:8px;border-radius:2px}
.who-chips{display:flex;flex-wrap:wrap;gap:4px}
.who-chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px 0 3px;border:1px solid var(--line);border-radius:999px;font-size:12px;color:var(--text-2);white-space:nowrap}
:root[data-theme="light"] .tipbox.rich .tc-head b,:root[data-theme="light"] .tipbox.rich .tc-val,:root[data-theme="light"] .tipbox.rich .tc-who b,:root[data-theme="light"] .tipbox.rich .tc-vs{color:#1b1c20}
:root[data-theme="light"] .tc-sec{border-top-color:rgb(0 0 0 / .08)}
:root[data-theme="light"] .tc-bar{background:linear-gradient(90deg,var(--c) var(--w),rgb(0 0 0 / .08) var(--w))}
:root[data-theme="light"] .tipbox{background:#fff;color:#1b1c20;border-color:rgb(0 0 0 / .12);box-shadow:0 12px 32px rgb(0 0 0 / .15)}
/* the dialog button at the right edge of the name cell: every row's lines up */
.who-row{display:flex;align-items:center;justify-content:space-between;gap:14px}
.pb-btn{display:inline-grid;place-items:center;width:26px;height:26px;flex:none;border-radius:7px;border:1px solid var(--line);background:var(--surface-2);color:var(--text-3);cursor:pointer;transition:color .15s,border-color .15s,background .15s}
.pb-btn:hover,.pb-btn:focus-visible{color:var(--text);border-color:var(--text-3);background:var(--surface)}
.pb-btn{text-decoration:none}
/* the player's page: it takes the report's place while open */
body.pb-on main>:not(.pb-page){display:none!important}
.pb-page{display:flex;flex-direction:column;animation:pb-in .28s cubic-bezier(.22,1,.36,1)}
.pb-page[hidden]{display:none}
@keyframes pb-in{from{opacity:0;transform:translateY(8px)}}
.pb-top{position:sticky;top:var(--top-h,0px);z-index:4;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  margin:0 0 4px;padding:10px 0;background:color-mix(in oklch,var(--bg) 90%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--grid)}
.pb-back{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--text-2);font:500 13px var(--font-body);cursor:pointer;transition:color .15s,border-color .15s}
.pb-back:hover,.pb-back:focus-visible{color:var(--text);border-color:var(--text-3)}
.pb-hero{display:flex;flex-direction:column;gap:12px;padding:22px 24px;margin:16px 0 4px;border-radius:16px;background:var(--surface);border:1px solid var(--grid)}
.pb-kicker{margin:0;font:600 11px var(--font-display);letter-spacing:.12em;text-transform:uppercase;color:var(--text-3)}
.pb-hero .pb-who .who b{font-size:26px;letter-spacing:-.01em}
.pb-context{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;font-size:13.5px;color:var(--text-3)}
.pb-context b{color:var(--text-2);font-weight:600}
.pb-sep{color:var(--line)}
.pb-who{display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-width:0}
.pb-who .who b{font-size:18px}
.pb-tags{display:flex;gap:6px;flex-wrap:wrap}
.pb-head-actions{display:flex;align-items:center;gap:10px}
.pb-nav{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text-3)}
.pb-nav button,.pb-close{display:grid;place-items:center;width:32px;height:32px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text-2);font-size:18px;line-height:1;cursor:pointer;transition:color .15s,border-color .15s}
.pb-nav button:hover,.pb-close:hover{color:var(--text);border-color:var(--text-3)}
.pb-body{padding:18px 0 8px;display:flex;flex-direction:column;gap:28px}
.pb-summary{display:flex;flex-direction:column;gap:10px}
.pb-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.pb-tile{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:12px;background:var(--surface);border:1px solid var(--grid);position:relative;overflow:hidden}
.pb-tile::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--line)}
.pb-tile.t-good::before{background:var(--good)}.pb-tile.t-warn::before{background:var(--warn)}.pb-tile.t-bad::before{background:var(--bad)}
.pb-tile-label{font-size:12px;color:var(--text-3)}
.pb-tile b{font-size:26px;font-weight:600;letter-spacing:-.02em;line-height:1.15}
.pb-tile b span{font-size:15px;color:var(--text-3);font-weight:500}
.pb-tile small{font-size:12px;color:var(--text-3)}
.pb-stats{border-radius:12px;border:1px solid var(--grid);background:var(--surface);padding:12px 14px 4px}
.pb-stats-title{margin:0 0 6px;font:600 11px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-3)}
.pb-stat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));margin:0}
.pb-stat{display:flex;flex-direction:column;gap:3px;padding:8px 0 10px;border-top:1px solid var(--grid);min-width:0}
.pb-stat dt{display:flex;align-items:center;font-size:12px;color:var(--text-3);white-space:nowrap}
.pb-stat dd{margin:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}.pb-stat dd b{font-size:17px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.pb-stat.t-bad dd b{color:var(--bad)}.pb-stat.t-warn dd b{color:var(--warn)}
.pb-stat .pb-cmp{display:inline;margin:0;font-size:11.5px}
.pb-cmp{display:block;margin-top:3px;font-size:11.5px;font-weight:500;white-space:nowrap}
.pb-cmp.t-good{color:var(--good)}.pb-cmp.t-warn{color:var(--warn)}
.avg-row td{position:sticky;bottom:0;background:var(--surface-2);color:var(--text-2);font-weight:500;border-top:1px solid var(--line)}
.pb-versus{margin:2px 2px 0}.pb-versus b{color:var(--text-2);font-weight:500}
/* left: what to work on / strengths / context, as tabs; right: the numbers */
.pb-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
.pb-insights{padding:6px 16px 16px;border-radius:12px;background:var(--surface);border:1px solid var(--grid);min-width:0}
.pb-itabs{display:flex;gap:4px;border-bottom:1px solid var(--grid);margin:0 -4px 12px;overflow-x:auto;scrollbar-width:none}
.pb-itab{flex:none;display:inline-flex;align-items:center;gap:7px;padding:10px 10px 9px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:transparent;color:var(--text-3);font:500 13px var(--font-body);cursor:pointer;transition:color .15s,border-color .15s}
.pb-itab:hover{color:var(--text-2)}
.pb-itab[aria-selected="true"]{color:var(--text);border-bottom-color:var(--text-2)}
.pb-itab.t-bad[aria-selected="true"]{border-bottom-color:var(--bad)}.pb-itab.t-good[aria-selected="true"]{border-bottom-color:var(--good)}
.pb-count{display:inline-grid;place-items:center;min-width:20px;height:18px;padding:0 6px;border-radius:999px;background:var(--surface-2);font-size:11.5px;color:var(--text-2)}
.pb-itab.t-bad .pb-count{color:var(--bad)}.pb-itab.t-good .pb-count{color:var(--good)}
.pb-ipanel ul{list-style:none;margin:0;padding:0;display:grid;gap:9px}
.pb-ipanel-tip{margin:0 0 12px;font-size:12.5px;line-height:1.45}
.pb-split .pb-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
.pb-section-head h3{margin:0 0 10px;font-size:13px;font-weight:600;color:var(--text-2)}
.pb-note{display:grid;grid-template-columns:auto 1fr auto;gap:9px;align-items:start;font-size:13.5px;line-height:1.45;color:var(--text-2)}
.pb-dot{width:7px;height:7px;border-radius:50%;margin-top:6px;background:var(--text-3)}
.pb-note.t-bad .pb-dot{background:var(--bad)}.pb-note.t-warn .pb-dot{background:var(--warn)}.pb-note.t-good .pb-dot{background:var(--good)}
.pb-at{border:1px solid var(--line);background:transparent;color:var(--text-2);border-radius:999px;padding:1px 8px;font:500 11.5px var(--font-body);cursor:pointer;white-space:nowrap}
.pb-at:hover{color:var(--text);border-color:var(--text-3)}
.pb-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.pb-section-head h3{margin:0}
.pb-meta{font-size:12px;color:var(--text-3)}
.pb-swatch{display:inline-block;width:14px;height:8px;border-radius:2px}
.pb-section-head .legend .legend-pop{left:auto;right:0}
.pb-l-use{width:9px!important;height:9px!important;border-radius:50%!important;background:var(--series-1)}
.pb-l-idle{background:rgba(224,184,90,.75)}.pb-l-cc{background:rgba(168,128,230,.7)}.pb-l-dead{background:var(--bad)}
.pb-l-unseen{background:rgba(128,140,160,.3)}.pb-l-fight{background:rgba(128,140,160,.14);border:1px solid var(--grid)}
.pb-chart-box{margin:12px 0 0;padding:14px 12px 6px;border-radius:12px;background:var(--surface);border:1px solid var(--grid);transition:box-shadow .4s}
.pb-chart-box.pb-flash{animation:pb-flash 1.2s ease-out}
@keyframes pb-flash{0%{box-shadow:0 0 0 2px var(--warn)}100%{box-shadow:0 0 0 2px transparent}}
.pb-chart{width:100%}
.pb-tip{margin:6px 2px 0;font-size:12px}
/* the page scrolls past its tables: no height of their own, and the wheel goes on to the page */
.pb-page .table-scroll{max-height:none;overflow-x:auto;overflow-y:hidden;overscroll-behavior:auto}
.pb-table{margin-top:10px}
/* the skills: one line each */
.pb-table td{padding:5px 10px;vertical-align:middle;white-space:nowrap}
.pb-table th{padding:6px 10px}
.pb-skill{display:inline-flex;align-items:center;gap:8px;cursor:help}
.pb-skill .pb-key{min-width:22px;height:22px;font-size:11.5px}
.pb-skill-name{font-weight:600;color:var(--text)}
.pb-table .pb-cmp{display:inline;margin:0;font-size:11px}
/* loot: one row per body, the items it gave */
.pb-loot{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:8px}
.pb-loot-row{display:grid;grid-template-columns:auto minmax(140px,220px) 1fr;gap:12px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--grid)}
.pb-loot-from{font-size:13px;color:var(--text-2);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-loot-items,.pb-loot-tip{display:flex;flex-wrap:wrap;gap:6px}
.pb-loot-tip{margin-top:6px}
.pb-loot-item{display:inline-flex;align-items:center;gap:6px;padding:2px 8px 2px 2px;border-radius:8px;background:var(--surface-2);border:1px solid var(--grid);font-size:12.5px;color:var(--text-2);max-width:100%}
.pb-loot-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-loot-item b{font-weight:600;color:var(--text)}
.pb-loot-silver{padding:4px 10px;color:var(--warn)}
.pb-loot-badge{display:inline-grid;place-items:center;vertical-align:-2px;margin-left:4px;fill:var(--warn);cursor:help}
.pb-trash{display:inline-grid;place-items:center;flex:none;border-radius:4px;background:var(--surface);fill:var(--text-3)}
.pb-loot-badge.died{fill:var(--text-3);opacity:.55}
.pb-at-static{cursor:default;color:var(--text-3)}
@media (max-width:720px){.pb-loot-row{grid-template-columns:auto 1fr}.pb-loot-items{grid-column:1/-1}}
.pb-table .pb-sub th{padding:10px 10px 4px;font-size:11.5px;font-weight:600;color:var(--text-3);background:transparent;border-bottom:1px solid var(--grid)}
.pb-key{display:inline-grid;place-items:center;min-width:24px;height:24px;padding:0 5px;border-radius:6px;border:1px solid var(--line);font:600 12px var(--font-body);color:var(--text-2)}
.pb-tag{display:inline-block;padding:1px 8px;border-radius:999px;border:1px dashed var(--line);font-size:11.5px;color:var(--text-3);white-space:nowrap}
@media (max-width:900px){.pb-split{grid-template-columns:1fr}}
@media (max-width:720px){.pb-itab{flex:1 1 0;justify-content:center;flex-wrap:wrap;gap:4px;padding:9px 4px;font-size:12.5px;text-align:center}.pb-tiles,.pb-split .pb-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.pb-body{padding:14px 0 6px;gap:20px}.pb-hero{padding:16px}.pb-hero .pb-who .who b{font-size:21px}.pb-nav span{display:none}.pb-tile b{font-size:22px}}

/* The site's look (linear.app style): near-black, hairline borders, Inter, sentence-case labels,
   red only where it means something. Overrides the brand defaults above; the charts keep their colors. */
:root{
  --font-display:'Inter','Segoe UI',system-ui,sans-serif;
  --font-body:'Inter','Segoe UI',system-ui,sans-serif;
  --bg:#08090a;--bg-2:#0d0e10;--surface:#101113;--surface-2:#16171a;
  --line:rgb(255 255 255 / .09);--grid:rgb(255 255 255 / .06);
  --text:#f7f8f8;--text-2:#d0d6e0;--text-3:#8a8f98;
  --accent:#ff5470;
}
:root[data-theme="light"]{--font-display:'Inter','Segoe UI',system-ui,sans-serif;--font-body:'Inter','Segoe UI',system-ui,sans-serif}
body{background:var(--bg);font-feature-settings:"cv01","ss03";-webkit-font-smoothing:antialiased}
.mono{font-family:'JetBrains Mono',ui-monospace,"Cascadia Mono",Consolas,monospace}
h1{font-weight:600;letter-spacing:-.03em}
h2{font-size:15px;font-weight:600;letter-spacing:-.01em;text-transform:none}
.legend{text-transform:none;letter-spacing:normal;font-weight:500;font-size:11.5px}
.brand,.team-label,.kpi-label,.tab,th,.versus-table thead th,.grid-table th,.kind-tag,.ps-label,.label,
.panel-inset figcaption,.def-part,.phase-part,.conf,.finder-count{text-transform:none;letter-spacing:normal}
.brand{font-size:15px;font-weight:600;letter-spacing:-.01em}

.team-label,.kpi-label,.ps-label,.label,th,.versus-table thead th,.grid-table th{font-weight:500;font-size:12px;color:var(--text-3)}
.tab{font-weight:500;font-size:13.5px}
.tab[aria-selected="true"]{color:var(--text);border-bottom-color:var(--text)}
/* the tabs as a bar of buttons: easy to spot under the fight header, the open one filled */
.tabs{gap:4px;padding:5px;border:1px solid var(--line);border-radius:12px;background:var(--surface);box-shadow:0 6px 18px -12px rgb(0 0 0 / .6);scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tab{display:inline-flex;align-items:center;gap:7px;padding:9px 16px;border:0;border-radius:8px;font-weight:600;font-size:14.5px;color:var(--text-2);transition:background .15s,color .15s}
.tab:hover{background:var(--surface-2);color:var(--text)}
.tab .hico{width:16px;height:16px;opacity:.75}
.tab[aria-selected="true"]{background:var(--text);color:var(--bg);box-shadow:0 1px 0 rgb(255 255 255 / .06) inset}
.tab[aria-selected="true"] .hico{opacity:1}
:root[data-theme="light"] .tabs{box-shadow:0 4px 12px -8px rgb(0 0 0 / .18)}
.tab-count{margin:0;padding:1px 7px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font-size:12px;font-weight:600;line-height:18px}
.tab[aria-selected="true"] .tab-count{background:color-mix(in srgb,var(--bg) 14%,transparent);color:var(--bg)}
.tab:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.topbar{background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(20px);border-bottom-color:var(--grid)}
.search input{border-radius:8px;border-color:var(--grid)}
.search input:focus{border-color:rgb(255 255 255 / .25);box-shadow:none}
.toggle input:checked{background:var(--text)}
.chip-btn[aria-pressed="true"]{background:#e6e6e6;color:#08090a}.chip-btn[aria-pressed="true"] span{color:#08090a;opacity:.55}
.matchup-band{background:linear-gradient(180deg,rgb(255 255 255 / .035),rgb(255 255 255 / .01) 40%),var(--bg-2);
  box-shadow:0 0 0 1px rgb(0 0 0 / .4),0 40px 80px -30px rgb(0 0 0 / .8)}
.matchup-band::before{content:"";position:absolute;top:0;left:15%;right:15%;height:1px;background:linear-gradient(90deg,transparent,rgb(255 255 255 / .35),transparent)}
/* light: a soft shadow under the card, not the dark theme's 80px pool over the next panel */
:root[data-theme="light"] .matchup-band{background:var(--surface);box-shadow:0 0 0 1px var(--line),0 8px 24px -16px rgb(0 0 0 / .18)}
:root[data-theme="light"] .matchup-band::before{display:none}

/* --- header: where you are (logo, path, the fight, the killboard's seal), the search with its filter,
   the actions; one height, one radius, one type for every control */
.topbar{gap:16px;min-height:var(--top-h);padding:10px clamp(16px,3vw,40px)}
.tb-left{display:flex;align-items:center;gap:12px;flex:1 1 auto;min-width:0}
.tb-logo{display:inline-flex;flex:none;color:inherit;border-radius:8px}
.tb-logo:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.tb-crumbs{display:flex;align-items:center;gap:8px;min-width:0;font:500 13.5px var(--font-body);letter-spacing:0;text-transform:none;color:var(--text-3)}
.tb-crumbs a{color:var(--text-2);text-decoration:none;white-space:nowrap;border-radius:4px}
.tb-crumbs a:hover{color:var(--text)}.tb-crumbs a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tb-brand{color:var(--text-2);white-space:nowrap}
.tb-sep{color:var(--text-4,var(--text-3));opacity:.7}
.tb-title{color:var(--text);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.tb-seal{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border-radius:999px;color:var(--text-3);background:var(--surface-2);cursor:help}
.tb-seal.ok{color:var(--good);background:color-mix(in srgb,var(--good) 13%,transparent)}
.tb-seal .hico{width:14px;height:14px}
.tb-seal:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.hico{width:16px;height:16px;flex:none}
.finder{display:flex;align-items:center;gap:8px;flex:0 1 440px;min-width:240px}
.search{position:relative;flex:1 1 auto;min-width:0}
.search input{height:34px;border-radius:8px;padding:0 74px 0 34px}
.finder-count{position:absolute;right:10px;top:50%;transform:translateY(-50%);font:600 12px var(--font-body);color:var(--accent);white-space:nowrap;pointer-events:none}
.finder-count:empty{display:none}
.search .finder-count:not(:empty)~kbd{display:none}
.tb-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none}
.tb-btn,.ai-menu>summary{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--text-2);font:500 13px var(--font-body);letter-spacing:0;text-transform:none;white-space:nowrap;cursor:pointer;transition:color .15s,border-color .15s,background .15s}
.tb-btn:hover{color:var(--text);background:var(--surface-2)}
.tb-btn:focus-visible,.ai-menu>summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tb-icon{width:34px;padding:0;justify-content:center}
.lang-switch{display:inline-flex;gap:2px;height:34px;padding:3px;border:1px solid var(--line);border-radius:8px}
.lang-switch button{all:unset;padding:0 9px;border-radius:5px;font:600 12px var(--font-body);letter-spacing:.06em;color:var(--text-3);cursor:pointer;transition:color .15s,background .15s}
.lang-switch button:hover{color:var(--text)}
.lang-switch button[aria-pressed="true"]{color:var(--text);background:var(--surface-2);cursor:default}
.lang-switch button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.lang-switch[data-pending]{opacity:.6;pointer-events:none}
.tb-btn.copied{color:var(--good);border-color:color-mix(in srgb,var(--good) 45%,transparent)}
:root[data-theme="dark"] .theme-toggle .i-moon,:root[data-theme="light"] .theme-toggle .i-sun{display:none}
.ai-menu{position:relative}
.ai-menu>summary{list-style:none;color:var(--text);border-color:color-mix(in srgb,var(--accent) 50%,transparent);background:color-mix(in srgb,var(--accent) 13%,transparent)}
.ai-menu>summary::-webkit-details-marker{display:none}
.ai-menu>summary:hover,.ai-menu[open]>summary{background:color-mix(in srgb,var(--accent) 22%,transparent)}
.ai-menu>summary .hico:first-child{color:var(--accent)}
.tb-chev{width:14px;height:14px;opacity:.7;transition:transform .2s}
.ai-menu[open] .tb-chev{transform:rotate(180deg)}
@media (max-width:1180px){.tb-actions .tb-label,.tb-chev{display:none}.tb-actions .tb-btn,.ai-menu>summary{width:34px;padding:0;justify-content:center}}
@media (max-width:860px){
  .topbar{flex-wrap:wrap;row-gap:10px}
  .finder{order:3;flex:1 1 100%;min-width:0}
  .tb-left{flex:1 1 0}
}
@media (max-width:520px){.tb-crumbs>a,.tb-crumbs>.tb-sep:first-of-type,.tb-brand{display:none}}
/* --- Comps: each side, each guild (its roles, its weapons), every build seen and the gear changed */
.comps-view{display:grid;gap:28px}
.comp-filter{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.comp-filter .search{flex:1 1 220px;max-width:340px}
.comp-filter select{height:36px;max-width:100%;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2);color:var(--text);font:500 13.5px var(--font-body)}
.comp-filter-count{font-size:12.5px}
.comp-empty{margin:0;padding:12px 2px}
.comp-old{margin:0;padding:10px 12px;border-radius:10px;background:var(--surface-2);color:var(--text-2);font-size:13.5px}
.guild-card.filtering .gc-summary{display:none}
.guild-card[hidden],.comp-side[hidden]{display:none}
.comp-side{display:grid;gap:14px}
.comp-side-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 16px}
.comp-side-head h2{margin:0;font-size:18px}
.guild-card{padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--surface);display:grid;gap:12px;min-width:0}
.gc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.gc-head h3{margin:0 0 2px;font-size:16px;font-weight:600}
.gc-head .dim{font-size:12.5px}
.gc-ratio{flex:none;padding:3px 10px;border-radius:999px;background:var(--surface-2);font-size:12px;font-weight:600;color:var(--text-2)}
.gc-counts{display:flex;flex-wrap:wrap;gap:6px 14px}
.gc-count{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-2)}.gc-count b{color:var(--text)}
.gc-summary{display:flex;flex-wrap:wrap;gap:8px}
.gc-role-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:10px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);cursor:pointer;transition:border-color .15s,background .15s}
.gc-role-btn:hover{border-color:var(--text-3)}
.gc-role-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.gc-role-btn[aria-pressed="true"]{border-color:var(--text);background:var(--surface)}
.gc-icons{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px}
.gc-weapon{display:inline-flex;align-items:center;gap:2px}.gc-weapon b{font-size:12px;color:var(--text)}
.gc-clear{display:none;margin-left:2px;width:18px;height:18px;border-radius:50%;background:var(--text);color:var(--bg);font:700 13px/18px var(--font-body);text-align:center}
.gc-role-btn[aria-pressed="true"] .gc-clear{display:inline-block}
/* the four roles, one color each, everywhere in the tab */
.bd-role{display:inline-block;flex:none;width:9px;height:9px;border-radius:3px}
.bd-tank{background:#d9a441}.bd-support{background:#8f7ae6}.bd-heal{background:var(--good)}.bd-dps{background:#e0566a}.bd-unseen{background:var(--text-3)}
.build-table td{vertical-align:middle}
.build-table .bd-who{display:flex;align-items:center;gap:8px;min-width:170px}
.build-table .bd-who .sub{display:block;font-size:11.5px;color:var(--text-3);white-space:nowrap}
.bd-gear,.bd-skills{display:inline-flex;align-items:center;gap:4px}
.bd-item{display:inline-flex;border-radius:6px;background:var(--surface-2)}
.bd-item img,.bd-skill img{border-radius:6px}
.bd-item.bd-empty{width:var(--s,34px);height:var(--s,34px);border:1px dashed var(--line);background:none}
.bd-skill{position:relative;display:inline-flex}
.bd-skill kbd{position:absolute;right:-3px;bottom:-3px;padding:0 3px;border-radius:3px;background:var(--bg);font:700 9px ui-monospace,Consolas,monospace;color:var(--text-2);line-height:13px}
.bd-skill.bd-empty{width:28px;height:28px;border:1px dashed var(--line);border-radius:6px;background:var(--surface-2)}
/* every row in sight: the table scrolls sideways only (a phone), never in a box of its own */
.bd-scroll{overflow-x:auto}
.bd-swap{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--surface-2);font-size:12px;font-weight:600;white-space:nowrap;cursor:help}
.bd-swap.bd-swap-live{background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn)}
.build-table td>.sub{display:block;font-size:11.5px;color:var(--text-3);white-space:nowrap}
@media (max-width:720px){.guild-card{padding:12px}}

/* --- phones (portrait and landscape): the page never wider than the screen (a wider page made the
   browser zoom everything out), wide tables scroll in their own box, no blur behind the sticky bars
   (heavy layers a phone redraws on every turn of the screen) */
html{overflow-x:clip}
@media (max-width:1100px){
  .grp-list{overflow-x:auto;overscroll-behavior-x:contain;padding-bottom:4px}
  .grp-list>*{min-width:1006px}
}
@media (max-width:860px),(pointer:coarse){
  .topbar,.fight-mini,.tabs{backdrop-filter:none;-webkit-backdrop-filter:none}
  .topbar{background:var(--bg)}
  .fight-mini{background:var(--bg-2)}
}
@media (max-width:720px){
  /* the style picker on one line: "detected" becomes a dot after the name (its words stay in the title) */
  .mode-seg{flex-wrap:nowrap}
  .mode-seg .chip-btn{flex:1 1 auto;padding:0 6px;font-size:12.5px;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}
  .mode-detected{width:6px;height:6px;margin-left:5px;padding:0;border:0;border-radius:50%;background:currentColor;font-size:0;opacity:.7}
  .duel-unit{order:3;flex-basis:100%;margin:0}
  .duel-table .with-card{flex-wrap:wrap}
}
/* the tabs on a phone: every one in sight, its icon over a short name (the counts on the wide screen only); none
   narrower than its longest word (seven tabs in a mixed fight) */
@media (max-width:600px){
  .tabs{gap:2px;padding:4px}
  .tab{flex:1 1 0;min-width:min-content;flex-direction:column;gap:3px;padding:7px 1px;font-size:10.5px;line-height:1.15;text-align:center;white-space:normal}
  .tab-name{display:block}
  .tab-long{display:none}.tab-short{display:block}
  .tab .hico{width:18px;height:18px}
  .tab-count{display:none}
}
/* a phone on its side: little height, so only the tabs stay on top while scrolling */
@media (max-height:500px) and (orientation:landscape){
  .tour-invite{display:none}
  .fight-mini-wrap{display:none}
  .battle.compact .tabs{top:var(--top-h)}
}
/* the first-visit tour: the card in the corner, then each part lit with the rest darkened */
.tour-invite{position:fixed;right:20px;bottom:20px;z-index:95;width:min(340px,calc(100vw - 32px));padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--text);box-shadow:0 18px 48px rgb(0 0 0 / .4);
  opacity:0;transform:translateY(12px);transition:opacity .3s,transform .35s cubic-bezier(.22,1,.36,1)}
.tour-invite.in{opacity:1;transform:none}
.tour-invite>b{display:block;font:700 15px var(--font-display);padding-right:22px}
.tour-invite p{margin:6px 0 14px;font-size:13.5px;color:var(--text-2)}
.tour-x{all:unset;position:absolute;top:8px;right:10px;width:24px;height:24px;text-align:center;line-height:24px;border-radius:6px;color:var(--text-3);font-size:18px;cursor:pointer}
.tour-x:hover{color:var(--text);background:var(--surface-2)}
.tour-shade{position:fixed;inset:0;z-index:96;background:rgb(4 5 8 / .74);transition:clip-path .3s cubic-bezier(.22,1,.36,1)}
.tour-hole{position:fixed;z-index:97;pointer-events:none;border-radius:8px;box-shadow:0 0 0 2px var(--accent);
  transition:left .3s cubic-bezier(.22,1,.36,1),top .3s cubic-bezier(.22,1,.36,1),width .3s cubic-bezier(.22,1,.36,1),height .3s cubic-bezier(.22,1,.36,1)}
.tour-hole.none{box-shadow:none}
.tour-pop{position:fixed;z-index:98;width:min(400px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow-y:auto;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--text);box-shadow:0 18px 48px rgb(0 0 0 / .45)}
.tour-pop h3{margin:2px 0 8px;font:700 16px var(--font-display)}
.tour-count{font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
.tour-body{font-size:13.5px;line-height:1.55;color:var(--text-2)}
.tour-body b{color:var(--text)}
.tour-body ul{margin:8px 0;padding-left:18px}.tour-body li{margin:4px 0}
.tour-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:14px}
.tour-actions>:first-child{margin-right:auto}
.tour-skip{all:unset;cursor:pointer;font-size:12.5px;color:var(--text-3)}.tour-skip:hover{color:var(--text)}
.tour-next{all:unset;cursor:pointer;padding:7px 16px;border-radius:999px;background:var(--accent);color:#fff;font:600 13px var(--font-body)}
.tour-next:hover{filter:brightness(1.1)}
.tour-next:focus-visible,.tour-skip:focus-visible,.tour-x:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.tour-hole,.tour-shade,.tour-invite{transition:none}}
`
