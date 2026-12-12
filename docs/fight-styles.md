# Fight styles: counted, uncounted (brawl) and mixed

The report was built for **counted** fights: the caller counts, the team drops together, and the analysis judges each
drop (who used it, when, where, who died). Many guilds play **without a count**: brawl, the team goes into the
middle of the enemy and hits whoever is weakest until they die. And big fights mix both: a brawl front, a bomb
squad and a counted clap front, from different guilds of the same alliance.

Judging a brawl as drops is worse than not judging it at all: in the 12/01 fight (Sandmount Ascent, 13 x 35, brawl
comp) the report showed 25 "drops" and 65 "did not use", and the real question ("why didn't we get kills?") only
came up in a manual analysis: damage was spread across 32 targets (15 per 5 s slice, the main one taking
19% of the damage), almost 2/3 of it on plate and leather, and their healing was double our damage in every window.

## The idea

1. The server **always computes both readings** for every player: the drop reading (today's) and the
   brawl reading (new), and stores both in the report.
2. It **infers the style** of each ally and of the fight (counted, uncounted or mixed) and says why.
3. The report opens in the inferred style. A selector switches instantly (nothing is recomputed on the server).
4. In mixed fights, a **Setup** tab says who played each style and in which group, by guild or by
   player. It comes pre-filled from the inference; the reader only corrects it. The change stays in the browser of
   whoever made it and in the link (so the right setup can be sent to the guild).

Nothing changes in the recorder app or the database: no launcher flag, no migration.

## How each style is read

| Mode | Tabs | What is judged |
|---|---|---|
| Counted | Overview · Drops and defenses · Players · Comps · Events | Same as today: each drop, each defense |
| Uncounted | Overview · **Brawl** · **Defenses** · Players · Comps · Events | How we attacked (brawl) and how we defended (their engages) |
| Mixed | Overview · Drops and defenses · **Brawl** · Players · Comps · Events · **Setup** | Each group through its own lens |

The **Brawl** tab, per group (in uncounted fights, just one group: our whole side):

- **Damage × healing**, window by window: the group's damage against the healing of their whole side and against the
  damage the group took. Shows where we turned it (damage above healing) and where healing won.
- **Focus**: how many targets were being hit at the same time (per 5 s slice), how much of the damage went to the
  main target of the slice, damage by armor (cloth, leather, plate) and the most-hit targets: damage taken, healing
  received, whether they died.
- **Their healers**: how much each enemy healer healed and how much damage they took from the group.
- **Near-kills**: enemies the group brought below 30% health who came back (healed) or died.
  This is where just one more player on the same target was missing.
- **Presence**: for each player, how much of the fight they spent hitting, damage per minute of fight, time away
  from the action, how much of the damage went to cloth and how many targets it was spread across.

In the **player modal**, brawl players lose the drop blocks and notes (there were no drops for them) and
get the brawl ones: presence, focus, damage on cloth. The drop skill (the E), which in counted mode is
"held for the call" and never counts as idle, starts counting: in a brawl it is damage like any other skill.

## How the style is inferred

The analysis already finds our "drops" (bursts of big skills). In a long brawl it also finds bursts
of 4 players by chance, so counting drops is not enough. What separates the styles is **where the damage lands**:

- **drop together**: a burst of ours where several burst players fired the skill (40% of the fight's damage
  players, at least 3 and at most 4 required) **within 2 s of each other**, with the areas concentrated (80%
  of them within 12 m) or twice the required players in the burst, or confirmed by the call of whoever called
  it (the dedicated call key, or a call skill that is not their E, marked when sending the fight: the caller's E
  is their own damage or engage skill, cast whenever it is back in a brawl, so it never confirms a drop alone). The time is what tells a brawl team diving one spot (the
  same 12 m, but each E as they arrive, over 6-13 s) from a count (the core lands in a second or two; a perma
  comp's tanks open a little ahead and its follow-ups come after, so the 2 s only applies to the required few).
  The required few are damage players, not tanks (40% of the dealers that are no tank): a brawl comp's tanks
  engage in the same second too (hammer, polehammer, heavy mace), then its dps arrive one by one;
- **concentration**: the share of our damage that landed in drops together, compared with the share of fight time
  those drops take up.

Counted, damage stacks in the drops: 60%+ of the damage, and at least 1.9 times the share of time. Uncounted,
the share of damage in drops stays close to the share of time (below 1.8 times) or is small (under
35%). Calibrated on real fights:

| Fight | Comp | Drops together take up | Damage in them | Result |
|---|---|---|---|---|
| Frostseep Crevasse, 35 players | Kite | 42% of the time | 89% | counted |
| Frostseep Crevasse, 64 players | Kite | 36% | 85% | counted |
| Sandmount Strand, 107 players | brawl | 28% | 49% | uncounted |
| Sandmount Ascent, 48 players | brawl | 18% | 25% | uncounted |
| Skysand Ridge, 68 players | Demon (brawl 40) | 16% | 35% | uncounted, **borderline** |
| synthetic drop fight (tests) | Kite | 29% | 93% | counted |

**Mixed** is when groups played in opposite ways: each guild with 3+ damage players is read on its own, and
two guilds read the opposite way make the fight mixed (players take their guild's style). A bomb
squad inside the same guild cannot be separated automatically: the reader picks "Mixed" and marks it in Setup.

**Borderline** (between the two thresholds) is decided by the bigger half (half or more of the damage in drops: counted)
and the selector warns "detected, borderline". **Too little to infer** (fewer than 3 damage players, or
less than 20k damage seen): stays counted, which is the old behavior, without the "detected" badge.

Healers and support (by weapon) are read as what they already are, in both styles.

### Big fights (25+ damage players of ours)

The rules above count players in a burst, and in a zerg that breaks: with 30 to 90 of ours fighting, every
burst has 8+ of them using the E on their own cooldowns, and tight groups of 6 to 12 (10 m, 2 s) turn up by
chance. The old rule ("twice the needed players is a drop however wide", the need capped at 4) marked every
burst a synchronized drop: a simulated 40-a-side brawl, and all five real 170-240 player fights of 2026-12-10,
read "90-100% of our damage came from groups dropping together".

So a big fight is read by the **rhythm of each player's E**, which scales with the fight's size:

- around each E use of our damage players (where it was aimed, else where the caster stood), count our other
  E uses **in the same spot (10 m) within 2 s**, and the ones **in the same spot 2-10 s away**, scaled to the
  same length (the chance of landing together given how many are using the E there and then);
- a brawler uses the E when it is back: about as many land with them as around them. A group that holds the E
  for the call lands together and leaves the spot empty around it;
- each **weapon group** (3+ players) reads counted when its E lands together **4 times or more** what the spot's
  rhythm explains; a weapon of one or two by the player's own rhythm (4+ uses seen); a player in a brawling
  group whose own rhythm is 1.5 times the line still reads counted (a Damnation staff dropping with the
  perma squad);
- a **drop** is a tight group (4+, 10 m, 2 s) of the players read counted; the fight is counted, mixed or brawl
  by the share of our damage done by counted players (mixed between 15% and 85%, borderline within 5 points
  of either line).

The control is taken in the same spot a few seconds apart, so a moving zerg weighs the same on both sides:
the brawling players of the same blob stay low. Measured:

| Fight | Rhythm of the brawling groups | Rhythm of the counted groups | Result |
|---|---|---|---|
| simulated brawl, 40 / 60 / 100 a side | 0.9-2.6 | none | brawl |
| simulated count, 40 / 100 a side | none | 190-550 | counted |
| simulated mixed (one guild counted), 40 / 100 a side | 0.9-2.1 | 25-54 | mixed (44-47%) |
| real, 171 players (Rift Glaive, arcane, mace brawl) | 1.5-2.3 | 4.6-6.5 (perma, bombs, Wailing Bows) | mixed, borderline (84%) |
| real, 186 players, same alliance | 0.1-3.3 | 7.3-11.3 | counted (92%) |
| real, 206 players (Bedrock, arcanes brawl) | 0.6-3.8 | 9.7 (perma) | mixed (49%) |
| real, 213 and 237 players (bow squads of 13-18) | 1.6-3.2 | 5.0-13.5 | counted (91%, 89%) |

Small and medium fights keep the burst rule above (it was calibrated there and reads them well).

The selector shows the reason, for example: "10 of our 25 drops with 4+ players together (average of 4.0 per
burst); drops together take up 18% of the fight time and hold 25% of our damage".

## Which bursts are judged as drops

The same reading that sets the style (`styles.ts readDrops`) decides which of our bursts are judged
(`evaluate.ts judgeDrops`, since 2026-12-10.100):

- **judged**: a burst confirmed by a call of ours (key, or a call skill other than the E), or a synced drop (the rules above) of our call's group: 2+ of
  the group among who dropped together, or a CC of the group in it. The drop records who dropped together
  (the page's "Grupo junto" reads it);
- **another group's drop**: a synced drop where our call's group was not (another guild, another caller):
  shown, nobody judged;
- **burst with no drop**: any other burst (not synced, no call), and every burst of a fight too small to read
  (weak): its damage shows, nobody is judged, it does not count in the accuracy.

The drop's anchor (and its bulk) is always a CC of the judged group, never another guild's tank. The fight's
drop accuracy leaves out whoever is read without a count, in a brawl fight too.

Inside a judged drop:
- **order between groups** is read by the effect and by the cast (a skill cast first whose hit lands later is no
  inversion), with 650 ms of tolerance; an inversion blames one side only: the group that landed after, unless
  the fight's own timing shows the other group ran early more than the first ran late;
- **a CC landing while an earlier CC still holds the enemies** (its longest CC, from the game data) is chained,
  not out of sync; two displacements (pull, knockback) must still land together;
- **did not use it, but no recorder saw where they were**: its own status ("Não usou (posição não vista)"),
  said, not graded; a weapon no recorder saw is never judged.

## Reading details

- **Tabs**: in uncounted the order is Overview, Brawl, Defenses; the phases tab is renamed
  Defenses and shows only their engages (and the trades, which include their engage). The "Fight pace" chart
  stops marking our "attacks". Switching mode resets the chart to the whole fight.
- **Header**: counted, drop skills used, phases and coverage (as before); uncounted, damage × their healing,
  their engages and coverage; mixed, drop skills used (only from counted players), damage × their healing
  and coverage.
- **Brawl tab**: counts only what landed in the fight windows (both sides trading damage), so the total can
  be smaller than the header's; the text says so.
- **Effective purges and cleanses**: a purge counts only when it took a buff off an enemy, a cleanse only when
  it took a CC or a debuff off an ally (conditional `CLEANSE_EFFECT` / `PURGE_*_EFFECT` hits in the recording),
  never every cast of the skill. The overview shows them per side with who did them.
- **Link**: `?modo=contagem|brawl|misto` picks the mode and `cfg0=...` (per fight on the page) carries the
  setup. The "Copy link with this setup" button builds both.

## Adversarial review: where this can go wrong

### Fight size

- **5x5, 7x7**: few burst players, so "4+ together" would be impossible. The minimum is relative (40%
  of burst players, at least 3). With fewer than 3 damage allies, it does not even try: it opens counted and says
  the fight is too small to infer. The Brawl tab is still available (in a 5x5 focus matters even
  more).
- **20-40 (the usual)**: the calibrated case (real fights with a drop comp and the 12/01 brawl one).
- **100-300, several fronts**: each guild is read on its own, so a bomb guild next to a brawl guild
  shows up as mixed, each with its own lens. Groups come by guild and can be renamed and
  re-split by player in Setup (front A, front B), including a bomb squad inside the same
  guild. Each front needs someone recording: the Brawl tab warns when there is only one recorder.
- **Report size**: damage per target is stored per 5 s slice, only in fight slices, without small
  hits (under 300). Measured on real fights: 3 KB (35 players, 10 min), 12 KB (64 players,
  23 min), 19 KB (48 players, 20 min). A 300-player fight should land at a few hundred KB, little
  for a page that is already over 1 MB.

### Styles and comps

- **Kite (engage/disengage)**: counted (the engage is the drop). It should come out counted; if the team kites
  without dropping together, the report will show brawl, which is exactly what happened.
- **Clap (pull + bomb)**: the pull is setup, the bomb is the synchronized drop. Counted.
- **Brawl with an opening "drop"**: the first engage can be synchronized and the rest not. A single synchronized
  drop is not enough (it needs 2+), and the share of damage in drops stays low: brawl.
- **Generic comp, no caller**: with no session signal, the inference uses only the damage pattern. It works (that is the case
  of 12/01).
- **Isolated bomb attack in a big brawl**: the bomb squad is counted, the rest brawl: mixed.

### Recording

- **Only one recorder, in the backline**: melee hits on enemies off screen are missed, so melee focus and
  presence are underestimated. The Brawl tab shows coverage and warns when there is only one recorder.
- **Enemies barely seen**: their healing is underestimated (the damage × healing comparison leans in our favor).
  The text says "healing seen".
- **Two sessions from the same side in the same battle**: the battle merges the recordings and computes once; the
  inference uses all of it.
- **Both sides recording**: each session belongs to its own side; the public battle belongs to the side with the most
  recorders, as today.

### Reading

- **Slice picked on the chart**: the Brawl tab follows the slice (the data is per 5 s slice).
- **"Problems and warnings only"**: in brawl, drop "problems" do not exist for brawl players; the
  filter ignores those players' drops.
- **Old reports** (without both readings): no selector, everything as today.
- **Password-protected sessions**: nothing changes (the public part stays out).
- **Wrong setup sent by link**: it only changes what the person who opened the link sees; the stored report does not
  change.

## Out of scope for this delivery

- Saving the setup as the default for everyone (would need a column and caller permission). The link
  already carries the setup.
- Splitting fronts automatically by map position: groups come by guild and are adjusted by hand.

## Independent code review (before asking for approval)

A separate reviewer read the branch looking for defects. They found 11; none was a crash or XSS (every
player name, guild, typed group and link parameter is escaped). All were fixed:

- a small guild, or one that barely fought, turned the whole fight mixed: now a guild only decides with 3+
  damage players, 20k damage and 15% of its side's damage, and needs 2+ drops together of its own to be read
  as counted;
- near-kill: a target healed only halfway stayed "low" forever and inherited a death from minutes
  later; now it counts as saved after 15 s out of danger, and the death only counts up to 15 s after the
  lowest point;
- who hit the target before the near-kill was searched for across every hit of the fight for each case (slow in a
  300-player fight): now per target, in time order;
- "Presence" counted the recorder's dead time: it now removes the dead and out-of-sight slices;
- "Damage × their healing" in the header lost the healing of enemy healers nobody hit in the slice;
- a phases filter hidden by the mode switch stayed active; it now resets to "All";
- the arrow keys opened hidden tabs;
- "Problems and warnings only" emptied the Setup table;
- typing a group name redrew the table under the cursor;
- setups coming from the link or the browser are now validated (known mode and style, short group);
- a brawler's idle drop skill now produces the note in "Points of attention" (only in the brawl reading),
  without comparing it against an average that does not include it.

## Mixed fight: the warning at the top

When the analysis infers a mixed fight, the report opens with a warning at the top of the battle: which guilds
were read as counted and which as uncounted, which were seen too little for the analysis to read on its own, why
Setup matters (brawl players marked as counted get charged for drops they never did; drop players
marked as brawl disappear from the drop tables; the analysis splits by guild, so a bomb squad inside
a guild or a front made of several guilds is only right if it is marked) and what to do (open
Setup, check each guild, change the players who played differently, name the groups and send
the link with the setup). "Already checked" collapses the warning into one line.

## What the big 12/01 fight showed (255 players, Battlebrae Plain)

- **Duplicate battles**: the game server only arrives when the recorder enters the map; the parts saved
  later, on the same map, came without a server, and without a server the fight was never merged into the battle that already
  existed. Each re-analysis of the session (recordings arrive bit by bit) created a new battle, and the old ones
  stayed listed, empty. Now the missing server comes from the other parts of the same recorder on the same
  map, the battle the session was already in is reused, and a battle with no session leaves the list.
- **Killboard region**: the same name exists in other regions (a different player). The region is only accepted
  when the player found is in the guild the recording saw.
- **Guilds barely seen**: with only one recorder, the biggest guild on our side was seen 7% of the time; it does not
  decide the style and the warning says it needs checking.
- **Size**: this fight's report has 2 MB of data and the page 5.6 MB, but it is sent compressed (0.9 MB).
