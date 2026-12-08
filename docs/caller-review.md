# Caller review: Albion Rage

> **History (Nov 2026):** review of the app with live sessions and comps; the screens mentioned (session, roles, comps) no longer exist since 0.9.0.

The writer is a ZvZ shotcaller who calls kite and clap for 40 to 80 people. There is only one criterion: two minutes after the fight, I need to know **what went wrong, who got it wrong and what to practice**.

Material reviewed:
- sample report `out/demo.html` + `out/demo.report.json` (Kite SLICED, 2 recorders, 6 phases);
- app in preview (`?view=caller|member|none|signin|join|comps|recordings|update|required`);
- site (battle list → battle page → embedded report);
- `docs/comp-coverage.md`, `configs/comps/*.json` and `packages/analysis/src`.

---

## A) Verdict per surface

### Report (`out/demo.html`)

**What a caller loves**
- **Drop timeline with the anchor line and the "too late" band.** One glance shows who landed after the Perma. It's the best chart in the product.
- **"Actual order" per group** (Pierce › Clap › Cravada › Archa › Perma) with ✓/✕. That's exactly what I ask on Discord after the fight.
- **The status separates blame from bad luck:** didn't use (skill ready), on cooldown, knocked down, no coverage. This avoids the "I was on CD" argument after the fight. The "last used 35 s ago (cooldown 25 s)" settles the discussion.
- **The call that didn't become a drop** (20:00:58, "feint, cancel or drop that didn't happen?"). Great: it's an audit of the caller himself.
- **"Talk about first"** with a click to filter the player: the right format for the post-fight.
- **Survival on the engage** (potion, armor, helmet, boots per player), good for calling out whoever didn't press anything.
- **"Perma caught N", "kill within 5s" and "80% of aims within X m"** in the phase header: the right amount of information.

**What confuses**
- **The "78%" at the top doesn't say what it is.** It's the simple average of the scores of the 5 drops, each with a different denominator (13, 12, 13, 11, 13 graded). Whoever was on cooldown, knocked down or without coverage is left out of the count. The straight sum gives 49/62 = 79%. The 100% goes to the trade where we took the engage **without any Demon**. That number doesn't help decide anything.
- **The problem count is inflated.** Socador shows "5", but there were 3 incidents: a single mistake in drop 1 (missed, far away and in the wrong direction) counts 3 times. The "Talk about" ranking gets distorted.
- **The blame goes to whoever was on time in drop 05.** The Golem and the HoJ landed ~1 s later than in the other drops (Clap at +1819 ms; normal is ~850 ms). The report:
  - marks **5 bomb players as "Out of order"**;
  - gives **"On time"** to Golemzin and Justiceiro.

  Whoever broke the order was the clap, but the report blames the others.
- **"Off the spot" for those who hit the same targets.** Archeiro (drop 01) aimed 12.3 m from the spot and had **83% of targets in common** with the Perma. If he caught the same blob, the spot doesn't matter. Today the report marks it as an "error".
- **"1 demon armor separate" in drop 06**, when both Demons were **on cooldown** and nobody used one. The right text is "no Demon: both on cooldown" (`html.ts:411` fires because the role's players exist, without checking the status).
- **The same armor shows up green and red.** In engage 03, Justiceiro's Demon is "✕ Late (+2.00 s)" in the reactions table and a green "✓ +2.00s" in survival. Two colors for the same fact.
- **"2nd wave" in drop 06 is threshold noise.** The gap to the previous drop was 9.97 s, and `waveGapSeconds` = 12. Drop 05 stayed as 1st wave because the gap was **12.038 s**: 38 ms decide whether it's a re-drop. There was no reset (no ↻) and drop 06 is just the next cycle. To a BR player, "2nd wave" means "we came back with a reset": that's false here.
- **Raw spell in the table:** ENFEEBLEBLADES, CLAYMORESLASH, SHOVEL, REFLECTAREA, IMPULSE_PUNCH. Nobody talks like that. It's "Carving's E", "Demon".
- **"18 others"** at the top. They're enemies; say "18 enemies (RIVAIS)".
- **"Late" mixes two very different mistakes:**
  - Talhador (pierce) at −450 ms from the Perma: missed the target by 50 ms, but landed **after the bomb**, and that's the serious mistake, because a pierce after the damage is a wasted pierce;
  - Socador (bomb) at +236 ms.

  Both get the same label.

**What's missing**
- **A one-line verdict of the fight:** "5 drops, 295 k damage, **1 kill, 0 knocked down** → the drops didn't convert". The numbers are scattered across each phase, but nobody adds them up. That's the #1 finding of this fight and it doesn't show up.
- **Caller section** (about me, not about the players):
  - calls that became a drop;
  - drop **without a call**: 20:01:11 went out on its own, 13 s after the missed call at 20:00:58;
  - **drop called with a piece on cooldown** (20:01:46, Arpoador);
  - **trade with both Demons on cooldown** (20:01:58), because **both were burned on a 5-enemy engage** at 20:01:28.

  That last chain is the tactical lesson of the fight, and the report doesn't connect the dots.
- **"What to practice":** 3 to 5 bullets at the top. Examples: "clap was 1 s late in drop 05", "Demon spent on a small engage", "Socador aimed 40 m off in drop 01".
- **Enemy defenses: silence is ambiguous.** The empty list doesn't show up. Nobody knows whether "they had no defense" or "we can't see it". See the critical item in B.

### App (preview)

**What a caller loves**
- The caller screen is a **recording health panel**: "No game traffic → ExitLag/VPN", "Dropped", "App out of date", "On another map", **"In the fight without the app: Lanceiro, Reinolino, Rotten + Copy invite"**. This solves the real problem: on fight day, half of them don't record.
- **Drop signal by skill or by key (F9)**, working with Discord muted. Simple and right.
- **The required update screen** explains why and guarantees the raw capture isn't lost.

**What confuses**
- **The "Sub-caller" and "Defense" chips show up on EVERY row.** You can't tell whether it's a state or a button. The header says "Defense: Golemzin", but the list shows everyone with "Defense".
- **"Recorders 7", "3 recording", "3 with problems" and "3 without the app":** the numbers don't add up in your head (7 = 3 + 3 + 1 for the caller?). A sentence is missing: "6 of 16 in the party recording".
- **In member view, "Your role: Sub-caller, Defense"**, and the member doesn't know what that requires of him. Missing "what to do: press F9 when the caller calls the drop".

**What's missing**
- **Link to the last fight's report, inside the app.** That's the "2 minutes" flow: the fight ended and I click. Today I have to go to the site, find the battle and find the tab.
- **Live counter:** "drops detected in this session: 3 · calls: 4". That way I confirm on the spot that my key is being read.
- **Comps:** the preview only shows 1 template (Kite SLICED), but the repo has 6 (`clap`, `brawl-dive`, `small-scale`, `zvz-generica`, `kite`…). The templates have to show up. "1 defesas" has the wrong plural.

### Site

**What a caller loves**
- The battle list is clean (guilds, players, kills, duration, number of reports), with search by guild and player.
- **One tab per caller session**: the idea is right, because each caller sees it with his own comp.

**What confuses**
- **All 4 tabs are called "Caller"**, two of them with the subtitle "Caller's comp". They're indistinguishable. Show the caller's name, the guild, the comp and the number of recorders.
- **The embedded report** sits in a fixed-height iframe with internal scroll and repeats the "ALBION RAGE" brand inside the Albion Rage page. There are two scrolls on one page.
- **"Delete this session"** shows up loose on the public page (if it shows for someone who isn't the owner, that's serious).
- The top of the battle shows "1 KILLS", but doesn't say who won the trade nor each side's deaths on the card.

**What's missing**
- The comp and the execution score on the battle card.
- **Fights by the same caller in sequence** (CTA night), to compare progress: "today's drop 05 vs last week".

---

## B) Does the report answer the per-drop questions?

| Question | Answers? | Comment |
|---|---|---|
| Was it a real drop? | ✅ | CALL/AUTO badge and "reaction 0.9s after the call". Drop 02 is AUTO, and the report doesn't link it to the call missed 13 s earlier. |
| Did we land in order? | ⚠️ | "Actual order" is great. The **blame attribution** is wrong when a middle group is late (drop 05). |
| On time vs anchor? | ⚠️ | The "too late" band is good. The target is the same for every group: the pierce should have a deadline against the **bomb**, not against the Perma. |
| Who failed and why? | ✅ | Status: didn't use, on cooldown, knocked down, no coverage, missed, late. It's the strongest part. |
| Did it convert? | ⚠️ | Per phase there's "1 kill within 5s" or "nobody knocked down". **There's no total and no verdict.** "Damage" per drop (65 k) without a kill goes unnoticed. |
| Did they have defense / did the bait burn? | ❌ in practice | **Model bug:** `enemyDefenses` only recognizes enemies that match **our** defense roles (`world.ts:150`, `comp.defense.roles`). In Kite SLICED, that's Demon, Fey, Purity and Guardian. **The enemy's Hallowfall, Locus, Knight Helmet, Mistwalker and Judicator never show up**, and the Knight is exactly what cancels the clap. With no items, the section isn't even rendered (`html.ts:460`). |
| Our defense against their engage? | ⚠️ | The per-role window and "together" work. Missing are the **engage size** (5 enemies don't call for Demon) and the **cost**: "burned both Demons → the next trade came without Demon". |

**Vocabulary (pt-BR caller talk)**

Correct: drop, âncora (anchor), pierce, clap, Perma, call, isca (bait), onda (wave), reset (↻ Assassin Hood), "derrubado" (knocked down), "fora de ordem" (out of order).

To adjust:
- **"Contra-ataque" (counter-attack) → "Contra-drop"** (or "Contra"). "Troca" (trade) can stay, but with the explanation "drop from both sides together".
- **"Archa" and "Cravada":** nobody on the call says that. It's **Glaive / Rift** and **Spiked**. Use the meta name, which is what the caller shouts.
- **Defense:** it's "Demon" and "Robe Feérico/Pureza/Elmo de Guardião", half PT, half EN. The caller says **Demon, Fey, Purity, Guardian, Hallow, Locus, Knight**.
- **"Δ âncora" → "vs Perma"** (use the anchor's name). "Sem cobertura" (no coverage) → "**fora da visão**" (out of sight: nobody recording nearby).
- **Spells:** show the **weapon + slot** ("E · Damnation") instead of the internal ID.

**Numbers checked in the JSON**
- **78% at the top:** simple average of [84.6; 66.7; 92.3; 45.5; 100] = 77.8. It isn't weighted. The straight sum gives 49/62 = 79%. Whoever is on cooldown, knocked down or without coverage **leaves the denominator**, so a drop called with half on CD can give 100%. The "ok" with `outlier` (off the spot) counts as an error, even though the status shows "On time".
- **"Perma caught 16/17/14":** it's the union of the targets of the 2 Permas (12 each). ✔ consistent.
- **"18 enemies hit" in every drop:** it's all 18 present. Correct, but in the synthetic data it says nothing.
- **Estimated cooldown.** Arpoador in drop 05: "used 14s ago, back in 16s". He used the same skill again **12.5 s later**, in drop 06.
  - That only adds up with cooldown reduction (the code assumes up to 15%: 30 s × 0.85 = 25.5 s; 14.2 + 12.5 = 26.7 s).
  - The text shows only the worst case, and the attentive reader thinks the report got it wrong.
  - Show the range: "back in 11–16 s".
- **Wave:** the 12.038 s gap stayed as wave 1 and the 9.97 s one as wave 2. The threshold is rigid and the name suggests a reset.
- **Pierce:** `pierceApplications` gives 0 for Rotten (Lifecurse), Talhador (Carving) and Reinolino (Realmbreaker), who have the "Pierce" role in the comp. Either the metric or the role is wrong. The table shows "—" in the PIERCE column for 3 of the 5 pierces.
- **Bias against whoever records.** Aim direction only exists for those with the app. Socador, who is the recorder, gets "Wrong direction" and the others can't get it. The 40.6 m and 180° of drop 01 come precisely from the recorder: **worth checking it's not an artifact of the character's own position** before exposing the player.

---

## C) Top 10 changes (by priority)

1. **"Fight summary" band at the top of the report.**
   - Problem: there's no verdict. The caller has to add up 6 phases in his head.
   - Change: a band with 3 lines, all coming from the JSON (`followUp`, `damage`, `calls`, `phases`):
     - "**5 drops · 1 kill · 0 knocked down · 295 k damage → didn't convert**";
     - "Our deaths: 0 · knocked down: 1 (Cravadinho)";
     - "Calls: 5 · 4 became drops · 1 drop without a call".
   - File: `packages/report/src/html.ts` (header, around l.196–204).

2. **"What to practice" (3 to 5 generated bullets).**
   - Problem: the player list doesn't state the pattern.
   - Change: simple rules over the JSON:
     - group whose median offset deviates > 500 ms from its own normal in the fight: "Clap was ~1.0 s late in drop 05: the bomb landed first";
     - defense on cooldown in a defense or trade phase: "Trade at 20:01:58 without Demon: both spent on the 5-enemy engage at 20:01:28";
     - repeated `notUsed`;
     - `missed`.
   - Files: `packages/report/src/html.ts`, with the rules in `packages/analysis/src/report.ts`.

3. **Right blame when a middle group is late.**
   - Problem: in drop 05, 5 on-time players get "Out of order" and the late Golem and HoJ get "On time".
   - Change: in `roleOrder`, compare each group's median with its typical median in the fight (or with the expected offset of the previous group). When the **previous** group is off its normal, mark **it** as `late` ("clap 1.0 s late") and the followers as `ok` with the note "landed before the clap (clap was late)".
   - File: `packages/analysis/src/evaluate.ts` (`gradeTiming`/`roleOrder`).

4. **Enemy defenses with their own catalog, not with our comp.**
   - Problem: the enemy's Hallow, Locus, Knight and Mistwalker are never seen, and "did the bait burn?" goes unanswered.
   - Change:
     - `enemyDefenses` uses a fixed list of ZvZ defenses (items and slots from `weapons-by-role.md`), independent of `comp.defense.roles`;
     - with no findings, render "**No enemy defense seen** (N enemies with the item)", and don't omit the section;
     - for clap: "Clap caught N; X had Knight active".
   - Files: `packages/analysis/src/evaluate.ts` (`enemyDefenses`), `world.ts:150`, `html.ts:460`.

5. **"Your calls" section (caller audit).**
   - Problem: the caller only sees the others' mistakes.
   - Change: for each call, show the resulting drop, the reaction and **who was on cooldown or knocked down at the moment of the call** (from `players[].status` = cooldown/down). Include the drop without a call, linking "call missed at 20:00:58 → drop went out on its own at 20:01:11". That way, "on cooldown" becomes a lesson for the **caller**, instead of disappearing from the score.
   - File: `packages/report/src/html.ts` (the calls block).

6. **Replace the "78%" with a number that explains itself.**
   - Problem: average of percentages with different denominators, with no label.
   - Change: "**49 of 62 correct executions** (79%) · 6 on cooldown/knocked down/out of sight (don't count)", with a tooltip for the rule. Per drop: "11/13" instead of "85%".
   - Files: `html.ts:204` and the phase chip.

7. **Count incidents, not tags.**
   - Problem: Socador "5" (one mistake counts 3 times) and the ranking gets distorted.
   - Change: in `tally`, one item per player per phase with the worst status and the details as a subtitle ("Drop 01: missed everything, 40 m off"). Sort by severity (didn't use / missed > late > out of order > off the spot).
   - File: `packages/report/src/html.ts:290–320`.

8. **Fix the messages that lie.**
   - "Demon Armor separate" only when ≥ 1 used it and "together" failed. If all are on CD: "**No Demon (2 on cooldown)**", in red (`html.ts:411`).
   - In survival, armor outside the window is amber, not a green ✓.
   - "Off the spot" only when `targetOverlap < 0.5` (whoever caught the same blob didn't miss the spot).
   - Cooldown with a range "back in 11–16 s".
   - Files: `html.ts`, `evaluate.ts` (outlier), `cooldown.ts` (the `readyInMs` text).

9. **Call vocabulary.**
   - Change:
     - raw spell → "**E · Damnation**", "**Armor · Demon**";
     - "Contra-ataque" → "Contra-drop";
     - "outros" (others) → "inimigos" (enemies);
     - "Δ âncora" → "vs Perma";
     - "Sem cobertura" → "Fora da visão";
     - short meta role labels in the templates ("Glaive", "Spiked", "Demon", "Fey", "Purity", "Guardian").
   - Pierce: split "Late" into "**pierce after the bomb**" (group 1's deadline against group 3's 1st effect, not against the Perma) and "landed after the anchor".
   - Files: `html.ts` (STATUS/labels), `configs/comps/*.json` (labels), `evaluate.ts` (per-group deadline).

10. **From the app to the report in 1 click; readable tabs on the site.**
    - App: a "**Last fight** · 20:00 vs RIVAIS · 5 drops · 1 kill → Open report" card on the caller screen, plus a live counter of drops and calls detected. File: `apps/recorder/src/renderer/views/session.ts`.
    - Site: tabs with "Caller · guild · comp · N recorders". Report at full height (no iframe with internal scroll, or with auto-resize) and without the repeated brand. "Delete" only for the owner. File: `apps/web/src/app/batalhas/[id]/page.tsx`.
    - **Wave:** only mark "2nd wave" when there's a reset (↻) or when the gap is shorter than the pieces' minimum cooldown. Otherwise it's "next drop" (`packages/analysis/src/phases.ts:assignWaves`).

---

## D) Confidence per comp style

**Kite (Perma closes): I trust it ~70%.**
- I trust in order, timing vs Perma, Perma sync and "who didn't use".
- Calibrate first:
  1. **per-group deadline**: pierce against the bomb, bomb against the Perma;
  2. blame when a middle group is late (drop 05);
  3. "off the spot" conditioned on targets in common;
  4. a **clean exit metric** (kite lives on the disengage: deaths and knockdowns in the 5 s after their drop).
- **Wave/2nd wave:** turn off until there's a real reset.

**Clap (the pull opens): I trust it ~50%.**
- The model is right (anchor "opens", "clap caught N", bomb targets in common).
- Calibrate first: **the enemy defense** (Knight Helmet), which is invisible today, and it's what explains a "clap caught 0".
- Then: confirm the transformed Golem's spell in a real capture and calibrate `followWindowMs` (2.5 s is generous for a clap bomb; I'd demand 1.5 s).
- **Bait by W or boots** without its own phase: the clap caller will ask for this soon.

**Brawl / dive: I trust it ~35% for individual blame, ~70% for "who didn't press".**
- The 3 s bursts merge engages. With 60+ on screen and few recorders, "no coverage" dominates.
- Calibrate first:
  1. `burstWindowSeconds` at 2;
  2. the anchor on the tanks' engage;
  3. the Mistwalker/Judicator windows.

  In a brawl, I'd read trades and counter-drops, defenses and survival, not the "order".

**Small scale (5–20): I trust it ~40%.**
- With 4 or 5 people, the median per group is 1 player, so "order" becomes noise.
- What matters there is **focus** (everyone on the same target?) and **peel**, and the report doesn't measure focus. Calibrate first: a "drop target" and "% of damage on the main target".
- The 10-player limit for the public list hides exactly these fights.

**Caller summary:** the foundation is better than any tool I've used (the "was on cooldown / didn't use with the skill ready" alone is worth the app). But today the report **lists**, and I need it to **conclude**: a fight verdict, the caller's lesson and the blame on the right group. With items 1–5 of C, I'd use this every CTA.

---

## Second round (after the changes)

I re-checked `out/demo.html` against `out/demo.report.json` (generated on 11/28 00:01), the battle page on the site and the app preview (`?view=caller`). Summary: **the report now concludes**. The blame for drop 05 went to the right group, the number at the top explains itself and the false "2nd wave" is gone. What's missing is the tactical chain of the fight (Demon burned → trade without Demon), which is still not connected in the three places where it should show up.

### What was fixed (checked in the JSON)

- **Fight summary.** "1 of 5 drops converted · 5 drops · 0 knocked down · 1 kill within 5 s · 295 k damage · Our losses: 0 deaths, 1 knocked down (Cravadinho) · 5 calls, 4 became drops, 1 drop without a call". Everything matches: the damage adds up to 65 061 + 49 388 + 57 093 + 58 224 + 64 776 = 294 542, there's 1 kill (in drop 01), and the calls match `calls[].matched`.
- **Execution: "53 of 62 correct executions in 5 drops · 3 excused"** (85%). The numbers add up: good 12 + 8 + 12 + 8 + 13 = 53, graded 13 + 12 + 13 + 11 + 13 = 62, excused 0 + 1 + 0 + 2 + 0 = 3 (Cravadinho knocked down, Arpoador on cooldown, Lanceiro out of sight). Now it has a label and a rule.
- **Blame in drop 05.** Golemzin and Justiceiro get "Late: Clap was ~961ms late compared to this fight's normal". The 5 from Cravada and Archa get "On time" with the note "landed before Clap… (not your mistake)". That's exactly what I asked for.
- **"Off the spot" with targets in common.** Archeiro in drop 01 (12.3 m, 83% of targets in common) is no longer marked. Only Socador (40.6 m, 180°) still has the mark, and rightly so.
- **Count per incident.** Socador dropped from "5" to "2" (drop 01 missed, drop 02 late). The ranking became honest.
- **"2nd wave".** Every phase comes out with `wave: 1`. `report.ts:261` demotes to wave 1 when there's no reset. No "wave" at all shows up in the HTML.
- **Trade message.** Drop 06: "no demon armor (2 on cooldown)", and no longer "separate".
- **Vocabulary.** "Contra-drop", "18 enemies", "Out of sight". The attack table shows the weapon ("Elder's Spiked Gauntlets") instead of the spell ID.
- **Enemy defense catalog** independent of our comp (`packages/analysis/src/defense-catalog.ts`, with Knight Helmet, Hallowfall, Locus, Mistwalker, Judicator…). The model is now right.
- **Site.** The iframe resizes itself (no internal scroll). The guilds table shows kills and deaths for each side. The new tabs show "SLICED · Kite SLICED · 2 recordings".
- **App.** The Sub-caller/Defense chips became toggles with `aria-pressed`, and only Socador and Golemzin are "on".

### What is still wrong or confusing

1. **"Your calls" says the opposite of the main lesson.** The trade row (20:01:58) says "**everyone with the skill ready**", but both Demons were on cooldown (`phases[5].defense.players[].status = cooldown`). `callsPanel` only looks at `attack.players`. It needs to include `defense.players` on trades and counter-drops: "trade called without Demon (Golemzin back in 10 s, Justiceiro in 12 s)". → `packages/report/src/html.ts` (`callsPanel`).
2. **The missed call is out of order and isn't linked to the AUTO drop.** The 20:00:58 call shows up at the end of the list. It should be between 20:00:36 and 20:01:11, in the form "call at 20:00:58 without a drop → drop went out on its own at 20:01:11 (13 s later)". Also wrong is "1 without the skill ready: Cravadinho (knocked down)": knocked down isn't "skill not ready". Split into "ready / on cooldown / knocked down / out of sight". → `html.ts` (`callsPanel`, merge `rows` and `loose` by time).
3. **"What to practice" gets the part right, but doesn't teach.**
   - "Clap was ~961ms late in the 20:01:46 drop: **whoever came after landed 'before' it**." That sentence is confusing. The right one is: "Clap (Golemzin, Justiceiro) landed ~1.0 s late in the 20:01:46 drop: Cravada and Archa hit before the bomb. Practice: clap goes right after the pierce."
   - "Demon unavailable… **(spent earlier)**" hides the why. The right one is: "both Demons were spent on the **5-enemy** engage at 20:01:28 (Justiceiro still +2.0 s late) → the 20:01:58 trade came without Demon. A small engage doesn't call for Demon."
   - Missing: **pierce after the bomb** (Talhador in drop 02, at −450 ms, landed after Cravada and Archa; Danado in drop 05, at **+121 ms after the Perma**); Justiceiro's late Demon; and "**1 of 5 converted**" as a lesson. The "didn't convert" rule only fires when there are **zero** conversions. With 1 kill on 295 k damage, that's a lesson too.
   - → `html.ts` (`lessons`).
4. **Pierce is still only "Late".** Danado (pierce landing **after** the Perma) has the same label as the Golem at −610 ms. A pierce after the damage is the most serious mistake of the drop and needs its own label ("Pierce after the bomb") with a deadline against the bomb's 1st effect. → `packages/analysis/src/evaluate.ts` (per-group deadline), `html.ts` (STATUS).
5. **Enemy defenses: the silence is still ambiguous.** Every drop has `enemyDefenses: []` and the section doesn't show up (`html.ts:598`: `if (!a.enemyDefenses.length) return ''`). It needs to show "No enemy defense seen" and, if possible, "0 of 18 enemies with Knight/Hallow/Locus in the set". Without that, nobody knows whether they had no defense or the app didn't see it.
6. **Survival still paints the late armor green.** Justiceiro has a green "✓ +2.00s" in engage 03, while the reactions table says "Late". → `html.ts:650` (the `survivalTable` `cell` ignores the window).
7. **The trade at 100%.** Drop 06 shows green, "100%", in the rhythm and in the chip, but it was the trade **without any Demon**. The defense side of the trade doesn't weigh on the tone. Paint it amber when `defense.groups` fails. → `html.ts` (`railItem`/`defenseTone`).
8. **Cooldown without a range.** "Arpoador… back in 16s", and he used it again 12.5 s later. "back in 11–16 s" is still missing. → `packages/analysis/src/cooldown.ts`.
9. **"Talk about" sorts only by count.** With 1 incident each, Archeiro ("Out of order") comes before Reinolino and Lanceiro ("Didn't use"). The tiebreaker should be severity. → `html.ts` (`offenders`).
10. **The PROBLEMS column of the allies table** glues the red and gray badges together: as text, Justiceiro shows as "21" and Lanceiro as "11". Add a separator or an icon. → `html.ts:684`.
11. **Vocabulary still raw.**
    - `REFLECTAREA` in the defense reactions table (the attack one was fixed).
    - "VS ÂNCORA" instead of "vs Perma".
    - "Archa", "Cravada", "Demon Armor", "Robe Feérico" in the comp labels. The enemy catalog already uses the right names and our comp doesn't.
    - "1 demon armor separadas", "1 sem demon armor", "3 atrasado": wrong plural and case.
    - "~961ms", "0.9s" and "5 s" mix formats. Pick "~1,0 s".
    - → `configs/comps/*.json` (labels) and `html.ts` (`problemChips`, defense).
12. **Verdict tone.** "1 of 5 drops converted" is amber. To me, 295 k damage with 1 kill is red. I'd adjust the threshold (≤ 1/3 = red) and write "converted" in the singular.
13. **Site.**
    - The "ALBION RAGE / KITE SLICED" brand is still repeated inside the embedded report.
    - The old tabs still say "Caller's comp".
    - "Delete this session" shows up for any visitor. It asks for a password, but clutters the public page: show it only with `canDelete`.
    - The list card still has no comp, execution score or who won the trade.
    - → `apps/web/src/app/session-report.tsx`, `apps/web/src/app/batalhas/[id]/page.tsx`.
14. **App.** Nothing from item 10 of the top 10 went in:
    - there's no "Last fight → Open report" card;
    - there's no live counter of drops and calls (only the "Call recorded" badge);
    - "Recorders 7" against 3/3/3 still lacks the sentence that makes the count add up.

    → `apps/recorder/src/renderer/views/session.ts`.

### Scores per surface (1–10)

| Surface | Before | Now | Why |
|---|---|---|---|
| Summary / verdict | 2 | **8** | It exists, matches the JSON and has calls. Missing a red tone for low conversion. |
| Execution number (X of Y) | 3 | **9** | "53 of 62 · 3 excused" is consistent and explained. The per-drop chip is still %. |
| What to practice | — | **6** | The bullets are true, but the 1st is confusing, the 3rd doesn't link the cause, and pierce after the bomb and conversion are missing. |
| Blame in drop 05 | 3 | **9** | Clap blamed, followers cleared with a note. |
| Your calls | — | **5** | It exists and marks the missed call, but says "all ready" on the trade without Demon and doesn't link the missed call to the AUTO drop. |
| Enemy defenses | 1 | **4** | The model was fixed. The UI stays silent when there's nothing. |
| 2nd wave | 3 | **10** | Only with a reset. Gone from the demo. |
| Vocabulary | 4 | **6** | Contra-drop, enemies and out of sight went in. REFLECTAREA, Archa/Cravada, "vs âncora" and plurals remain. |
| **Report (overall)** | 6 | **8** | I already use it after CTA. Missing closing the Demon chain. |
| **Site** | 5 | **6** | Iframe solved and per-guild table. Repeated brand, public Delete and card without comp or score remain. |
| **App (caller)** | 6 | **6** | Clear toggles, but nothing of the "2 minutes": no link to the last report and no counter. |

**Caller verdict:** the shift from "lists" to "concludes" happened. If I made the call again today, the report would show me drop 05 right and the score right. What would still make me lose the next trade doesn't show up directly anywhere: I burned both Demons on a 5-enemy engage and went into the trade without them. Items 1, 3 and 5 above are the next round.
