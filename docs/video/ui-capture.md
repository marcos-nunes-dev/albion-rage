# UI capture: Albion Rage report + site (for the promo film)

Captured 2026-12-02 with Playwright (npm `playwright` 1.65.2, devDependency of `video/`, run with `channel: "chrome"` = installed Chrome), viewport 1920×1080, deviceScaleFactor 2. PNGs are at 2x: divide pixel sizes by 2 to get CSS px. All measurements below are CSS px (1x) from `getComputedStyle` / `getBoundingClientRect`.

Source of the report: `pnpm ang demo --out <scratch>` (synthetic battle: SLICED 16 vs RIVAIS 18, invented players Geleira, Rotten, Danado…, enemies Inimigo01…18; Widemoor Shore, 26/11/2026 20:00:17–20:02:10, 1m53s), Portuguese, dark theme (default), served from a local http.server. Sticky topbar/tabs were set to `position:relative` during element crops so they do not overlap the cards; mouse parked at (0,0) so no tooltip shows. Game item/skill icons come from render.albiononline.com (game art, not the brand).

## Page-level tokens of the report as rendered today

**Conflict with the brief:** `packages/report/src/styles.ts` `:root` declares Saira/Figtree and bg `#0e1015`, but a later override wins: the report renders today in **Inter (400–700) + JetBrains Mono 500/700** (Google Fonts link `family=Inter:wght@400..700&family=JetBrains+Mono:wght@500;700`), Linear-like near-black palette. Use the computed values below for UI rebuilds; the brand tokens (#f5003d etc.) stay for the film's own chrome.

| token | computed |
|---|---|
| `--bg` | `#08090a` |
| `--bg-2` | `#0d0e10` |
| `--surface` | `#101113` |
| `--surface-2` | `#16171a` |
| `--line` | `rgb(255 255 255 / .09)` |
| `--grid` | `rgb(255 255 255 / .06)` |
| `--text` | `#f7f8f8` |
| `--text-2` | `#d0d6e0` |
| `--text-3` | `#8a8f98` |
| `--accent` | `#ff5470` |
| `--good` | `#2ee6d6` |
| `--bad` | `#ff5a3c` |
| `--warn` | `#f6c46a` |
| `--font-body` | `'Inter','Segoe UI',system-ui,sans-serif` |
| `--font-display` | `'Inter','Segoe UI',system-ui,sans-serif` |
| `--top-h` | `57px` |
| `--radius` | `12px` |
| `--series-1 (ours / Dano causado)` | `#3ea6ff` |
| `--series-2 (theirs / Dano recebido)` | `#ff7a45` |
| `--neutral` | `#7d818b` |
| `--cut` | `10px` |
| body | bg `#08090a`, Inter 15px, color `#f7f8f8` |
| main column | x 220, width 1480 (content cards are 1384 wide at 1920 viewport) |
| topbar | height 57, bg `#08090a` @0.82 + `backdrop-filter: blur(20px)`, bottom border 1px `rgba(255,255,255,.06)`; left: logo + "Albion Rage / Kite SLICED"; right: search "Buscar jogador" with `/` kbd, theme button |
| tabs | 13.5px w500, padding 11px 16px, height 40; active color `#f7f8f8` + 2px bottom border `#f7f8f8`; inactive `#8a8f98`; counts in `.tab-count` (dim) ; tab bar bottom border `--line` |
| tabs (count mode) | "Visão geral", "Drops e defesas 6", "Jogadores 34", "Comps", "Eventos 3" — brawl mode: "Visão geral", "Brawl", "Defesas 2", "Jogadores 34", "Comps", "Eventos 3" |
| status colors | good `#2ee6d6`, warn `#f6c46a`, bad `#ff5a3c`, accent `#ff5470` (kind tag "Ataque", "Confirmado" badge, attack counts) |

## `report-header-kpis.png`

Report header (Visão geral, mode "Com contagem", the detected default): place + date line, "Estilo da luta" segmented control, sides SLICED / RIVAIS with player counts, score 2×0 with the verdict pill "vencemos a troca", and the KPI strip (Skills de drop usadas ring 100%, Fases 6 with colored kinds, Cobertura 100%). The demo battle is 2×0 (2 kills, 0 deaths), not a 22×13 kind of score: that is what the demo renders.

- PNG 2768×560 (CSS 1384×280)
- container: 1384×279, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `div.matchup-band` | 0,0 1384×279 | #0d0e10 | 1px #ffffff @0.09 | 16px | 20px 32px 0px | Widemoor Shore 26/11/2026 · 20:00:17–20: |
| `span.tip` | 933,33 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `div.mode-seg` | 960,21 391×38 | #16171a | 1px #ffffff @0.09 | 999px | 3px | Com contagem detectado Sem contagem Mist |
| `button.chip-btn` | 964,25 195×30 | #f7f8f8 |  | 999px | 0px 14px | Com contagem detectado |
| `span.mode-detected` | 1081,33 65×17 |  | 1px #08090a | 999px | 1px 6px | detectado |
| `i.side-dot` | 33,83 7×7 | #3ea6ff |  | 50% |  |  |
| `span` | 616,133 152×25 |  | 1px #2ee6d6 @0.35 | 999px | 2px 10px | vencemos a trocai |
| `span.tip` | 735,136 22×15 |  | 1px #2ee6d6 @0.35 | 999px | 2px 10px | i |
| `i.side-dot` | 1344,83 7×7 | #ff7a45 |  | 50% |  |  |
| `div.kpis` | 1,180 1382×98 |  | 1px #ffffff @0.09 / 0px #f7f8f8 |  |  | Skills de drop usadasi 100% 70 usaram 1  |
| `div.kpi` | 462,181 461×97 |  | 0px #f7f8f8 / 1px #ffffff @0.09 |  | 14px 32px 16px | Fasesi 6 3 ataques 1 contra-drop 1 troca |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 9.5px/9.5px w600 #8a8f98 | 6 | i |
| Inter 12.5px/18.75px w400 #8a8f98 tabular-nums | 4 | 70 usaram · 1 aliado fora da comp (não contados) · 1 troca · 2 gravadores: Caller, Socador |
| Inter 12px/normal w500 #8a8f98 | 3 | Skills de drop usadas · Fases · Cobertura |
| Inter 13px/19.5px w500 #d0d6e0 tabular-nums | 2 | Widemoor Shore · Estilo da luta |
| Inter 13px/normal w500 #d0d6e0 | 2 | Sem contagem · Misto |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 2 | Nós · 16 jogadores · Eles · 18 jogadores |
| Inter 36px/39.6px w600 #f7f8f8 ls -1.08px | 2 | SLICED · RIVAIS |
| Inter 48px/48px w600 #f7f8f8 ls -1.92px tabular-nums | 2 | 2 · 0 |
| Inter 22px/25.3px w600 #f7f8f8 ls -0.44px | 2 | 6 · 100% |
| Inter 12.5px/18.75px w400 #ff5470 tabular-nums | 2 | 3 ataques · 1 contra-drop |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 1 | 26/11/2026 · 20:00:17–20:02:10 · 1m53s |
| Inter 13px/normal w500 #08090a | 1 | Com contagem |
| Inter 10.5px/normal w500 #08090a | 1 | detectado |
| Inter 29.76px/29.76px w400 #8a8f98 ls -1.92px tabular-nums | 1 | × |

- visible strings (innerText, in order):

```
Widemoor Shore
26/11/2026 · 20:00:17–20:02:10 · 1m53s
Estilo da luta
i
Com contagem detectado
Sem contagem
Misto
Nós · 16 jogadores
i
SLICED
2×0
vencemos a trocai
Eles · 18 jogadores
i
RIVAIS
Skills de drop usadasi
100%
70 usaram
1 aliado fora da comp (não contados)
Fasesi
6
3 ataques
1 contra-drop
1 troca
1 defesa
Coberturai
100%
2 gravadores: Caller, Socador
```

## `report-header-brawl.png`

Same header after clicking "Sem contagem" (brawl mode): the KPI strip becomes "Dano × cura deles" (value "—", "318k de dano · 0 de cura deles"), "Engages deles 2", "Cobertura 100%".

- PNG 2768×560 (CSS 1384×280)
- container: 1384×279, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `div.matchup-band` | 0,0 1384×279 | #0d0e10 | 1px #ffffff @0.09 | 16px | 20px 32px 0px | Widemoor Shore 26/11/2026 · 20:00:17–20: |
| `span.tip` | 933,33 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `div.mode-seg` | 960,21 391×38 | #16171a | 1px #ffffff @0.09 | 999px | 3px | Com contagem detectado Sem contagem Mist |
| `span.mode-detected` | 1081,33 65×17 |  | 1px #8a8f98 | 999px | 1px 6px | detectado |
| `button.chip-btn` | 1161,25 121×30 | #f7f8f8 |  | 999px | 0px 14px | Sem contagem |
| `i.side-dot` | 33,83 7×7 | #3ea6ff |  | 50% |  |  |
| `span` | 616,133 152×25 |  | 1px #2ee6d6 @0.35 | 999px | 2px 10px | vencemos a trocai |
| `span.tip` | 735,136 22×15 |  | 1px #2ee6d6 @0.35 | 999px | 2px 10px | i |
| `i.side-dot` | 1344,83 7×7 | #ff7a45 |  | 50% |  |  |
| `div.kpis` | 1,180 1382×98 |  | 1px #ffffff @0.09 / 0px #f7f8f8 |  |  | Dano × cura delesi — 318k de dano · 0 de |
| `div.kpi` | 462,181 461×97 |  | 0px #f7f8f8 / 1px #ffffff @0.09 |  | 14px 32px 16px | Engages delesi 2 na aba Defesas |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 9.5px/9.5px w600 #8a8f98 | 6 | i |
| Inter 12px/normal w500 #8a8f98 | 3 | Dano × cura deles · Engages deles · Cobertura |
| Inter 22px/25.3px w600 #f7f8f8 ls -0.44px | 3 | — · 2 · 100% |
| Inter 12.5px/18.75px w400 #8a8f98 tabular-nums | 3 | 318k de dano · 0 de cura deles · na aba Defesas · 2 gravadores: Caller, Socador |
| Inter 13px/19.5px w500 #d0d6e0 tabular-nums | 2 | Widemoor Shore · Estilo da luta |
| Inter 13px/normal w500 #d0d6e0 | 2 | Com contagem · Misto |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 2 | Nós · 16 jogadores · Eles · 18 jogadores |
| Inter 36px/39.6px w600 #f7f8f8 ls -1.08px | 2 | SLICED · RIVAIS |
| Inter 48px/48px w600 #f7f8f8 ls -1.92px tabular-nums | 2 | 2 · 0 |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 1 | 26/11/2026 · 20:00:17–20:02:10 · 1m53s |
| Inter 10.5px/normal w500 #8a8f98 | 1 | detectado |
| Inter 13px/normal w500 #08090a | 1 | Sem contagem |
| Inter 29.76px/29.76px w400 #8a8f98 ls -1.92px tabular-nums | 1 | × |
| Inter 12px/18px w500 #2ee6d6 tabular-nums | 1 | vencemos a troca |

- visible strings (innerText, in order):

```
Widemoor Shore
26/11/2026 · 20:00:17–20:02:10 · 1m53s
Estilo da luta
i
Com contagem detectado
Sem contagem
Misto
Nós · 16 jogadores
i
SLICED
2×0
vencemos a trocai
Eles · 18 jogadores
i
RIVAIS
Dano × cura delesi
—
318k de dano · 0 de cura deles
Engages delesi
2
na aba Defesas
Coberturai
100%
2 gravadores: Caller, Socador
```

## `ritmo-da-luta.png`

"Ritmo da luta" panel (count mode): event lanes Ataques / Defesas / Abates / Mortes above a diverging bar chart (Dano causado up in blue #3ea6ff, Dano recebido down in orange #ff7a45) per ~5 s bucket, phase windows shaded, x axis 0:00–1:40, range slider at the bottom, "Legenda" chip top right.

- PNG 2768×1070 (CSS 1384×535)
- container: 1384×535, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 121,24 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `span.legend` | 1280,21 82×18 | #16171a |  | 999px | 2px 9px 2px 7px | Legenda |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 11px/16.5px w400 #f7f8f8 tabular-nums (svg #8a8f98) | 12 | 20k · 0 · 40k · 60k · 80k · 0:00 |
| Inter 11px/16.5px w400 #f7f8f8 tabular-nums (svg #d0d6e0) | 6 | Ataques · Defesas · Abates · Mortes · Dano causado · Dano recebido |
| Inter 10px/15px w600 #f7f8f8 tabular-nums (svg #d0d6e0) | 2 | +1 |
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Ritmo da luta |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| Inter 11.5px/normal w500 #d0d6e0 | 1 | Legenda |

- visible strings (innerText, in order):

```
Ritmo da lutai
Legenda
Ataques
Defesas
Abates
Mortes
20k
0
20k
40k
60k
80k
0:00
0:20
0:40
1:00
1:20
1:40
Dano causado
Dano recebido
+1
+1
```

## `nos-x-eles.png`

"Nós × Eles" panel (first panel of Visão geral): 12 rows, label left, our value (blue, ▲ when we won the row), split bar (blue ours / orange theirs), their value (orange).

- PNG 2768×1070 (CSS 1384×535)
- container: 1384×534, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 103,24 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `th` | 22,55 295×35 |  | 0px #8a8f98 / 1px #ffffff @0.09 |  | 7px 10px |  |
| `th.num` | 317,55 147×35 |  | 0px #d0d6e0 / 1px #ffffff @0.09 |  | 7px 10px | Nós |
| `th` | 22,89 295×36 |  | 0px #d0d6e0 / 1px #ffffff @0.06 |  | 7px 10px | Abates |
| `td.num.v-ours` | 317,89 147×36 |  | 0px #3ea6ff / 1px #ffffff @0.06 |  | 7px 10px | 2 |
| `td.vs-bar` | 464,90 750×25 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 7px 10px |  |
| `span.vb.vb-ours` | 474,97 725×10 | #3ea6ff |  | 3px |  |  |
| `td.num.v-theirs` | 1215,89 147×36 |  | 0px #ff7a45 / 1px #ffffff @0.06 |  | 7px 10px | 0 |
| `span.vb.vb-theirs` | 1124,132 81×10 | #ff7a45 |  | 3px |  |  |
| `span.vb.vb-zero` | 474,168 730×10 | #ffffff @0.06 |  | 3px |  |  |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 14px/normal w500 #d0d6e0 | 12 | Abates · Dano causado · Cura · Overheal · CC aplicado · Poções |
| Inter 16px/normal w600 #ff7a45 | 12 | 0 · 40k · 0 s · 18 |
| Inter 16px/normal w600 #3ea6ff | 8 | 0 · 1 · 2 · 12 |
| Inter 18px/normal w800 #3ea6ff | 4 | 2 · 318k · 122 s |
| Inter 16px/normal w600 #d0d6e0 | 2 | Nós · Eles |
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Nós × Eles |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 1 | em destaque o lado que levou a melhor em cada linha · visto pelos gravadores |

- visible strings (innerText, in order):

```
Nós × Elesi
em destaque o lado que levou a melhor em cada linha · visto pelos gravadores
	Nós		Eles
Abates	2	
0
Dano causado	318k	
40k
Cura	0	
0
Overheal	0	
0
CC aplicado	122 s	
0 s
Poções	2	
0
Purges	0	
0
Cleanses	0	
0
Tanque / engage	1	
0
Suporte	2	
0
Cura	1	
0
Dano	12	
18
```

## `drops-list.png`

Drops e defesas tab, all phase cards collapsed: filter chips (Todas 9, Nossos drops 5, Defesas 2, Com mortes nossas 0) and the 6 phase rows (index, kind tag, time, "Confirmado" badge, summary).

- PNG 2768×862 (CSS 1384×431)
- container: 1384×430, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `button.chip-btn` | 0,0 77×32 | #e6e6e6 |  | 999px | 6px 12px | Todas 9 |
| `button.chip-btn` | 85,0 125×32 | #101113 |  | 999px | 6px 12px | Nossos drops 5 |
| `span.tip` | 492,0 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `details.phase.kind-attack.reveal` | 0,44 1384×56 | #101113 |  | 12px |  | 01 Ataque 20:00:36Confirmado acertamos 1 |
| `span.kind-tag.kind-attack` | 49,58 86×28 | #16171a |  |  | 5px 12px 5px 10px | Ataque |
| `span.conf.conf-call` | 225,64 79×16 | oklch(0.686067 0.206081 14.9972 / 0.16) |  | 4px | 1px 8px | Confirmado |
| `span.chev` | 1351,65 13×13 |  | 0px #f7f8f8 / 2px #8a8f98 |  |  |  |
| `div.ps.ps-wide` | 18,118 378×92 | oklch(0.163513 0.00450505 none / 0.7) |  | 12px | 10px 14px |  |
| `span.order-step` | 32,147 74×24 | #16171a |  | 4px | 2px 10px |  |
| `div.ps` | 406,118 184×92 | oklch(0.163513 0.00450505 none / 0.7) |  | 12px | 10px 14px |  |
| `figure.panel-inset` | 18,226 1032×499 | #0d0e10 |  | 8px | 12px 12px 4px |  |
| `select.lane-filter` | 144,238 151×25 | #16171a | 1px #ffffff @0.09 | 6px | 3px 8px |  |
| `span.legend` | 305,239 82×18 | #16171a |  | 999px | 2px 9px 2px 7px |  |
| `th.num` | 30,781 71×27 | #0d0e10 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 4px 10px |  |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 13px/19.5px w400 #f7f8f8 tabular-nums | 399 | Lâminas Debilitantes · 3 · 3.355 · 0.2 m · Cataclismo · 6 |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 196 | 5 · 2 · 0 · 1 · Pierce · 3 |
| Inter 14px/21px w400 #8a8f98 tabular-nums | 141 | Demon · — · Estopar o engage |
| Inter 13px/19.5px w700 #f7f8f8 tabular-nums | 109 | Rotten · Danado · Talhador · Arpoador · Reinolino · Golemzin |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 102 | # · Momento · Jogador · Skill · Função · Inimigos |
| JetBrains Mono 13px/19.5px w400 #f7f8f8 tabular-nums | 90 | 0ms · +98ms · +196ms · +302ms · +405ms · +653ms |
| ui-monospace 11px/normal w700 #d0d6e0 | 85 | E |
| Inter 14px/21px w700 #f7f8f8 tabular-nums | 39 | 2 de 2 · Justiceiro · Golemzin · Cravadinho · Reinolino · Danado |
| Inter 12px/normal w500 #8a8f98 | 38 | Funções, na ordem em que caíram · Inimigos atingidos · Dano · Setup · Em 5 s · Defesas inimigas |
| Inter 9.5px/9.5px w600 #8a8f98 | 37 | i |
| Inter 12px/18px w600 #2ee6d6 tabular-nums | 34 | No tempo · Sobreviveu · Estopou |
| Inter 12px/normal w600 #d0d6e0 | 32 | O drop, skill a skill · Miras e inimigos · Ordem em que as skills caíram · Quem não dropou · O engage, aliado a aliado · Sobrevivência no engage |
| Inter 13px/19.5px w600 #8a8f98 tabular-nums | 31 | 01 · 1 · 2 · 3 · 4 · 5 |
| Inter 14px/21px w400 #f7f8f8 tabular-nums | 27 | 2.485 · 1.342 · 1.279 · 1.149 · 820 · 729 |

- visible strings (innerText, in order):

```
Todas 9
Nossos drops 5
Defesas 2
Com mortes nossas 0
i
01
Ataque
20:00:36Confirmado
acertamos 18
1 abate
02
Ataque
20:01:11
acertamos 18
03
Defesa
20:01:28
5 inimigos acertaram 14 aliados
04
Contra-drop
20:01:31Confirmado
acertamos 18
05
Ataque
20:01:46Confirmado
acertamos 18
1 abate
06
Troca
20:01:58Confirmado
acertamos 18
5 inimigos acertaram 13 aliados
```

## `drop-phase-01.png`

Phase card 01 (Ataque 20:00:36) opened: fact tiles (Funções na ordem, Inimigos atingidos 18, Dano 65.061, Setup, Em 5 s, Defesas inimigas), "O drop, skill a skill" chart, "Miras e inimigos" aim map, and the "Ordem em que as skills caíram" table. NOTE: one skill icon (SHAPESHIFT, Golemzin row 6) is a 404 on the game CDN and showed as a broken-image glyph; it was hidden (visibility:hidden) before capture, so that slot is empty.

- PNG 2768×2364 (CSS 1384×1182)
- container: 1384×1181, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `summary` | 0,0 1384×57 |  | 0px #f7f8f8 / 1px #ffffff @0.06 | 12px 12px 0px 0px | 14px 18px | 01 Ataque 20:00:36Confirmado acertamos 1 |
| `span.kind-tag.kind-attack` | 49,14 86×28 | #16171a |  |  | 5px 12px 5px 10px | Ataque |
| `span.conf.conf-call` | 225,21 79×16 | oklch(0.686067 0.206081 14.9972 / 0.16) |  | 4px | 1px 8px | Confirmado |
| `span.chev` | 1351,22 13×13 |  | 0px #f7f8f8 / 2px #8a8f98 |  |  |  |
| `div.ps.ps-wide` | 18,75 378×92 | oklch(0.163513 0.00450505 none / 0.7) |  | 12px | 10px 14px | Funções, na ordem em que caírami 1Pierce |
| `span.tip` | 235,85 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `span.order-step` | 32,104 74×24 | #16171a |  | 4px | 2px 10px | 1Pierce |
| `div.ps` | 406,75 184×92 | oklch(0.163513 0.00450505 none / 0.7) |  | 12px | 10px 14px | Inimigos atingidosi 18 |
| `figure.panel-inset` | 18,183 1032×499 | #0d0e10 |  | 8px | 12px 12px 4px | O drop, skill a skill Todos os jogadores |
| `select.lane-filter` | 144,195 151×25 | #16171a | 1px #ffffff @0.09 | 6px | 3px 8px | Todos os jogadores Archeiro Arpoador Cra |
| `span.legend` | 305,197 82×18 | #16171a |  | 999px | 2px 9px 2px 7px | Legenda |
| `th.num` | 30,738 71×27 | #0d0e10 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 4px 10px | # |
| `th` | 253,738 194×27 | #0d0e10 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 4px 10px | Jogador |
| `td.num.dim` | 30,765 71×25 |  | 0px #8a8f98 / 1px #ffffff @0.06 |  | 2px 8px | 1 |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 13px/19.5px w400 #f7f8f8 tabular-nums | 59 | Lâminas Debilitantes · 3 · 3.355 · 0.2 m · Cataclismo · 6 |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 31 | 1 · Pierce · 2 · 3 · 4 · 5 |
| Inter 12px/normal w400 #f7f8f8 (svg #d0d6e0) | 16 | Inimigos · Rotten · Danado · Talhador · Arpoador · Reinolino |
| JetBrains Mono 13px/19.5px w400 #f7f8f8 tabular-nums | 15 | 0ms · +98ms · +196ms · +302ms · +405ms · +653ms |
| Inter 13px/19.5px w700 #f7f8f8 tabular-nums | 15 | Rotten · Danado · Talhador · Arpoador · Reinolino · Golemzin |
| Inter 10px/15px w700 #f7f8f8 tabular-nums (svg #d0d6e0) | 14 | 1 · 2 · 3 · 4 · 5 · 6 |
| Inter 9px/13.5px w700 #f7f8f8 tabular-nums (svg #101014) | 14 | 1 · 2 · 3 · 4 · 5 · 6 |
| ui-monospace 11px/normal w700 #d0d6e0 | 14 | E |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 8 | # · Momento · Jogador · Skill · Função · Inimigos |
| Inter 13px/19.5px w600 #8a8f98 tabular-nums | 6 | 01 · 1 · 2 · 3 · 4 · 5 |
| Inter 12px/normal w500 #8a8f98 | 6 | Funções, na ordem em que caíram · Inimigos atingidos · Dano · Setup · Em 5 s · Defesas inimigas |
| Inter 9.5px/9.5px w600 #8a8f98 | 6 | i |
| Inter 13px/19.5px w600 #f7f8f8 tabular-nums | 5 | Pierce · Clap (Golem/HoJ) · Spiked · Glaive · Perma |
| Inter 11px/16.5px w400 #f7f8f8 tabular-nums (svg #8a8f98) | 5 | -1.0s · 0.0s · 1.0s · 2.0s · 3.0s |

- visible strings (innerText, in order):

```
01
Ataque
20:00:36Confirmado
acertamos 18
1 abate
Funções, na ordem em que caírami
1Pierce
2Clap (Golem/HoJ)
3Spiked
4Glaive
5Perma
Inimigos atingidosi
18
Danoi
65.061
80% das miras em 1.4 m
Setupi
nenhum CC fora do drop
Em 5 si
1 abate
Defesas inimigasi
nenhuma vista
O drop, skill a skill
Todos os jogadores
Archeiro
Arpoador
Cravadinho
Danado
Fenda
Geleira
Golemzin
Justiceiro
Lanceiro
Prismatico
Punhos
Reinolino
Rotten
Socador
Talhador
Legenda
Inimigos
Rotten
Danado
Talhador
Arpoador
Reinolino
Golemzin
Justiceiro
Socador
Punhos
Cravadinho
Archeiro
Fenda
Lanceiro
Geleira
Prismatico
-1.0s
0.0s
1.0s
2.0s
3.0s
1ª skill
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
Miras e inimigos
Todos os jogadores
Archeiro
Arpoador
Cravadinho
Danado
Fenda
Geleira
Golemzin
Justiceiro
Lanceiro
Prismatico
Punhos
Reinolino
Rotten
Socador
Talhador
Legenda
1
2
3
4
5
6
7
8 · 39 m
9
10
11
12
13
14
15
Ordem em que as skills caíram
momento a partir da primeira skill do drop · inimigos: passe o mouse para ver quem · dist. = do meio da área da skill ao centro do drop · aliados fora da comp esmaecidos
#	Momento	Jogador	Skill	Função	Inimigos	Dano	Dist.
1	0ms	
Rotten
	
E
Lâminas Debilitantes
	Pierce	3	3.355	0.2 m
2	+98ms	
Danado
	
E
Cataclismo
	Pierce	6	5.966	0.8 m
3	+196ms	
Talhador
	
E
Pancada Destemida
	Pierce	6	4.747	1.5 m
4	+302ms	
Arpoador
	
E
Aço Corrompido
	Pierce	4	3.166	0.4 m
5	+405ms	
Reinolino
	
E
Tremor Posterior
	Pierce	6	5.074	0.6 m
6	+653ms	
Golemzin
	
SHAPESHIFT
	Clap (Golem/HoJ)	6	4.777	0.4 m
7	+758ms	
Justiceiro
	
E
Massacre
	Clap (Golem/HoJ)	4	3.544	1.2 m
8	+1.05s	
Socador
	
E
Colapso Gravitacion
…
```

## `drop-skill-by-skill.png`

Just the "O drop, skill a skill" figure of phase 01: one lane per player (Rotten … Prismatico) plus "Inimigos" lane, red "1ª skill" line at 0.0s, numbered skill icons 1–15, diamond = cast start with dotted line to the landing icon, x axis -1.0s…3.0s.

- PNG 2064×1000 (CSS 1032×500)
- container: 1032×499, bg `#0d0e10`, border `0px none #f7f8f8`, radius `8px`, padding `12px 12px 4px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `select.lane-filter` | 126,12 151×25 | #16171a | 1px #ffffff @0.09 | 6px | 3px 8px | Todos os jogadores Archeiro Arpoador Cra |
| `span.legend` | 287,14 82×18 | #16171a |  | 999px | 2px 9px 2px 7px | Legenda |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 12px/normal w400 #f7f8f8 (svg #d0d6e0) | 16 | Inimigos · Rotten · Danado · Talhador · Arpoador · Reinolino |
| Inter 10px/15px w700 #f7f8f8 tabular-nums (svg #d0d6e0) | 14 | 1 · 2 · 3 · 4 · 5 · 6 |
| Inter 11px/16.5px w400 #f7f8f8 tabular-nums (svg #8a8f98) | 5 | -1.0s · 0.0s · 1.0s · 2.0s · 3.0s |
| Inter 12px/normal w600 #d0d6e0 | 1 | O drop, skill a skill |
| Inter 11.5px/normal w500 #d0d6e0 | 1 | Legenda |
| Inter 11px/16.5px w600 #f7f8f8 tabular-nums (svg #ff5470) | 1 | 1ª skill |
| Inter 10px/15px w700 #f7f8f8 tabular-nums (svg #8a8f98) | 1 | 8 |

- visible strings (innerText, in order):

```
O drop, skill a skill
Todos os jogadores
Archeiro
Arpoador
Cravadinho
Danado
Fenda
Geleira
Golemzin
Justiceiro
Lanceiro
Prismatico
Punhos
Reinolino
Rotten
Socador
Talhador
Legenda
Inimigos
Rotten
Danado
Talhador
Arpoador
Reinolino
Golemzin
Justiceiro
Socador
Punhos
Cravadinho
Archeiro
Fenda
Lanceiro
Geleira
Prismatico
-1.0s
0.0s
1.0s
2.0s
3.0s
1ª skill
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
```

## `drop-aim-map.png`

Just the "Miras e inimigos" figure of phase 01: zone map tile (real map art, blue water / sage ground), concentric drop rings, numbered skill markers, enemy dot, "8 · 39 m" marker for the miss. It renders small (300×500 css px incl. controls); the map square itself is ~245 css px.

- PNG 600×1000 (CSS 300×500)
- container: 300×499, bg `#0d0e10`, border `0px none #f7f8f8`, radius `8px`, padding `12px 12px 4px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `select.lane-filter` | 116,12 151×25 | #16171a | 1px #ffffff @0.09 | 6px | 3px 8px | Todos os jogadores Archeiro Arpoador Cra |
| `span.legend` | 12,47 82×18 | #16171a |  | 999px | 2px 9px 2px 7px | Legenda |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 9px/13.5px w700 #f7f8f8 tabular-nums (svg #101014) | 14 | 1 · 2 · 3 · 4 · 5 · 6 |
| Inter 12px/normal w600 #d0d6e0 | 1 | Miras e inimigos |
| Inter 11.5px/normal w500 #d0d6e0 | 1 | Legenda |
| Inter 9px/13.5px w700 #f7f8f8 tabular-nums (svg #f7f8f8) | 1 | 8 · 39 m |

- visible strings (innerText, in order):

```
Miras e inimigos
Todos os jogadores
Archeiro
Arpoador
Cravadinho
Danado
Fenda
Geleira
Golemzin
Justiceiro
Lanceiro
Prismatico
Punhos
Reinolino
Rotten
Socador
Talhador
Legenda
1
2
3
4
5
6
7
8 · 39 m
9
10
11
12
13
14
15
```

## `players-table.png`

Jogadores tab, "Aliados 16" panel: sortable table (Jogador with weapon icon + name + weapon, Função, Dano, Cura, Overheal, Recebido, CC causado, CC recebido, Pierce, Puxões, Abates, Mortes, Poções, Comida, Cobertura) with inline micro-bars under Dano/Recebido and the sticky "Média dos 16 aliados" row. Internally scrolls (table-scroll tall); the crop is what is visible.

- PNG 2768×1432 (CSS 1384×716)
- container: 1384×715, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `th` | 22,55 230×31 | #101113 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 6px 8px | Jogador |
| `th.has-tip` | 252,55 135×31 | #101113 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 6px 8px | Função |
| `th.num.has-tip` | 387,55 88×31 | #101113 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 6px 8px | Dano |
| `td` | 22,85 230×49 | #101113 | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 4px 8px | Geleira Prisma Geleterno 8.0 |
| `button.pb-btn` | 218,97 26×26 | #16171a | 1px #ffffff @0.09 | 7px | 1px 6px |  |
| `td.dim` | 252,85 135×49 |  | 0px #8a8f98 / 1px #ffffff @0.06 |  | 4px 8px | Perma |
| `td.num.barcell` | 387,85 88×49 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 4px 8px | 35.865 |
| `td.num.dim` | 563,85 82×49 |  | 0px #8a8f98 / 1px #ffffff @0.06 |  | 4px 8px | — |
| `td.num` | 733,85 100×49 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 4px 8px | 60.0 |
| `td.num` | 1360,85 88×49 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 4px 8px | 100% |
| `span.badge.tone-accent` | 117,684 45×19 | oklch(0.686067 0.206081 14.9972 / 0.15) |  | 999px | 1px 6px | app |
| `td` | 22,665 365×30 | #101113 | 1px #ffffff @0.09 / 0px #d0d6e0 / 1px #ffffff @0.06 |  | 4px 8px | Média dos 16 aliadosi |
| `span.tip` | 179,673 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `td.num` | 387,665 88×30 | #16171a | 1px #ffffff @0.09 / 0px #d0d6e0 / 1px #ffffff @0.06 |  | 4px 8px | 19.856 |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 14px/21px w400 #f7f8f8 tabular-nums | 192 | 35.865 · — · 1.364 · 60.0 · 100% · 35.188 |
| Inter 14px/21px w400 #8a8f98 tabular-nums | 32 | Perma · — · Pierce · Spiked · Clap (Golem/HoJ) · Glaive |
| Inter 14px/21px w700 #f7f8f8 tabular-nums | 16 | Geleira · Prismatico · Rotten · Danado · Punhos · Reinolino |
| Inter 11.5px/17.25px w400 #8a8f98 tabular-nums | 16 | Prisma Geleterno 8.0 · Cajado Execrado 8.0 · Cajado da Danação 8.0 · Manoplas Cravadas 8.0 · Quebra-reino 8.0 · Espada Entalhada 8.0 |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 15 | Jogador · Função · Dano · Cura · Overheal · Recebido |
| Inter 14px/21px w500 #d0d6e0 tabular-nums | 14 | Média dos 16 aliados · 19.856 · — · 2.576 · 7,6 · 2,4 |
| Inter 11px/16.5px w600 #ff5470 tabular-nums | 2 | app |
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Aliados |
| Inter 15px/22.5px w600 #8a8f98 ls -0.15px tabular-nums | 1 | 16 |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 1 | clique no cabeçalho para ordenar (de novo inverte, a 3ª volta à ordem original)  |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |

- visible strings (innerText, in order):

```
Aliados 16
clique no cabeçalho para ordenar (de novo inverte, a 3ª volta à ordem original) · o ícone ao lado do nome abre a luta do jogador
Jogador	Função	Dano	Cura	Overheal	Recebido	CC causado	CC recebido	Pierce	Puxões	Abates	Mortes	Poções	Comida	Cobertura
Geleira
Prisma Geleterno 8.0
	Perma	
35.865	
—	—	
1.364	60.0	—	—	—	—	—	—	—	100%
Prismatico
Prisma Geleterno 8.0
	Perma	
35.188	
—	—	
1.548	60.0	—	—	—	—	—	—	—	100%
Rotten
Cajado Execrado 8.0
	Pierce	
24.519	
—	—	
3.094	—	—	—	—	—	—	—	—	100%
Danado
Cajado da Danação 8.0
	Pierce	
23.132	
—	—	
2.692	—	—	21	—	1	—	—	—	100%
Punhos
Manoplas Cravadas 8.0
	Spiked	
20.948	
—	—	
3.928	—	—	—	—	—	—	1	—	100%
Reinolino
Quebra-reino 8.0
	Pierce	
20.537	
—	—	
4.786	—	—	—	—	—	—	—	—	100%
Talhador
Espada Entalhada 8.0
	Pierce	
19.529	
—	—	
3.013	—	—	—	—	—	—	1	—	100%
Golemzin
Cajado Rúnico da Terra 8.0
	Clap (Golem/HoJ)	
19.398	
—	—	
2.446	—	—	—	—	—	—	—	—	100%
Justiceiro
Mão da Justiça 8.0
	Clap (Golem/HoJ)	
18.589	
—	—	
3.083	—	—	—	3	—	—	—	—	100%
Cravadinho
Manoplas Cravadas 8.0
	Spiked	
18.393	
—	—	
4.670	—	—	—	—	—	—	—	—	100%
Archeiro
Archa 8.0
	Glaive	
17.417	
—	—	
593	—	—	—	—	1	—	—	—	100%
Arpoador
Caça-espíritos 8.0
	Pierce	
17.402	
—	—	
2.624	—	—	18	—	—	—	—	—	100%
Socador app
Manoplas Cravadas 8.0
	Spiked	
17.103	
—	—	
3.701	—	—	—	—	—	—	—	—	100%
Fenda
Archa Fraturada 8.0
	Glaive	
17.096	
—	—	
1.865	2.1	—	—	—	—	—	—	—	100%
Lanceiro
Archa 8.0
	Glaive	
12.587	
—	—	
1.802	—	—	—	—	—	—	—	—	92%
Caller app
Cajado Sagrado 8.0
	—	
—	
—	—	
—	—	—	—	—	—	—	—	—	100%
Média dos 16 aliadosi	19.856	—	—	2.576	7,6	—	2,4	0,2	0,1	—	0,1	—	100%
```

## `player-dialog.png`

Player dialog for Rotten (picked because it has both "Pontos de atenção" (1) and "Pontos fortes" (1)): header (icon, name, weapon, role tag "Suporte", "estimado" tag, 3 / 16 nav, close), 3 tiles, fact chips, comparison sentence, the three insight cards, "Linha do tempo" (lanes Fases / Situação / skill rows + damage bars), top of "Skills". The dialog scrolls inside; this is the first screen.

- PNG 2320×1988 (CSS 1160×994)
- player: Rotten
- container: 1160×994, bg `#0d0e10`, border `1px solid #ffffff @0.09`, radius `16px`, padding `0px`, shadow `#000000 @0.85 0px 40px 100px -30px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `header.pb-head` | 1,1 1158×76 | oklch(0.163513 0.00450505 none / 0.92) | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 14px 20px | Rotten Cajado Execrado 8.0 Suporte estim |
| `span.badge.tone-neutral` | 203,27 77×22 | oklch(0.603181 0.015835 none / 0.15) |  | 999px | 2px 9px | Suporte |
| `button` | 987,23 32×32 |  | 1px #ffffff @0.09 | 999px | 1px 6px | ‹ |
| `button.pb-close` | 1107,23 32×32 |  | 1px #ffffff @0.09 | 999px | 1px 6px | × |
| `div.pb-tile.t-warn` | 21,95 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | Engages com suportei 0/2 que pegaram 3+  |
| `span.tip` | 166,109 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `div.pb-tile.t-good` | 397,95 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | Drops certosi 5/5 só os avaliáveis ▲ aci |
| `div.pb-tile` | 773,95 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | CC aplicadoi 0.0 s 0 s/min · nominal = n |
| `span.pb-fact` | 21,223 125×29 |  | 1px #ffffff @0.06 | 999px | 4px 10px | Na lutai 113 s |
| `div.pb-group` | 21,308 431×99 | #101113 | 1px #ffffff @0.06 | 12px | 14px 16px | Pontos de atençãoi 1 Engages inimigos qu |
| `span.pb-dot` | 38,359 7×7 | #f6c46a |  | 50% |  |  |
| `span.pb-dot` | 481,359 7×7 | #2ee6d6 |  | 50% |  |  |
| `span.pb-dot` | 824,359 7×7 | #8a8f98 |  | 50% |  |  |
| `i.pb-l-use` | 511,511 9×9 | #3ea6ff |  | 50% |  |  |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 9.5px/9.5px w600 #8a8f98 | 12 | i |
| Inter 12px/18px w400 #8a8f98 tabular-nums | 11 | Cajado Execrado 8.0 · 3 / 16 · Engages com suporte · que pegaram 3+ aliados · Drops certos · só os avaliáveis |
| Inter 10px/15px w400 #f7f8f8 tabular-nums (svg #8a8f98) | 11 | 3k · 0 · 6k · 0:00 · 0:20 · 0:40 |
| Inter 11.5px/17.25px w400 #8a8f98 tabular-nums | 7 | uso · pronta e parada (8 s ou mais, quando importava) · sob CC · morto · fora de vista · luta |
| Inter 12px/18px w500 #8a8f98 tabular-nums | 6 | Tecla · Skill · Usos · Por min · Pronta e parada · O que fez |
| Inter 13px/19.5px w600 #d0d6e0 tabular-nums | 5 | Pontos de atenção · Pontos fortes · Contexto · Linha do tempo · Skills |
| Inter 13.5px/19.575px w400 #d0d6e0 tabular-nums | 5 | Engages inimigos que pegaram 3+ aliados: ajudou (escudo, limpeza, buff ou cura)  · Drops: certo em 5 de 5. · Nos 5 drops em que soltou a skill: pegou em média 4,4 inimigos por drop. · Na luta: nenhuma poção. · Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução. |
| Inter 12.5px/18.75px w400 #8a8f98 tabular-nums | 4 | Na luta · Dano recebido · Poções · Mortes |
| Inter 12.5px/18.75px w600 #f7f8f8 tabular-nums | 4 | 113 s · 1.643/min · 0 |
| Inter 14px/21px w400 #f7f8f8 tabular-nums | 4 | 5 · 2,7 · 0 |
| Arial 18px/18px w400 #d0d6e0 | 3 | ‹ · › · × |
| Inter 15px/17.25px w500 #8a8f98 ls -0.52px tabular-nums | 3 | /2 · /5 · s |
| Inter 11.5px/17.25px w500 #8a8f98 tabular-nums | 3 | = na média da guild (0%) · ▲ acima da guild (90%) · = na média da guild (0 s/min) |
| Inter 11px/16.5px w500 #8a8f98 tabular-nums | 3 | guild 1.474/min · guild 0,1 · guild 0 |

- visible strings (innerText, in order):

```
Rotten
Cajado Execrado 8.0
Suporte
estimado
‹
3 / 16
›
×
Engages com suportei
0/2
que pegaram 3+ aliados
= na média da guild (0%)
Drops certosi
5/5
só os avaliáveis
▲ acima da guild (90%)
CC aplicadoi
0.0 s
0 s/min · nominal
= na média da guild (0 s/min)
Na lutai
113 s
Dano recebidoi
1.643/min
guild 1.474/min
Poçõesi
0
guild 0,1
Mortesi
0
guild 0
Comparado com a média da guild SLICED nesta batalha: 15 jogadores; nos números da função, os 2 da mesma função.
Pontos de atençãoi 1
Engages inimigos que pegaram 3+ aliados: ajudou (escudo, limpeza, buff ou cura) em 0 de 2.
Pontos fortesi 1
Drops: certo em 5 de 5.
Contextoi 3
Nos 5 drops em que soltou a skill: pegou em média 4,4 inimigos por drop.
Na luta: nenhuma poção.
Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.
Linha do tempoi
uso
pronta e parada (8 s ou mais, quando importava)
sob CC
morto
fora de vista
luta
Fases
Situação
E  Lâminas Debilitantes
1  Poção de Cura
3k
0
3k
6k
0:00
0:20
0:40
1:00
1:20
1:40
1:53
Dano
Cura
Recebido
Role para dar zoom, arraste para mover · clique num horário dos destaques para ir até ele.
Skillsi
Tecla	Skill	Usos	Por min	Pronta e parada	O que fez
Arma
E	
Lâminas Debilitantes
E · recarga 63 s
	5	2,7	guardada p/ drop	23k dano
Situacionais · usadas quando a situação pede
1	
Poção de Cura
Poção · recarga 105 s
	0	0	—	—
Como ler
```

## `player-dialog-viewport.png`

Whole 1920×1080 viewport with the dialog open over the dimmed report (for a context shot / backdrop values).

- PNG 3840×2160 (CSS 1920×1080)

## `player-dialog-tiles.png`

The dialog's 3 tiles: "Engages com suporte 0/2" (warn left rule), "Drops certos 5/5" (good left rule), "CC aplicado 0.0 s" (neutral).

- PNG 2236×238 (CSS 1118×119)
- player: Rotten
- container: 1118×118, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `div.pb-tile.t-warn` | 0,0 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | Engages com suportei 0/2 que pegaram 3+  |
| `span.tip` | 145,14 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `div.pb-tile.t-good` | 376,0 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | Drops certosi 5/5 só os avaliáveis ▲ aci |
| `div.pb-tile` | 752,0 366×118 | #101113 | 1px #ffffff @0.06 | 12px | 12px 14px | CC aplicadoi 0.0 s 0 s/min · nominal = n |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 12px/18px w400 #8a8f98 tabular-nums | 6 | Engages com suporte · que pegaram 3+ aliados · Drops certos · só os avaliáveis · CC aplicado · 0 s/min · nominal |
| Inter 9.5px/9.5px w600 #8a8f98 | 3 | i |
| Inter 15px/17.25px w500 #8a8f98 ls -0.52px tabular-nums | 3 | /2 · /5 · s |
| Inter 11.5px/17.25px w500 #8a8f98 tabular-nums | 3 | = na média da guild (0%) · ▲ acima da guild (90%) · = na média da guild (0 s/min) |
| Inter 26px/29.9px w600 #f6c46a ls -0.52px tabular-nums | 1 | 0 |
| Inter 26px/29.9px w600 #2ee6d6 ls -0.52px tabular-nums | 1 | 5 |
| Inter 26px/29.9px w600 #f7f8f8 ls -0.52px tabular-nums | 1 | 0.0 |

- visible strings (innerText, in order):

```
Engages com suportei
0/2
que pegaram 3+ aliados
= na média da guild (0%)
Drops certosi
5/5
só os avaliáveis
▲ acima da guild (90%)
CC aplicadoi
0.0 s
0 s/min · nominal
= na média da guild (0 s/min)
```

## `player-dialog-facts.png`

The fact chips row: Na luta 113 s · Dano recebido 1.643/min guild 1.474/min · Poções 0 guild 0,1 · Mortes 0 guild 0.

- PNG 2236×60 (CSS 1118×30)
- player: Rotten
- container: 1118×29, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.pb-fact` | 0,0 125×29 |  | 1px #ffffff @0.06 | 999px | 4px 10px | Na lutai 113 s |
| `span.tip` | 58,6 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 12.5px/18.75px w400 #8a8f98 tabular-nums | 4 | Na luta · Dano recebido · Poções · Mortes |
| Inter 9.5px/9.5px w600 #8a8f98 | 4 | i |
| Inter 12.5px/18.75px w600 #f7f8f8 tabular-nums | 4 | 113 s · 1.643/min · 0 |
| Inter 11px/16.5px w500 #8a8f98 tabular-nums | 3 | guild 1.474/min · guild 0,1 · guild 0 |

- visible strings (innerText, in order):

```
Na lutai
113 s
Dano recebidoi
1.643/min
guild 1.474/min
Poçõesi
0
guild 0,1
Mortesi
0
guild 0
```

## `player-dialog-insights.png`

The three insight cards: "Pontos de atenção 1" (amber bullet), "Pontos fortes 1" (turquoise bullet), "Contexto 3" (grey bullets).

- PNG 2236×352 (CSS 1118×176)
- player: Rotten
- container: 1118×175, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `div.pb-group` | 0,0 431×99 | #101113 | 1px #ffffff @0.06 | 12px | 14px 16px | Pontos de atençãoi 1 Engages inimigos qu |
| `span.tip` | 140,17 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `span.pb-dot` | 17,51 7×7 | #f6c46a |  | 50% |  |  |
| `span.pb-dot` | 460,51 7×7 | #2ee6d6 |  | 50% |  |  |
| `span.pb-dot` | 803,51 7×7 | #8a8f98 |  | 50% |  |  |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 13.5px/19.575px w400 #d0d6e0 tabular-nums | 5 | Engages inimigos que pegaram 3+ aliados: ajudou (escudo, limpeza, buff ou cura)  · Drops: certo em 5 de 5. · Nos 5 drops em que soltou a skill: pegou em média 4,4 inimigos por drop. · Na luta: nenhuma poção. · Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução. |
| Inter 13px/19.5px w600 #d0d6e0 tabular-nums | 3 | Pontos de atenção · Pontos fortes · Contexto |
| Inter 9.5px/9.5px w600 #8a8f98 | 3 | i |
| Inter 13px/19.5px w600 #8a8f98 tabular-nums | 3 | 1 · 3 |

- visible strings (innerText, in order):

```
Pontos de atençãoi 1
Engages inimigos que pegaram 3+ aliados: ajudou (escudo, limpeza, buff ou cura) em 0 de 2.
Pontos fortesi 1
Drops: certo em 5 de 5.
Contextoi 3
Nos 5 drops em que soltou a skill: pegou em média 4,4 inimigos por drop.
Na luta: nenhuma poção.
Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.
```

## `player-dialog-timeline.png`

"Linha do tempo" section of the dialog: legend (uso, pronta e parada, sob CC, morto, fora de vista, luta), lanes Fases / Situação / "E Lâminas Debilitantes" / "1 Poção de Cura", axis 0:00–1:53, Dano/Cura/Recebido bars, range slider, hint line.

- PNG 2236×742 (CSS 1118×371)
- player: Rotten
- container: 1118×370, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 103,2 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `i.pb-l-use` | 490,5 9×9 | #3ea6ff |  | 50% |  |  |
| `i.pb-l-idle` | 539,6 14×8 | #e0b85a @0.75 |  | 2px |  |  |
| `i.pb-l-cc` | 837,6 14×8 | #a880e6 @0.7 |  | 2px |  |  |
| `i.pb-l-dead` | 911,6 14×8 | #ff5a3c |  | 2px |  |  |
| `i.pb-l-unseen` | 977,6 14×8 | #808ca0 @0.3 |  | 2px |  |  |
| `i.pb-l-fight` | 1078,6 14×8 | #808ca0 @0.14 | 1px #ffffff @0.06 | 2px |  |  |
| `figure.pb-chart-box` | 0,30 1118×316 | #101113 | 1px #ffffff @0.06 | 12px | 10px 8px 4px | Fases Situação E Lâminas Debilitantes 1 |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 10px/15px w400 #f7f8f8 tabular-nums (svg #8a8f98) | 11 | 3k · 0 · 6k · 0:00 · 0:20 · 0:40 |
| Inter 11.5px/17.25px w400 #8a8f98 tabular-nums | 6 | uso · pronta e parada (8 s ou mais, quando importava) · sob CC · morto · fora de vista · luta |
| Inter 11px/16.5px w400 #f7f8f8 tabular-nums (svg #d0d6e0) | 3 | Dano · Cura · Recebido |
| Inter 11px/16.5px w600 #f7f8f8 tabular-nums (svg #8a8f98) | 2 | Fases · Situação |
| Inter 11px/normal w400 #f7f8f8 (svg #d0d6e0) | 2 | E Lâminas Debilitantes · 1 Poção de Cura |
| Inter 13px/19.5px w600 #d0d6e0 tabular-nums | 1 | Linha do tempo |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| Inter 12px/18px w400 #8a8f98 tabular-nums | 1 | Role para dar zoom, arraste para mover · clique num horário dos destaques para i |

- visible strings (innerText, in order):

```
Linha do tempoi
uso
pronta e parada (8 s ou mais, quando importava)
sob CC
morto
fora de vista
luta
Fases
Situação
E  Lâminas Debilitantes
1  Poção de Cura
3k
0
3k
6k
0:00
0:20
0:40
1:00
1:20
1:40
1:53
Dano
Cura
Recebido
Role para dar zoom, arraste para mover · clique num horário dos destaques para ir até ele.
```

## `brawl-dano-x-cura.png`

Brawl tab (mode "Sem contagem"), "Dano × cura deles" panel: one fight-window row 20:00:17–20:02:10 (1m53s), Nosso dano 289k, Cura nos alvos 0, Dano ÷ cura "sem cura deles" (turquoise), Dano recebido 41k.

- PNG 2768×296 (CSS 1384×148)
- container: 1384×147, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 157,24 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `th` | 22,55 473×35 | #101113 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 8px 10px | Janela de luta |
| `th.num` | 495,55 193×35 | #101113 | 0px #8a8f98 / 1px #ffffff @0.09 |  | 8px 10px | Nosso dano |
| `td` | 22,89 473×37 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 6px 10px | 20:00:17–20:02:10 (1m53s) |
| `button.card-btn` | 461,96 24×24 | #16171a | 1px #ffffff @0.09 | 7px |  |  |
| `td.num` | 495,89 193×37 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 6px 10px | 289k |
| `td.num.t-good` | 913,89 227×37 |  | 0px #2ee6d6 / 1px #ffffff @0.06 |  | 6px 10px | sem cura deles |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 12px/18px w500 #8a8f98 tabular-nums | 5 | Janela de luta · Nosso dano · Cura nos alvos · Dano ÷ cura · Dano recebido |
| Inter 14px/21px w400 #f7f8f8 tabular-nums | 3 | 289k · 0 · 41k |
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Dano × cura deles |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| JetBrains Mono 13px/19.5px w400 #f7f8f8 tabular-nums | 1 | 20:00:17–20:02:10 |
| JetBrains Mono 13px/19.5px w400 #8a8f98 tabular-nums | 1 | (1m53s) |
| Inter 14px/21px w400 #2ee6d6 tabular-nums | 1 | sem cura deles |

- visible strings (innerText, in order):

```
Dano × cura delesi
Janela de luta	Nosso dano	Cura nos alvos	Dano ÷ cura	Dano recebido
20:00:17–20:02:10 (1m53s)
	289k	0	sem cura deles	41k
```

## `brawl-controle-defesas.png`

Brawl tab, "Controle e defesas" panel (bonus, same Nós × Eles bar language with people icons): CC total 122 s, Stun 120 s, Empurrão 2 s, Puxão, Defensivas usadas, Purges, Cleanses, Poções, Pierce 39.

- PNG 2768×922 (CSS 1384×461)
- container: 1384×461, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 162,24 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |
| `th` | 22,55 295×35 |  | 0px #8a8f98 / 1px #ffffff @0.09 |  | 7px 10px |  |
| `th.num` | 317,55 147×35 |  | 0px #d0d6e0 / 1px #ffffff @0.09 |  | 7px 10px | Nós |
| `th` | 22,89 295×39 |  | 0px #d0d6e0 / 1px #ffffff @0.06 |  | 7px 10px | CC total |
| `button.card-btn` | 283,97 24×24 | #16171a | 1px #ffffff @0.09 | 7px |  |  |
| `td.num.v-ours` | 317,89 147×39 |  | 0px #3ea6ff / 1px #ffffff @0.06 |  | 7px 10px | 122 s |
| `td.vs-bar` | 464,90 750×25 |  | 0px #f7f8f8 / 1px #ffffff @0.06 |  | 7px 10px |  |
| `span.vb.vb-ours` | 474,97 725×10 | #3ea6ff |  | 3px |  |  |
| `td.num.v-theirs` | 1215,89 147×39 |  | 0px #ff7a45 / 1px #ffffff @0.06 |  | 7px 10px | 0 |
| `span.vb.vb-zero` | 474,213 730×10 | #ffffff @0.06 |  | 3px |  |  |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 14px/normal w500 #d0d6e0 | 9 | CC total · Stun · Empurrão · Puxão · Defensivas usadas · Purges |
| Inter 16px/normal w600 #ff7a45 | 9 | 0 |
| Inter 16px/normal w600 #3ea6ff | 5 | 0 · 2 |
| Inter 18px/normal w800 #3ea6ff | 4 | 122 s · 120 s · 2 s · 39 |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 2 | cada um de nós ficou em média 0 sob CC deles · · · o ícone de pessoas em cada linha mostra quem fez |
| Inter 16px/normal w600 #d0d6e0 | 2 | Nós · Eles |
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Controle e defesas |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| Inter 13px/19.5px w700 #8a8f98 tabular-nums | 1 | demos mais stun: 120 s contra 0 |

- visible strings (innerText, in order):

```
Controle e defesasi
cada um de nós ficou em média 0 sob CC deles · demos mais stun: 120 s contra 0 · o ícone de pessoas em cada linha mostra quem fez
	Nós		Eles
CC total
	122 s	
0
Stun
	120 s	
0
Empurrão
	2 s	
0
Puxão
	0	
0
Defensivas usadas
	2	
0
Purges
	0	
0
Cleanses
	0	
0
Poções
	2	
0
Pierce
	39	
0
```

## `brawl-quase-abates.png`

Brawl tab, "Quase-abates" panel. LIMITATION: the demo fight has no enemy taken below 30 %, so the panel renders its EMPTY state ("Nenhum inimigo levado abaixo de 30% neste trecho."). The populated state (from packages/report/src/client.ts ~l.1981) is a grid-table compact with columns Quando (mono time) · Inimigo (person cell + armor dot) · Menor vida (num, "NN%") · Resultado ("morreu" in t-good turquoise, or "curado de volta" in t-warn amber) · Quem bateu (10 s antes) (who-chips); hint "N inimigos levados abaixo de 30% · X morreram · Y curados de volta". Not captured populated: building it would need invented data.

- PNG 2768×232 (CSS 1384×116)
- container: 1384×115, bg `#101113`, border `0px none #f7f8f8`, radius `12px`, padding `20px 22px`
- boxes inside (x,y relative to the crop; first of each kind):

| element | x,y w×h | bg | border | radius | padding | text |
|---|---|---|---|---|---|---|
| `span.tip` | 131,24 15×15 |  | 1px #ffffff @0.09 | 50% |  | i |

- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 15px/22.5px w600 #f7f8f8 ls -0.15px tabular-nums | 1 | Quase-abates |
| Inter 9.5px/9.5px w600 #8a8f98 | 1 | i |
| Inter 13px/19.5px w400 #8a8f98 tabular-nums | 1 | 0 inimigos levados abaixo de 30% · 0 morreram · 0 curados de volta |
| Inter 15px/22.5px w400 #8a8f98 tabular-nums | 1 | Nenhum inimigo levado abaixo de 30% neste trecho. |

- visible strings (innerText, in order):

```
Quase-abatesi
0 inimigos levados abaixo de 30% · 0 morreram · 0 curados de volta
Nenhum inimigo levado abaixo de 30% neste trecho.
```

## `site-home-hero.png`

Production https://albionrage.com/ home, nav + hero only (cropped at the bottom of .hero-stage, above "Batalhas recentes", which shows real guild names and was NOT captured). Headline "A análise de ZvZ / feita pela sua guilda", sub copy, "Novo · Mapa real da zona em cada drop →", 3D isometric zone map art on the right.

- PNG 3840×1024 (CSS 1920×512)
- container: 1920×447, bg `#000000 @0`, border `0px none #f7f8f8`, radius `0px`, padding `0px`
- text roles (family size/line-height weight color, most frequent first):

| style | n | samples |
|---|---|---|
| Inter 64px/66.56px w600 #f7f8f8 ls -2.24px | 2 | A análise de ZvZ · feita pela sua guilda |
| Inter 17px/27.2px w400 #8a8f98 | 1 | O Albion Rage junta as gravações de quem estava na luta num relatório só. Cada d |
| Inter 14.5px/23.2px w590 #f7f8f8 | 1 | Novo |
| Inter 14.5px/23.2px w400 #8a8f98 | 1 | Mapa real da zona em cada drop → |

- visible strings (innerText, in order):

```
A análise de ZvZ
feita pela sua guilda
O Albion Rage junta as gravações de quem estava na luta num relatório só. Cada drop, cada defesa, cada morte.
Novo Mapa real da zona em cada drop →
```

- site h1: Inter 64px/66.56px w600, letter-spacing -2.24px, color #f7f8f8
- nav CTA "Baixar o app": 107×32, bg #e6e6e6, text #08090a, radius 999px, padding 0px 14px, Inter 13px w510
- page bg #08090a; content column 1200 wide centered (x 360–1560 at 1920); hero-stage height 447 under a 65px nav.
- nav text roles:

| style | n | samples |
|---|---|---|
| Inter 13.5px/21.6px w400 #8a8f98 | 4 | Batalhas · Como funciona · Download · Código |
| Inter 16px/25.6px w590 #f7f8f8 ls -0.16px | 1 | Albion Rage |
| Inter 13px/normal w510 #08090a | 1 | Baixar o app |

## Not captured

- **Site battles list ("Batalhas recentes")** and the rest of the home below the hero: shows real guild names (S L I C E D, Proyecto Nefalem, STEELBOUND, …). Skipped per the brief. The site's "Veja cada drop" screenshots section also comes from real reports, not captured.
- **"Quase-abates" populated rows**: the demo fight has none; only the empty state exists (see its section for the populated columns from source).
- **A 22×13-style score**: the demo battle is 2×0; no other fictitious battle exists to show a bigger score.
- The Comps, Eventos and Configuração tabs were not requested and were not captured.
