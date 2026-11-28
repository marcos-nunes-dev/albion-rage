# Armas e equipamentos por função na ZvZ

Catálogo tirado **dos arquivos do próprio jogo** (`spells.xml` e `items.xml` baixados por `pnpm game-data`). Nada aqui é opinião de meta: cada número vem de um atributo do XML. Onde o dado não traz o número, a célula diz **—** ou a limitação fica anotada.

- Dados completos (máquina): [`configs/catalog/weapons.json`](../configs/catalog/weapons.json): 129 armas (35 de uma mão, 94 de duas mãos), 84 armaduras/capacetes/botas e 19 offhands.
- Para regenerar depois de um patch: `pnpm game-data -- --force` e depois `pnpm --filter @ang/game-data run catalog`.

## Como ler

- **Valores base do XML**: dano e cura são os números do arquivo, **antes** da escala por item power, maestria, encantamento e bônus de dano. Servem para comparar armas entre si, não para prever o número que aparece na tela.
- **Dano "direto"** = soma das instâncias de dano da skill (inclui follow-ups/recasts, ticks de canal e pulsos); **DoT** = total do dano ao longo do tempo. Skills com vários golpes ou ramos condicionais aparecem somadas, então o total pode ser maior do que um único uso real entrega.
- **Mira**: `chão` (ponto no chão), `alvo` (unidade), `em si` (centrado em quem usa), `direção`.
- **Área**: `r` = raio em metros; retângulo = largura × comprimento; cone = ângulo × comprimento; `alc.` = alcance de cast.
- **Recarga** = `recastdelay` base (sem redução de cooldown). Pierce = redução de armadura (arm) e/ou resistência mágica (RM).
- Pierce/CC/defesa são seguidos pelas spells referenciadas (área no chão, aura, dash, fim do knockback…). Efeitos **condicionais** (carga, peso, vida do alvo, buff ativo) entram juntos; esses casos estão marcados em `notes` no JSON.

## Pierce (redução de armadura / resistência mágica)

| Item | Base | E | Mira | Área | Recarga | Pierce | Dano |
|---|---|---|---|---|---|---|---|
| Damnation Staff | `2H_CURSEDSTAFF_MORGANA` | CURSEULTIMATE | chão | r 13, alc. 12 | 30 s | 18% arm+RM, 6 s | 144 DoT (mágico) |
| Shadowcaller | `MAIN_CURSEDSTAFF_AVALON` | DYNAMIC_CURSE | em si | r 5, alc. 15 | 30 s | 30% arm+RM, 5 s (condicional) | 144 + 1990 DoT |
| Carving Sword | `2H_CLEAVER_HELL` | CLAYMORESLASH | direção | r 3, alc. 11 | 25 s | 5% / 10% / 15% / 20% arm+RM, 6 s (por estágio, condicional) | 540 físico |
| Crossbow | `2H_CROSSBOW` | SNIPESHOT_CROSSBOW | alvo | alc. 16 | 15 s | 15% arm+RM, 4 s | 386 físico |
| Spirithunter | `2H_HARPOON_HELL` | TAINTED_STEEL | direção | retângulo 2×6, alc. 26 | 30 s | 12% arm+RM + 4% RM, 4 s | 80 + 256 DoT |
| Dreadstorm Monarch | `MAIN_MACE_CRYSTAL` | MACE_CRYSTAL_FRAGMENT_STORM | direção | r 9, alc. 3 | 1,5 s | 18% arm+RM, 30 s (condicional) | 209 físico |
| Stalker Hood (capacete) | `HEAD_LEATHER_MORGANA` | SMELLOFBLOOD | em si | r 6 | 15 s | 35% arm+RM, 4 s | — |
| Mage Cowl (capacete) | `HEAD_CLOTH_SET3` | HELMET_FIREBREATH | direção | alc. 13 | 20 s | 8% arm+RM, 3 s | 144 DoT |

Pierce em **Q/W** (comum a toda a linha de arma): Backhand Knockback (W, luvas) 20% 5 s · Mimic (W, arcano: copia outra spell, números inflados) 17% · Armorpiercer (W, amaldiçoados) 17% 4 s · Axesmash (W, machados) 16% 8 s · Acid Bomb (W, bestas) 14% 3,5 s · Ironbreaker (Q, martelos) 12% 4 s · Frost Lance (W, gelo) 12% 3 s · Create Opening (Q, luvas) 12% 3 s. Lista completa em `notableQW` no JSON.

## Dano em área / burst (E com ≥ 150 de dano direto e área)

Ordenado pelo dano direto base. Totais muito altos (Ursine Maulers, Kingmaker, Energy Shaper) somam vários golpes/ticks.

| Item | Base | E | Mira | Área | Recarga | Dano | CC junto |
|---|---|---|---|---|---|---|---|
| Ursine Maulers | `2H_KNUCKLES_KEEPER` | PUMMELING_STRIKES | direção | r 15, cone 50°×17, alc. 11 | 20 s | 3600 + 1800 DoT (soma de golpes) | — |
| Kingmaker | `2H_CLAYMORE_AVALON` | MAJESTIC_SMASH | direção | retângulo 4×12, alc. 6 | 20 s | 1629 físico | knockback 0,25 m |
| Claymore | `2H_CLAYMORE` | CLAYMORECHARGE | alvo | r 6, alc. 13 | 20 s | 1432 físico | stun 0,8 s |
| Energy Shaper | `2H_CROSSBOW_CANNON_AVALON` | CROSSBOW_DIVINE_SHOT | direção | retângulo 3×26 | 35 s | 1332 + 1260 DoT | — |
| Bloodletter | `MAIN_RAPIER_MORGANA` | RAPIERSTAB | direção | r 3, alc. 11 | 35 s | 813 físico | — |
| Galatine Pair | `2H_DUALSCIMITAR_UNDEAD` | BLADE_AREA | em si | r 8,5 | 30 s | 793 mágico | — |
| Mistpiercer | `2H_BOW_AVALON` | HAWK_SHOT_MULTI1 | direção | retângulo 4×24 | 30 s ¹ | 676 (3 tiros) | — |
| Spiked Gauntlets | `2H_KNUCKLES_SET3` | IMPULSE_PUNCH | direção | r 16, alc. 13 | 20 s | 646 mágico | slow |
| Bridled Fury | `2H_DAGGER_KATAR_AVALON` | BACK_SLASH | direção | cone 135°×8 | 20 s | 613 físico | — |
| Wailing Bow | `2H_BOW_HELL` | HELL_ARROW | direção | alc. 24 | 25 s | 603 | — |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | alvo | r 6, alc. 12 | 25 s | 498 mágico | stun 2 s |
| Longbow | `2H_LONGBOW` | ARROWRAIN | chão | r 5, alc. 15 | 15 s | 488 | slow |
| Brimstone Staff | `2H_FIRESTAFF_HELL` | METEOR | chão | r 5, alc. 15 | 30 s | 434 mágico | knockback 3 m |
| Permafrost Prism | `2H_ICECRYSTAL_UNDEAD` | FROST_ULTIMATE | chão | r 7, alc. 15 | 30 s | 427 mágico | stun 1 s |
| Siegebow | `2H_CROSSBOWLARGE_MORGANA` | CROSSBOW_CONE_ULTIMATE | direção | cone 45°×20 | 30 s | 420 mágico | — |
| Iron-clad Staff | `2H_IRONCLADEDSTAFF` | QSWHIRLWIND | em si | r 5 | 29 s | 385 físico | knockback 12 m |
| Hellfire Hands | `2H_KNUCKLES_HELL` | BOULDER_TOSS | chão | r 4, alc. 10 | 20 s | 379 + 216 DoT | — |
| Greataxe | `2H_AXE` | AXEWHIRLWIND2 | em si | r 5 | 25 s | 336 físico | — |
| Evensong | `2H_ARCANE_RINGPAIR_AVALON` | ARCANE_METEOR | chão | r 5, alc. 15 | 25 s | 334 mágico | slow |
| Great Frost Staff | `2H_FROSTSTAFF` | HAIL_MULTI_1 | chão | r 5, alc. 15 | — ² | 320 mágico | — |
| Hand of Justice | `2H_HAMMER_AVALON` | SPINNING_SMASH | chão | r 5, alc. 13 | 30 s | 274 físico | stun 0,8 s + puxão |
| Realmbreaker | `2H_AXE_AVALON` | LETHAL_CLEAVER | chão | r 4, alc. 10 | 25 s | 212 físico | knockback 1,25 m |
| Great Fire Staff | `2H_FIRESTAFF` | FLAMEPILLAR | chão | r 4, alc. 15 | 15 s | 200 mágico | — |

Outras com dano alto mas sem área ou de alvo único (`dps`): Warbow 935 (skillshot que para no 1º alvo, alc. 26, 10 s), Broadsword 671, Pike 583, Black Hands 590, Arctic Staff 912 (canal), Dagger Pair 764. DoT grande de área: Blazing Staff 5700 DoT, Astral Staff 4851 DoT, Glacial Staff 2910 DoT, Bow of Badon 2499 DoT (totais ao longo da duração, não por segundo).

¹ recarga vinda da sequência de recasts (multispell). ² `HAIL_MULTI_1` tem recastdelay de 1 s no XML; a recarga real deve estar na cadeia de recasts e não foi resolvida.

## CC (stun, root, knockback, silence)

| Item | Base | E | Mira | Área | Recarga | CC |
|---|---|---|---|---|---|---|
| Truebolt Hammer | `2H_HAMMER_CRYSTAL` | CRYSTALWAVE | direção | cone 15°×35 | 25 s | stun 3,2 s |
| Polehammer | `2H_POLEHAMMER` | GROUNDBREAKER2 | direção | retângulo 4×20 | 15 s | stun 2,7 s |
| Great Arcane Staff | `2H_ARCANESTAFF` | TIME_FREEZE | chão | r 5, alc. 14 | 72 s | stun 2,5 s |
| Grovekeeper | `2H_RAM_KEEPER` | RAM_CHARGE | chão | r 6, alc. 16 | 30 s | stun 2,5 s + knockbacks |
| Tombhammer | `2H_HAMMER_UNDEAD` | UNDEADHAND | chão | r 2,5, alc. 12 | 14 s | stun 2,48 s |
| Great Hammer | `2H_HAMMER` | HAMMERTACKLE | direção | r 3, alc. 11 | 20 s | stun 2,35 s + knockback 2 m |
| Hammer | `MAIN_HAMMER` | HAMMERWHIRLWIND2 | em si | r 5,5 | 15 s | stun 2,25 s |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | alvo | r 6 | 25 s | stun 2 s |
| Mace | `MAIN_MACE` | MACELEAP | chão | r 5, alc. 11 | 25 s | stun 1,8 s |
| Heron Spear | `MAIN_SPEAR_KEEPER` | SPEARTHROW | direção | retângulo 2,5×5 | 20 s | stun 1,75 s |
| Permafrost Prism | `2H_ICECRYSTAL_UNDEAD` | FROST_ULTIMATE | chão | r 7 | 30 s | stun 1 s |
| Grailseeker | `2H_QUARTERSTAFF_AVALON` | SOULSHAKER | direção | retângulo 2×20 | 20 s | root 3,5 s / 2 s |
| Pike | `2H_SPEAR` | HALBERDSMASH | alvo | alc. 5,5 | 15 s | root 2,79 s |
| Trinity Spear | `2H_TRIDENT_UNDEAD` | TRIDENTTHROW | chão | r 8 | 30 s | root 2,65 s |
| Nature Staff | `MAIN_NATURESTAFF` | CIRCLEOFLIFE | em si | r 11 | 18 s | root 2 s |
| Demonic Staff | `2H_DEMONICSTAFF` | CURSED_WALL | direção | retângulo 6×4,5 | 25 s | movimento forçado 1,25–2,25 s |
| Bedrock Mace | `MAIN_ROCKMACE_KEEPER` | PRIMALSLAM | direção | alc. 18 | 27,5 s | knockback 18 m |
| Iron-clad Staff | `2H_IRONCLADEDSTAFF` | QSWHIRLWIND | em si | r 5 | 29 s | knockback 12 m |
| Great Holy Staff | `2H_HOLYSTAFF` | HOLYEXPLOSION | em si | r 7 | 18 s | knockback 10 m |
| Hoarfrost Staff | `MAIN_FROSTSTAFF_KEEPER` | ICEROCK_EXPLODE | direção | r 2,5, alc. 26 | 20 s | knockback 10 m |
| Black Hands | `2H_IRONGAUNTLETS_HELL` | PUNCHCOMBO | alvo | alc. 2 | 20 s | stun 1,1 s + knockback 9 m |
| Rotcaller Staff | `MAIN_CURSEDSTAFF_CRYSTAL` | CURSE_SKELETON_BARF_FDHR | direção | cone 40°×16 | 35 s | knockback 6 m |
| Arcane Staff | `MAIN_ARCANESTAFF` | ARCANEORB2 | direção | r 6, alc. 25 | 20 s | silence 1,68 / 3,36 s |
| Heavy Mace | `2H_MACE` | SHRIEKMACE | em si | r 6 | 20 s | silence 2,33 s |
| Clarent Blade | `MAIN_SCIMITAR_MORGANA` | MIGHTYSWING | direção | retângulo 4,5×1,75 | 15 s | silence 2,25 s |

CC em armadura/capacete/bota: Duskweaver Boots (stun 2,5 s + knockback 15 m), Royal Helmet (stun 2,2 s), Judicator Helmet (stun 1,5 s, em si), Knight Armor (knockback 8,75 m, muralha 12×1,5), Robe of Purity (knockback 12 m, r 3), Fiend Robe (movimento forçado 2 s, r 4), Hellion Hood (silence 5 s, r 6), Demon Helmet (silence 3,3 s, r 4).

## Puxões (clap)

| Item | Base | E | Mira | Área | Recarga | Efeito |
|---|---|---|---|---|---|---|
| Hand of Justice | `2H_HAMMER_AVALON` | SPINNING_SMASH | chão | r 5, alc. 13 | 30 s | puxão + stun 0,8 s + 274 dano |
| Camlann Mace | `2H_MACE_MORGANA` | VACUUMSLASH | direção | r 8, alc. 25 | 25 s | puxão + stun 0,8 s |
| Witchwork Staff | `MAIN_ARCANESTAFF_UNDEAD` | BLACKHOLE | chão | r 6, alc. 14 | 20 s | puxão + 161 dano |
| Glaive | `2H_GLAIVE` | SHOVEL | alvo | alc. 5 | 18 s | puxão + 470 dano |
| Graveguard Armor | `ARMOR_PLATE_UNDEAD` | ARMORCHAIN | alvo | alc. 2 | 40 s | puxão |
| Fiend Sandals | `SHOES_CLOTH_HELL` | SWAP | alvo | alc. 10 | 20 s | troca de posição |

Puxões em W: `PBAOE_PULL` (linha das maças: Heavy Mace, Camlann, Oathkeepers…, 30 s), `SKILLSHOT_PULL` (linha das lanças/glaives, 20 s, + root), `TRIPLE_KICK` (luvas, 18 s). **Distância do puxão:** o XML só dá `pullwhere`/`enddistance`, que não viram metros diretos; não está no catálogo.

## Purge (remove buffs do inimigo)

| Item | Base | E | Mira | Área | Recarga | Remove |
|---|---|---|---|---|---|---|
| Heavy Mace | `2H_MACE` | SHRIEKMACE | em si | r 6 | 20 s | buffs, curas, buffs de movimento, escudos |
| Black Hands | `2H_IRONGAUNTLETS_HELL` | PUNCHCOMBO | alvo | alc. 2 | 20 s | buffs, curas, movimento, escudos |
| Daybreaker | `MAIN_SPEAR_LANCE_AVALON` | LANCE_CHARGE | direção | r 3, alc. 16 | 25 s | buffs, curas, movimento, escudos |
| Arcane Staff | `MAIN_ARCANESTAFF` | ARCANEORB2 | direção | r 6, alc. 25 | 20 s | buffs, movimento, escudos |
| Lifecurse Staff | `MAIN_CURSEDSTAFF_UNDEAD` | ENFEEBLEBLADES | chão | r 6,5 | 63 s | buffs, movimento, escudos |
| Fists of Avalon | `2H_KNUCKLES_AVALON` | TRIPLECOMBO_DIVEKICK | chão | r 4 | 25 s | buffs, movimento, escudos |
| Fiend Cowl (capacete) | `HEAD_CLOTH_HELL` | PURGE_HELMET | alvo | alc. 9 | 40 s | buffs, curas, movimento, escudos |
| Helmet of Valor (capacete) | `HEAD_PLATE_AVALON` | PURIFYING_SMOKE | chão | r 4, alc. 11 | 40 s | buffs do inimigo **e** cleanse de aliados |
| Knight Armor | `ARMOR_PLATE_SET2` | WINDWALL | direção | 12×1,5 | 40 s | buffs, movimento, escudos |
| Exalted Staff | `2H_HOLYSTAFF_CRYSTAL` | HOLY_DISPEL | chão | r 5, alc. 12 | 65 s | **áreas inimigas no chão** (não buffs) + cura 138 |

Parciais: Claws e Black Monk Staff (só escudos), Great Cursed Staff (só curas), Duskweaver Armor (só buff de movimento).

## Defesas de grupo

| Item | Base | Skill | Mira | Área | Recarga | Efeito |
|---|---|---|---|---|---|---|
| **Demon Armor** | `ARMOR_PLATE_HELL` | REFLECTAREA | em si | aura r 7 (até 9 aliados) | 40 s | aliados: +43% arm+RM e reflete 50% do dano por 6 s; canal de 2×6 s; **quem usa perde 37% arm+RM** |
| **Judicator Armor** | `ARMOR_PLATE_KEEPER` | FORCESHIELD | em si | r 7 (até 10) | 50 s | aliados na área: +25% arm+RM (área dura 8 s) |
| **Guardian Helmet** | `HEAD_PLATE_SET3` | EMERGENCY_SHIELD | em si | r 5 (até 10) | 30 s | escudo 200 (vida > 40%) ou 300 (vida ≤ 40%) por 4 s + remove DoTs |
| Guardian Armor | `ARMOR_PLATE_SET3` | ENFEEBLEAURA | em si | r 7 | 30 s | inimigos: −60% / −25% de dano (ataque e spell), 5 s |
| Knight Helmet | `HEAD_PLATE_SET2` | DISRUPTIONIMMUNITY | em si | r 5 | 25 s | aliados imunes a movimento forçado e slow |
| **Hallowfall** | `MAIN_HOLYSTAFF_AVALON` | DIVINE_JUMP | chão | r 5, alc. 11 | 30 s | salto: cura 135 em área, quem usa fica invulnerável 1 s, knockback 1 m, devolve 25% da recarga da E |
| Fallen Staff | `2H_HOLYSTAFF_HELL` | HOLY_ULTIMATE | chão | r 5,5, alc. 14 | 30 s | aliados: invulneráveis 2 s, cleanse (CC/debuff/DoT), imunes a CC, cura 270 |
| Malevolent Locus | `2H_ENIGMATICORB_MORGANA` | VOID | chão | r 8,5, alc. 15 | 62 s | aliados: +30% arm+RM 6 s, cleanse, imunes a CC |
| Oathkeepers | `2H_DUALMACE_AVALON` | BLESSED_MACES | direção | retângulo 18×2,5 | 30 s | escudo 400 por 5 s + 30% de velocidade |
| Divine Staff | `2H_DIVINESTAFF` | HOLYSHIELD | alvo | alc. 13 | 25 s ¹ | escudo 500 por 4 s + cura 160 |
| Truebolt Hammer | `2H_HAMMER_CRYSTAL` | CRYSTALWAVE | direção | cone 15°×35 | 25 s | escudo 350 por 4 s (além do stun) |
| Enigmatic Staff | `2H_ENIGMATICSTAFF` | INVULNERABILITY | alvo (aliado) | alc. 14 | 30 s | escudo 240 por 2 s (canal de 7 s) |
| Chillhowl | `MAIN_FROSTSTAFF_AVALON` | FROZEN_CRYSTAL | alvo | r 6 | 25 s | em aliado: invulnerável ~2 s; em inimigo: stun 2 s + 498 de dano |
| Great Holy Staff | `2H_HOLYSTAFF` | HOLYEXPLOSION | em si | r 7 | 18 s | aliados +16% arm+RM 3 s, cura 250, knockback 10 m |
| Lifetouch Staff | `MAIN_HOLYSTAFF_MORGANA` | HOLYTOUCH | alvo | alc. 11 | 20 s | cleanse + imunidade a CC + cura 385 |
| Knight Boots | `SHOES_PLATE_SET2` | CHARGE_SHIELD | alvo | r 7 | 18 s | escudo 250 por 3 s (em si e aliados) |
| Rampant Staff | `2H_NATURESTAFF_KEEPER` | SPIRITANIMAL | direção | r 2,5 | 30 s | cura 390 + remove DoTs |

Defesas **pessoais** relevantes: Cleric Cowl (invulnerável 4,25 s, 90 s), Mistwalker Jacket (invulnerável 5 s), Feyscale Sandals (invulnerável 4,5 s), Soldier Helmet (invulnerável 2,75 s + imune a CC), Royal Shoes (invulnerável 2 s), Jacket of Tenacity (+80% arm+RM 4 s), Cultist Robe e Armor of Valor (+40% arm+RM), Mage Robe e Siegebow (+50% defesa contra jogadores 4 s), Hunter Hood (reflete 85%).

Cura forte de E: Nature Staff 640 (r 11), Druidic Staff 625 (alvo, reseta), Blight Staff 576 (r 9), Forgebark Staff 576, Lifetouch 385, Rampant 390, Wild Staff 345 (r 7), Holy Staff 320.

## Engage, haste e reset

- **Haste de grupo**: Occult Staff (ARCANECORRIDOR: corredor 4×25, aliados +60% de velocidade por 8 s, inimigos −30%), Trinity Spear (+50% por 6 s), Oathkeepers (+30% por 5 s).
- **Acelera recargas (grupo)**: Royal Jacket (ROYAL_BANNER: aliados +50% de redução de cooldown por 7 s, r 5, 50 s).
- **Dash de engage com CC**: Grovekeeper, Great Hammer, Mace, Hand of Justice, Realmbreaker, Claymore, Spear, Duskweaver Boots, Judicator Boots.
- **Reset**: Specter Hood (zera a recarga da armadura, útil com Demon Armor/Judicator; 60 s), Warbow (−2 s da E), Hallowfall (−25% da E), Crystal Reaper (−33% de Q/W/E). Armas com recast (multispell) que zeram a própria E só para liberar o 2º cast não contam como reset.

## Offhands

Nenhuma offhand tem skill ativa no `items.xml`, só atributos (o JSON lista `stats` do T8.0, por exemplo defesa contra jogadores dos escudos e bônus de dano de livros/tochas). Não dá para classificar por função a partir das spells.

## Limitações conhecidas

1. **Escala**: os números são da base do XML. O valor real no jogo depende do item power, da maestria e dos bônus, e o catálogo não calcula isso.
2. **Somas**: o dano de skills de vários golpes (canal, pulsos, recasts/multispell) é somado. Os ramos condicionais (`IfSpellActive`, carga, peso, vida do alvo) também entram, então Carving Sword aparece com 4 estágios de pierce e Ursine Maulers com 3600.
3. **Duração de efeitos em área**: buffs aplicados por área/aura costumam ter `time` curto e são renovados enquanto o alvo está na área. A duração mostrada é a do buff no XML; a duração da área está no próprio XML (Judicator: área de 8 s).
4. **Distância de puxão** não aparece em metros. **Raio** vem do maior círculo declarado (indicador, área ou `effectarearadius`); em skills de linha ou cone, o raio pode ser o da explosão final.
5. **Recarga**: skills multispell (Mistpiercer, Divine Staff, Morning Star, Demonfang…) usam a recarga do recast. `SWORD_BERSERK_RUN_RE` (Infinity Blade) ficou sem recarga, e `HAIL_MULTI_1` mostra 1 s.
6. **Armaduras/capacetes/botas**: a "skill característica" é a última da lista do item (a exclusiva). As outras opções selecionáveis ficam em `options`.
7. **Mimic** (W arcano) copia spells de outros jogadores, então os números dele não representam a skill em si.
8. **Sem papel atribuído**: Bow, Whispering Bow e Dagger (E de buff próprio de ataque), além de várias botas/capacetes de mobilidade pessoal e buffs de cast. O vocabulário fixo não tem categoria para isso.
