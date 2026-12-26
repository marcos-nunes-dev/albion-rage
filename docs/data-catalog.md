# Albion traffic data catalog

A survey of what can be extracted passively from the game's traffic, with ZvZ analysis in mind.

**Confidence legend**
- ✅ **verified** in our real capture (`captures/luta-20261127-114149.pcap`, 11/27/2026: Holy Fall against keeper mobs)
- 📘 **via StatisticsAnalysisTool**: that project uses this layout in production, but we have not seen the event in one of our captures yet
- 🟡 **inferred**: the value and format make sense, but it still needs confirming in a real fight

Conventions:
- `pN` = parameter N of the event.
- **tick** = server clock in milliseconds. It is the **same clock** across all events from the same server: the `p1` of HealthUpdate and the `p4` of CastSpell line up with each other.
- **.NET ticks** = `DateTime` in 100 ns intervals (values like `639313873117143103`).

---

## 1. Context and sync (the basis for merging recordings from several players)

| Data | Source | Conf. | Notes |
|---|---|---|---|
| Game server | `GetGameServerByCluster` (response) p0 = `live01-win-23.dc02.albiononline.com:5056` | ✅ | Identifies the server instance. Two recordings on the same server and in the same cluster are seeing **the same world**. |
| Map (cluster) | `Join` p8 = `"0309"`; `ChangeCluster` (response) p0 | ✅ | Changes on every map change. |
| Server clock | `TimeSync` p0 = tick (ms), p1 = second counter; arrives every ~10 s | ✅ | Converts tick ↔ real time for each recording. |
| Ticks in events | `HealthUpdate(s)` p1, `CastSpell` p4, `CastStart` p1, `Attack` p1, `EnergyUpdate` p1, `Mounted` p1, `RegenerationHealthChanged` p1, `NewMob` p9, `TimeSync` p0 | ✅ | Lets us **deduplicate** the same event seen by several recorders. ⚠️ **These are not the current tick:** `NewCharacter` p18 (tick of the last state change, can be minutes old), `ForcedMovement` p3 (tick of the **end** of the movement), `NewSpellEffectArea` p6 (counter). Using these fields as the tick broke segmentation; `ang validate` now checks for this. |
| Object ID | `p0` of almost every event | ✅ | Valid per server/map: it is the same for all recorders in the same instance, but changes when the player changes map. |
| Player GUID | `NewCharacter` p7, `Join` p1, `GuildPlayerUpdated` p0 | ✅ | **Permanent ID** of the character (16 bytes). Ideal key for the database. |

## 2. Identity, guild and party

| Data | Source | Conf. |
|---|---|---|
| Name, guild, alliance | `NewCharacter` p1 / p8 / p51 | ✅ |
| Guild / alliance GUID | `NewCharacter` p9 / p52 (🟡 p52 = alliance) | ✅/🟡 |
| Local player | `Join` (response): p0 objectId, p1 GUID, p2 name, p58 guild, p79 alliance, p9 starting position | ✅ |
| Equipment (10 slots: weapon, offhand, head, chest, boots, bag, cape, mount, potion, food) | `NewCharacter` p40, `CharacterEquipmentChanged` p2 → indexes into `items.txt` | ✅ |
| **Chosen skills** (loadout) | `NewCharacter` p43 / `CharacterEquipmentChanged` p7: 14 spell indexes, `-1` = empty. **Slots** (cross-checked against the skills of the equipped items of 46 players): 0 = Q, 1 = W, **2 = E** (46/47), **3 = chest/armor** (Demon Armor), **4 = helmet**, **5 = boots**, 12 = potion, 13 = food | ✅ |
| The recorder's **own** loadout | not in `NewCharacter`; the app works it out from key presses (`CastStart` request: slot + spell) | ✅ |
| Player IP (item power) and other attributes | `NewCharacter` p37 (e.g. 48754) and others | 🟡 |
| Party | `PartyJoined` p8 = GUIDs, **p9 = names**; `PartyPlayerJoined` p1 GUID, p2 name; `PartyPlayerLeft` p1 GUID; `PartyDisbanded` | 📘 |
| Online guild members | `GuildPlayerUpdated` p0 GUID, p1 name | ✅ |

## 3. Damage and healing

| Data | Source | Conf. |
|---|---|---|
| Damage and healing (one event) | `HealthUpdate`: p0 target, p1 tick, p2 change (− damage / + heal), p3 new HP, p4 type (1 physical, 2 magic), p5 origin, p6 source, p7 spell (≤ 0 = auto-attack) | ✅ |
| Several in a batch | `HealthUpdates`: p0 target, other parameters in parallel arrays | ✅ |
| Effect origin | p5: 0 melee, 1 ranged, 2 direct spell, 3 area, 4 passive, 5 damage over time (DoT), **6 reflected**, 7 cost, 8 server | ✅ (values 0–3 seen; the rest comes from SA's enum) |
| Current and max HP | `RegenerationHealthChanged` p0, p2 current, p3 max; `NewCharacter` p22/p23 | ✅ |
| Overheal | New HP (p3) equal to max | 🟡 derivable |

## 4. Skills and casts

| Data | Source | Conf. |
|---|---|---|
| Cast start (channeling) | `CastStart`: p0 caster, p1 tick, p2 position **of the target** (same as `CastSpell` p2, not the caster's position), p5 spell, p7 target, p8 sequence | ✅ |
| **Skill cast** | `CastSpell`: p0 caster, p1 target (object), **p2 target position in the world**, p3 spell, p4/p5 ticks, p6 sequence | ✅ |
| Cast end | `CastFinished`: p0 caster, p1 target, p2 spell, p4 sequence, p5 .NET ticks | ✅ |
| Cancel | `CastCancel` | 🟡 (has not shown up) |
| **Who the skill hit** (even with no damage: CC, knockback, buff) | `CastHit`: p0 target, p1 caster, p2 spell, **p4 = cast sequence** (same as `CastSpell` p6: links "cast" to "hit"; 0 = sub-effect); `CastHits`: p0 target, p1[] casters, p2[] spells (no sequence) | ✅ |
| Persistent ground area | `NewSpellEffectArea`: p0 area id, p1 caster, p2 position, p3 angle/radius 🟡, p4 spell, p6 counter (not a tick) | ✅ |
| Several casts at once | `CastSpells`: p0 caster, p1[] targets, p2 position, p4 spell | ✅ |
| Energy cost per skill | `EnergyUpdate`: p0 who, p2 change, p3 new energy, p6 spell | ✅ |
| Auto-attack | `Attack`: p0 attacker, p1 tick, p2 target, p3 sequence | ✅ |
| Definition of each spell (name, recast, category, CC, pierce, area) | `spells.xml` (index = order in the file) | ✅ (names matched 100%) |
| A shapeshifter's form: its spells and length (the Lightcaller's E turns into the eagle, whose Piercing Light and Judgment do the damage) | `spells.xml` `<transformation type=… time=…>` + `transformations.xml` `<spells>`: the form's spells count as the E's slot | ✅ |

## 5. CC, forced movement and pierce

| Data | Source | Conf. |
|---|---|---|
| **Pull / knockback with position** | `ForcedMovement`: p0 who was moved, p3 tick of the **end** of the movement, p4 speed/duration, **p5 = [x0, y0, x1, y1]** (origin and destination), p7 spell, p9 caster | ✅ |
| CC each spell applies | `spells.xml`: `<stun time=…>`, `<root>`, `<silence>`, `<knockback>`… (e.g. `FROST_ULTIMATE_EFFECT` = 1 s stun) | ✅ |
| Polymorph (the shapeshifter staffs' W turns the enemy into a critter: no skill, no attack) | `spells.xml` `<transformation cceffect="true" target="enemy…" time=…>` on `SHAPE_W_POLYMORPH_EFFECT_TRANSFORMATION` → CC type `polymorph` (form-cc.json, outside the data version) | ✅ |
| **Pierce** (resistance reduction) | `spells.xml`: `<buffovertime type="physicalarmor\|magicresistance" value="-0.18" time="6">` (e.g. `CURSEULTIMATE_EFFECT`) | ✅ |
| Active buffs and debuffs on each entity | `ActiveSpellEffectsUpdate`: p0 entity, p1[] active spells, p2/p3 strength 🟡, p4[] start/end ticks 🟡 | ✅ (list) / 🟡 (timings) |
| Knockdown (player downed) | `KnockedDown`: p0 downed player, p2/p3 who downed them (id/name) | 📘 |
| CC immunity | shows up as a buff (e.g. `DISRUPTIONIMMUNITY`) | ✅ |

**How to calculate "CC time applied":** for each `CastHit` from an ally on an enemy, add up the CC duration defined in the spell (`spells.xml`). This can be refined by checking the real duration in the enemy's `ActiveSpellEffectsUpdate`, which already accounts for diminishing returns and CC resistance.

**How to calculate "pierce applied":** for each `CastHit` of a spell with a negative `buffovertime` on armor or magic resistance, count applications × value × duration.

## 6. Deaths and kills

| Data | Source | Conf. |
|---|---|---|
| Who killed whom | `KilledPlayer`: p0 killer, p1 victim, p2 victim name | 📘 |
| Death with context | `Died`: p1 victim, p2 name, p3 guild; p9 killer, p10 name, p11 guild; p17 whether it was lethal | 📘 |
| Loot of the dead player | `NewLoot`, `OtherGrabbedLoot` (p2 who took it) | ✅ |

## 7. Position

| Data | Source | Conf. |
|---|---|---|
| Position of **other players** in real time | `Move` | ❌ not read (only presence is kept) |
| Position at cast time / skill aim | `CastSpell` p2, `CastStart` p2, `CastSpells` p2 | ✅ |
| Position before and after a pull/knockback | `ForcedMovement` p5 | ✅ |
| Position of effect areas | `NewSpellEffectArea` p2 | ✅ |
| Position of mobs | `NewMob` p7/p8 | ✅ |
| The recorder's **own** position (continuous) | `Move` (request): p1 position, p3 destination, p4 speed | ✅ |

Each player who records sends their own position, and only their own.

## 8. Resources, mount and state

| Data | Source | Conf. |
|---|---|---|
| Energy | `EnergyUpdate`, `RegenerationEnergyChanged`, `NewCharacter` p27/p28 | ✅ |
| Mounted / dismounted | `Mounted` p0, p2 mount item, p7 mounted; `MountStart` | ✅ |
| Dismount from damage (`DISMOUNTED_HOSTILE`) | `CastSpell`/buff | ✅ |
| Battle mount (rider and what it cast) | `Mounted` p2 mount item (`shopsubcategory1="battle_mount"`, `battle-mounts.json`) + its `MOUNTSPELL_*` casts | ✅ |
| Enemy damage cut on a player (Tower Chariot barrel −40% 6 s, Venom Basilisk bolt −20%…) | `ActiveSpellEffectsUpdate` + spells.xml damage modifier (`damage-down.json`, `damage-down.ts`) | ✅ |
| How long a skill keeps landing after its cast (Spirit Hunter's 4 s trail, a channel) | spells.xml cast/hit delay, enemy `spelleffectarea` time, channel (`landing-spans.json`, `phases.ts` `landingWindowMs`) | ✅ |
| Potion, food, buffs | `CastSpell` (e.g. `POTION_MAXHP_P1`, `FOOD_BUFF_CASTSPEED_CDR_P1`) and `ActiveSpellEffectsUpdate` | ✅ |
| In combat (recorder only) | `InCombatStateUpdate` p1 dealing damage, p2 taking damage | ✅ |
| Cooldowns (recorder only) | `SpellCooldownUpdate`: p0 slots (bytes), **p1 tick at which each slot is ready**, p2 start ticks (sometimes missing), p3 duration (.NET). It does **not** arrive on every cast: only when the cooldown is recalculated (spawn, food/cooldown reduction items). Real example: after the omelette, the end of the E cooldown went from cast+30 s to cast+26.8 s | ✅ |

## 9. Recorder only (requests the client sends)

| Data | Source | Conf. |
|---|---|---|
| Key pressed and aim (including casts the server refused) | `CastStart` (request): p0 .NET ticks, **p1 slot** (0 = Q, 1 = W, 2 = E…), p4 spell, p5 target, p6 aim position | ✅ |
| Auto-attack | `AttackStart` (request): p1 target | ✅ |
| Skill swap | `EquipmentItemChangeSpell` (request) | ✅ |

## 10. DO NOT collect (privacy and noise)

Never leaves the player's machine:
- `ExtendedHardwareStats` (GPU, CPU, operating system)
- `ClientPerformanceStats`
- chat (`ChatSay`…)
- silver, gold and fame (`UpdateMoney`, `UpdateCurrency`, `UpdateFame`)
- mail, bank, market, achievements and journals
- connection IP and port

---

## Wanted metrics × sources

| Metric | Source | Feasibility |
|---|---|---|
| Damage dealt / taken | `HealthUpdate(s)` | ✅ |
| Healing done / received, overheal | `HealthUpdate(s)` (+), new HP vs max | ✅ |
| CC time applied | `CastHit` + CC from `spells.xml` (+ `ActiveSpellEffectsUpdate`) | ✅ estimated / 🟡 exact |
| Pierce applied | `CastHit` + `buffovertime` from `spells.xml` | ✅ |
| Pulls and knockbacks (how many enemies, distance) | `ForcedMovement` | ✅ |
| Kills, deaths, knockdowns | `KilledPlayer`, `Died`, `KnockedDown` | 📘 (confirm in ZvZ) |
| Reflect taken (Demon Armor) | `HealthUpdate` origin 6 | ✅ |
| Skills used, including the ones that missed | `CastSpell` | ✅ |
| Where the skill was thrown | `CastSpell` p2 | ✅ |
| Drop order and timing | `CastSpell` + first `HealthUpdate`/`CastHit` | ✅ |
| Potion and food use, time mounted | `CastSpell`, `Mounted` | ✅ |
| Drop skill ready or on cooldown at the time of the drop | last `CastSpell` + cooldown from `spells.xml` (estimated, with a 15% cooldown reduction margin); exact for players with the app (`SpellCooldownUpdate`) | ✅ estimated / ✅ exact with app |
| Assassin Hood / Royal Jacket reset | `CastSpell` of `SUMMONER_CD_REDUCTION` (channels 3 s with 80% cooldown reduction) and `ROYAL_BANNER` (30% for 7 s); allies who receive the banner show up with `ROYAL_BANNER_EFFECT` (50% for 7 s) in `ActiveSpellEffectsUpdate`; it is an aura of 5 m (`removeonleave`), so it comes and goes as the ally steps in and out: a received buff surely ran only while the snapshots showed it, and may have run until the first snapshot without it, its seconds after it last showed, or the end of the aura/area that holds it (`z` in spell-effects: the banner's cast + 7 s); one buff that shows up again is one buff with more spans, never one whole buff per showing. Own buffs (the banner's 30%, the Hood's channel `SUMMONER_CD_REDUCTION#CHANNEL`) surely ran only while the caster's snapshots showed them. Enemy slows (`magiccooldownratemodifier` < 0, the Dragon hood's Flare) only ever push the ready time later. One function reads it all (`cooldown.ts readyBounds`): the sure end with the strongest buff at each moment, the possible end with every buff summed; ready only a second after the sure end (100 ms when the app's recalculation pins it). Also the `<resetcooldowns>` in `spells.xml` (full or partial reset of Q/W/E/armor…). The reduction formula is not confirmed yet: the gain lies between d·r and d·r/(1−r) (Hood: 2.4 s to 12 s), so it can turn into "maybe on cooldown". **Calibrate in the real test**: someone with the app uses the Hood right after the E and `SpellCooldownUpdate` shows the exact gain | 🟡 cast ✅ · formula to calibrate · banner received to confirm |
| Survival during the enemy engage (potion, armor/helmet/boots skills) | `CastSpell` + loadout slot (3/4/5/12/13) | ✅ |
| Each player's build (items + chosen Q/W/E) | `NewCharacter` p40/p43 | ✅ |
| Movement trail | `Move` (request) from each recorder | ✅ only for players with the app |
| Enemy comp (weapons and builds) | Enemies' `NewCharacter` | ✅ |

## Derived: mounted retreat

Built from `Mounted`, `HealthUpdate`, CC and `Died` (`packages/analysis/src/retreats.ts`; one source for the report, the `/ia` document and several fights read together). A fact, never a verdict: a tank covering the exit or a healer who stayed with the ones on foot may have stayed on purpose.

- **What counts:** 40% or more of one guild of the call group (the recorders' guilds and party), alive, seen and on foot at the time (at least 4; in a group of up to 10, half and at least 3), get on their mounts within 20 s of the first one, with the enemy hitting us (their damage in the 15 s before), inside a stretch of fighting or up to 10 s after it. Most of them stay mounted for 15 s or ride out of sight; otherwise it was a mounted rotation, not a retreat. Each guild of an alliance is read on its own (it follows its own call).
- **When it shows:** only when one of ours who was alive, seen and on foot at the start did not get on and died on foot up to 90 s after it.
- **What the data shows of each one who stayed**, from the retreat until they fell (never why):
  - *held*: under their damage or CC the whole time, with no 3 s free (getting on takes 3 s and damage breaks it);
  - *chased*: free for N s on foot (the longest stretch with no damage, stun or shapeshift, 3 s or more), then hunted until they fell;
  - *dismounted*: got on later and was on foot again when they died (knocked off, or got off).
- **Not listed:** whoever went out of the recorders' sight in that stretch, or of whom no enemy hit was seen; and only those seen through the whole window are said to have stayed on foot.

## Pending validation (needs a fight with several people)

All of these are checked automatically by `pnpm ang validate` (see [first-real-test.md](first-real-test.md)):

1. Does `CastSpell` from **other players** arrive with the target position? We have seen it on mobs.
2. Layouts of `KilledPlayer`, `Died` and `KnockedDown`.
3. Start and end times in `ActiveSpellEffectsUpdate` p4, for exact CC.
4. Two simultaneous recordings of the same event: identical tick and object id (deduplication).
5. Spells used match the announced loadout (slots), also for weapons we have not tested.
6. Golem: which spells the transformed Golem uses in the clap (today the comp accepts `SHAPESHIFT*` and the E).
