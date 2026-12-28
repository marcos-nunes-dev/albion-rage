# Does Albion Rage work for every comp style?

For each style: how it plays, how it defends, what the app detects and how confidently, and what it still misses. The comp research is in [zvz-comps.md](zvz-comps.md) and the weapon roles are in [weapons-by-role.md](weapons-by-role.md).

> **Update (expert caller review, `caller-review.md`):**
> - the report now opens with a **fight summary** (did the drop convert?), **what to practice** and the audit of the **calls**;
> - when a middle group is late, the blame goes to **that group**, not to whoever landed at the usual time;
> - enemy defenses use **their own catalog** (Demon, Judicator, Knight, Hallowfall, Locus, Time Freeze…), not our comp;
> - "2nd wave" only with a reset (Assassin Hood/Royal); "off the spot" only if the player also missed the anchor's clump.

## How the app sees a fight (summary)

1. **Burst** = several players on the same side using their role's drop skill (the E, or the slot set in the comp) **with an effect on enemies** within `burstWindowSeconds` (3 s).
   - At least `burstMinPlayers` players, or 2 when there is a caller call nearby.
   - A skill that hit no one doesn't form a burst on its own; it counts as "used and missed" in its side's burst.
2. **Phase:**
   - our burst = **attack**;
   - our burst right after one of theirs = **counter-attack**;
   - both bursts together = **trade**;
   - only theirs = **defense**.
   - Our bursts in sequence (up to `waveGapSeconds`, 12 s) become **waves** (2nd wave = re-drop after a reset).
   - A **synced core** (4+ of our drop players firing within 2 s, one of them a CC; 5+ without) is a drop of its own: it
     splits a burst into a second wave (4 s after the burst's own core, or 3.5 s with no drop skill when it had none) or a
     **counter-drop** (players who had not fired yet, their engage opened after our core, up to 6 s). A core is never
     peel, and a kite drop is never split.
   - Their second dive 3.5 s+ later, 15 m+ away or on other players of ours, is an engage of its own.
3. **Drop evaluation:** each player in the comp's roles who was in the fight gets a status: on time, late, early, off the point, used and missed, didn't use, didn't use (position not seen), on cooldown, knocked down, dead (also when killed or knocked down before having 1.5 s free to act in it), mounted (riding in, riding back after dying, or got on after fighting), on a battle mount (fighting with the mount's spells, never "mounted"), supporting, hit not seen, out of sight or out of range. Only the first six count against the drop's accuracy; the rest are not the player's fault.
   - A burst of ours that was no synced drop and had no call is a **burst with no drop**: its damage shows, nobody is judged in it.
   - An **empty drop**: 4+ of the judged group's drop skills within 1.2 s aimed at one spot (15 m), with no fighting between the sides around them (no fight window): a phase of its own in the nearest engagement, showing who dropped; nobody is judged in it.
   - A CC's sync is judged by its press (cast), against the press of the CC that opened the drop: a Black Hole pressed with the call pulls about a second later by nature. Its landing still tells a chain.
   - A use is late by when it was used, never by when it landed: its press plus the skill's nominal cast time and hit delay (spells.xml `castingtime` + `hitdelay`, no cast speed; `cast-delays.json`), or its landing if sooner. A projectile's flight past that is not counted (distance is judged apart); a cast cut before it landed has no time. "Before the anchor" and a kite drop's deadline before its closer read the landing.
   - A use's effects are its own up to how long its skill keeps landing (game data: cast and hit delay, its areas on enemies, its channel; a Spirit Hunter's trail 4 s), never past its next cast. A use that landed only through that lingering part is timed by its press.
   - A CC landing while an earlier one still held the enemies, or up to 1 s after it let go (not on another pack), **chained** it: not late. Out of sync inside a chain counts from the end of the last CC.
   - A later CC of the drop's CC players that held 2+ of the drop's targets in place for 1 s or more (a tank's W root seconds after the E; one cleansed at once holds nothing) becomes the drop's time for everyone landing from its window on, when 3+ of the drop's other roles went in on it and the E's own window had fewer than 3 (else it is a drop in two waves, the second one late): "landed 0.3 s before X's CC, which held the pack", or late against that same CC, never against the E.
   - **Off the point** only when the point is more than `outlierMeters` (6 m) from the skill's real footprint (a circle by the game's area radius; a line or a cone from the caster toward the aim; direction unknown: around its middle, the generous reading), and the use covers less than half of the rest of the drop's targets (over the smaller of the two sets once 2 are shared: hitting more enemies is never less of the same pack).
   - **Another pack** (a late CC shown apart) is read the strict way, since on the pack it may be late: its area's middle more than 10 m from the point and most of its own enemies outside the drop. Excusing reads the footprint, blaming the middle (as reach: uncertainty never blames).
   - A use landing once their engage was on and hitting one of their divers is **peel** (shown apart), unless it killed one of the drop's targets, or it is a damage skill (not the CC role's) that hit 2+ of the drop's targets and more of them than divers: then it is still the drop's, in its score and never late for landing in their engage.
   - Only a CC that holds them in place (stun, root, pull, knockback, polymorph) chains. A silence holds no one: it only covers a CC landing in it before the first one that holds; after a CC let go, "enemies still silenced" extends nothing.
   - "Maybe on cooldown" also when the skill came back under 1 s before the window opened, or during the window: readiness is judged at the window's opening, and an uncertain buff only ever makes it a maybe.
   - One cast belongs to one drop: a missed skill is judged in the drop it was cast in, never again in the next wave.
   - Another weapon skill's CC (its area on itself, a child or a parent, or a line/cone) on 3+ of the drop's enemies (half
     the targets in a fight under 10 a side) counts as the CC player's drop use when on time; landing late it is a
     follow-up ("went in with", "followed up with") and the E's verdict stands. A helmet or armor CC is only said.
   - A miss cast 30 m+ (or twice the skill's reach) from the drop's point is **used it somewhere else**, not "used and
     missed" in this drop.
   - Reach that blames ("could have reached it", "did not react") reads the smaller estimate; reach that credits the
     larger. A defense whose reach the game data doesn't give judges only players near the caster ("reach unknown").
   - The enemy CC on one of ours ends at their own next skill (it had already ended), or at a cleanse.
   - A Great Arcane's Time Freeze on the drop's enemies is an error only when our drop skills landed on them while frozen; skills landing as they thaw were set up by it (timed from the thaw).
   - Timing is measured against the **anchor**:
     - it **closes** the drop (kite): everyone else lands before;
     - it **opens** the drop (clap/brawl): everyone else lands right after.
   - It also counts where each player aimed and how many targets they hit in common.
4. **Drop scoreboard:**
   - enemies hit;
   - how many the anchor caught;
   - knockdowns and kills up to 5 s after;
   - enemy defenses **burned before** (the bait worked) or **active** when the drop landed.
5. **Defense:**
   - each player with a defensive role (can have more than one: Demon + Guardian) reacts within the role's window, together with teammates (`minTogether`);
   - for everyone, the survival table shows potion, armor and boots used, who was knocked down and who died.
6. **Calls:**
   - the call skill of whoever called (marked when sending the fight) confirms a drop: "Confirmed" in the report;
   - the defense callers' skill marks the enemy engage.
   - They are strong evidence, never the truth: a drop without a call still counts as "Auto".

## Kite (Permafrost closes) — `kite.json`, `kite-sliced.json`

**How it plays:**
- pierce in cast (Damnation ~2 s) → Golem/Grovekeeper lock → ranged + melee bomb → Perma closes;
- then pull out and repeat when cooldowns come back.

**How it defends:**
- Demon, Dragonslayer and Locus before their drop;
- Judicator and Purity on impact;
- Guardian after, to clear DoT;
- Knight Helmet before their pull.

**What the app catches:**

| Caller's question | Detected? | How |
|---|---|---|
| Was it our drop? | ✅ high | Burst of E with effect + the call from whoever called (the call skill). With a call, 2 players are enough. |
| Was the order right? | ✅ | "Actual order" by each group's median; whoever landed before the previous group is **out of order**. |
| Did anyone land late? | ✅ | Δ anchor per player; the "too late" band is the 500 ms before the Perma. |
| Did the Perma sync? | ✅ (new) | A Perma landing > 700 ms after the first one is **late**. |
| Did they aim at the spot? | ✅ | Distance to the Perma's aim (or the center of the aims); direction only for directional skills and only for players running the app. |
| Did it convert? | ✅ (new) | Enemies hit, how many the Perma caught, knockdowns and kills within 5 s. |
| Did they have defenses? | ✅ (new) | Enemy defenses burned before the drop or active on impact. |
| Re-drop after reset? | ✅ (new) | "2nd wave" and the ↻ reset badge (Assassin Hood or Royal) on the player. |
| Defense against their drop | ✅ | Window per role, the "together" check and survival. Timed from where their dive landed (their engage skill's first effect, else 3+ of them hitting within 2 s), never from the poke that opened the burst; a defensive on time for the burst's opening is never early. |

**Limits:**
- The disengage (pulling out without losing anyone) only shows through deaths and knockdowns in the survival table; there is no "clean exit" metric.
- A kite with 2 groups (two Permas on different spots) only becomes a split drop if the caller marks two spots (corrections, currently off-screen).

## Clap (the pull opens) — `clap.json`

**How it plays:**
- Hand of Justice, Grovekeeper or Golem pull and clump the enemy;
- pierce and bomb land **on the clap spot** right after; the Perma closes.
- With bait: W or boots to burn defenses, then the real clap; Assassin Hood for a 2nd clap.

**How it defends:** Knight Helmet **before** the enemy pull and Purity to push out whoever dove in.

**What the app catches:**
- ✅ **Anchor = clap, "opens" mode:**
  - everyone else must land between the clap and +2.5 s;
  - whoever lands **before** the clap is "out of order" ("landed before the anchor: the drop starts with it");
  - whoever lands after the window is "late".
- ✅ **Synced clap:** the pullers must land together (700 ms).
- ✅ **"Clap caught N"** and **common targets** between each bomb and the clap's targets: did the bomb land on the clump?
- ✅ **Bait:** burned enemy defenses show in green before the drop.
- ✅ **2nd clap:** becomes a "2nd wave".
- ✅ **No clap** (the pull failed or was on cooldown): the drop opens on the first skill and the report warns "first skill (no anchor)".

**Limits:**
- The transformed **Golem** uses another spell (`ROCK_ELEMENTAL_SPLITTING_EARTH` in `drop.spells`) and needs to be **confirmed in a real capture**.
- Bait with **W or boots** without E doesn't become its own phase: it only shows through its effect, in the burned enemy defenses.
- The **enemy Knight Helmet** that cancels the clap shows as an active defense. The app doesn't yet say "the clap caught 0 because they had Knight".

## Brawl / dive (the tanks open) — `brawl-dive.json`

**How it plays:**
- tanks engage (stun, silence, Heavy Mace purge) → melee pierce → divers → Galatine;
- constant pressure: lots of **trades** and counter-attacks, few clean drops.

**How it defends:** Mistwalker to get out; Judicator and Oathkeepers on the engage; Guardian after.

**What the app catches:**
- ✅ **Anchor = engage, "opens" mode** (3.5 s window): grades the ~20 players who used to go ungraded when the anchor was the Galatine.
- ✅ **Trades and counter-attacks** classified.
- ✅ **Waves:** the brawl chains bursts, and the sequence shows as 1st, 2nd, 3rd wave.
- ✅ **Scoreboard** and enemy defenses spent before the Galatine.

**Limits:**
- In a long brawl, bursts up to 3 s apart become **one** big burst. Set `burstWindowSeconds` to 2 in this comp if the caller wants separate drops.
- With 100+ players and few recorders, **coverage** drops: many players end up "no coverage" instead of "didn't use". That's the right behavior (it doesn't blame players who weren't seen), but the caller needs more recorders.

## Small scale (5 to 20) — `small-scale.json`

- **How it plays:** a 1- or 2-player clap, plus pierce and damage; Bedrock as peel.
- ✅ **Minimum burst of 2:** a 4-person drop is detected.
- ✅ **Bedrock as a defensive reaction:** the E pushes the enemy dive away, graded in the 0 to 2 s window.
- **Public list:** every real fight goes in, including 5v5: 4+ players fighting on each side, 2+ deaths. It goes in right away as "unconfirmed" and is checked against the official killboard, which takes hours (the recorded deaths themselves, found as kill events or as the victims dying at those moments in the guilds' official battles; official fame of 300k+).

## Generic ZvZ — `zvz-generica.json`

- **What it's for:** analyzing without knowing the comp, or analyzing the enemy.
- ✅ **"Opens" mode with anchor = CC:** pierce has its own window from −2.5 s to +1.5 s, because in kite it comes before and in clap it comes together.
- ⚠️ **Generic order:** it's an assumption. For a real execution grade, the caller should use their group's comp. The generic one works well for **detecting** drops, defenses and the scoreboard.

## Bomb squad (flank)

- ❌ **No party or sub-group in the comp:** the 3 to 5 flankers join the same burst as the zerg. When they land separately (> 3 s), they become their own burst of a few players and are only detected if there's a call or if they are ≥ `burstMinPlayers`.
- **Next step:** `role.party` or `match.players` (names of the squad's players).

## What applies to all of them

**Works well:**
- drop with effect;
- order;
- timing against the anchor;
- aim;
- who didn't use or was on cooldown, kept apart from who was knocked down or out of sight;
- scoreboard;
- our own and enemy defenses;
- waves.

**Depends on how many are recording:**
- coverage;
- aim direction (only for players running the app);
- damage only one side saw.

With recorders **on both sides**, the battles merge into one and the report is complete.

**Needs calibration with real fights:**
- defense windows (the model's numbers are first guesses);
- `followWindowMs` for clap and brawl;
- the Golem spell;
- how long each enemy defense stays active (the catalog has one per defense: the Demon 6 s, the Hallowfall invulnerability 1 s, the Time Freeze 2.5 s).
