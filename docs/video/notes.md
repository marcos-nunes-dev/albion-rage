# Albion Rage promo - notes

## Wave 0 (2026-12-02): intake, look, checkpoint

Decisions
- Owner: 16:9, Portuguese, "tech clean (Linear-style)", soundtrack picked for the film.
- Look from `references/linear-breakdown.md`: one text move (blur resolve, hold, blur out), hard cuts between drifting angles, scroll push-through inside the report, one signature: "A luta entra em foco" (scenes 1-3).
- The report UI is rebuilt in code from the DOM (`docs/video/ui-capture.md`) with the report's computed tokens (Inter, `#08090a`, `#101113`, `#ff5470`): the report renders today with an override over the brand file's Saira/Figtree. Film headlines stay in Saira (brand display face); the brand red `#f5003d` is kept for the logo and CTA.
- Sample data: the CLI demo fight (SLICED 16 x RIVAIS 18, Widemoor Shore, 2 x 0), `src/data/demo.ts`. The opening line "150 jogadores. 3 minutos de luta." became "A luta acabou." so the copy never contradicts the demo on screen.
- The turn row (rack focus, first accent) is the ally with the fight's first kill (Danado).
- Scene 3: the frame defocuses and dims under "Um relatório por luta." before the plane turns, so the line never sits over sharp rows (first cut had them collide at 9.2-10.4 s).
- Track: "Solitude" (A. M., Mixkit free license), 112.9 BPM, good grid. Cuts: backbeats 3, 8, 12.

Data that differs from the site
- The empty-cell glyph "—" in the rebuilt tables is the report's own; it is kept although the skill's copy check flags the character.

Tooling notes (Windows)
- `tools/stills.mjs --sheet` calls `python3`, which is not the venv: build sheets with `.venv/Scripts/python`.
- `detect-beats.py` may segfault in librosa's numba cache: set `NUMBA_CACHE_DIR` to a fresh folder.

## Wave 1 (2026-12-02): full build after the approved checkpoint

Copy changes from the approved script (owner can veto; each is the data's truth on screen)
- Scene 4: "Cada drop: quem soltou, quem atrasou, quem errou." became "Cada drop." with a slot roll "quem soltou." / "quem errou.": the line did not fit one line at the film's size, and the phase shown (01) has a miss (Socador, 39.5 m) but nobody late. No demo phase has both.
- Scene 6: "Cada jogador: skill parada, presença, mortes." became "Cada jogador." with "drops certos." / "pontos fortes." / "pontos de atenção.": the captured dialog (Rotten) shows those; he had no idle skill.
- Scene 7: "Dano contra a cura deles." became "A luta inteira, segundo a segundo." on the Ritmo da luta chart: the demo fight has no enemy healing ("sem cura deles").

Data that differs from the site
- Phase 01, row 6 (Golemzin): the report shows the raw id "SHAPESHIFT" with a broken icon; the film shows "Transformação" (the game's name for it).

Measured, not watched
- check-copy: 98 words, 2.75 words/s, 0 tells. Nobody has watched the film or heard it against the track.
