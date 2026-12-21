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

Since 2026-12-12 the style is **one sum of clues**, in log-odds of "on a count" (`styleOdds` in
`packages/analysis/src/styles.ts`). No clue decides alone and there is no "borderline" any more: a sum of 0 or
more reads counted, below 0 uncounted; mixed when guilds read clearly opposite ways. The old if-ladder (2+ drops
together, damage share and contrast cut-offs, "drops over 55% of the time = brawl", the bigger half in between)
flipped 7 of 26 fights over two days of small fixes and got three counted fights wrong.

The clues, for our side (and for each guild that really fought: 3+ damage players, 20k damage, 15% of the side's):

| Clue | What it measures | Weight |
|---|---|---|
| **E rhythm** (`eRhythm`) | Around each E cast of our damage players that are no tank (casts from 5 s before the fighting to 5 s after), the E of the others **within 2 s** against those **2-10 s away**, scaled to the same length. A count lands together and leaves the seconds around empty; a brawl fires each E when it is back (about 1). Tanks stay out: a brawl comp's tanks engage in the same second too. Only the E cast itself, not the spells of its family (a Spirit Hunter's charges repeat it). | the strongest: 2.5 × log(rhythm / 3.2), at most ±4, counted from 8 E seen, in full from 15 |
| **Concentration** | Contrast of the drops together (damage per second in them over outside; their damage includes what the E left on the ground) | log(contrast / 2.2), at most ±1.5; no drop together at all: −1 |
| **Call by key** | Our bursts confirmed by the caller's dedicated key | +0.5 each, at most +1.5 |
| **The sender's mark** (app, "Como foi o call?") | "Sem contagem (brawl)" or "Com contagem" (before 0.14.0: a caller picked on purpose, the only way to name one); naming who called ("Quem callou") is no mark; marks of one side that disagree cancel | brawl −2, caller +1, times how unclear the rhythm is: in full when the rhythm says nothing, none once it reaches the measured range of its style (5.3 for a count, 1.4 for a brawl); small and medium fights only (in a big fight a guild has parties of different styles) |

Measured on the labelled small and medium fights of 2026-12-10/12 (two guilds: a brawl comp, a perma comp, a
meteor comp): the rhythm was 0.6-1.4 in every brawl and 5.3-29 in every count; all 17 read right, and none is
turned by a wrong mark (a clear fight keeps its style; an unclear rhythm is settled by the mark). The sample is
small and comes from two guilds: the daily audit compares the rhythm with what senders mark to keep calibrating. 2026-12-15: a
guild that plays on a count marked brawl on a fight with a 5.7 rhythm over 389 E and 38 of 64 drops together, and
the flat −2 turned it; the mark now fades as the rhythm gets clear.

A **drop together** (the bursts judged as drops, below) is still read burst by burst: several burst players
(40% of the dealers that are no tank, at least 3, at most 4) firing the skill **within 2 s of each other**, with
the areas concentrated (80% within 12 m, over the drop or its synced core alone) or a crowd in the burst (twice 40% of all our damage players, tanks
included, at most 8), or confirmed by a call (the
dedicated key, or a call skill that is not the caller's E: their E is their own damage or engage skill, cast
whenever it is back in a brawl). Reading the style and judging a drop are separate: the style picks the lens,
the drop together decides who is judged.

**Mixed** is when guilds read clearly opposite ways (each at least 1 in log-odds): players take their guild's
style. A bomb squad inside the same guild cannot be separated automatically: the reader picks "Mixed" and marks
it in Setup.

**Too little to infer** (fewer than 3 damage players, or less than 20k damage seen): what the senders marked,
else counted (the old behavior), and no drop is judged on the style alone.

Healers, support (by weapon) and a battle mount's rider are read as what they already are, in both styles.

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
  by the share of our damage done by counted players (mixed between 15% and 85%). The share is over the damage
  of the players read by a rhythm: one with too few E seen is not "brawl" but unknown, and takes their guild's
  reading (judge on data, never on its absence). The sender's mark does not move a big fight's side.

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

Small and medium fights read the side's E rhythm without the spot (above): in a party of up to 20 everyone
fights in one place, and the spot only removed signal there.

The selector shows the reasons, for example: "ritmo da E: 9,1x mais E juntas do que em volta (31 E de quem não
é tanque)", "3 de 10 drops nossos com 4+ jogadores juntos", "os drops juntos ocupam 32% do tempo de luta e
concentram 49% do nosso dano", and "estilo informado no envio" when the sender's mark moved the reading (who
marked is never shown).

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
- **Silences and Demon reflect** (`side-feats.ts`): a silence counts once per enemy per use, only when it landed
  (the silence effect showed on the player; the CC on players, never the mob variant: game-data `player-cc.json`);
  the Demon Armor's reflect (`HealthUpdate` origin 6, `REFLECTAREA*`) is credited to the Demons of that side whose
  channel pulsed in the last 6.5 s, split evenly when several (`-2` = none seen). The overview, the role duel and
  each drop/defense show both sides and who.
- **Fronts** (`phases.ts frontsOf/splitFronts`): in an alliance, each guild of ours with 3+ players dropping on its
  own caller has its own drops, each timed from its own first skill; guilds opening within 0.7 s dropped on one call
  and stay one drop. A front's drop judges only that front; another guild's drop shows with nobody judged. A few of
  another front (under 3) with damage of their own (3+ enemies hit, or a kill) is a phase of its own, nobody judged.
  Their side is never split.
- **Held by the enemy's CC** (`control.ts`, `evaluate/common.ts heldBy`): a stun, silence or polymorph (the players'
  duration, a cleanse ends it) covering the window (under 1.5 s free; the window is at least the 3 s to get in) is
  "Sob CC", not graded; a recorder's key refused while held is "Cast cortado"; held for part of it, the CC is said
  with the verdict. The player page's "Sob CC" and "Morreu sob CC" read the same CC.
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
