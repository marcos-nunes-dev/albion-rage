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
h1,h2,.eyebrow,.kind-tag,.kind-chip,.phase-index,.phase-time,.ring,.label,.order-step,.off-count,.brand,th{font-family:var(--font-display)}
a{color:inherit}
code{font-size:13px;background:var(--surface-2);padding:1px 5px;border-radius:4px}
.ico{width:15px;height:15px;fill:currentColor;flex:none}
.dim{color:var(--text-3)}.mono{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:13px}
.t-good{color:var(--good)}.t-bad{color:var(--bad)}.t-warn{color:var(--warn)}

.topbar{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;padding:12px clamp(16px,4vw,48px);
  background:color-mix(in oklch,var(--bg) 86%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--grid)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:13px}
.brand svg{display:block}
.brand .sep{color:var(--text-3)}.brand-sub{color:var(--accent)}
.theme-toggle{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);background:transparent;border:1px solid var(--line);
  padding:6px 12px;border-radius:6px;cursor:pointer}
.theme-toggle:hover{color:var(--text);border-color:var(--text-3)}
.finder{display:flex;align-items:center;gap:16px;flex:1;justify-content:flex-end;margin-right:16px;min-width:0}
.search{position:relative;flex:0 1 300px;min-width:160px}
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
.finder-count{font:600 12px var(--font-display);letter-spacing:.06em;color:var(--accent);white-space:nowrap;min-width:56px;text-align:right}
.is-hidden{display:none!important}
.conf{display:inline-flex;align-items:center;gap:4px;margin-left:10px;padding:1px 8px;border-radius:4px;font:600 11px var(--font-display);letter-spacing:.08em;text-transform:uppercase;vertical-align:middle}
.conf .ico{width:12px;height:12px}
.conf-call{color:var(--accent);background:color-mix(in oklch,var(--accent) 16%,transparent)}
.conf-auto{color:var(--text-3);border:1px dashed var(--line)}
.phase-time .badge{margin-left:8px;vertical-align:middle}
.filter-empty{margin:0;padding:16px 10px;color:var(--text-3);font-size:14px}
.theme-toggle:focus-visible,.phase>summary:focus-visible,.rail-item:focus-visible,.sortable th:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

main{max-width:1240px;margin:0 auto;padding:clamp(20px,4vw,40px) clamp(16px,4vw,48px) 64px}
.battle+.battle{margin-top:64px}

.hero{display:grid;grid-template-columns:1fr auto;gap:32px;align-items:end;padding-bottom:28px;border-bottom:1px solid var(--grid);margin-bottom:28px}
.eyebrow{margin:0 0 6px;color:var(--accent);font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase}
h1{margin:0;font-size:clamp(28px,4.2vw,46px);line-height:1.05;font-weight:700;letter-spacing:-.01em}
h1 .dim{font-weight:500;font-size:.55em;letter-spacing:.02em;margin-left:6px}
.meta{list-style:none;display:flex;flex-wrap:wrap;gap:6px 22px;padding:0;margin:16px 0 0;color:var(--text-2);font-size:14px}
.meta b{color:var(--text);font-family:var(--font-display);font-size:16px}
.kinds{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.kind-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 10px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;
  background:var(--surface);color:var(--text-2);clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)}
.verdict{display:flex;align-items:center;gap:16px;padding:16px 22px 16px 16px;background:var(--surface);
  clip-path:polygon(0 0,calc(100% - var(--cut)) 0,100% var(--cut),100% 100%,var(--cut) 100%,0 calc(100% - var(--cut)))}
.verdict-label{margin:0;font:600 13px var(--font-display);letter-spacing:.12em;text-transform:uppercase}.verdict-sub{margin:2px 0 0;color:var(--text-3);font-size:13px}

.ring{--size:44px;--c:var(--neutral);position:relative;display:inline-grid;place-items:center;width:var(--size);height:var(--size);border-radius:50%;flex:none;
  background:conic-gradient(var(--c) calc(var(--p)*1%),var(--grid) 0)}
.ring::before{content:"";position:absolute;inset:4px;border-radius:50%;background:var(--surface)}
.ring>span{position:relative;font-weight:700;font-size:14px;color:var(--text)}.ring small{font-size:.6em;color:var(--text-3)}
.ring-lg{--size:84px}.ring-lg::before{inset:7px}.ring-lg>span{font-size:26px}
.ring.tone-good{--c:var(--good)}.ring.tone-warn{--c:var(--warn)}.ring.tone-bad{--c:var(--bad)}
.ring-spacer{width:44px}

.panel{background:var(--surface);border-radius:var(--radius);padding:20px 22px;margin-bottom:22px}
.panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;margin-bottom:12px}
h2{margin:0;font-size:15px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.hint{margin:0;color:var(--text-3);font-size:13px;font-family:var(--font-body);font-weight:400;letter-spacing:0;text-transform:none}

.offender-list{list-style:none;margin:0;padding:0 4px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:0 28px;max-height:290px;overflow-y:auto;overscroll-behavior:contain}
.off-btn{all:unset;box-sizing:border-box;width:100%;display:grid;grid-template-columns:auto auto 1fr;align-items:baseline;gap:10px;padding:9px 4px;border-bottom:1px solid var(--grid);cursor:pointer}
.off-btn:hover .off-name{color:var(--accent)}.off-btn:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.off-count{display:inline-grid;place-items:center;min-width:26px;height:22px;padding:0 6px;font-size:13px;font-weight:700;color:var(--bad);background:color-mix(in oklch,var(--bad) 16%,transparent);border-radius:4px}
.off-name{font-weight:600}.off-why{color:var(--text-3);font-size:13px;text-align:right}

.phase-rail{position:relative;height:calc(var(--rows)*30px);margin:0 18px 4px 56px;border-bottom:1px dashed var(--grid)}
.rail-item{position:absolute;left:var(--x);top:calc(var(--row)*30px);transform:translateX(-50%);display:inline-flex;align-items:center;gap:4px;padding:3px 8px;font:600 11px var(--font-display);
  text-decoration:none;color:var(--text);background:var(--surface-2);border-radius:4px;white-space:nowrap;border-bottom:2px solid var(--neutral)}
.rail-item .ico{width:12px;height:12px}
.rail-item.tone-good{border-color:var(--good)}.rail-item.tone-warn{border-color:var(--warn)}.rail-item.tone-bad{border-color:var(--bad)}
.rail-item:hover{background:var(--line)}
.chart-rhythm{height:250px}

.phases{display:flex;flex-direction:column;gap:10px;margin-bottom:28px}
.phase{background:var(--surface);border-radius:var(--radius);scroll-margin-top:80px;transition:opacity .2s}
.phase.phase-miss{opacity:.38}.phase.phase-miss:hover{opacity:.7}
.phase>summary{list-style:none;display:grid;grid-template-columns:auto auto auto 1fr auto auto auto;align-items:center;gap:14px;padding:14px 18px;cursor:pointer;border-radius:var(--radius)}
.phase>summary::-webkit-details-marker{display:none}
.phase>summary:hover{background:color-mix(in oklch,var(--surface-2) 50%,transparent)}
.phase[open]>summary{border-bottom:1px solid var(--grid);border-radius:var(--radius) var(--radius) 0 0}
.phase-index{color:var(--text-3);font-size:13px;font-weight:600}
.wave{margin-left:6px;padding:1px 7px;border-radius:999px;background:color-mix(in oklch,var(--accent) 18%,transparent);color:var(--accent);font-size:10px;letter-spacing:.08em}
.kind-tag{display:inline-flex;align-items:center;gap:7px;padding:5px 12px 5px 10px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;
  background:var(--surface-2);clip-path:polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,0 100%)}
.kind-tag.kind-attack,.kind-tag.kind-counter,.kind-chip.kind-attack,.kind-chip.kind-counter{color:var(--accent)}
.kind-tag.kind-defense,.kind-chip.kind-defense{color:#ec835a}.kind-tag.kind-trade,.kind-chip.kind-trade{color:var(--text)}
:root[data-theme="light"] .kind-tag.kind-defense,:root[data-theme="light"] .kind-chip.kind-defense{color:#b5501f}
.phase-time{font-size:15px;font-weight:600}
.phase-facts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;color:var(--text-2);font-size:14px;min-width:0}
.dot-sep{width:3px;height:3px;border-radius:50%;background:var(--text-3)}
.phase-problems{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}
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

.order-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:16px;color:var(--text-2);font-size:14px}
.label{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--text-3);margin-right:4px}
.order-step{font-size:13px;font-weight:600;color:var(--text);padding:2px 10px;background:var(--surface-2);border-radius:4px}
.order-arrow{color:var(--text-3)}

.viz{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;margin-bottom:4px}
.panel-inset{margin:0 0 14px;background:var(--bg-2);border-radius:8px;padding:12px 12px 4px}
.panel-inset figcaption{font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);display:flex;gap:10px;flex-wrap:wrap;align-items:baseline}
.chart-timeline,.chart-defense{height:calc(var(--lanes)*24px + 74px);min-height:128px}
.chart-scroll{max-height:560px;overflow-y:auto;overscroll-behavior:contain}
.chart-radar{aspect-ratio:1;max-height:300px;width:100%;margin:0 auto}
.chart-empty{color:var(--text-3);font-size:14px;padding:40px 0;text-align:center;margin:0}

.table-scroll{overflow:auto;max-height:480px;overscroll-behavior:contain}.table-scroll.tall{max-height:640px}
.grid-table thead th{position:sticky;top:0;z-index:1;background:var(--surface)}
.panel-inset .grid-table thead th{background:var(--bg-2)}
.grid-table{width:100%;border-collapse:collapse;font-size:14px}
.grid-table th{text-align:left;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--text-3);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.grid-table td{padding:9px 10px;border-bottom:1px solid var(--grid);vertical-align:top}
.grid-table tbody tr:hover td{background:color-mix(in oklch,var(--surface-2) 60%,transparent)}
.grid-table .num{text-align:right;white-space:nowrap}
.sortable th{cursor:pointer;user-select:none}.sortable th:hover{color:var(--text)}
.sortable th[data-dir]{color:var(--accent)}.sortable th[data-dir="desc"]::after{content:" ▾"}.sortable th[data-dir="asc"]::after{content:" ▴"}
.sub{color:var(--text-3);font-size:12px;margin-top:2px}.sub-inline{color:var(--text-3);font-size:12px}
.swatch{display:inline-block;width:9px;height:9px;margin-right:8px;background:var(--c);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.barcell{position:relative;min-width:88px}
.players td:first-child{min-width:170px;white-space:nowrap}.players td:nth-child(2){white-space:nowrap}.players td:first-child .sub{max-width:200px;overflow:hidden;text-overflow:ellipsis}
.bar{position:absolute;left:10px;right:10px;bottom:5px;height:3px;border-radius:2px;background:var(--grid)}
.bar::after{content:"";position:absolute;inset:0 auto 0 0;width:var(--w);border-radius:2px;background:var(--bar)}
.b-dealt{--bar:var(--series-1)}.b-heal{--bar:var(--good)}.b-taken{--bar:var(--series-2)}
.bar-val{position:relative}
.grid-table.compact td{padding:6px 10px}
.grid-table.sequence td{padding:2px 8px;font-size:13px;white-space:nowrap}.grid-table.sequence th{padding-top:4px;padding-bottom:4px}
.survival{margin-top:18px}
.enemy-attack{margin-top:6px}
.enemy-attack>summary{cursor:pointer;list-style:none;font:600 12px var(--font-display);letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);padding:10px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:baseline}
.enemy-attack>summary::-webkit-details-marker{display:none}
.enemy-attack>summary::before{content:'▸';color:var(--text-3);transition:transform .12s}
.enemy-attack[open]>summary::before{transform:rotate(90deg)}
.enemy-attack-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:14px}
@media (max-width:860px){.enemy-attack-grid{grid-template-columns:minmax(0,1fr)}}
.chart-enemy-map{aspect-ratio:1;max-height:520px;width:100%;margin:0 auto;cursor:grab}
.panel-inset:fullscreen{display:flex;flex-direction:column;align-items:center;justify-content:center;margin:0;border-radius:0;padding:16px}
.panel-inset:fullscreen .chart-enemy-map{width:min(88vh,96vw);max-height:none}
.game-icon{flex:none;border-radius:4px;background:var(--surface)}
.who,.skill{display:inline-flex;align-items:center;gap:6px;vertical-align:middle}
.who .sub{display:block;white-space:nowrap}.who b{white-space:nowrap}
.skill kbd{font:700 11px ui-monospace,Consolas,monospace;border:1px solid var(--line);border-radius:4px;padding:0 4px;color:var(--text-2)}
.skill-line{margin:2px 0}
.skills-inline{display:inline-flex;align-items:center;gap:6px 14px;flex-wrap:wrap}
.deaths{list-style:none;margin:0;padding:0 0 8px;display:grid;gap:10px}
.death-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.death-sources{margin:4px 0 0 32px}
.used{color:var(--good);font-weight:600}

.callout{border-radius:8px;padding:12px 16px;margin:0 0 22px;font-size:14px;background:color-mix(in oklch,var(--tone) 12%,var(--surface));color:var(--text)}
.callout p{margin:4px 0}.callout.good{--tone:var(--good)}.callout.warn{--tone:var(--warn)}
.quiet{color:var(--text-3);font-size:13px}
.foot{margin-top:40px;color:var(--text-3);font-size:12px;border-top:1px solid var(--grid);padding-top:14px}
.empty{padding:80px 0}.empty p{color:var(--text-2);max-width:640px}

@media (prefers-reduced-motion:no-preference){
  .reveal{animation:rise .6s cubic-bezier(.22,1,.36,1) both}
  .phases .reveal:nth-child(2){animation-delay:.04s}.phases .reveal:nth-child(3){animation-delay:.08s}.phases .reveal:nth-child(4){animation-delay:.12s}
  .phases .reveal:nth-child(5){animation-delay:.16s}.phases .reveal:nth-child(n+6){animation-delay:.2s}
  @keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
}
@media (max-width:860px){
  .hero{grid-template-columns:1fr}.viz{grid-template-columns:1fr}
  .phase>summary{grid-template-columns:auto 1fr auto;grid-template-areas:"tag time ring" "facts facts facts" "problems problems problems"}
  .phase-index,.chev{display:none}.kind-tag{grid-area:tag}.phase-time{grid-area:time}.phase-facts{grid-area:facts}.phase-problems{grid-area:problems;justify-content:flex-start}
  .phase>summary>.ring,.ring-spacer{grid-area:ring}
  .phase-rail{margin-left:8px}.off-why{text-align:left}
  .topbar{flex-wrap:wrap;row-gap:10px}.finder{order:3;flex-basis:100%;margin:0;justify-content:flex-start;flex-wrap:wrap}.search{flex:1 1 220px}
}
.summary-strip{display:grid;grid-template-columns:minmax(200px,auto) 1fr;gap:10px 28px;align-items:center;border-radius:var(--radius);padding:16px 22px;margin:0 0 18px;background:linear-gradient(90deg,color-mix(in oklch,var(--tone,var(--accent)) 16%,var(--surface)),var(--surface) 60%);border:1px solid color-mix(in oklch,var(--tone,var(--accent)) 35%,transparent)}
.summary-strip.tone-good{--tone:var(--good)}.summary-strip.tone-warn{--tone:var(--warn)}.summary-strip.tone-bad{--tone:var(--bad)}.summary-strip.tone-neutral{--tone:var(--neutral)}
.summary-verdict{display:flex;flex-direction:column;gap:2px}.summary-verdict b{font:800 22px/1.15 var(--font-display);color:var(--tone)}
.summary-facts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;color:var(--text-2);font-size:14px}.summary-facts b{color:var(--text)}
.lessons ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:7px}.lessons li{font-size:14.5px}.lessons li::marker{color:var(--accent)}
@media (max-width:720px){.summary-strip{grid-template-columns:1fr}}
.used.off{color:var(--warn)}
.phase-problems .badge+.badge{margin-left:6px}
.embedded .topbar .brand{display:none}
`
