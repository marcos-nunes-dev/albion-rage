# ZvZ comps — meta, drop sequence and what to measure

Reference for the comps in `configs/comps/*.json`. Since 2026-12-04 only the automatic one (`zvz-generica.json`) is used on submitted fights; the others remain for old sessions and for the CLI's `--comp`. This document separates three kinds of information:

- **[data]**: taken from the game's `spells.xml` (`packages/game-data/generated/raw/`) or from real battles in the official API. Reliable.
- **[guide]**: taken from guides and forums (sources at the end).
- **[guess]**: our own inference, mainly the windows in ms. Needs to be calibrated with the caller after the first real test.

Weapon and item IDs are base names, without tier or enchantment (`T8_2H_AXE_AVALON@3` → `2H_AXE_AVALON`). All of them were checked against `items.json`, and the test `packages/analysis/test/comps.test.ts` fails if any name doesn't exist.

---

## 1. What guilds are running (battles from 11/23 to 11/28/2026)

**How it was done:** I listed the week's highest-fame battles at `gameinfo.albiononline.com/api/gameinfo/battles?range=week&sort=totalfame`, which are the same ones shown on albionbb.com/battles. Then I downloaded each one's kill events (`/events/battle/{id}`), which include the gear of the killer, the victim and the participants. The sample has **21 battles and 5,487 unique loadouts per battle**. All of them had between 88 and 420 players and between 30 and 240 M fame.

Battles inspected: 1484754734 (TIMBA×CURE, 240M), 1483915344 (CURE×OOPS), 1485650631 (EAZYY×B0LA×MOZZY, 420 players), 1484364232 (EAZYY×B0LA), 1485648973 (CURE×TIMBA), 1484472155 (SIEG3×GDD), 1485288651 (OOPS×TIMBA), 1484342644, 1484495909, 1483635922, 1484481215 (P0TI/ROTA/TSV/GOOP), 1485391944, 1484852287, 1484481454 (11S×HORD4), 1484415893 (OOPS/NASTY/MOZZY), 1484801940 (MOZZY×NASTY), 1484425274 (HU3BR/GDD/DBLK), 1484078789, 1485352538 (GDD×Grngo), 1485722528 (NASTY/MOZZY/DBLK, opened on albionbb), 1485750648 (KETA×TIMBA).

**Most used weapons (sample total):** Hallowfall 553, Longbow 403, Galatine Pair 280, Realmbreaker 198, Permafrost Prism 197, Oathkeepers 182, Spiked Gauntlets 177, Heavy Mace 175, Bloodletter 144, Wailing Bow 143, Earthrune (Golem) 127, Mace 126, Dawnsong 121, Damnation 109, Arcane Staff 104, Spirithunter 101, Witchwork 100, Polehammer 96, Bedrock Mace 96, Lifecurse 92.

**Helmets:** Assassin Hood 784 (well ahead), Soldier 233, Cleric Cowl 182, Royal Hood 93, Guardian 77, Knight 70, Judicator 56.

**Armors:** Robe of Purity 210, Dragonslayer Jacket 209, Judicator 193, Assassin Jacket 158, Guardian Armor 124, Soldier Armor 108, Royal Armor 100, Mistwalker 88, Royal Jacket 84, Demon Armor 81, Cleric Robe 66.

**Two styles show up clearly:**

| Style | Guilds/alliances | Weapon signature | Armor signature |
|---|---|---|---|
| **Kite / ranged + pierce** | NASTY, MOZZY, EAZYY, GDD, OOPS, B0LA, P0TI, HU3BR, HORD4, 11S, TSV | Longbow, Wailing Bow, Permafrost, Realmbreaker, Spirithunter, Lifecurse, Damnation, Witchwork, Occult, Earthrune, Bedrock, Polehammer, Energy Shaper | Robe of Purity, Dragonslayer, Judicator, Demon; Assassin Hood + Soldier/Knight Helmet |
| **Brawl / dive melee** | CURE, TIMBA, SIEG3, KETA | Galatine Pair (the most used in these guilds: 16 to 23 per battle), Hammer 1H, Heavy Mace, Mace, Demonfang, Bloodletter, Bridled Fury, Infernal Scythe, Dreadstorm, Nature Staff | Royal Armor, Soldier Armor, Guardian Armor, Mistwalker, Hellion; Assassin Hood |

Hallowfall is the standard healer in both styles (7 to 21 per alliance). The two rows above describe the big guilds and mix whole alliances. A specific party may play a different comp.

---

## 2. Mechanics of defensive and cooldown items [data]

The values below come from `spells.xml` and correct some common beliefs. Demon Armor, for example, **does not give invulnerability**.

| Item (ID) | Spell | What it does | When to use |
|---|---|---|---|
| Demon Armor (`ARMOR_PLATE_HELL`) | `REFLECTAREA` (CD 40s) | Channels for about 6s a 7 m aura (up to 9 allies) that **reflects 50% of the damage** taken by allies. The wearer loses 37% resistances. | A little **before** the enemy drop lands. Several Demons together punish their bomb. |
| Judicator Armor (`ARMOR_PLATE_KEEPER`) | `FORCESHIELD` (CD 50s) | 7 m dome for 8s (10 allies) that increases resistance and healing received. | When the enemy bomb starts or right before. |
| Guardian Helmet (`HEAD_PLATE_SET3`) | `EMERGENCY_SHIELD` (CD 30s) | **Removes DoTs** from up to 10 allies within 5 m and gives a shield, bigger below 40% health. | **After** the impact (clears Damnation, Perma, fire, etc.). |
| Knight Helmet (`HEAD_PLATE_SET2`) | `DISRUPTIONIMMUNITY` (CD 25s) | Immunity to displacement and slow for 5s for 10 allies within 5 m. | **Before** the enemy pull (HoJ, Camlann, Witchwork). It's the anti-clap. |
| Cleric Robe (`ARMOR_CLOTH_SET2`) | `LIFESAVIOR` (CD 45s) | Stays armed for 1.5s. If it takes damage in that time, it gets 3s of **invulnerability** and +20% damage/healing. | 0 to 1.5s before the impact. Very timing-sensitive. |
| Robe of Purity (`ARMOR_CLOTH_AVALON`) | `CASTBUBBLE` (CD 40s) | 5s aura that pushes enemies 12 m. The wearer becomes immune to displacement. | Against dives and against clap. |
| Dragonslayer Jacket (`ARMOR_LEATHER_DRAGON`) | `IMMUNEAREA` (CD 40s, cast 0.6s) | 5.5 m area for 6s. The wearer, while inside it, **can only be hit by someone who is also inside** (`IMMUNEAREA_SEA_EFFECT_SELF` goes to the wearer alone; allies in the area only get the marker that lets them hit him): a personal defensive. | Against a ranged or long-range drop, before the impact. |
| Mistwalker Jacket (`ARMOR_LEATHER_FEY`) | `MIST_WALKER` (CD 50s) | Invisibility and invincibility for 5s for allies within 7 m. Attacking breaks the effect. | To escape a bomb or to reset. |
| Knight Armor (`ARMOR_PLATE_SET2`) | `WINDWALL` (CD 40s) | Channels a wall that blocks projectiles for about 7s. | Against ranged kite. |
| Assassin Hood (`HEAD_LEATHER_SET3`) | `SUMMONER_CD_REDUCTION` (CD 40s) | **80% cooldown reduction for 3s.** | Right after the E, to **drop again**. It's the most used helmet in the meta. |
| Royal Jacket (`ARMOR_LEATHER_ROYAL`) | `ROYAL_BANNER` (CD 50s) | +50% cooldown reduction and +30% attack speed for 7s for 10 allies within 5 m. | Second drop wave. |
| Locus (`2H_ENIGMATICORB_MORGANA`), E `VOID` | | +30% resistances for dismounted allies, channeled for 5s. | When the enemy drop is about to land. |
| Enigmatic (`2H_ENIGMATICSTAFF`), E `INVULNERABILITY` | | 240 shield for 2s in a 6.5 m area. | Immediately before the impact. |
| Oathkeepers (`2H_DUALMACE_AVALON`), E `BLESSED_MACES` | | 400 shield for 5s on allies. | On the brawl engage or on the enemy bomb. |
| Hallowfall (`MAIN_HOLYSTAFF_AVALON`), E `DIVINE_JUMP` | | Jump with 1s of invincibility, knockback, healing and a buff for 3 allies. | To reposition and heal after the impact. |

**Pierce in the code [data].** "Resilience penetration" no longer exists as a weapon stat: in `spells.xml` it only shows up as an affinity trait (`PASSIVE_TRAIT_RESILIENCE_PENETRATION`), and the wiki and the Dragonfire notes confirm it was zeroed on weapons. So here "pierce" means the **E that lowers the target's defense**:

- **Lowers resistance:** Shadowcaller −30% (`MAIN_CURSEDSTAFF_AVALON`), Carving Sword up to −20% in stacks (`2H_CLEAVER_HELL`), Damnation −18% with a **2s cast** (`2H_CURSEDSTAFF_MORGANA`), Dreadstorm Monarch −18% (`MAIN_MACE_CRYSTAL`), Crossbow −15% with a 2s cast (`2H_CROSSBOW`), Spirithunter −12%/−16% (`2H_HARPOON_HELL`).
- **Lowers max health:** Incubus −20% (`MAIN_MACE_HELL`), Realmbreaker −15% for 5s (`2H_AXE_AVALON`), Galatine −10% for 7s (`2H_DUALSCIMITAR_UNDEAD`), Tombhammer −10% with a 2.48s stun (`2H_HAMMER_UNDEAD`).
- **Removes defenses:** Lifecurse (`MAIN_CURSEDSTAFF_UNDEAD`) **purges buffs and blocks shields** for 3.8s. It's the anti-Guardian/Enigmatic. Heavy Mace (`2H_MACE`) and Arcane Staff (`MAIN_ARCANESTAFF`) purge and silence.

**CC/pull [data]:**

- **Pull:** Hand of Justice (pull + 0.8s stun, `2H_HAMMER_AVALON`), Camlann (pull with a 1.2s delay + stun, `2H_MACE_MORGANA`), Witchwork (black hole, `MAIN_ARCANESTAFF_UNDEAD`), Glaive (`2H_GLAIVE`) and Deathgivers.
- **Stun:** Grovekeeper 2.5s with 1s of invincibility (`2H_RAM_KEEPER`), Great Hammer 2.35s (`2H_HAMMER`), Polehammer 2.7s, Truebolt 3.2s, Great Arcane 2.5s (makes the target **invulnerable**, so it's for freezing their bomb, not for dealing damage), Mace 1H 1.8s and Permafrost 1s with big damage (0.7s cast).
- **Push:** Bedrock throws a diver 18 m away (it's peel).

---

## 3. Archetypes

### 3.1 Kite (engage/disengage, "hit and run") — `configs/comps/kite.json` and `kite-sliced.json`

- **Goal:** go in, spend the E's in one package, get out before the counter-attack and repeat when cooldowns come back. Wardergrip's guide describes it like this: one side engages, burns its cooldowns and backs off, and the other side counter-engages while the first one backs off [guide].
- **Size:** 20 to 60 per zerg. It's the dominant style of the big alliances in the November data [data].
- **Roles and weapons:**
  - Engage: Earthrune (Golem), Grovekeeper, Hand of Justice, Polehammer.
  - Pierce: Lifecurse, Damnation, Spirithunter, Realmbreaker, Shadowcaller, Carving.
  - Ranged: Wailing Bow, Longbow, Energy Shaper, Mistpiercer, Dawnsong, Siegebow.
  - Melee bomb: Spiked, Rift Glaive.
  - Anchor: Permafrost.
  - Peel: Bedrock and Occult.
  - Support: Witchwork, Rootbound, Great Arcane, Locus.
  - Healing: Hallowfall, Blight, Fallen.
- **Drop sequence:** the 20-man group described on albiononlinegrind engages with Earthrune + Grovekeeper + Perma + pierce, and the Knight Helmets protect that engage [guide]. Suggested sequence:
  1. pierce: the Damnation's 2s cast starts about 1.5s earlier;
  2. Golem/Grovekeeper lock;
  3. ranged and melee bomb go in together;
  4. the Perma closes, ≥ 400–500 ms after everyone [guess].
- **Anchor:** Permafrost (1 to 4 players).
- **Defense:** after the drop comes the disengage, and the defenses hold off the counter-attack.
  - Demon / Dragonslayer / Locus: before their drop.
  - Judicator / Purity: on impact.
  - Guardian Helmet: 0 to 2.5s after, to clear DoT.
  - Knight Helmet: before their pull.
- **Countered by:** a clap with the Knight Helmet denied, or a large brawl that catches the kite and doesn't let it reset. In 70v70 fights or bigger, the brawl tends to win because it pins the kite down [guide, forum].
- **How the caller judges success:** how many enemies the drop hit (`enemiesHit`), how many kills came within 5s, whether the group got out without losing anyone to the counter-attack, and whether the E's came back together for the next cycle.

### 3.2 Clap ("clump and dump") — `configs/comps/clap.json`

- **Goal:** the pull clumps the enemy on one spot and **all** the damage lands there [guide].
- **Size:** 10 to 40.
- **Roles:**
  - Clap: Hand of Justice, Grovekeeper, Golem, Camlann, Witchwork, Great Hammer.
  - Pierce: Lifecurse, Damnation, Shadowcaller, Spirithunter.
  - Bomb: Realmbreaker, Carving, Spiked, Rift Glaive, Dawnsong, Carrioncaller, Hellfire, Galatine, Infernal Scythe.
  - Anchor: Perma.
- **Sequence:** the clap comes first and sets the spot. The pierce lands on the spot; the Damnation is already casting. The bomb goes in next and the Perma last [guess, based on the HoJ guide].
- **Bait [guide]:** the HoJ uses W or the boots to fake the engage and make the enemy spend their defenses. Only then does it go in for real with boots + E. Then it uses the Assassin Hood to reset the E and do a **second clap**.
- **Defense:** same logic as kite. The specific defense against clap is the **Knight Helmet before** the pull and **Purity** to push out whoever dove in.
- **Countered by:** Knight Helmet, Purity and Locus, or a clap that pulls few people.
- **Signals for the tool to measure:**
  - how many targets the clap caught;
  - whether the clap caught the same targets as the bomb after it (`targetOverlap`, which already exists);
  - distance from each bomb to the clap spot;
  - time between the clap and the bomb (currently only "after the previous group" is measured);
  - Assassin Hood use followed by a second clap.

### 3.3 Brawl / dive melee — `configs/comps/brawl-dive.json`

- **Goal:** constant pressure. Tanks lock, the melee go in together and rotate damage. The goal isn't always to kill on the spot, but to force the enemy to spend defenses, split the zerg and deny space [forum].
- **Size:** 40 or more, up to 150 per side in the data (CURE and TIMBA).
- **Roles:**
  - Engage: Mace, Heavy Mace, Hammer 1H, Great Hammer, Polehammer, Camlann, Great Arcane.
  - Melee pierce: Dreadstorm, Incubus, Carving, Realmbreaker.
  - Dive: Demonfang, Bloodletter, Bridled Fury, Infernal Scythe, Ursine, Bear Paws.
  - Galatine.
  - Support: Oathkeepers (shield).
  - Healing: Hallowfall and Nature Staff.
- **Sequence:**
  1. tanks (stun, silence and the Heavy Mace purge);
  2. melee pierce;
  3. divers;
  4. Galatine, which has a 0.9s cast and blades that land with a delay [guess].
- **Anchor:** Galatine. See the limitation in 5.1.
- **Defense:** Mistwalker (to get out), Judicator and Oathkeepers on the engage, Guardian after, and the CC mount (Morgana Nightmare) [forum].
- **Countered by:** a disciplined kite in equal numbers [forum].
- **Signals for the tool to measure:** trades (`trade`) and counter-attacks (`counter`) instead of clean drops, kills per minute, deaths on our side right after our tanks engage, and how much of the enemy's defenses were spent before the Galatine.

### 3.4 Small scale (5 to 20) — `configs/comps/small-scale.json`

- **Basis:** the "Clap comp - 10P" and "Imperial Decree Clap Kite" groups, with Earthrune, HoJ, Bedrock, Perma, Realmbreaker, Dawnsong, Mistpiercer, Wailing, Spirithunter, Hallowfall and Rootbound [guide].
- **Roles:** 1 to 2 players per role. Minimum burst of 2 players and a 2.5s window.
- **Peel:** the Bedrock shows up as a defensive reaction (E pushes 18 m) in the 0 to 2s window after the enemy dive.

### 3.5 Bomb squad (flank) — no file of its own

2 to 5 mounted players who go around the fight and land together on an enemy clump: healers, backline or the melee line [bananatools guide]. The weapons are the bomb ones (Realmbreaker, Carving, Galatine, Carrioncaller, Infernal Scythe, Perma, Dawnsong, Damnation). In the November meta, squads on the brawl side use Galatine/Scythe and those on the kite side use Realmbreaker/Carving.

Right now the comp has no way to say "this group is the flank party". They join the same burst and the same roles as the main comp (see 5.4).

### 3.6 Weapons mentioned in the request that aren't an archetype of their own

- **Hellfire Hands** (`2H_KNUCKLES_HELL`): occasional melee bomb, 2 to 3 per alliance.
- **Rotcaller** (`MAIN_CURSEDSTAFF_CRYSTAL`): CC and push support.
- **Shadowcaller** (`MAIN_CURSEDSTAFF_AVALON`): the biggest resistance pierce (−30%).
- **Siegebow** (`2H_CROSSBOWLARGE_MORGANA`): ranged that takes 3% of current health per tick, ignoring armor. Shows up with 8 to 12 players in CURE.
- **Icicle** (`2H_ICEGAUNTLETS_HELL`): area with −50% speed.

All of them are in `zvz-generica.json`.

### 3.7 "Monkey push"

**I didn't find it as an archetype.** Searching only turns up a **guild** called "Monkey Push", founded in Jan/2023 (albiononline2d). Bear Paws (`2H_DUALAXE_KEEPER`) and Ursine Maulers (`2H_KNUCKLES_KEEPER`) show up as brawl/full push DPS, and Bear Paws has a 64% win rate at 31–50 players in NA this week (albionzvz). That's why both are in the brawl's "dive" role and in the generic comp's "burst". If the guild uses "monkey push" as internal slang for some push, it's worth asking the caller and building the comp from their description.

### 3.8 Generic ZvZ — `configs/comps/zvz-generica.json`

Maps every pierce, CC/pull, burst and ranged weapon listed above, plus the defensive reactions. It's for analyzing without knowing the comp, or for the enemy.

Caller review of 2026-12-10:
- **Great Arcane** (Time Freeze) is not our drop's CC nor its anchor: it makes the targets invulnerable. It is a defense role (`timefreeze`, freezing their engage), and a freeze on the enemies our drop hit is an error row of that drop.
- **Kingmaker** (0.25 m knockback) is a burst, not a CC; neither it nor Time Freeze weighs as an engage skill.
- **Earthrune** is a tank (`cc`): its Golem opens the drop. "Fez suporte" needs 2+ allies helped or a cleanse that took something off.
- `orderToleranceMs` is 650 (order read by effect and by cast).

---

## 4. Signals the tool should measure

**Already measures:**
- order by group;
- deadline before the anchor;
- E not used or on cooldown;
- target spread;
- defenses within the window and together;
- Assassin Hood and Royal reset.

**Worth adding** (1 to 4 and 6 have already been implemented: anchor targets, window after the clap, waves, burned enemy defenses and the 5 s scoreboard; see [comp-coverage.md](comp-coverage.md)):
1. **Targets per clap** and **overlap between the clap's targets and the bomb's**. It's the clap's success criterion.
2. **Time between the clap and the bomb** (for example, the bomb landing 200 to 1500 ms after the clap). Currently there's only "don't land before the previous group".
3. **Second wave:** the same role dropping again within about 6s, after an Assassin Hood or Royal.
4. **Enemy defenses burned by the bait:** enemy Demon, Judicator and Purity used up to about 3s before our real drop.
5. **Damage reflected by the enemy Demon** onto our drop. `reflected` already exists in the result.
6. **Kills up to 5s after the drop** and **our deaths up to 5s after the disengage**. It's the scoreboard the caller uses.
7. **Defense coverage:** how many allies were inside the radius of the Demon (7 m), Judicator (7 m), Guardian (5 m) and Knight (5 m) on impact.

---

## 5. What the current model (ordered roles + anchor + defenses) CANNOT express

> Update: items 1 (anchor that starts the drop, `anchorMode` and per-role `windowMs`), 2 (waves), 3 (burned enemy defenses) and 5 (several defenses per player) have been implemented. The rest are still open.

1. **Anchor that STARTS the drop.** In the code, the anchor is the *deadline*: everything else must land ≥ `deadlineBeforeAnchorMs` before it, and **the anchor's players aren't graded**. That works for the Perma in kite, but not for clap (the pull starts everything) or brawl (the biggest group closes).
   - *Suggestion:* `anchorMode: "end" | "start"` and per-role windows relative to the anchor (`windowMs: [200, 1500]`). Also grade the anchor's players against their own group's median.
2. **Two waves.** One drop, a reset with Assassin Hood or Royal, and another drop about 3 to 6s later. Currently they become two independent bursts, or a single one if they land within `burstWindowSeconds`.
   - *Suggestion:* `waves: [{roles…}, {roles…, afterMs}]`, or mark the next burst as "2nd wave" when it comes right after a reset.
3. **Bait followed by a counter-attack.** The fake engage to burn enemy defenses and the drop that comes after. The current `counter` only looks at an **enemy** burst before ours.
   - *Suggestion:* a "bait" phase (use of engage W or boots without E) and measuring the enemy defenses spent.
4. **Defensive drop.** Locus, Enigmatic, Oathkeepers and Purity used together as a package, with order and a minimum count. Currently each defense is graded alone, with `minTogether` within its own role. There's no "defense package in order X" or "at least N different defenses".
5. **One defense role per player.** The player gets the first role that matches. Someone using Demon Armor + Guardian Helmet only has the Demon graded.
   - *Suggestion:* `defenseRole` as a list, or roles per slot.
6. **Party/sub-group.** The flank bomb squad and the "kite's group 2" can't be told apart.
   - *Suggestion:* `role.party` or `match.players`.
7. **Target and position conditions.** "Bomb on the pulled clump" or "Demons within 7 m of allies" don't exist. `outlierMeters` is global.
8. **The same weapon in different roles depending on the build.** Spiked as bomb or as pierce, Bedrock as peel or as engage. There's no way to tell them apart from the skill build (Q/W) or the item.
9. **Golem:** the transformed clap should be `ROCK_ELEMENTAL_SPLITTING_EARTH`, which I left in `drop.spells` together with `SHAPESHIFT`. **Needs to be confirmed in a capture.**

---

## Sources

- Official API (battle data): `https://gameinfo.albiononline.com/api/gameinfo/battles?range=week&sort=totalfame` and `/events/battle/{id}`
- Battle list: https://albionbb.com/battles and https://albionbb.com/battles/1485722528
- The game's spells file: `packages/game-data/generated/raw/spells.xml` (REFLECTAREA, FORCESHIELD, EMERGENCY_SHIELD, DISRUPTIONIMMUNITY, LIFESAVIOR, CASTBUBBLE, IMMUNEAREA, MIST_WALKER, SUMMONER_CD_REDUCTION, ROYAL_BANNER and the weapons' E's)
- https://albiononlinegrind.com/group-builds/20-man-kite-open-world-formation (kite engage sequence)
- https://albiononlinegrind.com/group-builds/clap-comp-10p-kod-e
- https://albiononlinegrind.com/group-builds/imperial-decree-clap-kite
- https://albiononlinegrind.com/group-builds/10-man-zvz-op-burst-clap-target
- https://albiononlinegrind.com/group-builds/zvz-brawl-open
- https://albiononlinegrind.com/group-builds/dive-static
- https://albiononlinegrind.com/build/hand-of-justice-build-clap-pull-zvz-build (bait, pull and second clap with the Assassin Hood)
- https://albionoracle.com/en/codex/builds/zvz
- https://steamcommunity.com/sharedfiles/filedetails/?id=2596485599 (Wardergrip's ZvZ guide: E only on the call, engage/disengage, Knight Helmet and Cleric Robe)
- https://buildsforge.com/en/guides/zvz-roles/
- https://guildorder.com/games/albion/guides/zvz-shotcalling-and-battle-review
- https://forum.albiononline.com/index.php/Thread/204172-Brawl-teams-are-overpower-please-nerf-it/ (clump and dump, brawl and hit and run)
- https://bananatools.net/guides/albion-online-bomb-squad-guide
- https://www.albionzvz.com/battles/meta/europe and https://www.albionzvz.com/battles/meta/americas (win rate per weapon, 31–50 players)
- https://wiki.albiononline.com/wiki/Resilience_Penetration (via search; the page blocks direct fetch)
- https://albiononline2d.com/es/scoreboard/guilds/_hJvooUYRG2O9fyDzu7EEA ("Monkey Push" guild)
