# Weapons and gear by role in ZvZ

Catalog taken **from the game's own files** (`spells.xml` and `items.xml` downloaded by `pnpm game-data`). Nothing here is meta opinion: every number comes from an XML attribute. Where the data doesn't carry the number, the cell says **—** or the limitation is noted.

- Full data (machine-readable): [`configs/catalog/weapons.json`](../configs/catalog/weapons.json): 129 weapons (35 one-handed, 94 two-handed), 84 armors/helmets/boots and 19 offhands.
- To regenerate after a patch: `pnpm game-data -- --force` and then `pnpm --filter @ang/game-data run catalog`.

## How to read it

- **Base XML values**: damage and healing are the file's numbers, **before** scaling by item power, mastery, enchantment and damage bonuses. They're for comparing weapons with each other, not for predicting the number that shows on screen.
- **"Direct" damage** = sum of the skill's damage instances (includes follow-ups/recasts, channel ticks and pulses); **DoT** = total damage over time. Skills with several hits or conditional branches are summed, so the total can be higher than what a single real use delivers.
- **Aim**: `ground` (point on the ground), `target` (unit), `self` (centered on the caster), `direction`.
- **Area**: `r` = radius in meters; rectangle = width × length; cone = angle × length; `rng.` = cast range.
- **Cooldown** = base `recastdelay` (without cooldown reduction). Pierce = armor (arm) and/or magic resistance (MR) reduction.
- Pierce/CC/defense are followed through the referenced spells (ground area, aura, dash, end of knockback…). **Conditional** effects (charge, weight, target health, active buff) are included together; those cases are marked in `notes` in the JSON.

## Pierce (armor / magic resistance reduction)

| Item | Base | E | Aim | Area | Cooldown | Pierce | Damage |
|---|---|---|---|---|---|---|---|
| Damnation Staff | `2H_CURSEDSTAFF_MORGANA` | CURSEULTIMATE | ground | r 13, rng. 12 | 30 s | 18% arm+MR, 6 s | 144 DoT (magic) |
| Shadowcaller | `MAIN_CURSEDSTAFF_AVALON` | DYNAMIC_CURSE | self | r 5, rng. 15 | 30 s | 30% arm+MR, 5 s (conditional) | 144 + 1990 DoT |
| Carving Sword | `2H_CLEAVER_HELL` | CLAYMORESLASH | direction | r 3, rng. 11 | 25 s | 5% / 10% / 15% / 20% arm+MR, 6 s (per stage, conditional) | 540 physical |
| Crossbow | `2H_CROSSBOW` | SNIPESHOT_CROSSBOW | target | rng. 16 | 15 s | 15% arm+MR, 4 s | 386 physical |
| Spirithunter | `2H_HARPOON_HELL` | TAINTED_STEEL | direction | rectangle 2×6, rng. 26 | 30 s | 12% arm+MR + 4% MR, 4 s | 80 + 256 DoT |
| Dreadstorm Monarch | `MAIN_MACE_CRYSTAL` | MACE_CRYSTAL_FRAGMENT_STORM | direction | r 9, rng. 3 | 1.5 s | 18% arm+MR, 30 s (conditional) | 209 physical |
| Stalker Hood (helmet) | `HEAD_LEATHER_MORGANA` | SMELLOFBLOOD | self | r 6 | 15 s | 35% arm+MR, 4 s | — |
| Mage Cowl (helmet) | `HEAD_CLOTH_SET3` | HELMET_FIREBREATH | direction | rng. 13 | 20 s | 8% arm+MR, 3 s | 144 DoT |

Pierce on **Q/W** (shared by the whole weapon line): Backhand Knockback (W, gloves) 20% 5 s · Mimic (W, arcane: copies another spell, inflated numbers) 17% · Armorpiercer (W, cursed) 17% 4 s · Axesmash (W, axes) 16% 8 s · Acid Bomb (W, crossbows) 14% 3.5 s · Ironbreaker (Q, hammers) 12% 4 s · Frost Lance (W, frost) 12% 3 s · Create Opening (Q, gloves) 12% 3 s. Full list in `notableQW` in the JSON.

## Area damage / burst (E with ≥ 150 direct damage and an area)

Sorted by base direct damage. Very high totals (Ursine Maulers, Kingmaker, Energy Shaper) add up several hits/ticks.

| Item | Base | E | Aim | Area | Cooldown | Damage | CC included |
|---|---|---|---|---|---|---|---|
| Ursine Maulers | `2H_KNUCKLES_KEEPER` | PUMMELING_STRIKES | direction | r 15, cone 50°×17, rng. 11 | 20 s | 3600 + 1800 DoT (sum of hits) | — |
| Kingmaker | `2H_CLAYMORE_AVALON` | MAJESTIC_SMASH | direction | rectangle 4×12, rng. 6 | 20 s | 1629 physical | knockback 0.25 m |
| Claymore | `2H_CLAYMORE` | CLAYMORECHARGE | target | r 6, rng. 13 | 20 s | 1432 physical | stun 0.8 s |
| Energy Shaper | `2H_CROSSBOW_CANNON_AVALON` | CROSSBOW_DIVINE_SHOT | direction | rectangle 3×26 | 35 s | 1332 + 1260 DoT | — |
| Bloodletter | `MAIN_RAPIER_MORGANA` | RAPIERSTAB | direction | r 3, rng. 11 | 35 s | 813 physical | — |
| Galatine Pair | `2H_DUALSCIMITAR_UNDEAD` | BLADE_AREA | self | r 8.5 | 30 s | 793 magic | — |
| Mistpiercer | `2H_BOW_AVALON` | HAWK_SHOT_MULTI1 | direction | rectangle 4×24 | 30 s ¹ | 676 (3 shots) | — |
| Spiked Gauntlets | `2H_KNUCKLES_SET3` | IMPULSE_PUNCH | direction | r 16, rng. 13 | 20 s | 646 magic | slow |
| Bridled Fury | `2H_DAGGER_KATAR_AVALON` | BACK_SLASH | direction | cone 135°×8 | 20 s | 613 physical | — |
| Wailing Bow | `2H_BOW_HELL` | HELL_ARROW | direction | rng. 24 | 25 s | 603 | — |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | target | r 6, rng. 12 | 25 s | 498 magic | stun 2 s |
| Longbow | `2H_LONGBOW` | ARROWRAIN | ground | r 5, rng. 15 | 15 s | 488 | slow |
| Brimstone Staff | `2H_FIRESTAFF_HELL` | METEOR | ground | r 5, rng. 15 | 30 s | 434 magic | knockback 3 m |
| Permafrost Prism | `2H_ICECRYSTAL_UNDEAD` | FROST_ULTIMATE | ground | r 7, rng. 15 | 30 s | 427 magic | stun 1 s |
| Siegebow | `2H_CROSSBOWLARGE_MORGANA` | CROSSBOW_CONE_ULTIMATE | direction | cone 45°×20 | 30 s | 420 magic | — |
| Iron-clad Staff | `2H_IRONCLADEDSTAFF` | QSWHIRLWIND | self | r 5 | 29 s | 385 physical | knockback 12 m |
| Hellfire Hands | `2H_KNUCKLES_HELL` | BOULDER_TOSS | ground | r 4, rng. 10 | 20 s | 379 + 216 DoT | — |
| Greataxe | `2H_AXE` | AXEWHIRLWIND2 | self | r 5 | 25 s | 336 physical | — |
| Evensong | `2H_ARCANE_RINGPAIR_AVALON` | ARCANE_METEOR | ground | r 5, rng. 15 | 25 s | 334 magic | slow |
| Great Frost Staff | `2H_FROSTSTAFF` | HAIL_MULTI_1 | ground | r 5, rng. 15 | — ² | 320 magic | — |
| Hand of Justice | `2H_HAMMER_AVALON` | SPINNING_SMASH | ground | r 5, rng. 13 | 30 s | 274 physical | stun 0.8 s + pull |
| Realmbreaker | `2H_AXE_AVALON` | LETHAL_CLEAVER | ground | r 4, rng. 10 | 25 s | 212 physical | knockback 1.25 m |
| Great Fire Staff | `2H_FIRESTAFF` | FLAMEPILLAR | ground | r 4, rng. 15 | 15 s | 200 magic | — |

Others with high damage but no area or single-target (`dps`): Warbow 935 (skillshot that stops at the 1st target, rng. 26, 10 s), Broadsword 671, Pike 583, Black Hands 590, Arctic Staff 912 (channel), Dagger Pair 764. Big area DoT: Blazing Staff 5700 DoT, Astral Staff 4851 DoT, Glacial Staff 2910 DoT, Bow of Badon 2499 DoT (totals over the duration, not per second).

¹ cooldown taken from the recast sequence (multispell). ² `HAIL_MULTI_1` has a 1 s recastdelay in the XML; the real cooldown is probably in the recast chain and wasn't resolved.

## CC (stun, root, knockback, silence)

| Item | Base | E | Aim | Area | Cooldown | CC |
|---|---|---|---|---|---|---|
| Truebolt Hammer | `2H_HAMMER_CRYSTAL` | CRYSTALWAVE | direction | cone 15°×35 | 25 s | stun 3.2 s |
| Polehammer | `2H_POLEHAMMER` | GROUNDBREAKER2 | direction | rectangle 4×20 | 15 s | stun 2.7 s |
| Great Arcane Staff | `2H_ARCANESTAFF` | TIME_FREEZE | ground | r 5, rng. 14 | 72 s | stun 2.5 s |
| Grovekeeper | `2H_RAM_KEEPER` | RAM_CHARGE | ground | r 6, rng. 16 | 30 s | stun 2.5 s + knockbacks |
| Tombhammer | `2H_HAMMER_UNDEAD` | UNDEADHAND | ground | r 2.5, rng. 12 | 14 s | stun 2.48 s |
| Great Hammer | `2H_HAMMER` | HAMMERTACKLE | direction | r 3, rng. 11 | 20 s | stun 2.35 s + knockback 2 m |
| Hammer | `MAIN_HAMMER` | HAMMERWHIRLWIND2 | self | r 5.5 | 15 s | stun 2.25 s |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | target | r 6 | 25 s | stun 2 s |
| Mace | `MAIN_MACE` | MACELEAP | ground | r 5, rng. 11 | 25 s | stun 1.8 s |
| Heron Spear | `MAIN_SPEAR_KEEPER` | SPEARTHROW | direction | rectangle 2.5×5 | 20 s | stun 1.75 s |
| Permafrost Prism | `2H_ICECRYSTAL_UNDEAD` | FROST_ULTIMATE | ground | r 7 | 30 s | stun 1 s |
| Grailseeker | `2H_QUARTERSTAFF_AVALON` | SOULSHAKER | direction | rectangle 2×20 | 20 s | root 3.5 s / 2 s |
| Pike | `2H_SPEAR` | HALBERDSMASH | target | rng. 5.5 | 15 s | root 2.79 s |
| Trinity Spear | `2H_TRIDENT_UNDEAD` | TRIDENTTHROW | ground | r 8 | 30 s | root 2.65 s |
| Nature Staff | `MAIN_NATURESTAFF` | CIRCLEOFLIFE | self | r 11 | 18 s | root 2 s |
| Demonic Staff | `2H_DEMONICSTAFF` | CURSED_WALL | direction | rectangle 6×4.5 | 25 s | forced movement 1.25–2.25 s |
| Bedrock Mace | `MAIN_ROCKMACE_KEEPER` | PRIMALSLAM | direction | rng. 18 | 27.5 s | knockback 18 m |
| Iron-clad Staff | `2H_IRONCLADEDSTAFF` | QSWHIRLWIND | self | r 5 | 29 s | knockback 12 m |
| Great Holy Staff | `2H_HOLYSTAFF` | HOLYEXPLOSION | self | r 7 | 18 s | knockback 10 m |
| Hoarfrost Staff | `MAIN_FROSTSTAFF_KEEPER` | ICEROCK_EXPLODE | direction | r 2.5, rng. 26 | 20 s | knockback 10 m |
| Black Hands | `2H_IRONGAUNTLETS_HELL` | PUNCHCOMBO | target | rng. 2 | 20 s | stun 1.1 s + knockback 9 m |
| Rotcaller Staff | `MAIN_CURSEDSTAFF_CRYSTAL` | CURSE_SKELETON_BARF_FDHR | direction | cone 40°×16 | 35 s | knockback 6 m |
| Arcane Staff | `MAIN_ARCANESTAFF` | ARCANEORB2 | direction | r 6, rng. 25 | 20 s | silence 1.68 / 3.36 s |
| Heavy Mace | `2H_MACE` | SHRIEKMACE | self | r 6 | 20 s | silence 2.33 s |
| Clarent Blade | `MAIN_SCIMITAR_MORGANA` | MIGHTYSWING | direction | rectangle 4.5×1.75 | 15 s | silence 2.25 s |

CC on armor/helmet/boots: Duskweaver Boots (stun 2.5 s + knockback 15 m), Royal Helmet (stun 2.2 s), Judicator Helmet (stun 1.5 s, self), Knight Armor (knockback 8.75 m, 12×1.5 wall), Robe of Purity (knockback 12 m, r 3), Fiend Robe (forced movement 2 s, r 4), Hellion Hood (silence 5 s, r 6), Demon Helmet (silence 3.3 s, r 4).

## Pulls (clap)

| Item | Base | E | Aim | Area | Cooldown | Effect |
|---|---|---|---|---|---|---|
| Hand of Justice | `2H_HAMMER_AVALON` | SPINNING_SMASH | ground | r 5, rng. 13 | 30 s | pull + stun 0.8 s + 274 damage |
| Camlann Mace | `2H_MACE_MORGANA` | VACUUMSLASH | direction | r 8, rng. 25 | 25 s | pull + stun 0.8 s |
| Witchwork Staff | `MAIN_ARCANESTAFF_UNDEAD` | BLACKHOLE | ground | r 6, rng. 14 | 20 s | pull + 161 damage |
| Glaive | `2H_GLAIVE` | SHOVEL | target | rng. 5 | 18 s | pull + 470 damage |
| Graveguard Armor | `ARMOR_PLATE_UNDEAD` | ARMORCHAIN | target | rng. 2 | 40 s | pull |
| Fiend Sandals | `SHOES_CLOTH_HELL` | SWAP | target | rng. 10 | 20 s | position swap |

Pulls on W: `PBAOE_PULL` (mace line: Heavy Mace, Camlann, Oathkeepers…, 30 s), `SKILLSHOT_PULL` (spear/glaive line, 20 s, + root), `TRIPLE_KICK` (gloves, 18 s). **Pull distance:** the XML only gives `pullwhere`/`enddistance`, which don't translate directly to meters; it's not in the catalog.

## Purge (removes enemy buffs)

| Item | Base | E | Aim | Area | Cooldown | Removes |
|---|---|---|---|---|---|---|
| Heavy Mace | `2H_MACE` | SHRIEKMACE | self | r 6 | 20 s | buffs, heals, movement buffs, shields |
| Black Hands | `2H_IRONGAUNTLETS_HELL` | PUNCHCOMBO | target | rng. 2 | 20 s | buffs, heals, movement, shields |
| Daybreaker | `MAIN_SPEAR_LANCE_AVALON` | LANCE_CHARGE | direction | r 3, rng. 16 | 25 s | buffs, heals, movement, shields |
| Arcane Staff | `MAIN_ARCANESTAFF` | ARCANEORB2 | direction | r 6, rng. 25 | 20 s | buffs, movement, shields |
| Lifecurse Staff | `MAIN_CURSEDSTAFF_UNDEAD` | ENFEEBLEBLADES | ground | r 6.5 | 63 s | buffs, movement, shields |
| Fists of Avalon | `2H_KNUCKLES_AVALON` | TRIPLECOMBO_DIVEKICK | ground | r 4 | 25 s | buffs, movement, shields |
| Fiend Cowl (helmet) | `HEAD_CLOTH_HELL` | PURGE_HELMET | target | rng. 9 | 40 s | buffs, heals, movement, shields |
| Helmet of Valor (helmet) | `HEAD_PLATE_AVALON` | PURIFYING_SMOKE | ground | r 4, rng. 11 | 40 s | enemy buffs **and** cleanse on allies |
| Knight Armor | `ARMOR_PLATE_SET2` | WINDWALL | direction | 12×1.5 | 40 s | buffs, movement, shields |
| Exalted Staff | `2H_HOLYSTAFF_CRYSTAL` | HOLY_DISPEL | ground | r 5, rng. 12 | 65 s | **enemy ground areas** (not buffs) + 138 healing |

Partial: Claws and Black Monk Staff (shields only), Great Cursed Staff (heals only), Duskweaver Armor (movement buff only).

## Group defenses

| Item | Base | Skill | Aim | Area | Cooldown | Effect |
|---|---|---|---|---|---|---|
| **Demon Armor** | `ARMOR_PLATE_HELL` | REFLECTAREA | self | aura r 7 (up to 9 allies) | 40 s | allies: +43% arm+MR and reflects 50% of damage for 6 s; 2×6 s channel; **the wearer loses 37% arm+MR** |
| **Judicator Armor** | `ARMOR_PLATE_KEEPER` | FORCESHIELD | self | r 7 (up to 10) | 50 s | allies in the area: +25% arm+MR (area lasts 8 s) |
| **Guardian Helmet** | `HEAD_PLATE_SET3` | EMERGENCY_SHIELD | self | r 5 (up to 10) | 30 s | 200 shield (health > 40%) or 300 (health ≤ 40%) for 4 s + removes DoTs |
| Guardian Armor | `ARMOR_PLATE_SET3` | ENFEEBLEAURA | self | r 7 | 30 s | enemies: −60% / −25% damage (attack and spell), 5 s |
| Knight Helmet | `HEAD_PLATE_SET2` | DISRUPTIONIMMUNITY | self | r 5 | 25 s | allies immune to forced movement and slow |
| **Hallowfall** | `MAIN_HOLYSTAFF_AVALON` | DIVINE_JUMP | ground | r 5, rng. 11 | 30 s | jump: 135 area heal, caster invulnerable 1 s, knockback 1 m, refunds 25% of the E cooldown |
| Fallen Staff | `2H_HOLYSTAFF_HELL` | HOLY_ULTIMATE | ground | r 5.5, rng. 14 | 30 s | allies: invulnerable 2 s, cleanse (CC/debuff/DoT), CC immune, 270 heal |
| Malevolent Locus | `2H_ENIGMATICORB_MORGANA` | VOID | ground | r 8.5, rng. 15 | 62 s | allies: +30% arm+MR 6 s, cleanse, CC immune |
| Oathkeepers | `2H_DUALMACE_AVALON` | BLESSED_MACES | direction | rectangle 18×2.5 | 30 s | 400 shield for 5 s + 30% speed |
| Divine Staff | `2H_DIVINESTAFF` | HOLYSHIELD | target | rng. 13 | 25 s ¹ | 500 shield for 4 s + 160 heal |
| Truebolt Hammer | `2H_HAMMER_CRYSTAL` | CRYSTALWAVE | direction | cone 15°×35 | 25 s | 350 shield for 4 s (on top of the stun) |
| Enigmatic Staff | `2H_ENIGMATICSTAFF` | INVULNERABILITY | target (ally) | rng. 14 | 30 s | 240 shield for 2 s (7 s channel) |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | target | r 6 | 25 s | on an ally: invulnerable ~2 s; on an enemy: stun 2 s + 498 damage |
| Great Holy Staff | `2H_HOLYSTAFF` | HOLYEXPLOSION | self | r 7 | 18 s | allies +16% arm+MR 3 s, 250 heal, knockback 10 m |
| Lifetouch Staff | `MAIN_HOLYSTAFF_MORGANA` | HOLYTOUCH | target | rng. 11 | 20 s | cleanse + CC immunity + 385 heal |
| Knight Boots | `SHOES_PLATE_SET2` | CHARGE_SHIELD | target | r 7 | 18 s | 250 shield for 3 s (self and allies) |
| Rampant Staff | `2H_NATURESTAFF_KEEPER` | SPIRITANIMAL | direction | r 2.5 | 30 s | 390 heal + removes DoTs |

Relevant **personal** defenses: Cleric Cowl (invulnerable 4.25 s, 90 s), Mistwalker Jacket (invulnerable 5 s), Feyscale Sandals (invulnerable 4.5 s), Soldier Helmet (invulnerable 2.75 s + CC immune), Royal Shoes (invulnerable 2 s), Jacket of Tenacity (+80% arm+MR 4 s), Cultist Robe and Armor of Valor (+40% arm+MR), Mage Robe and Siegebow (+50% defense against players 4 s), Hunter Hood (reflects 85%).

Strong E heals: Nature Staff 640 (r 11), Druidic Staff 625 (target, resets), Blight Staff 576 (r 9), Forgebark Staff 576, Lifetouch 385, Rampant 390, Wild Staff 345 (r 7), Holy Staff 320.

## Engage, haste and reset

- **Group haste**: Occult Staff (ARCANECORRIDOR: 4×25 corridor, allies +60% speed for 8 s, enemies −30%), Trinity Spear (+50% for 6 s), Oathkeepers (+30% for 5 s).
- **Speeds up cooldowns (group)**: Royal Jacket (ROYAL_BANNER: allies +50% cooldown reduction for 7 s, r 5, 50 s).
- **Engage dash with CC**: Grovekeeper, Great Hammer, Mace, Hand of Justice, Realmbreaker, Claymore, Spear, Duskweaver Boots, Judicator Boots.
- **Reset**: Specter Hood (zeroes the armor cooldown, useful with Demon Armor/Judicator; 60 s), Warbow (−2 s on the E), Hallowfall (−25% on the E), Crystal Reaper (−33% on Q/W/E). Weapons with a recast (multispell) that zero their own E only to unlock the 2nd cast don't count as a reset.

## Offhands

No offhand has an active skill in `items.xml`, only stats (the JSON lists the T8.0 `stats`, for example shields' defense against players and books'/torches' damage bonus). They can't be classified by role from the spells.

## Known limitations

1. **Scaling**: the numbers are the XML base. The real in-game value depends on item power, mastery and bonuses, and the catalog doesn't calculate that.
2. **Sums**: damage from multi-hit skills (channel, pulses, recasts/multispell) is summed. Conditional branches (`IfSpellActive`, charge, weight, target health) are included too, so Carving Sword shows 4 pierce stages and Ursine Maulers shows 3600.
3. **Duration of area effects**: buffs applied by an area/aura usually have a short `time` and are renewed while the target is in the area. The duration shown is the buff's in the XML; the area's duration is in the XML itself (Judicator: 8 s area).
4. **Pull distance** doesn't show in meters. **Radius** comes from the largest declared circle (indicator, area or `effectarearadius`); for line or cone skills, the radius may be that of the final explosion.
5. **Cooldown**: multispell skills (Mistpiercer, Divine Staff, Morning Star, Demonfang…) use the recast's cooldown. `SWORD_BERSERK_RUN_RE` (Infinity Blade) ended up without a cooldown, and `HAIL_MULTI_1` shows 1 s.
6. **Armors/helmets/boots**: the "signature skill" is the last one in the item's list (the exclusive one). The other selectable options are in `options`.
7. **Mimic** (arcane W) copies other players' spells, so its numbers don't represent the skill itself.
8. **No assigned role**: Bow, Whispering Bow and Dagger (E that buffs their own attack), plus various boots/helmets for personal mobility and cast buffs. The fixed vocabulary has no category for these.
