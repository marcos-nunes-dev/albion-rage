# Catálogo de dados do tráfego do Albion

Levantamento do que dá para extrair passivamente do tráfego do jogo, pensando nas análises de ZvZ.

**Legenda de confiança**
- ✅ **verificado** na nossa captura real (`captures/luta-20261127-114149.pcap`, 27/11/2026: Queda Santa contra mobs keeper)
- 📘 **via StatisticsAnalysisTool**: o projeto usa esse layout em produção, mas ainda não vimos o evento numa captura nossa
- 🟡 **inferido**: o valor e o formato fazem sentido, mas falta confirmar numa luta real

Convenções:
- `pN` = parâmetro N do evento.
- **tick** = relógio do servidor em milissegundos. É o **mesmo relógio** em todos os eventos do mesmo servidor: o `p1` do HealthUpdate e o `p4` do CastSpell batem entre si.
- **ticks .NET** = `DateTime` em intervalos de 100 ns (valores como `639313873117143103`).

---

## 1. Contexto e sincronização (base para juntar as gravações de vários jogadores)

| Dado | Fonte | Conf. | Observações |
|---|---|---|---|
| Servidor de jogo | `GetGameServerByCluster` (resposta) p0 = `live01-win-23.dc02.albiononline.com:5056` | ✅ | Identifica a instância do servidor. Duas gravações no mesmo servidor e no mesmo cluster estão vendo **o mesmo mundo**. |
| Mapa (cluster) | `Join` p8 = `"0309"`; `ChangeCluster` (resposta) p0 | ✅ | Troca a cada mudança de mapa. |
| Relógio do servidor | `TimeSync` p0 = tick (ms), p1 = segundo contador; chega a cada ~10 s | ✅ | Converte tick ↔ hora real para cada gravação. |
| Ticks nos eventos | `HealthUpdate(s)` p1, `CastSpell` p4, `CastStart` p1, `Attack` p1, `EnergyUpdate` p1, `Mounted` p1, `RegenerationHealthChanged` p1, `NewMob` p9, `TimeSync` p0 | ✅ | Permite **deduplicar** o mesmo evento visto por vários gravadores. ⚠️ **Não são o tick atual:** `NewCharacter` p18 (tick da última mudança de estado, pode ter minutos), `ForcedMovement` p3 (tick do **fim** do deslocamento), `NewSpellEffectArea` p6 (contador). Usar esses campos como tick quebrou a segmentação; o `ang validate` agora confere isso. |
| Object ID | `p0` de quase todos os eventos | ✅ | Válido por servidor/mapa: é o mesmo para todos os gravadores na mesma instância, mas muda quando o jogador troca de mapa. |
| GUID do jogador | `NewCharacter` p7, `Join` p1, `GuildPlayerUpdated` p0 | ✅ | **ID permanente** do personagem (16 bytes). Chave ideal para o banco de dados. |

## 2. Identidade, guilda e party

| Dado | Fonte | Conf. |
|---|---|---|
| Nome, guilda, aliança | `NewCharacter` p1 / p8 / p51 | ✅ |
| GUID da guilda / aliança | `NewCharacter` p9 / p52 (🟡 p52 = aliança) | ✅/🟡 |
| Jogador local | `Join` (resposta): p0 objectId, p1 GUID, p2 nome, p58 guilda, p79 aliança, p9 posição inicial | ✅ |
| Equipamento (10 slots: arma, offhand, cabeça, peito, botas, bolsa, capa, montaria, poção, comida) | `NewCharacter` p40, `CharacterEquipmentChanged` p2 → índices em `items.txt` | ✅ |
| **Skills escolhidas** (loadout) | `NewCharacter` p43 / `CharacterEquipmentChanged` p7: 14 índices de spell, `-1` = vazio. **Slots** (cruzando com as skills dos itens equipados de 46 jogadores): 0 = Q, 1 = W, **2 = E** (46/47), **3 = peitoral/armadura** (Demon Armor), **4 = capacete**, **5 = botas**, 12 = poção, 13 = comida | ✅ |
| Loadout do **próprio** gravador | não vem no `NewCharacter`; o app deduz pelas teclas (`CastStart` request: slot + spell) | ✅ |
| IP do jogador (item power) e outros atributos | `NewCharacter` p37 (ex.: 48754) e outros | 🟡 |
| Party | `PartyJoined` p8 = GUIDs, **p9 = nomes**; `PartyPlayerJoined` p1 GUID, p2 nome; `PartyPlayerLeft` p1 GUID; `PartyDisbanded` | 📘 |
| Membros da guilda online | `GuildPlayerUpdated` p0 GUID, p1 nome | ✅ |

## 3. Dano e cura

| Dado | Fonte | Conf. |
|---|---|---|
| Dano e cura (um evento) | `HealthUpdate`: p0 alvo, p1 tick, p2 variação (− dano / + cura), p3 HP novo, p4 tipo (1 físico, 2 mágico), p5 origem, p6 causador, p7 spell (≤ 0 = auto-ataque) | ✅ |
| Vários em lote | `HealthUpdates`: p0 alvo, demais parâmetros em arrays paralelos | ✅ |
| Origem do efeito | p5: 0 corpo-a-corpo, 1 à distância, 2 spell direta, 3 área, 4 passiva, 5 dano ao longo do tempo (DoT), **6 refletido**, 7 custo, 8 servidor | ✅ (valores 0–3 vistos; o resto vem do enum do SA) |
| HP atual e máximo | `RegenerationHealthChanged` p0, p2 atual, p3 máximo; `NewCharacter` p22/p23 | ✅ |
| Overheal | HP novo (p3) igual ao máximo | 🟡 derivável |

## 4. Skills e casts

| Dado | Fonte | Conf. |
|---|---|---|
| Início do cast (canalização) | `CastStart`: p0 caster, p1 tick, p2 posição **do alvo** (igual ao `CastSpell` p2, não a posição de quem lança), p5 spell, p7 alvo, p8 sequência | ✅ |
| **Skill lançada** | `CastSpell`: p0 caster, p1 alvo (objeto), **p2 posição-alvo no mundo**, p3 spell, p4/p5 ticks, p6 sequência | ✅ |
| Fim do cast | `CastFinished`: p0 caster, p1 alvo, p2 spell, p4 sequência, p5 ticks .NET | ✅ |
| Cancelamento | `CastCancel` | 🟡 (não apareceu) |
| **Quem a skill atingiu** (mesmo sem dano: CC, knockback, buff) | `CastHit`: p0 alvo, p1 caster, p2 spell, **p4 = sequência do cast** (igual ao `CastSpell` p6: liga "lançou" a "acertou"; 0 = sub-efeito); `CastHits`: p0 alvo, p1[] casters, p2[] spells (sem sequência) | ✅ |
| Área persistente no chão | `NewSpellEffectArea`: p0 id da área, p1 caster, p2 posição, p3 ângulo/raio 🟡, p4 spell, p6 contador (não é tick) | ✅ |
| Vários casts de uma vez | `CastSpells`: p0 caster, p1[] alvos, p2 posição, p4 spell | ✅ |
| Custo de energia por skill | `EnergyUpdate`: p0 quem, p2 variação, p3 energia nova, p6 spell | ✅ |
| Auto-ataque | `Attack`: p0 atacante, p1 tick, p2 alvo, p3 sequência | ✅ |
| Definição de cada spell (nome, recast, categoria, CC, pierce, área) | `spells.xml` (índice = ordem no arquivo) | ✅ (os nomes bateram 100%) |

## 5. CC, deslocamento forçado e pierce

| Dado | Fonte | Conf. |
|---|---|---|
| **Puxão / knockback com posição** | `ForcedMovement`: p0 quem foi movido, p3 tick do **fim** do movimento, p4 velocidade/duração, **p5 = [x0, y0, x1, y1]** (origem e destino), p7 spell, p9 caster | ✅ |
| CC que cada spell aplica | `spells.xml`: `<stun time=…>`, `<root>`, `<silence>`, `<knockback>`… (ex.: `FROST_ULTIMATE_EFFECT` = stun de 1 s) | ✅ |
| **Pierce** (redução de resistência) | `spells.xml`: `<buffovertime type="physicalarmor\|magicresistance" value="-0.18" time="6">` (ex.: `CURSEULTIMATE_EFFECT`) | ✅ |
| Buffs e debuffs ativos em cada entidade | `ActiveSpellEffectsUpdate`: p0 entidade, p1[] spells ativas, p2/p3 força 🟡, p4[] ticks de início/fim 🟡 | ✅ (lista) / 🟡 (tempos) |
| Knockdown (jogador derrubado) | `KnockedDown`: p0 derrubado, p2/p3 quem derrubou (id/nome) | 📘 |
| Imunidade a CC | aparece como buff (ex.: `DISRUPTIONIMMUNITY`) | ✅ |

**Como calcular o "tempo de CC aplicado":** para cada `CastHit` de um aliado num inimigo, somar a duração de CC definida na spell (`spells.xml`). Dá para refinar confirmando o tempo real no `ActiveSpellEffectsUpdate` do inimigo, que já considera diminishing returns e resistência a CC.

**Como calcular o "pierce aplicado":** para cada `CastHit` de uma spell com `buffovertime` negativo de armadura ou resistência mágica, contar as aplicações × valor × duração.

## 6. Mortes e abates

| Dado | Fonte | Conf. |
|---|---|---|
| Quem matou quem | `KilledPlayer`: p0 matador, p1 morto, p2 nome do morto | 📘 |
| Morte com contexto | `Died`: p1 morto, p2 nome, p3 guilda; p9 matador, p10 nome, p11 guilda; p17 se foi letal | 📘 |
| Loot do morto | `NewLoot`, `OtherGrabbedLoot` (p2 quem pegou) | ✅ |

## 7. Posição

| Dado | Fonte | Conf. |
|---|---|---|
| Posição de **outros jogadores** em tempo real | `Move` p1 (bytes) / `NewCharacter` p16/p17 | ❌ ofuscada (XOR com chave criptografada) |
| Posição no momento do cast / mira da skill | `CastSpell` p2, `CastStart` p2, `CastSpells` p2 | ✅ |
| Posição antes e depois de puxão/knockback | `ForcedMovement` p5 | ✅ |
| Posição das áreas de efeito | `NewSpellEffectArea` p2 | ✅ |
| Posição dos mobs | `NewMob` p7/p8 | ✅ |
| Posição do **próprio** gravador (contínua) | `Move` (request): p1 posição, p3 destino, p4 velocidade | ✅ |

Com vários jogadores gravando, cada um envia a própria posição contínua. Assim temos a **trilha de movimento** de todos que instalarem o app.

## 8. Recursos, montaria e estado

| Dado | Fonte | Conf. |
|---|---|---|
| Energia | `EnergyUpdate`, `RegenerationEnergyChanged`, `NewCharacter` p27/p28 | ✅ |
| Montou / desmontou | `Mounted` p0, p2 item da montaria, p7 montado; `MountStart` | ✅ |
| Desmonte por dano (`DISMOUNTED_HOSTILE`) | `CastSpell`/buff | ✅ |
| Poção, comida, buffs | `CastSpell` (ex.: `POTION_MAXHP_P1`, `FOOD_BUFF_CASTSPEED_CDR_P1`) e `ActiveSpellEffectsUpdate` | ✅ |
| Em combate (só do próprio gravador) | `InCombatStateUpdate` p1 causando dano, p2 recebendo dano | ✅ |
| Cooldowns (só do próprio gravador) | `SpellCooldownUpdate`: p0 slots (bytes), **p1 tick em que cada slot fica pronto**, p2 ticks de início (às vezes ausente), p3 duração (.NET). **Não** chega a cada cast: só quando a recarga é recalculada (spawn, comida/itens de redução de recarga). Ex. real: depois do omelete, o fim da recarga do E passou de cast+30 s para cast+26,8 s | ✅ |

## 9. Apenas do próprio gravador (pedidos que o cliente envia)

| Dado | Fonte | Conf. |
|---|---|---|
| Tecla apertada e mira (inclusive casts que o servidor recusou) | `CastStart` (request): p0 ticks .NET, **p1 slot** (0 = Q, 1 = W, 2 = E…), p4 spell, p5 alvo, p6 posição da mira | ✅ |
| Auto-ataque | `AttackStart` (request): p1 alvo | ✅ |
| Troca de skill | `EquipmentItemChangeSpell` (request) | ✅ |

## 10. NÃO coletar (privacidade e ruído)

Nunca sai da máquina do jogador:
- `ExtendedHardwareStats` (GPU, CPU, sistema operacional)
- `ClientPerformanceStats`
- chat (`ChatSay`…)
- prata, ouro e fama (`UpdateMoney`, `UpdateCurrency`, `UpdateFame`)
- correio, banco, mercado, conquistas e jornais
- IP e porta da conexão

---

## Métricas desejadas × fontes

| Métrica | Fonte | Viabilidade |
|---|---|---|
| Dano causado / recebido | `HealthUpdate(s)` | ✅ |
| Cura feita / recebida, overheal | `HealthUpdate(s)` (+), HP novo vs máximo | ✅ |
| Tempo de CC aplicado | `CastHit` + CC do `spells.xml` (+ `ActiveSpellEffectsUpdate`) | ✅ estimado / 🟡 exato |
| Pierce aplicado | `CastHit` + `buffovertime` do `spells.xml` | ✅ |
| Puxões e knockbacks (quantos inimigos, distância) | `ForcedMovement` | ✅ |
| Abates, mortes, knockdowns | `KilledPlayer`, `Died`, `KnockedDown` | 📘 (confirmar em ZvZ) |
| Reflect tomado (Demon Armor) | `HealthUpdate` origem 6 | ✅ |
| Skills usadas, inclusive as que erraram | `CastSpell` | ✅ |
| Onde a skill foi jogada | `CastSpell` p2 | ✅ |
| Ordem e timing do drop | `CastSpell` + primeiro `HealthUpdate`/`CastHit` | ✅ |
| Uso de poção e comida, tempo montado | `CastSpell`, `Mounted` | ✅ |
| Skill de drop pronta ou em recarga no momento do drop | último `CastSpell` + recarga do `spells.xml` (estimado, com margem de 15% de redução de recarga); exato para quem tem o app (`SpellCooldownUpdate`) | ✅ estimado / ✅ exato com app |
| Reset do Capuz de Assassino / Casaco Real | `CastSpell` de `SUMMONER_CD_REDUCTION` (canaliza 3 s com 80% de redução de recarga) e `ROYAL_BANNER` (30% por 7 s); aliados que recebem o estandarte aparecem com `ROYAL_BANNER_EFFECT` (50% por 7 s) no `ActiveSpellEffectsUpdate`. Também os `<resetcooldowns>` do `spells.xml` (reset total ou parcial de Q/W/E/armadura…). A fórmula da redução ainda não foi confirmada: o ganho fica entre d·r e d·r/(1−r) (Capuz: 2,4 s a 12 s), por isso pode virar "talvez em recarga". **Calibrar no teste real**: alguém com o app usa o Capuz logo após o E e o `SpellCooldownUpdate` mostra o ganho exato | 🟡 cast ✅ · fórmula a calibrar · estandarte recebido a confirmar |
| Sobrevivência no engage inimigo (poção, skills de armadura/capacete/botas) | `CastSpell` + slot do loadout (3/4/5/12/13) | ✅ |
| Build de cada jogador (itens + Q/W/E escolhidos) | `NewCharacter` p40/p43 | ✅ |
| Trilha de movimento | `Move` (request) de cada gravador | ✅ só para quem tem o app |
| Comp inimiga (armas e builds) | `NewCharacter` dos inimigos | ✅ |

## Pendências de validação (precisam de uma luta com várias pessoas)

Todas são conferidas automaticamente pelo `pnpm ang validate` (ver [teste-real.md](teste-real.md)):

1. `CastSpell` de **outros jogadores** chega com a posição-alvo? Vimos isso em mobs.
2. Layouts de `KilledPlayer`, `Died` e `KnockedDown`.
3. Tempos de início e fim em `ActiveSpellEffectsUpdate` p4, para o CC exato.
4. Duas gravações simultâneas do mesmo evento: tick e object id idênticos (deduplicação).
5. Spells usadas batem com o loadout anunciado (slots), também para armas que não testamos.
6. Golem: quais spells o Golem transformado usa no clap (hoje a comp aceita `SHAPESHIFT*` e a E).
