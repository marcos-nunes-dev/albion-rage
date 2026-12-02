# Albion Rage promo - brief

## Inputs

- **Format:** 16:9 (1920x1080), about 35 s, Portuguese
- **Logo:** the brand mark from `@ang/brand` (`logoSvg`, inline SVG: red gradient tile, dark bolt), wordmark "Albion Rage" set in Saira
- **Colors:** accent `#f5003d` (brand red), dark `#0e1015`, surfaces `#13161c` `#181b22` `#1f232b`, lines `#2c3039`, text `#f3f4f6` / `#b0b3ba` / `#7d818b`; data colors from the report: turquoise `#2ee6d6` (us, good), red-orange `#ff5a3c` (them, damage taken), gold `#f6c46a` (warning), blue `#3ea6ff` (damage dealt)
- **Fonts:** display Saira 700/800, body and UI Figtree 400-700 (the report's font), numbers and timestamps JetBrains Mono 500
- **Soundtrack:** `public/soundtrack.mp3`, picked by measurement (see `references/music/README.md`), BPM and grid verdict filled in after detection
- **Beat sync:** yes, cuts on the backbeat
- **References:** `references/linear-breakdown.md` (Linear launch films, owner's chosen look "tech clean, Linear-style")

## Visual argument

The viewer sees one killboard line ("X matou Y") open into the 15 seconds that explain it, and the chaos of a 150-player fight settle into one report, making "the report shows why, not just who died" understandable. Evidence: the report's Eventos tab (every death with what happened in the 15 s before), Drops e defesas (each drop: who used it, who was late, who missed), the player view (idle skills, presence) and Brawl (damage against their healing). All real screens, rebuilt from the DOM, with the CLI demo data (fictional players; guilds SLICED x RIVAIS).

## Look

Calm, confident, dark. An ink field (the brand's `#0e1015`) that the whole film shares, with the report's own panels as the objects in it; nothing glows, nothing bobs. Type is large and flush left on the grid, one weight, entering line by line through its own mask, the same move every time. The camera drifts slowly in holds and pushes through on the cut; the accent red marks one thing per frame (the death, the late player, the CTA). Tonal arc: the fight in near-black, the report a step lighter (its surfaces), the close on the brand red.

- **Transitions in use:** push-through into the report (pivot), match-cut zoom from the killboard line into the death card (the signature), hard cuts on backbeats elsewhere, a pull-out into the logo for the close. To be checked against the Linear breakdown.
- **Signature move (one):** the killboard line from the pain scene stays on screen and becomes the header of the death card that explains it (scene 5); the "why" the pain asked for, answered in the same object.
- **Pacing:** shots of about 3.5 to 5 s, 8 scenes, medium, medium, fast (product), slow (close)

## Script and scenes (DRAFT - every line is a placeholder until the checkpoint)

| # | About | On screen (exact words) | What moves | Transition out |
|---|---|---|---|---|
| 1 | 0-4 s | "150 jogadores.\n3 minutos de luta." | a field of dots (the two sides) drifting on the zone map, headline rises line by line | hard cut |
| 2 | 4-8 s | killboard line "Archeiro matou Lanceiro"; "O killboard diz quem morreu.\nNão diz por quê." | the line lands first, the headline rises beside it | push-through |
| 3 | 8-12 s | "Albion Rage"; "Todas as gravações da guilda.\nUm relatório por luta." | report header (SLICED 22 x 13 RIVAIS, KPIs) arrives in the shared field | hard cut |
| 4 | 12-17 s | drop card: who used, late, missed; "Cada drop: quem soltou, quem atrasou, quem errou." | the drop's skill-by-skill rows land on beats, the late row takes the accent | hard cut |
| 5 | 17-22 s | death card "Archeiro matou Lanceiro" + the 15 s before; "Cada morte, com os 15 s antes." | SIGNATURE: the killboard line from scene 2 returns and opens into the card | hard cut |
| 6 | 22-27 s | player view: idle skill, presence; "Cada jogador: skill parada, presença, mortes." | the player's skill timeline draws in, one idle band takes the accent | hard cut |
| 7 | 27-31 s | Brawl: damage x their healing; "Dano contra a cura deles." | the two numbers count up on beats | pull-out |
| 8 | 31-36 s | "Agora você sabe por quê."; logo; "albionrage.com" | the field resolves to the brand red behind the logo | end |

About 50 on-screen words in the headlines plus 15 to 25 per product card: within the 4 words a second budget.

## Product UI shown

Filled from `docs/video/ui-capture.md` once the captures are in: report header and KPIs (scene 3), a drop phase card (4), an Eventos death card (5), the player dialog's skill timeline (6), the Brawl "Dano x cura deles" panel (7). Rebuilt in code from DOM measurements; all names from the CLI demo (fictional).

## Assumptions

- Script drafted by Claude (no script supplied): pain "the killboard says who died, not why" chosen as the claim no ZvZ caller can wave away; payoff is its inversion ("Agora você sabe por quê").
- No "grátis", prices or player counts beyond the fight on screen; CTA is the site address (albionrage.com is live).
- Fictional data only (CLI demo); "SLICED" appears as the demo's guild name - swap if you prefer another.
- No voiceover; soundtrack only (reads muted).
- Track picked by measurement, nobody has listened yet; the runner-up is in `references/music/README.md`.
- Sound effects: none in the first cut (optional later, with a no-SFX render beside it).
- Remotion's official skills not installed (not needed to start); can be added with `npx skills add remotion-dev/skills`.
