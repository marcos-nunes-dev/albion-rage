import { describe, expect, it } from 'vitest'
import { localize, localizeText } from '../src'

const en = (s: string) => localizeText('en', s)

describe("the analysis' sentences in English", () => {
  it('a drop issue with distance and reach, the boots named as the English client does', () => {
    expect(en('estava a 73.5 m do drop (alcance ≈ 30.5 m: skill 0 m + 17 m a pé em 3 s + Salto Evasivo 14 m): não dava para chegar')).toBe(
      "was 73.5 m from the drop (reach ≈ 30.5 m: skill 0 m + 17 m on foot in 3 s + Evasive Jump 14 m): couldn't make it",
    )
  })

  // review 2026-12-25 (superficies P1-1): the ready skill kept its Portuguese name ("W (Purificação Motivadora)")
  it("a death's ready list names each skill in English, by its key", () => {
    expect(en('Morreu aos 1:00 com peito, W (Purificação Motivadora) disponíveis.')).toBe(
      'Died at 1:00 with chest, W (Motivating Cleanse) ready.',
    )
    expect(en('Morreu aos 1:00 sob CC: W (Purificação Motivadora) disponível, mas sem como usar.')).toBe(
      'Died at 1:00 under CC: W (Motivating Cleanse) ready, but no way to use it.',
    )
    expect(
      en(
        'Morreu aos 1:00 numa rajada (de 70% de vida a morto em 1,2 s): peito, W (Purificação Motivadora) disponíveis, sem tempo de reagir.',
      ),
    ).toBe('Died at 1:00 in a burst (from 70% health to dead in 1.2 s): chest, W (Motivating Cleanse) ready, no time to react.')
    expect(en('Morreu aos 1:00 com W (Purificação Motivadora) disponível (caiu de 70% de vida em 8 s).')).toBe(
      'Died at 1:00 with W (Motivating Cleanse) ready (fell from 70% health in 8 s).',
    )
  })

  it("a CC on another pack, with the drop's enemies it hit too", () => {
    expect(en('caiu 4.57s depois do primeiro CC, em 1 inimigo fora do drop (Player1) e 1 do drop (Player2)')).toBe(
      'landed 4.57s after the first CC, on 1 enemy outside the drop (Player1) and 1 of the drop (Player2)',
    )
    expect(en('caiu 6.05s depois do grosso do drop, em 2 inimigos fora do drop (Player1, Player3)')).toBe(
      'landed 6.05s after the bulk of the drop, on 2 enemies outside the drop (Player1, Player3)',
    )
  })

  it('did not use the drop skill, with the W that missed and the proof of being close', () => {
    expect(
      en(
        'não usou a skill de drop (Cataclismo) · usou Perfurador de Armadura 0.0s antes da primeira skill do drop: não acertou nenhum inimigo · acertou Player1, alvo do drop, durante o drop: estava perto',
      ),
    ).toBe(
      "didn't use the drop skill (Cataclysm) · used Armor Piercer 0.0s before the drop's first skill: hit no enemy · hit Player1, a target of the drop, during it: was close",
    )
  })

  it('a skill cast with the bulk of the drop that hit later', () => {
    expect(en('soltou com o grosso do drop e acertou 5.13s depois')).toBe('went in with the bulk of the drop and hit 5.13s later')
  })

  it('a skill timed from a later CC that held the pack', () => {
    expect(en('caiu 302ms antes do CC de Player1 (Investida Ardilosa), que segurou o pack')).toMatch(
      /^landed 302ms before Player1's CC \(.+\), which held the pack$/,
    )
    expect(en('caiu 3.12s depois do CC de Player1 (Investida Ardilosa), que segurou o pack (janela até 3.00s)')).toMatch(
      /^landed 3\.12s after Player1's CC \(.+\), which held the pack \(window up to 3\.00s\)$/,
    )
    expect(en('caiu 500ms depois do engage deles abrir, nos alvos do drop')).toBe(
      "landed 500ms after their engage opened, on the drop's targets",
    )
  })

  it('a sentence built from parts, each part on its own (skill and role names included)', () => {
    expect(
      en(
        'não reagiu ao engage inimigo · não usou Parede de Vento (Armadura de Cavaleiro (muralha)) · skill estava pronta: nenhum uso nos 40s anteriores · distância do engage desconhecida (posição não vista)',
      ),
    ).toBe(
      "didn't react to the enemy engage · didn't use Windwall (Knight Armor (wall)) · skill was ready: not used in the previous 40s · distance to the engage unknown (position not seen)",
    )
  })

  it('cooldowns, with what sped them up', () => {
    expect(
      en(
        'skill em recarga: usou há 14s, volta em até 16s (estimado) (antes, se tiver redução de recarga) · acelerou com Casaco Real de aliado há 0s (×2)',
      ),
    ).toBe(
      "skill on cooldown: used 14s ago, back within 16s (estimated) (sooner with cooldown reduction) · sped up by an ally's Royal Jacket 0s ago (×2)",
    )
  })

  it("a player's notes, numbers in English format", () => {
    expect(en('Nos 7 drops em que soltou a skill: média de 1.082 de dano e 1,6 inimigos acertados por drop; mediana dos DPS: 670.')).toBe(
      'In the 7 drops they used the skill: average 1,082 damage and 1.6 enemies hit per drop; allied DPS median: 670.',
    )
    // the comparisons say whose number it is (2026-12-23); reports frozen before keep the older sentence, still translated
    expect(
      en('Nos 7 drops em que soltou a skill: média de 1.082 de dano e 1,6 inimigos acertados por drop; mediana dos DPS aliados: 670.'),
    ).toBe('In the 7 drops they used the skill: average 1,082 damage and 1.6 enemies hit per drop; allied DPS median: 670.')
    expect(
      en(
        'Participou de 3 dos 9 abates nossos (33%) enquanto lutava (acertou a vítima nos 10 s antes ou deu o golpe final); mediana dos DPS aliados: 40%.',
      ),
    ).toBe(
      'Took part in 3 of our 9 kills (33%) while fighting (hit the victim in the 10 s before or dealt the killing blow); allied DPS median: 40%.',
    )
    expect(
      en(
        'Participou de 3 dos 9 abates nossos enquanto lutava (acertou a vítima nos 10 s antes ou deu o golpe final); mediana dos DPS: 40%.',
      ),
    ).toBe(
      'Took part in 3 of our 9 kills while fighting (hit the victim in the 10 s before or dealt the killing blow); allied DPS median: 40%.',
    )
    expect(en('Ficou 45 s sob CC, 1,8× a média dos DPS da guilda (25 s): posição exposta.')).toBe(
      "Spent 45 s under CC, 1.8× the average of the guild's DPS (25 s): an exposed position.",
    )
    expect(en('Ficou 30 s sob CC, 6 s por minuto de luta, 3,5× a média dos DPS da guilda (1,7 s/min): posição exposta.')).toBe(
      "Spent 30 s under CC, 6 s per minute of fighting, 3.5× the average of the guild's DPS (1.7 s/min): an exposed position.",
    )
    expect(en('Recebeu 3,1k de dano por minuto, 1,9× a média dos curadores da guild (1,6k/min): foi muito focado, posição exposta.')).toBe(
      "Took 3.1k damage per minute, 1.9× the average of the guild's healers (1.6k/min): heavily focused, an exposed position.",
    )
    expect(
      en('Drops: certo em 3 de 8 (2 atrasados, 2 sem acertar ninguém); outros 1 não contam (recarga, longe, derrubado ou fora de vista).'),
    ).toBe("Drops: right in 3 of 8 (2 late, 2 hitting no one); 1 other doesn't count (cooldown, far, knocked down or out of view).")
    expect(en('Drops: abriu 28; nos outros, certo em 0 de 6 (6 sem acertar ninguém); mais 1 não conta.')).toBe(
      "Drops: opened 28; in the others, right in 0 of 6 (6 hitting no one); 1 more doesn't count.",
    )
    expect(en('Drops: abriu 3.')).toBe('Drops: opened 3.')
    expect(en('estava congelado por Congelar Tempo de Player1 no drop')).toBe("was frozen by Player1's Time Freeze in the drop")
    expect(en('estava enraizado por Investida Ardilosa de Player1 no engage')).toMatch(/^was rooted by Player1's .+ in the engage$/)
    expect(en('o estrago perto dele veio no fim do engage (+7.75s): sem tempo para usar nele')).toBe(
      'the harm near them came at the end of the engage (+7.75s): no time to use it in it',
    )
    expect(en('Em perigo em 4 engages inimigos (caiu ou ficou abaixo de 70% de vida); usou defensiva, poção ou bota em 1.')).toBe(
      'In danger in 4 enemy engages (went down or dropped under 70% health); used a defensive, potion or boots in 1.',
    )
    expect(en('Na luta: poção 2× (10:03, 11:11) · bota 6×.')).toBe('In the fight: potion 2× (10:03, 11:11) · boots 6×.')
    expect(en('Cura por minuto na luta: 2º de 12 curadores (cada arma rende diferente: compare com cuidado).')).toBe(
      'Healing per minute in the fight: 2nd of 12 healers (each weapon yields differently: compare with care).',
    )
  })

  it("the fight style's reasons", () => {
    expect(en('6 de 13 drops nossos com 4+ jogadores juntos (média de 13,6 por rajada)')).toBe(
      '6 of our 13 drops with 4+ players together (average 13.6 per burst)',
    )
    expect(en('desavence: sem contagem · Ignum: com contagem')).toBe('desavence: no count · Ignum: on a count')
    expect(en('ritmo da E: 9,1x mais E juntas do que em volta (31 E de quem não é tanque)')).toBe(
      'E rhythm: 9.1x more E together than around (31 E of the non-tanks)',
    )
    expect(en('poucas E vistas para ler o ritmo (5)')).toBe('too few E seen to read the rhythm (5)')
    expect(en('estilo informado no envio')).toBe('style given when the fight was sent')
  })

  it('anything unknown stays as written', () => {
    expect(en('SHAPESHIFT')).toBe('SHAPESHIFT')
    expect(en('uma frase nova que ninguém traduziu')).toBe('uma frase nova que ninguém traduziu')
  })
})

describe('a stored report', () => {
  const report = {
    players: [{ name: 'Cura', guild: 'Dano', weaponRole: 'Cura', attackRole: 'CC / puxão', metrics: { kills: 1 } }],
    issues: ['usou a skill mas não acertou nenhum inimigo'],
  }

  it('in Portuguese, untouched', () => {
    expect(localize('pt', report)).toBe(report)
  })

  it('in English: texts translated, names and compared values (weapon roles) kept, numbers as they were', () => {
    const out = localize('en', report)
    expect(out.players[0]).toEqual({ name: 'Cura', guild: 'Dano', weaponRole: 'Cura', attackRole: 'CC / pull', metrics: { kills: 1 } })
    expect(out.issues).toEqual(['used the skill but hit no enemy'])
    expect(report.issues[0]).toBe('usou a skill mas não acertou nenhum inimigo')
  })
})

// 2026-12-29 audit A-29-1: a cleanse owed while the cleanser's own other defensive answered it (defense.ts ownCover)
describe("a cleanser's own other defensive, in English", () => {
  it('their channel, their shield, and what still counts against them', () => {
    expect(en('canalizando Raio Protetor durante o CC')).toBe('channeling Protective Beam during the CC')
    expect(en('canalizando Raio Protetor; 5 presos fora do escudo')).toBe('channeling Protective Beam; 5 held outside the shield')
    expect(en('respondeu com Escudo de Força nos presos')).toBe('answered with Force Shield on the held allies')
    expect(en('usou 1.80s depois do fim do Raio Protetor')).toBe('used it 1.80s after Protective Beam ended')
    expect(en('reagiu 7.88s depois do engage (janela 0…3500ms) · começou o Raio Protetor com 2 já presos, sem limpar antes')).toBe(
      'reacted 7.88s after the engage (window 0…3500ms) · started Protective Beam with 2 already held, without cleansing first',
    )
    expect(en('Raio Protetor até 2.30s depois do 1º CC deles')).toBe('Protective Beam until 2.30s after their first CC')
  })

  it('late from the harm that made it owed, with what held them meanwhile (A-29-2)', () => {
    expect(
      en(
        'reagiu 4.63s depois do estrago perto dele (+3.87s do engage) · silenciado por Bomba de Fumaça de Player1 de +6.6s a +7.8s do engage',
      ),
    ).toBe(
      "reacted 4.63s after the harm near them (+3.87s into the engage) · silenced by Player1's Smokebomb from +6.6s to +7.8s of the engage",
    )
  })

  it("a cleanse's times, from their first CC (A-29-4)", () => {
    expect(en('reagiu 4.94s antes do 1º CC deles (nenhum aliado preso; janela 0…3500ms)')).toBe(
      'reacted 4.94s before their first CC (none of ours held; window 0…3500ms)',
    )
    expect(en('reagiu 7.88s depois do 1º CC deles (janela 0…3500ms)')).toBe('reacted 7.88s after their first CC (window 0…3500ms)')
    expect(en('reagiu 2.00s depois do engage (janela 0…3000ms)')).toBe('reacted 2.00s after the engage (window 0…3000ms)')
    expect(en('limpou o CC de 3.02s depois do 1º CC deles')).toBe('cleansed the CC from 3.02s after their first CC')
    expect(en('usou 6.00s depois do 1º CC deles')).toBe('used it 6.00s after their first CC')
    expect(en('usou Purificação Motivadora 2.00s antes do 1º CC deles: estava em recarga')).toBe(
      'used Motivating Cleanse 2.00s before their first CC: it was on cooldown',
    )
  })

  it('their channel as what kept them from another defensive (heldBy)', () => {
    expect(en('estava canalizando Raio Protetor no engage')).toBe('was channeling Protective Beam in the engage')
    expect(en('canalizando Raio Protetor de +1.0s a +4.0s do engage')).toBe('channeling Protective Beam from +1.0s to +4.0s of the engage')
  })
})

// review 2026-12-16: the "Sob CC" texts (evaluate/common.ts heldBy) read in Portuguese on the English page
describe('held by the enemy CC, in English', () => {
  it('held, refused, and held for part of the window', () => {
    expect(localizeText('en', 'estava silenciado por Orbe Arcano de Player1 no drop')).toBe(
      "was silenced by Player1's Arcane Orb in the drop",
    )
    expect(localizeText('en', 'apertou Buraco Negro silenciado por Orbe Arcano de Player1: o jogo recusou')).toBe(
      "pressed Black Hole while silenced by Player1's Arcane Orb: the game refused it",
    )
    expect(localizeText('en', 'atordoado por Congelar Tempo de Player2 de -1.6s a +0.9s do engage')).toBe(
      "stunned by Player2's Time Freeze from -1.6s to +0.9s of the engage",
    )
  })
})

// 2026-12-18 audit: death in the window, chains with a gap, unseen casts and the mount, in English
describe('the 2026-12-18 verdicts, in English', () => {
  it('reads each new text', () => {
    const en = (s: string) => localizeText('en', s)
    expect(en('morreu +1.3s do drop (usou Miragem)')).toBe('died +1.3s into the drop (used After Image)')
    expect(en('silenciado por Orbe Arcano de Player1, morreu +2.2s do drop')).toBe(
      "silenced by Player1's Arcane Orb, died +2.2s into the drop",
    )
    expect(en('foi derrubado +0.9s do engage')).toBe('was knocked down +0.9s into the engage')
    expect(en('encadeou o CC: caiu 513ms depois do fim do de Player1')).toBe("chained the CC: landed 513ms after Player1's ended")
    expect(en('CC / puxão fora de sincronia: 1.30s depois do fim do CC de Player1')).toBe(
      "CC / pull out of sync: 1.30s after Player1's CC ended",
    )
    expect(en('talvez em recarga: usou há 127s; depois disso, um cast dele há 3s não foi visto')).toBe(
      'maybe on cooldown: used 127s ago; since then, a cast of theirs 3s ago was not seen',
    )
    expect(en('estava montado (montou 53s antes, já tinha lutado)')).toBe('was mounted (got on 53s before, after fighting)')
    expect(en('estava montado (voltando depois de morrer)')).toBe('was mounted (riding back after dying)')
    expect(en('Ficou montado de 7:02 a 8:25 (83 s), em 3 drops do grupo.')).toBe(
      'Stayed mounted from 7:02 to 8:25 (83 s), through 3 drops of the group.',
    )
  })
})
