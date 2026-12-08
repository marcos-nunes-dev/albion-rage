# Albion Rage promo - brief

## Inputs

- **Format:** 16:9 (1920x1080), about 35 s, Portuguese
- **Logo:** the brand mark from `@ang/brand` (`logoSvg`, inline SVG: red gradient tile, dark bolt), wordmark "Albion Rage" set in Saira
- **Colors:** the field and the UI use the report's computed tokens (bg `#08090a`, cards `#101113`, text `#f7f8f8`/`#d0d6e0`/`#8a8f98`, report accent `#ff5470`, us `#3ea6ff`, them `#ff7a45`); the brand red `#f5003d` is kept for the logo and CTA. Brand file values: accent `#f5003d` (brand red), dark `#0e1015`, surfaces `#13161c` `#181b22` `#1f232b`, lines `#2c3039`, text `#f3f4f6` / `#b0b3ba` / `#7d818b`; data colors from the report: turquoise `#2ee6d6` (us, good), red-orange `#ff5a3c` (them, damage taken), gold `#f6c46a` (warning), blue `#3ea6ff` (damage dealt)
- **Fonts:** film headlines Saira 500/600 (brand display face); rebuilt report UI in Inter 400-700 and JetBrains Mono 500/700, as the report renders today (ui-capture.md)
- **Soundtrack:** `public/soundtrack.mp3`, "Solitude" by Alejandro Magaña (Mixkit, Stock Music Free License: commercial use, no attribution), 112.9 BPM, grid reliability good, backbeat confidence 0.96; hit at 14.9 s (beat 28), lift at 17.0 s (beat 32) for the main reveal, swells at 23.4 s and 31.9 s. Runner-up: "Electron 01". Picked by measurement: nobody has listened yet.
- **Beat sync:** yes, cuts on the backbeat
- **References:** `references/linear-breakdown.md` (Linear launch films, owner's chosen look "tech clean, Linear-style")

## Visual argument

The viewer sees one killboard line ("X matou Y") open into the 15 seconds that explain it, and the chaos of a whole fight settle into one report, making "the report shows why, not just who died" understandable. Evidence: the report's Eventos tab (every death with what happened in the 15 s before), Drops e defesas (each drop: who used it, who was late, who missed), the player view (idle skills, presence) and Brawl (damage against their healing). All real screens, rebuilt from the DOM, with the CLI demo data (fictional players; guilds SLICED x RIVAIS).

## Look

Calm, confident, dark, in Linear's grammar (`references/linear-breakdown.md`). A flat ink field (the report's `#08090a`, at most a vignette) that the whole film shares, with the report's own panels as the one world: the report is a physical surface seen from changing angles, never a slide. Nothing glows, nothing bobs; UI and text are still once settled while the camera creeps 1 to 3 % per second. The accent red marks one thing per frame (the decisive moment, the late player, the CTA). Tonal arc: the fight in near-black and defocused, the report a step lighter once it is frontal, the close on the brand red.

- **The one text move:** blur resolve (16 px to 0, opacity 0 to 1, no travel, about 0.45 s), a hold of at least 0.9 s, blur out (about 0.35 s) or out with the scene. Single lines, sentence case, Saira 500 to 600 at about 100 to 110 px. No type-on, no per-letter stagger, no colored or italic word.
- **Transitions in use:** hard cuts between drifting angles for chapter changes; scroll push-through (vertical move with motion blur) for every move inside the report; blur-out of the whole frame into the close.
- **Signature move (one): "A luta entra em foco".** Scenes 1 to 3: the report tilted about 30 degrees and defocused, every player row of the fight streaming past (the demo has 34; chaos, no accent); a rack focus lands on the one row where the fight turned and it takes the first accent; the plane rotates to frontal, focus opens, the rows re-flow into the report's real summary and the tone steps up. Happens once.
- **Pacing:** 8 to 10 cuts in 35 s, average shot 3.5 to 4.5 s, shortest 1 s (inserts only); hook fast, the signature slow, proof at 2 to 4 s per report moment, close slow with the logo held 2 s or more. Most beats are empty.

## Script and scenes (checkpoint approved 2026-12-02; scenes 4-8 built after it)

| # | About | On screen (exact words) | What moves | Transition out |
|---|---|---|---|---|
| 1 | 0-3.7 s (backbeat 3) | "A luta acabou." | SIGNATURE stage 1: the report tilted about 30 degrees and defocused, the fight's player rows streaming; the line blur-resolves | hard cut (new drifting angle) |
| 2 | 3.7-9.0 s (backbeat 8) | "O killboard diz quem morreu." then "Não diz por quê." | another angle of the same surface; stage 2: rack focus onto the one row where the fight turned (first accent) | the plane starts turning |
| 3 | 9.0-13.3 s (backbeat 12) | "Um relatório por luta." | stage 3: the plane turns frontal, focus opens, rows re-flow into the report header (demo: SLICED 2 x 0 RIVAIS, KPIs), tone steps up | scroll push-through |
| 4 | 13.3-18.6 s (backbeat 17) | "Cada drop." + slot "quem soltou." then "quem errou." | phase 01's "Ordem em que as skills caíram" rows arrive; on the lift (beat 32, 17.0 s) the focus narrows onto Socador "errou · 39.5 m" (accent) | hard cut |
| 5 | 18.6-22.8 s (backbeat 21) | "Cada morte,
com os 15 s antes." | kill card "Inimigo01 abatido por Danado": facts, then "O que aconteceu, em ordem" from -10,2 s to -0,2 s | hard cut |
| 6 | 22.8-27.1 s (backbeat 25) | "Cada jogador." + slot "drops certos." / "pontos fortes." / "pontos de atenção." | the player dialog (Rotten) lands on the swell (beat 44); a focus band walks the three regions | hard cut |
| 7 | 27.1-30.3 s (backbeat 28) | "A luta inteira,
segundo a segundo." | the Ritmo da luta chart draws left to right | hard cut |
| 8 | 30.3-35.6 s (backbeat 33) | "Agora você sabe por quê."; logo "Albion Rage"; "albionrage.com" | the line resolves and leaves; the logo lands on the swell (beat 60, 31.9 s); fade out | end |

About 50 on-screen words in the headlines plus 15 to 25 per product card: within the 4 words a second budget.

## Product UI shown

Filled from `docs/video/ui-capture.md` once the captures are in: report header and KPIs (scene 3), a drop phase card (4), an Eventos death card (5), the player dialog's skill timeline (6), the Brawl "Dano x cura deles" panel (7). Rebuilt in code from DOM measurements; all names from the CLI demo (fictional).

## Assumptions

- Opening changed from "150 jogadores. 3 minutos de luta." to "A luta acabou.": the demo fight on screen has 34 players and 1m53s, and the number would contradict it.
- Script drafted for the project (no script supplied): pain "the killboard says who died, not why" chosen as the claim no ZvZ caller can wave away; payoff is its inversion ("Agora você sabe por quê").
- No "grátis", prices or player counts beyond the fight on screen; CTA is the site address (albionrage.com is live).
- Fictional data only (CLI demo); "SLICED" appears as the demo's guild name - swap if you prefer another.
- No voiceover; soundtrack only (reads muted).
- Track picked by measurement, nobody has listened yet; the runner-up is in `references/music/README.md`.
- Sound effects: none in the first cut (optional later, with a no-SFX render beside it).
- Remotion's official skills not installed (not needed to start); can be added with `npx skills add remotion-dev/skills`.
