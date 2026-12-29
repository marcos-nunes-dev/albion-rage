// Portuguese → English: the sentences the analysis (packages/analysis) writes into reports, translated
// when a stored report is shown (localize in ../index.ts). Whole sentences first (ANALYSIS), then the
// ones built from parts (ANALYSIS_PATTERNS: numbers, names, skills). Spell and item names come from the
// game's own English names (GAME, generated).

import { GAME } from './game'

/** A number as the analysis wrote it (pt-BR: "1.234", "13,6") in English ("1,234", "13.6"). */
const num = (s: string): string => (/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, ',') : s.replace(',', '.'))
/** "1 X" / "2 Xs". */
const n = (count: string, one: string, many: string = `${one}s`): string => `${count} ${Number(count) === 1 ? one : many}`
const beforeAfter = (word: string): string => (word === 'antes' ? 'before' : 'after')

const OWN: Record<string, string> = {
  // weapon roles (display: report and site keep the Portuguese value as a key)
  Dano: 'Damage',
  'Arma não vista': 'Weapon not seen',
  'Montaria de batalha': 'Battle mount',
  // what cut a cast when only the movement was seen (cutCast)
  'um puxão': 'a pull',
  // a drop skill held under their Demon's reflect at the point (evaluate.ts trimHeldDrops)
  'segurou a skill de drop: a Armadura Demoníaca deles refletia no ponto do drop':
    'held the drop skill: their Demon Armor was reflecting at the drop point',
  Cura: 'Healer',
  Suporte: 'Support',
  'Tanque / engage': 'Tank / engage',
  DPS: 'DPS',
  // roles of the comps that ship with the app (configs/comps); custom ones stay as written
  Âncora: 'Anchor',
  Bomba: 'Bomb',
  'Bomba melee': 'Melee bomb',
  'Bomba melee (Cravada/Fenda)': 'Melee bomb (Spiked/Rift)',
  'CC / puxão': 'CC / pull',
  'Clap / puxão': 'Clap / pull',
  'Clap (MdJ/Golem)': 'Clap (HoJ/Golem)',
  'Dano à distância': 'Ranged damage',
  'Engage (Golem/Guardião/MdJ)': 'Engage (Golem/Guardian/HoJ)',
  'Engage (tanques)': 'Engage (tanks)',
  'Mergulho (DPS)': 'Dive (DPS)',
  'Perma (Prisma)': 'Perma (Prism)',
  'Armadura Demoníaca': 'Demon Armor',
  'Armadura de Cavaleiro (muralha)': 'Knight Armor (wall)',
  'Armadura de Judicante': 'Judicator Armor',
  'Cajado Enigmático (escudo)': 'Enigmatic Staff (shield)',
  'Elmo Avaloniano (purifica)': 'Avalonian Helmet (cleanse)',
  'Elmo de Cavaleiro (anti-puxão)': 'Knight Helmet (anti-pull)',
  'Guardiões do Juramento (escudo)': 'Oathkeepers (shield)',
  'Cajado Corrompido (invulnerável)': 'Fallen Staff (invulnerable)',
  'Runa Guarda': 'Guard Rune',
  'Congelar Tempo (Grande Arcano)': 'Time Freeze (Great Arcane)',
  'Força da Natureza (afastar)': 'Force of Nature (peel)',
  'Cajado Sagrado Elevado (explosão)': 'Great Holy Staff (explosion)',
  'Raízes Farpadas': 'Barbed Roots',
  'Purificação Motivadora (limpeza)': 'Motivating Cleanse (cleanse)',
  'Cura Purificadora (limpeza)': 'Cleansing Heal (cleanse)',
  'Capuz de Purificação (limpeza)': 'Purification cowl (cleanse)',
  'Jaqueta de Andarilho da Névoa': 'Mistwalker Jacket',
  'Jaqueta de Matador de Dragão': 'Dragonslayer Jacket',
  'Locus Malévolo': 'Malevolent Locus',
  'Peel (Maça de Rocha-mãe)': 'Peel (Bedrock Mace)',
  'ZvZ genérica': 'Generic ZvZ',
  'Clap (puxão + bomba)': 'Clap (pull + bomb)',
  // who/where
  '(sem guilda)': '(no guild)',
  'sem guilda': 'no guild',
  // drop timing bands and anchors
  'antes da âncora': 'before the anchor',
  'tarde demais': 'too late',
  'primeira skill do drop': "the drop's first skill",
  // cooldown boosts
  'Capuz de Assassino': 'Assassin Hood',
  'Casaco Real': 'Royal Jacket',
  'Casaco Real de aliado': "an ally's Royal Jacket",
  // slots
  peito: 'chest',
  cabeça: 'head',
  bota: 'boots',
  poção: 'potion',
  'nenhuma poção': 'no potion',
  // drop and defense issues
  'usou a skill mas não acertou nenhum inimigo': 'used the skill but hit no enemy',
  'usou a skill e acertou só mob (nenhum inimigo)': 'used the skill and hit only a mob (no enemy)',
  'posição não vista e o engage pegou poucos do grupo: não dá para saber se estava perto':
    "position not seen and the engage caught few of the group: can't tell if they were close",
  'foi atingido e não se protegeu': "was hit and didn't protect themselves",
  'em forma de metamorfo: a forma troca a barra toda, a armadura não sai nela':
    "in a shapeshifter's form: the form replaces the whole bar, the armor is not there",
  'caiu preso no CC deles, sem ficar livre: não teve como usar': 'went down held in their CC, never free: had no way to use it',
  'posição não vista: não dá para saber se estava perto dos aliados presos':
    "position not seen: can't tell if they were close to the held allies",
  'posição não vista e nenhum acerto deles nele: não dá para saber se estava perto':
    "position not seen and none of their hits on them: can't tell if they were close",
  'o CC deles não pegou o grupo (2+ presos ao alcance dele): segurar para o próximo estava certo':
    "their CC didn't catch the group (2+ held in their reach): holding it for the next one was right",
  'posição não vista e nenhum acerto deles nele na janela: não dá para saber se estava perto':
    "position not seen and none of their hits on them in the window: can't tell if they were close",
  'caiu no engage e não se protegeu': "went down in the engage and didn't protect themselves",
  'não reagiu ao engage inimigo': "didn't react to the enemy engage",
  'não dá para saber se estava em recarga (jogador fora de vista antes)': "can't tell if it was on cooldown (player out of view before)",
  'não dá para saber se estava em recarga (a skill não apareceu no equipamento dele)':
    "can't tell if it was on cooldown (the skill never showed in their kit)",
  'estava derrubado (knockdown) no momento': 'was knocked down at the time',
  'estava montado (chegando na luta)': 'was mounted (riding into the fight)',
  'estava na montaria de batalha (as skills são as dela, não as da arma)': "was on a battle mount (its skills, not the weapon's)",
  'não foi visto quando subiu ou desceu da montaria de batalha: não dá para saber se ainda estava nela':
    'not seen getting on or off the battle mount: whether they were still on it is unknown',
  'estava montado (voltando depois de morrer)': 'was mounted (riding back after dying)',
  'estava montado (acabou de montar, já tinha lutado)': 'was mounted (had just got on, after fighting)',
  'grosso do drop': 'the bulk of the drop',
  // who downed someone when no player did (world.ts NO_PLAYER_KILLER, MOB_KILLER)
  'guarda/sangramento': 'guard/bleed',
  'mob/guarda': 'mob/guard',
  'nenhum gravador viu este jogador neste momento': 'no recorder saw this player at this moment',
  'não tinha como ajudar': "couldn't help",
  'não dava para chegar': "couldn't make it",
  'skill estava pronta': 'skill was ready',
  // fight style
  'pouco dano visto para deduzir': 'too little damage seen to tell',
  'estilo informado no envio': 'style given when the fight was sent',
  'no limite entre os dois estilos: confira e troque se precisar': 'on the edge between the two styles: check it and switch if needed',
  // player notes
  'Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.':
    "Without the app: seen by the recorders; cooldowns from the game's base values, without reduction.",
}

/** Spell and item names, then the analysis' own texts (which win over a game name spelled the same). */
export const ANALYSIS: Record<string, string> = { ...GAME, ...OWN }

type Rule = [RegExp, string | ((m: RegExpExecArray, tr: (s: string) => string) => string)]

/** "Casaco Real de aliado há 9s (×2), Lampejo Feroz há 80s" (cooldown.ts boostSummary). */
const boosts = (list: string, tr: (s: string) => string): string =>
  list
    .split(', ')
    .map((x) => {
      const m = /^(.+) há (\d+)s( \(×\d+\))?$/.exec(x)
      return m ? `${tr(m[1] as string)} ${m[2]}s ago${m[3] ?? ''}` : tr(x)
    })
    .join(', ')

/** "skill 15 m + área 5 m + 16 m a pé em 3 s + Bota 7 m" (evaluate.ts describeReach). */
const reach = (sum: string, tr: (s: string) => string): string =>
  sum
    .split(' + ')
    .map((x) => {
      let m = /^skill ([\d.]+) m$/.exec(x)
      if (m) return `skill ${m[1]} m`
      m = /^área ([\d.]+) m$/.exec(x)
      if (m) return `area ${m[1]} m`
      m = /^(\d+) m a pé em (\d+) s$/.exec(x)
      if (m) return `${m[1]} m on foot in ${m[2]} s`
      m = /^(.+) em recarga$/.exec(x)
      if (m) return `${tr(m[1] as string)} on cooldown`
      m = /^(.+) fora da conta$/.exec(x)
      if (m) return `${tr(m[1] as string)} not counted`
      m = /^(.+) ([\d.]+) m$/.exec(x)
      if (m) return `${tr(m[1] as string)} ${m[2]} m`
      return tr(x)
    })
    .join(' + ')

/** A piece of a death's ready list: "peito", or a skill by its key ("W (Purificação Motivadora)", breakdown/notes.ts). */
const slotPiece = (s: string, tr: (s: string) => string): string => {
  const m = /^(\S+) \((.+)\)$/.exec(s)
  return m ? `${m[1]} (${tr(m[2] as string)})` : tr(s)
}
/** A death's ready list ("peito, botas, W (Purificação Motivadora)"), each piece translated. */
const readyList = (list: string, tr: (s: string) => string): string =>
  list
    .split(', ')
    .map((x) => slotPiece(x, tr))
    .join(', ')

/** "atrasado"/"sem acertar ninguém"… counts inside "Drops: certo em…" (breakdown.ts notesOf). */
const dropMisses = (list: string): string =>
  list
    .split(', ')
    .map((x) => {
      let m = /^(\d+) atrasados?$/.exec(x)
      if (m) return `${m[1]} late`
      m = /^(\d+) adiantados?$/.exec(x)
      if (m) return `${m[1]} early`
      m = /^(\d+) sem acertar ninguém$/.exec(x)
      if (m) return `${m[1]} hitting no one`
      m = /^(\d+) longe do ponto do drop$/.exec(x)
      if (m) return `${m[1]} away from the drop's point`
      m = /^(\d+) sem usar com a skill pronta e no alcance$/.exec(x)
      if (m) return `${m[1]} not used with the skill ready and in reach`
      return x
    })
    .join(', ')

/**
 * The enemy's CC that held a player (evaluate/common.ts heldBy): every word of analysis control.ts CC_WORDS and its
 * fallback "sob CC" (a test in packages/report holds the two lists the same: a word missing here stays Portuguese).
 */
export const HELD_WORDS: Readonly<Record<string, string>> = {
  atordoado: 'stunned',
  congelado: 'frozen',
  enraizado: 'rooted',
  silenciado: 'silenced',
  'transformado em bicho': 'polymorphed',
  empurrado: 'knocked back',
  puxado: 'pulled',
  deslocado: 'displaced',
  lento: 'slowed',
  'com medo': 'feared',
  derrubado: 'knocked down',
  'sob CC': 'under CC',
}
const HELD = HELD_WORDS
/** The moment a defensive is timed from (analysis evaluate/late-use.ts anchorName): the engage's, or a cleanse's first CC. */
const ANCHOR: Readonly<Record<string, string>> = { engage: 'the engage', '1º CC deles': 'their first CC' }
/** The words as a regex alternation (longest first). */
const W = Object.keys(HELD_WORDS)
  .sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')

const ROLE_GROUP: Record<string, string> = { curadores: 'healers', DPS: 'DPS', tanques: 'tanks', suportes: 'supports' }
const METRIC: Record<string, string> = { Cura: 'Healing', Dano: 'Damage', CC: 'CC' }
/** A player seen in part of the fight: only what was judged in sight is a mistake (breakdown/notes.ts). */
const ONLY_IN_SIGHT = '; only drops and deaths with a defensive ready count as mistakes'

export const ANALYSIS_PATTERNS: Rule[] = [
  // held by the enemy's CC (evaluate/common.ts heldBy)
  [
    /^o estrago perto dele veio no fim do engage \(\+([\d.]+m?s)\): sem tempo para usar nele$/,
    'the harm near them came at the end of the engage (+$1): no time to use it in it',
  ],
  [
    new RegExp(String.raw`^estava (${W}) por (.+) de (\S+) no (drop|engage)$`),
    (m, tr) => `was ${HELD[m[1] as string]} by ${m[3]}'s ${tr(m[2] as string)} in the ${m[4]}`,
  ],
  [
    new RegExp(String.raw`^estava (${W}) por (.+) de (\S+) enquanto os aliados estavam presos$`),
    (m, tr) => `was ${HELD[m[1] as string]} by ${m[3]}'s ${tr(m[2] as string)} while the allies were held`,
  ],
  [
    new RegExp(String.raw`^apertou (.+) (${W}) por (.+) de (\S+): o jogo recusou$`),
    (m, tr) => `pressed ${tr(m[1] as string)} while ${HELD[m[2] as string]} by ${m[4]}'s ${tr(m[3] as string)}: the game refused it`,
  ],
  [
    new RegExp(String.raw`^(${W}) por (.+) de (\S+) de ([+-]?[\d.]+s) a ([+-]?[\d.]+s) do (drop|engage)$`),
    (m, tr) => `${HELD[m[1] as string]} by ${m[3]}'s ${tr(m[2] as string)} from ${m[4]} to ${m[5]} of the ${m[6]}`,
  ],
  // their own channel of another defensive (evaluate/common.ts heldBy's heldText, control.ts unableOn `channels`)
  [/^estava canalizando (.+) no (drop|engage)$/, (m, tr) => `was channeling ${tr(m[1] as string)} in the ${m[2]}`],
  [
    /^estava canalizando (.+) enquanto os aliados estavam presos$/,
    (m, tr) => `was channeling ${tr(m[1] as string)} while the allies were held`,
  ],
  [
    /^canalizando (.+) de ([+-]?[\d.]+s) a ([+-]?[\d.]+s) do (drop|engage)$/,
    (m, tr) => `channeling ${tr(m[1] as string)} from ${m[2]} to ${m[3]} of the ${m[4]}`,
  ],
  [/^canalizando (.+), ((?:morreu|foi derrubado) .+)$/, (m, tr) => `channeling ${tr(m[1] as string)}, ${tr(m[2] as string)}`],
  // a cleanse owed while another defensive of the cleanser's answered it (evaluate/defense.ts ownCover)
  [/^canalizando (.+) durante o CC$/, (m, tr) => `channeling ${tr(m[1] as string)} during the CC`],
  [/^canalizando (.+); (\d+) presos fora do escudo$/, (m, tr) => `channeling ${tr(m[1] as string)}; ${m[2]} held outside the shield`],
  [
    /^começou o (.+) com (\d+) já presos, sem limpar antes$/,
    (m, tr) => `started ${tr(m[1] as string)} with ${m[2]} already held, without cleansing first`,
  ],
  [/^usou ([\d.]+m?s) depois do fim do (.+)$/, (m, tr) => `used it ${m[1]} after ${tr(m[2] as string)} ended`],
  [/^(.+) até ([\d.]+m?s) depois do 1º CC deles$/, (m, tr) => `${tr(m[1] as string)} until ${m[2]} after their first CC`],
  [/^respondeu com (.+) nos presos$/, (m, tr) => `answered with ${tr(m[1] as string)} on the held allies`],
  [/^estava montado \(montou (\d+)s antes, já tinha lutado\)$/, 'was mounted (got on $1s before, after fighting)'],
  // died or knocked down in the window (heldBy), held by a CC before it or not
  [
    new RegExp(String.raw`^(${W}) por (.+) de (\S+), ((?:morreu|foi derrubado) .+)$`),
    (m, tr) => `${HELD[m[1] as string]} by ${m[3]}'s ${tr(m[2] as string)}, ${tr(m[4] as string)}`,
  ],
  [
    /^(morreu|foi derrubado) ([+-]?[\d.]+s) do (drop|engage)(?: \(usou (.+)\))?$/,
    (m, tr) =>
      `${m[1] === 'morreu' ? 'died' : 'was knocked down'} ${m[2]} into the ${m[3]}${
        m[4]
          ? ` (used ${(m[4] as string)
              .split(', ')
              .map((x) => tr(x))
              .join(', ')})`
          : ''
      }`,
  ],
  // --- verdicts with no data, and the nudge to record (breakdown.ts notesOf)
  [
    /^(?:Sem dado em (\d+) julgamentos? dele: não deu para ver onde ele estava \(ou se o golpe acertou\), então não conta como erro\. )?Mais gente gravando completa o quadro: o jogo só manda a posição de quem grava, e cada gravador vê ~(\d+) m ao redor\.$/,
    (m) =>
      `${m[1] ? `No data on ${m[1] === '1' ? '1 verdict' : `${m[1]} verdicts`} of theirs: we could not see where they were (or whether their hit landed), so it never counts as a mistake. ` : ''}More people recording completes the picture: the game only sends the recorder’s own position, and each recorder sees ~${m[2]} m around.`,
  ],
  // --- a player barely seen (breakdown.ts notesOf)
  [
    /^Visto em só (\d+)% da luta \(longe de quem gravava\): os números dele são parciais, então nada aqui conta como erro\.$/,
    'Seen in only $1% of the fight (away from the recorders): their numbers are partial, so nothing here counts as a mistake.',
  ],
  // --- a player seen only from when they came (breakdown.ts notesOf)
  [
    /^Chegou aos (\d+:\d\d): visto só a partir dali \((\d+)% da luta\), então os números dele são parciais e nada aqui conta como erro\.$/,
    'Arrived at $1: seen only from then on ($2% of the fight), so their numbers are partial and nothing here counts as a mistake.',
  ],
  [
    /^Chegou aos (\d+:\d\d): visto só a partir dali \((\d+)% da luta\), então dano, cura e acertos contam só dali em diante(; só drops e mortes com defensiva pronta contam como erro)?\.$/,
    (m) =>
      `Arrived at ${m[1]}: seen only from then on (${m[2]}% of the fight), so damage, healing and hits count only from then on${m[3] ? ONLY_IN_SIGHT : ''}.`,
  ],
  // defense.ts CLEANSE_SHORT (its time is control.ts FREE_MIN_MS)
  [
    /^o CC deles soltou os aliados em menos de (\d+),(\d) s \(acabou, ou outro limpou antes\): não dava tempo de limpar$/,
    'their CC let the allies go in under $1.$2 s (it ended, or someone else cleansed first): no time to cleanse',
  ],
  // defense.ts cleanseOnlyHeld (its time is control.ts FREE_MIN_MS)
  [
    /^só (.+) ficou preso (\d+),(\d) s\+ ao alcance dele; o resto soltou antes \(acabou, ou outro limpou\)$/,
    'only $1 stayed held $2.$3 s+ in their reach; the rest got free sooner (it ended, or someone else cleansed)',
  ],
  // defense.ts SELF_SHORT (its time is control.ts FREE_MIN_MS)
  [
    /^o CC deles nele soltou em menos de (\d+),(\d) s \(acabou, ou outro limpou antes\): nada a responder; segurar para o próximo estava certo$/,
    'their CC on them let go in under $1.$2 s (it ended, or someone else cleansed first): nothing to answer; holding it for the next one was right',
  ],
  // --- cooldowns (cooldown.ts describeCooldown)
  [/^skill em recarga: usou há (\d+)s, volta em (\d+)s$/, 'skill on cooldown: used $1s ago, back in $2s'],
  [
    /^skill em recarga: usou há (\d+)s, volta em até (\d+)s( \(estimado\))? \(antes, se tiver redução de recarga\)$/,
    (m) => `skill on cooldown: used ${m[1]}s ago, back within ${m[2]}s${m[3] ? ' (estimated)' : ''} (sooner with cooldown reduction)`,
  ],
  [
    /^talvez em recarga: usou há (\d+)s, pronta em até (\d+)s( \(estimado\))?$/,
    (m) => `maybe on cooldown: used ${m[1]}s ago, ready within ${m[2]}s${m[3] ? ' (estimated)' : ''}`,
  ],
  [
    /^talvez em recarga: usou há (\d+)s; depois disso, um cast dele há (\d+)s não foi visto$/,
    'maybe on cooldown: used $1s ago; since then, a cast of theirs $2s ago was not seen',
  ],
  [/^talvez em recarga: um cast dele há (\d+)s não foi visto$/, 'maybe on cooldown: a cast of theirs $1s ago was not seen'],
  [/^talvez em recarga: voltou da recarga há <1s \(usou há (\d+)s\)$/, 'maybe on cooldown: came back under 1s before (used $1s ago)'],
  [
    /^talvez em recarga: pelas recargas dele vistas na luta \((\d+)s\) já tinha voltado, mas o jogo não confirma \(usou há (\d+)s\)$/,
    'maybe on cooldown: by their own recasts seen in the fight ($1s) it was back, but the game data does not confirm it (used $2s ago)',
  ],
  [
    /^talvez em recarga: pode ter voltado há até (\d+)s, com certeza só há <1s \(usou há (\d+)s\)$/,
    'maybe on cooldown: may have come back up to $1s before, surely only under 1s before (used $2s ago)',
  ],
  [
    /^talvez em recarga: voltou durante a janela, (\d+(?:\.\d+)?)s depois do início \(usou há (\d+)s\)$/,
    'maybe on cooldown: came back during the window, $1s after it opened (used $2s ago)',
  ],
  [
    /^skill estava pronta: último uso há (\d+)s \(recarga (\d+)s\)( \(estimado\))?$/,
    (m) => `skill was ready: last used ${m[1]}s ago (cooldown ${m[2]}s)${m[3] ? ' (estimated)' : ''}`,
  ],
  [/^skill estava pronta: nenhum uso nos (\d+)s anteriores$/, 'skill was ready: not used in the previous $1s'],
  [/^acelerou com (.+)$/, (m, tr) => `sped up by ${boosts(m[1] as string, tr)}`],

  // --- drops (evaluate.ts)
  [/^começou (.+); o fim do cast não foi visto$/, (m, tr) => `started ${tr(m[1] as string)}; the end of the cast was not seen`],
  [/^começou (.+) e cancelou \(nenhum CC visto nele\)$/, (m, tr) => `started ${tr(m[1] as string)} and cancelled it (no CC seen on them)`],
  [
    /^começou (.+) e cancelou: o alvo \((.+)\) morreu$/,
    (m, tr) => `started ${tr(m[1] as string)} and cancelled it: its target (${m[2]}) died`,
  ],
  [
    /^começou (.+) onde (.+) caiu e cancelou(?: (\d+)×)?(?:; (.+) vivo na mira)?$/,
    (m, tr) =>
      `started ${tr(m[1] as string)} where ${m[2]} fell and cancelled it${m[3] ? ` ${m[3]}×` : ''}${m[4] ? `; ${m[4]} alive in its aim` : ''}`,
  ],
  [
    /^começou (.+) e o cast foi cortado(?: por (.+))?$/,
    (m, tr) => `started ${tr(m[1] as string)} and the cast was cut${m[2] ? ` by ${tr(m[2] as string)}` : ''}`,
  ],
  [
    /^usou (.+) ([\d.]+)s (antes|depois) da primeira skill do drop(, com o drop já acabado|: não acertou nenhum inimigo|: acertou só mob| \(skill sem dano: só o tempo conta\))?$/,
    (m, tr) => {
      const tail = m[4] ?? ''
      const end = tail.startsWith(',')
        ? ', with the drop already over'
        : tail === ': acertou só mob'
          ? ': hit only a mob'
          : tail.startsWith(':')
            ? ': hit no enemy'
            : tail
              ? ' (skill with no damage: only the timing counts)'
              : ''
      return `used ${tr(m[1] as string)} ${m[2]}s ${beforeAfter(m[3] as string)} the drop's first skill${end}`
    },
  ],
  [
    /^usou (.+) ([\d.]+)s (antes|depois) da primeira skill do drop: acertou (\d+) inimigos? fora do drop \((.+)\)$/,
    (m, tr) =>
      `used ${tr(m[1] as string)} ${m[2]}s ${beforeAfter(m[3] as string)} the drop's first skill: hit ${m[4]} ${m[4] === '1' ? 'enemy' : 'enemies'} outside the drop (${m[5]})`,
  ],
  [/^estava a ([\d.]+) m do drop \(alcance ~([\d.]+) m\): não dava para chegar$/, "was $1 m from the drop (reach ~$2 m): couldn't make it"],
  [
    /^estava a ([\d.]+) m do drop \(alcance ≈ ([\d.]+) m: (.+)\): não dava para chegar$/,
    (m, tr) => `was ${m[1]} m from the drop (reach ≈ ${m[2]} m: ${reach(m[3] as string, tr)}): couldn't make it`,
  ],
  [
    /^estava a ([\d.]+) m do drop: só chegava com a bota \((.+); alcance ≈ ([\d.]+) m sem ela\)$/,
    (m, tr) => `was ${m[1]} m from the drop: only in reach with the boots (${tr(m[2] as string)}; reach ≈ ${m[3]} m without them)`,
  ],
  [/^acertou (.+), alvo do drop, durante o drop: estava perto$/, 'hit $1, a target of the drop, during it: was close'],
  [/^estava a ([\d.]+) m do drop, dava para chegar \(alcance ≈ ([\d.]+) m\)$/, 'was $1 m from the drop, within reach (reach ≈ $2 m)'],
  [
    /^(.+) atrasou ~([\d.]+m?s) em relação ao normal desta luta$/,
    (m, tr) => `${tr(m[1] as string)} was ~${m[2]} late compared to this fight's usual`,
  ],
  [
    /^caiu antes de (.+) porque (.+) atrasou \(não é erro seu\)$/,
    (m, tr) => `landed before ${tr(m[1] as string)} because ${tr(m[2] as string)} was late (not your fault)`,
  ],
  [/^(.+) fora de sincronia: ([\d.]+m?s) depois do primeiro$/, (m, tr) => `${tr(m[1] as string)} out of sync: ${m[2]} after the first`],
  [
    /^(.+) fora de sincronia: ([\d.]+m?s) depois do grosso do drop$/,
    (m, tr) => `${tr(m[1] as string)} out of sync: ${m[2]} after the bulk of the drop`,
  ],
  [/^encadeou o CC: caiu enquanto o de (.+) ainda segurava$/, "chained the CC: landed while $1's still held"],
  [/^encadeou o CC: caiu ([\d.]+m?s) depois do fim do de (.+)$/, "chained the CC: landed $1 after $2's ended"],
  [
    /^(.+) fora de sincronia: ([\d.]+m?s) depois do CC de (.+)$/,
    (m, tr) => `${tr(m[1] as string)} out of sync: ${m[2]} after ${m[3]}'s CC`,
  ],
  [/^caiu no silêncio de (.+) \((.+)\)$/, (m, tr) => `landed in ${m[1]}'s silence (${tr(m[2] as string)})`],
  [/^inimigos ainda silenciados por (.+) \((.+)\)$/, (m, tr) => `enemies still silenced by ${m[1]} (${tr(m[2] as string)})`],
  [
    /^(.+) fora de sincronia: ([\d.]+m?s) depois do fim do CC de (.+)$/,
    (m, tr) => `${tr(m[1] as string)} out of sync: ${m[2]} after ${m[3]}'s CC ended`,
  ],
  [/^soltou com o (.+) e acertou ([\d.]+m?s) depois$/, (m, tr) => `went in with ${tr(m[1] as string)} and hit ${m[2]} later`],
  [/^caiu ([\d.]+m?s) depois do engage deles abrir, nos alvos do drop$/, "landed $1 after their engage opened, on the drop's targets"],
  [
    /^caiu ([\d.]+m?s) depois do CC de (.+) \((.+)\), que segurou o pack \(janela até ([\d.]+m?s)\)$/,
    (m, tr) => `landed ${m[1]} after ${m[2]}'s CC (${tr(m[3] as string)}), which held the pack (window up to ${m[4]})`,
  ],
  [
    /^caiu ([\d.]+m?s) (antes|depois) do CC de (.+) \((.+)\), que segurou o pack$/,
    (m, tr) => `landed ${m[1]} ${beforeAfter(m[2] as string)} ${m[3]}'s CC (${tr(m[4] as string)}), which held the pack`,
  ],
  [
    /^caiu ([\d.]+m?s) depois do (primeiro CC|grosso do drop), em (\d+) inimigos? fora do drop \((.+?)\)(?: e (\d+) do drop \((.+)\))?$/,
    (m) =>
      `landed ${m[1]} after ${m[2] === 'primeiro CC' ? 'the first CC' : 'the bulk of the drop'}, on ${n(m[3] as string, 'enemy', 'enemies')} outside the drop (${m[4]})${m[5] ? ` and ${m[5]} of the drop (${m[6]})` : ''}`,
  ],
  [
    /^usou (.+) ([\d.]+m?s) depois do engage deles abrir, em (\d+) (?:inimigo que entrou|inimigos que entraram) \((.+)\)$/,
    (m, tr) =>
      `used ${tr(m[1] as string)} ${m[2]} after their engage opened, on ${n(m[3] as string, 'enemy who came in', 'enemies who came in')} (${m[4]})`,
  ],
  [
    /^(.+) adiantou ~([\d.]+m?s) em relação ao normal desta luta: caiu antes do grupo (.+)$/,
    (m, tr) => `${tr(m[1] as string)} was ~${m[2]} early compared to this fight's usual: landed before the ${tr(m[3] as string)} group`,
  ],
  [
    /^caiu ([\d.]+m?s) depois da âncora \((.+); janela até ([\d.]+m?s)\)$/,
    (m, tr) => `landed ${m[1]} after the anchor (${tr(m[2] as string)}; window up to ${m[3]})`,
  ],
  [/^caiu ([\d.]+m?s) DEPOIS da âncora \((.+)\)$/, (m, tr) => `landed ${m[1]} AFTER the anchor (${tr(m[2] as string)})`],
  [
    /^caiu a ([\d.]+m?s) da âncora \((.+); meta: ≥ (\d+)ms antes\)$/,
    (m, tr) => `landed ${m[1]} from the anchor (${tr(m[2] as string)}; target: ≥ ${m[3]}ms before)`,
  ],
  [
    /^caiu ([\d.]+m?s) ANTES da âncora \((.+)\): o drop começa por ela$/,
    (m, tr) => `landed ${m[1]} BEFORE the anchor (${tr(m[2] as string)}): the drop starts with it`,
  ],
  [
    /^caiu ([\d.]+m?s) antes da âncora \((.+); janela a partir de ([\d.]+m?s)\)$/,
    (m, tr) => `landed ${m[1]} before the anchor (${tr(m[2] as string)}; window from ${m[3]})`,
  ],
  [
    /^caiu ([\d.]+m?s) (antes|depois) do grupo (.+)$/,
    (m, tr) => `landed ${m[1]} ${beforeAfter(m[2] as string)} the ${tr(m[3] as string)} group`,
  ],
  [/^direção (\d+)° fora do ponto do drop$/, 'aimed $1° off the drop point'],
  [/^mirou a ([\d.]+) m do ponto do drop$/, 'aimed $1 m from the drop point'],
  [
    /^usou (.+) a ([\d.]+) m do ponto do drop: em outro lugar, não neste drop$/,
    (m, tr) => `used ${tr(m[1] as string)} ${m[2]} m from the drop point: somewhere else, not in this drop`,
  ],
  [/^estava morto \(morreu (\d+)s antes\)$/, 'was dead (died $1s before)'],
  [
    /^abriu com (o capacete|a armadura) \((.+) em (\d+)\)$/,
    (m, tr) => `opened with the ${m[1] === 'o capacete' ? 'helmet' : 'armor'} (${tr(m[2] as string)} on ${m[3]})`,
  ],
  [
    /^CC com (o capacete|a armadura) \((.+) em (\d+)\)$/,
    (m, tr) => `CC with the ${m[1] === 'o capacete' ? 'helmet' : 'armor'} (${tr(m[2] as string)} on ${m[3]})`,
  ],
  [/^CC com (.+) no drop \(não a E\)$/, (m, tr) => `CC with ${tr(m[1] as string)} in the drop (not the E)`],
  [/^CC com (.+) no drop$/, (m, tr) => `CC with ${tr(m[1] as string)} in the drop`],
  [
    /^usou (.+) no nosso drop: (\d+) (?:inimigo ficou invulnerável|inimigos ficaram invulneráveis) ao drop$/,
    (m, tr) => `used ${tr(m[1] as string)} in our drop: ${n(m[2] as string, 'enemy', 'enemies')} made invulnerable to it`,
  ],
  [
    /^(.+) em (\d+) inimigos?, ([\d.]+m?s) (antes|depois) do drop abrir: pick à parte, fora do drop$/,
    (m, tr) =>
      `${tr(m[1] as string)} on ${n(m[2] as string, 'enemy', 'enemies')}, ${m[3]} ${beforeAfter(m[4] as string)} the drop opened: a separate pick, out of the drop`,
  ],
  [
    /^(.+) em (\d+) inimigos?, ([\d.]+m?s) (antes|depois) do drop abrir: ninguém do grupo caiu neles no degelo$/,
    (m, tr) =>
      `${tr(m[1] as string)} on ${n(m[2] as string, 'enemy', 'enemies')}, ${m[3]} ${beforeAfter(m[4] as string)} the drop opened: nobody of the group landed on them as they thawed`,
  ],
  [
    /^(.+) em (\d+) inimigos?, ([\d.]+m?s) (antes|depois) do drop abrir: o grosso do drop caiu neles no degelo$/,
    (m, tr) =>
      `${tr(m[1] as string)} on ${n(m[2] as string, 'enemy', 'enemies')}, ${m[3]} ${beforeAfter(m[4] as string)} the drop opened: the bulk of the drop landed on them as they thawed`,
  ],
  [
    /^(.+) preparou o drop: (\d+) inimigos? congelados? e o drop caiu no fim$/,
    (m, tr) => `${tr(m[1] as string)} set the drop up: ${n(m[2] as string, 'enemy', 'enemies')} frozen and the drop landed as it ended`,
  ],
  [
    /^caiu no fim do (.+) de (.+): o drop conta dali$/,
    (m, tr) => `landed as ${m[2]}'s ${tr(m[1] as string)} ended: the drop counts from there`,
  ],
  [
    /^caiu no fim do (.+) de (.+), no grosso do drop$/,
    (m, tr) => `landed as ${m[2]}'s ${tr(m[1] as string)} ended, in the bulk of the drop`,
  ],
  [
    /^caiu no fim do (.+) de (.+): pick à parte, fora do drop$/,
    (m, tr) => `landed as ${m[2]}'s ${tr(m[1] as string)} ended: a separate pick, out of the drop`,
  ],
  [
    /^fez suporte no drop: (.+) em (\d+) aliados?$/,
    (m, tr) => `supported the drop: ${tr(m[1] as string)} on ${n(m[2] as string, 'ally', 'allies')}`,
  ],
  [
    /^mirou a (\d+) m do gravador mais perto: acerto fora da visão, não dá para saber se acertou$/,
    "aimed $1 m from the nearest recorder: hits out of view, can't tell whether it landed",
  ],
  [/^abriu ([\d.]+m?s) antes do grosso do drop$/, 'opened $1 before the bulk of the drop'],
  [/^não usou a skill de drop$/, "didn't use the drop skill"],
  [/^não usou a skill de drop \((.+)\)$/, (m, tr) => `didn't use the drop skill (${tr(m[1] as string)})`],
  [/^não usou (.+?) \((.+)\)$/, (m, tr) => `didn't use ${tr(m[1] as string)} (${tr(m[2] as string)})`],
  [/^não usou (.+)$/, (m, tr) => `didn't use ${tr(m[1] as string)}`],
  [
    /^(local|distância) do (drop|engage) desconhecid[oa] \((distância não medida|posição não vista)\)$/,
    (m) => (m[1] === 'local' ? `${m[2]} location unknown (distance not measured)` : `distance to the ${m[2]} unknown (position not seen)`),
  ],
  [/^(.+) \(fora da comp\)$/, (m, tr) => `${tr(m[1] as string)} (outside the comp)`],

  // --- enemy engages (evaluate.ts)
  [/^estava a (\d+) m do engage \(alcance ~(\d+) m\): não tinha como ajudar$/, "was $1 m from the engage (reach ~$2 m): couldn't help"],
  [
    /^estava a (\d+) m do engage \(alcance desconhecido, ~(\d+) m\): não tinha como ajudar$/,
    "was $1 m from the engage (reach unknown, ~$2 m): couldn't help",
  ],
  [/^entrou com (.+) em (\d+), (.+)$/, (m, tr) => `went in with ${tr(m[1] as string)} on ${m[2]}, ${tr(m[3] as string)}`],
  [/^([\d.]+m?s) depois do fim do CC de (.+)$/, '$1 after the CC of $2 ended'],
  [/^([\d.]+m?s) depois do CC de (.+)$/, '$1 after the CC of $2'],
  [/^([\d.]+m?s) depois do primeiro$/, '$1 after the first'],
  [/^([\d.]+m?s) depois do grosso do drop$/, '$1 after the bulk of the drop'],
  [/^seguiu com (.+) em (\d+)$/, (m, tr) => `followed up with ${tr(m[1] as string)} on ${m[2]}`],
  [
    /^chegou e usou (.+) aos \+([\d.]+)s$/,
    (m, tr) => `arrived and used ${m[1] === 'a skill' ? 'the skill' : tr(m[1] as string)} at +${m[2]}s`,
  ],
  [
    /^reagiu ([\d.]+m?s) (antes|depois) do (engage|1º CC deles) \((nenhum aliado preso; )?janela (-?\d+)…(-?\d+)ms\)$/,
    (m) =>
      `reacted ${m[1]} ${beforeAfter(m[2] as string)} ${ANCHOR[m[3] as string]} (${m[4] ? 'none of ours held; ' : ''}window ${m[5]}…${m[6]}ms)`,
  ],

  // --- fight style (styles.ts)
  [
    /^só (\d+) jogador(?:es)? de dano vistos?: pouco para deduzir$/,
    (m) => `only ${n(m[1] as string, 'damage player')} seen: too little to tell`,
  ],
  [/^poucas E vistas para ler o ritmo \((\d+)\)$/, 'too few E seen to read the rhythm ($1)'],
  [
    /^ritmo da E: ([\d,]+)x mais E juntas do que em volta \((\d+) E de quem não é tanque\)$/,
    (m) => `E rhythm: ${num(m[1] as string)}x more E together than around (${m[2]} E of the non-tanks)`,
  ],
  [
    /^(\d+) de (\d+) drops nossos com (\d+)\+ jogadores juntos(?: \(média de ([\d,]+) por rajada\))?$/,
    (m) => `${m[1]} of our ${m[2]} drops with ${m[3]}+ players together${m[4] ? ` (average ${num(m[4])} per burst)` : ''}`,
  ],
  [
    /^os drops juntos ocupam (\d+%) do tempo de luta e concentram (\d+%) do nosso dano$/,
    'synced drops take $1 of the fighting time and hold $2 of our damage',
  ],
  [
    /^(\d+) de (\d+) drops nossos com um grupo de (\d+)\+ soltando junto \(mesmo ponto, mesmo segundo\)$/,
    '$1 of our $2 drops with a group of $3+ landing together (same spot, same second)',
  ],
  [
    /^luta grande: (.+) dropando juntos com contagem \((\d+%) do nosso dano\); o resto sem contagem$/,
    (m) =>
      `big fight: ${m[1] === 'jogadores soltos' ? 'single players' : m[1]} dropping together on a count (${m[2]} of our damage); the rest without a count`,
  ],
  [
    /^luta grande: (.+) no ritmo de contagem \((\d+%) do nosso dano\); o resto sem contagem$/,
    (m) =>
      `big fight: ${m[1] === 'jogadores soltos' ? 'single players' : m[1]} on a count's rhythm (${m[2]} of our damage); the rest without a count`,
  ],
  [/^luta grande: (\d+%) do nosso dano veio de grupos dropando juntos$/, 'big fight: $1 of our damage came from groups dropping together'],
  [
    /^luta grande: (\d+%) do nosso dano veio de quem soltava a E no ritmo de contagem$/,
    "big fight: $1 of our damage came from players casting their E on a count's rhythm",
  ],
  [
    /^luta grande: só (\d+%) do nosso dano veio de quem soltava a E no ritmo de contagem$/,
    "big fight: only $1 of our damage came from players casting their E on a count's rhythm",
  ],
  [
    /^luta grande: só (\d+%) do nosso dano veio de grupos dropando juntos$/,
    'big fight: only $1 of our damage came from groups dropping together',
  ],
  [/^(.+): (com|sem) contagem$/, (m) => `${m[1] === 'sem guilda' ? 'no guild' : m[1]}: ${m[2] === 'com' ? 'on a count' : 'no count'}`],

  // --- player notes (breakdown.ts notesOf)
  [
    // older reports name a few of the situations that do not count; newer ones leave the list to the page
    /^Drops: certo em (\d+) de (\d+)(?: \((.+?)\))?(?:; (?:outros (\d+) não contam|mais (1) não conta)( \(recarga, longe, derrubado ou fora de vista\))?)?\.$/,
    (m) =>
      `Drops: right in ${m[1]} of ${m[2]}${m[3] ? ` (${dropMisses(m[3])})` : ''}${m[4] || m[5] ? `; ${m[5] ? "1 more doesn't count" : m[4] === '1' ? "1 other doesn't count" : `${m[4]} others don't count`}${m[6] ? ' (cooldown, far, knocked down or out of view)' : ''}` : ''}.`,
  ],
  [
    // the drops their CC opened, said first (breakdown/notes.ts, 2026-12-24)
    /^Drops: abriu (\d+)(?:; nos outros, certo em (\d+) de (\d+)(?: \((.+?)\))?)?(?:; (?:outros (\d+) não contam|mais (1) não conta))?\.$/,
    (m) =>
      `Drops: opened ${m[1]}${m[2] ? `; in the others, right in ${m[2]} of ${m[3]}${m[4] ? ` (${dropMisses(m[4])})` : ''}` : ''}${m[5] || m[6] ? `; ${m[6] ? "1 more doesn't count" : m[5] === '1' ? "1 other doesn't count" : `${m[5]} others don't count`}` : ''}.`,
  ],
  [
    /^Engages inimigos que pegaram (\d+)\+ aliados: curou em (\d+) de (\d+)(?: \(média ([\d.,k]+) por engage\))?\.$/,
    (m) => `Enemy engages that caught ${m[1]}+ allies: healed in ${m[2]} of ${m[3]}${m[4] ? ` (average ${num(m[4])} per engage)` : ''}.`,
  ],
  [
    /^Engages inimigos que pegaram (\d+)\+ aliados: ajudou \(escudo, limpeza, buff ou cura\) em (\d+) de (\d+)(?: \(até ([\d,]+) aliados por vez, em média\))?\.$/,
    (m) =>
      `Enemy engages that caught ${m[1]}+ allies: helped (shield, cleanse, buff or heal) in ${m[2]} of ${m[3]}${m[4] ? ` (up to ${num(m[4])} allies at a time, on average)` : ''}.`,
  ],
  [/^Parou (\d+) engages? inimigos? com CC\.$/, (m) => `Stopped ${n(m[1] as string, 'enemy engage')} with CC.`],
  [
    /^Em (\d+) engages? inimigos? tinha CC pronto e quem abria no alcance, e não usou nem logo depois\.$/,
    (m) => `In ${n(m[1] as string, 'enemy engage')} they had CC ready with the opener in reach, and didn't use it, not even right after.`,
  ],
  [
    /^Nos (\d+) drops em que soltou a skill: média de ([\d.,k]+) de dano e ([\d,]+) inimigos acertados por drop(?:; mediana dos DPS(?: aliados)?: ([\d.,k]+))?\.(?: Fora da conta: (\d+) drops? sob redução de dano do inimigo\.)?$/,
    (m) =>
      `In the ${m[1]} drops they used the skill: average ${num(m[2] as string)} damage and ${n(num(m[3] as string), 'enemy', 'enemies')} hit per drop${m[4] ? `; allied DPS median: ${num(m[4])}` : ''}.${m[5] ? ` Left out: ${n(m[5], 'drop')} under an enemy damage cut.` : ''}`,
  ],
  [
    /^Nos (\d+) drops em que soltou a skill: pegou em média ([\d,]+) inimigos por drop(?:; mediana dos (curadores|DPS|tanques|suportes)(?: aliados)?: ([\d,]+))?\.$/,
    (m) =>
      `In the ${m[1]} drops they used the skill: caught ${n(num(m[2] as string), 'enemy', 'enemies')} per drop on average${m[3] ? `; allied ${ROLE_GROUP[m[3]]} median: ${num(m[4] as string)}` : ''}.`,
  ],
  [
    /^Preparou (\d+) drops? com (.+) nos inimigos em volta\.$/,
    (m) =>
      `Set up ${n(m[1] as string, 'drop')} with ${(m[2] as string)
        .split(' e ')
        .map((x) => x.replace(/^(\d+) purges?$/, (_, c: string) => n(c, 'purge')))
        .join(' and ')} on the enemies around.`,
  ],
  [
    /^Usou (\d+) skills, mas quase nenhum acerto dele chegou a quem gravou: os alvos estavam longe da gravação \(o jogo só manda os acertos para quem está perto\)\. O dano dele não entra no ranking nem nos abates\.$/,
    'Used $1 skills, but almost none of their hits reached the recorders: the targets were far from them (the game only sends hits to who is near). Their damage is left out of the ranking and the kills.',
  ],
  [/^segurou para um engage maior: usou (\d+) s depois$/, 'held it for a bigger engage: used it $1 s later'],
  [/^segurou para o nosso drop: usou (\d+) s depois$/, 'held it for our drop: used it $1 s later'],
  [/^segurou para a investida seguinte deles: usou ([\d.]+m?s) depois$/, 'held it for their next dive: used it $1 later'],
  [/^usou ([\d.]+m?s) depois, na investida seguinte deles$/, 'used it $1 later, on their next dive'],
  [
    /^reagiu ([\d.]+m?s) depois do estrago perto dele \(\+([\d.]+m?s) do engage\)$/,
    'reacted $1 after the harm near them (+$2 into the engage)',
  ],
  [/^usou ([\d.]+m?s) depois do (engage|1º CC deles)$/, (m) => `used it ${m[1]} after ${ANCHOR[m[2] as string]}`],
  [
    /^usou ([\d.]+m?s) depois do (engage|1º CC deles), no nosso drop$/,
    (m) => `used it ${m[1]} after ${ANCHOR[m[2] as string]}, in our drop`,
  ],
  [/^usou na call, ([\d.]+m?s) depois do engage$/, 'used it on the call, $1 after the engage'],
  [/^na (\d+)ª investida deles$/, (m) => `on their ${ordinal(m[1] as string)} dive`],
  [/^limpou o CC de ([\d.]+m?s) depois do (engage|1º CC deles)$/, (m) => `cleansed the CC from ${m[1]} after ${ANCHOR[m[2] as string]}`],
  [
    /^limpou o CC seguinte deles, de ([\d.]+m?s) depois do (engage|1º CC deles)$/,
    (m) => `cleansed their next CC, from ${m[1]} after ${ANCHOR[m[2] as string]}`,
  ],
  [
    /^usou ([\d.]+m?s) depois do estrago perto dele \(\+([\d.]+m?s) do engage\)$/,
    'used it $1 after the harm near them (+$2 into the engage)',
  ],
  [
    /^respondeu ao ataque deles de ([\d.]+m?s) depois do (engage|1º CC deles)$/,
    (m) => `answered their attack from ${m[1]} after ${ANCHOR[m[2] as string]}`,
  ],
  [
    /^usou assim que voltou da recarga, ([\d.]+m?s) depois do (engage|1º CC deles)$/,
    (m) => `used it as soon as it came back, ${m[1]} after ${ANCHOR[m[2] as string]}`,
  ],
  [/^a skill voltou ([\d.]+m?s) depois do (engage|1º CC deles)$/, (m) => `the skill came back ${m[1]} after ${ANCHOR[m[2] as string]}`],
  [/^usou ([\d.]+m?s) antes, ainda no engage anterior$/, 'used it $1 before, still in the previous engage'],
  [/^no limite: ([\d.]+m?s) depois de poder agir$/, 'at the limit: $1 after they could act'],
  [
    /^usou (.+) no nosso drop ([\d.]+m?s) antes do (engage|1º CC deles): estava em recarga$/,
    (m, tr) => `used ${tr(m[1] as string)} in our drop ${m[2]} before ${ANCHOR[m[3] as string]}: it was on cooldown`,
  ],
  [
    /^usou (.+) ([\d.]+m?s) antes do (engage|1º CC deles), que não pedia a defensiva: estava em recarga$/,
    (m, tr) => `used ${tr(m[1] as string)} ${m[2]} before ${ANCHOR[m[3] as string]}, which did not call for it: it was on cooldown`,
  ],
  [
    /^usou (.+) ([\d.]+m?s) antes do (engage|1º CC deles): estava em recarga$/,
    (m, tr) => `used ${tr(m[1] as string)} ${m[2]} before ${ANCHOR[m[3] as string]}: it was on cooldown`,
  ],
  [
    /^usou (.+) no engage anterior \(([\d.]+m?s) antes\): estava em recarga$/,
    (m, tr) => `used ${tr(m[1] as string)} in the previous engage (${m[2]} before): it was on cooldown`,
  ],
  [/^usou (.+) já para o engage seguinte$/, (m, tr) => `used ${tr(m[1] as string)} for the next engage already`],
  [
    /^nenhum CC deles que a limpeza tira em aliado ao alcance dele: segurar para o próximo estava certo$/,
    'none of their CC the cleanse removes on an ally in their reach: holding it for the next one was right',
  ],
  [
    /^na (\d+)ª investida deles \(\+([\d.]+m?s)\)$/,
    (m) => `on their ${m[1] === '2' ? '2nd' : m[1] === '3' ? '3rd' : `${m[1]}th`} dive (+${m[2]})`,
  ],
  [
    /^usou (.+) ([\d.]+m?s) depois, no engage seguinte \(julgado lá\)$/,
    (m, tr) => `used ${tr(m[1] as string)} ${m[2]} later, on the next engage (judged there)`,
  ],
  [/^usou (.+) no engage anterior: estava em recarga$/, (m, tr) => `used ${tr(m[1] as string)} in the previous engage: it was on cooldown`],
  [
    /^levou o CC de (.+?) \((.+)\) e não se protegeu$/,
    (m, tr) => `took ${m[1]}'s CC (${tr(m[2] as string)}) and didn't protect themselves`,
  ],
  [/^levou o CC de (.+) e não se protegeu$/, "took $1's CC and didn't protect themselves"],
  [/^perdeu (\d+)% da vida em ([\d.]+m?s) e não se protegeu$/, "lost $1% health in $2 and didn't protect themselves"],
  [
    /^engage fraco para ele: não caiu, não levou CC nem um burst que pedia a skill; segurar para o próximo estava certo$/,
    'a weak engage for them: they did not go down, take CC nor a burst that called for it; holding it for the next one was right',
  ],
  [
    /^engage fraco para ele: não caiu nem ficou abaixo de (\d+)% de vida; segurar para o próximo estava certo$/,
    'a weak engage for them: they did not fall nor drop under $1% health; holding it for the next one was right',
  ],
  [
    /^engage fraco perto dele: ninguém caiu nem 3\+ ficaram abaixo de (\d+)% ao alcance dele; segurar para o próximo estava certo$/,
    'weak engage near them: nobody fell and fewer than 3 went under $1% in their reach; holding it for the next was right',
  ],
  [
    /^engage fraco perto dele: ninguém caiu nem 3\+ ficaram abaixo de (\d+)% ao alcance; dano só em aliado isolado; segurar para o próximo estava certo$/,
    'weak engage near them: nobody fell and fewer than 3 went under $1% in reach; damage only on an isolated ally; holding it for the next was right',
  ],
  [
    /^engage fraco: ninguém caiu nem ficou abaixo de (\d+)% de vida; segurar para o próximo estava certo$/,
    'a weak engage: nobody fell nor dropped under $1% health; holding it for the next one was right',
  ],
  [
    /^Participou de (\d+) dos (\d+) abates nossos(?: \((\d+%)\))? enquanto lutava \(acertou a vítima nos (\d+) s antes ou deu o golpe final\)(?:; mediana dos (curadores|DPS|tanques|suportes)(?: aliados)?: (\d+%))?\.$/,
    (m) =>
      `Took part in ${m[1]} of our ${m[2]} kills${m[3] ? ` (${m[3]})` : ''} while fighting (hit the victim in the ${m[4]} s before or dealt the killing blow)${m[5] ? `; allied ${ROLE_GROUP[m[5]]} median: ${m[6]}` : ''}.`,
  ],
  [
    /^Dano recebido por minuto: (\d+)º de (\d+) tanques \(quem mais segurou a frente\)\.$/,
    (m) => `Damage taken per minute: ${ordinal(m[1] as string)} of ${m[2]} tanks (who held the front the most).`,
  ],
  [
    /^Foi (o primeiro|o (\d+)º) dos nossos a morrer, aos (\d+:\d+), no começo da luta: (vale rever a posição|comum para quem abre na frente)\.$/,
    (m) =>
      `Was the ${m[2] ? ordinal(m[2]) : 'first'} of ours to die, at ${m[3]}, early in the fight: ${m[4] === 'vale rever a posição' ? 'worth reviewing the position' : 'common for who opens at the front'}.`,
  ],
  [
    /^Morreu aos (\d+:\d+) sob CC: (.+) disponíve(?:l|is), mas sem como usar\.$/,
    (m, tr) => `Died at ${m[1]} under CC: ${readyList(m[2] as string, tr)} ready, but no way to use it.`,
  ],
  [
    /^Morreu aos (\d+:\d+) numa rajada \(de (\d+)% de vida a morto em ([\d,]+) s\): (.+) disponíve(?:l|is), sem tempo de reagir\.$/,
    (m, tr) =>
      `Died at ${m[1]} in a burst (from ${m[2]}% health to dead in ${num(m[3] as string)} s): ${readyList(m[4] as string, tr)} ready, no time to react.`,
  ],
  [
    /^Morreu aos (\d+:\d+) com (.+) disponíve(?:l|is) \(caiu de (\d+)% de vida em ([\d,]+) s\)\.$/,
    (m, tr) => `Died at ${m[1]} with ${readyList(m[2] as string, tr)} ready (fell from ${m[3]}% health in ${num(m[4] as string)} s).`,
  ],
  [
    /^Ficou (\d+) s longe da ação durante a luta \(vivo, à vista e a pé, sem usar skill, bater, curar ou apanhar\)\.$/,
    'Spent $1 s away from the action during the fight (alive, in view and on foot, no skill, hit, heal or being hit).',
  ],
  [
    /^Ficou (\d+) s longe da ação durante a luta \(vivo e à vista, sem usar skill, bater, curar ou apanhar\)\.$/,
    'Spent $1 s away from the action during the fight (alive and in view, no skill, hit, heal or damage taken).',
  ],
  [
    /^Ficou montado de (\d+:\d\d) a (\d+:\d\d) \((\d+) s\), em (\d+) drops? do grupo\.$/,
    (m) => `Stayed mounted from ${m[1]} to ${m[2]} (${m[3]} s), through ${m[4] === '1' ? '1 drop' : `${m[4]} drops`} of the group.`,
  ],
  [/^Ficou (\d+) s montado durante a luta \(montado não usa skill\)\.$/, 'Spent $1 s mounted during the fight (no skills while mounted).'],
  [/^Lutou (\d+) s na montaria de batalha\.$/, 'Fought $1 s on a battle mount.'],
  [
    /^Esteve (\d+) s sob redução de dano do inimigo: o dano por minuto conta (\d+) s a menos\.$/,
    'Spent $1 s under an enemy damage cut: damage per minute counts $2 s less.',
  ],
  [/^Lutou (\d+) s na montaria de batalha \((.+)\)\.$/, (m, tr) => `Fought ${m[1]} s on a battle mount (${tr(m[2] as string)}).`],
  [/^Lutou (\d+) s na (.+)\.$/, (m, tr) => `Fought ${m[1]} s on the ${tr(m[2] as string)}.`],
  [
    /^Ficou (\d+) s sob CC, ([\d,]+) s por minuto de luta, ([\d,]+)× a média dos (curadores|DPS|tanques|suportes) (da guilda?|aliados) \(([\d,]+) s\/min\): posição exposta\.$/,
    (m) =>
      `Spent ${m[1]} s under CC, ${num(m[2] as string)} s per minute of fighting, ${num(m[3] as string)}× the average of the ${m[5] !== 'aliados' ? "guild's " : 'allied '}${ROLE_GROUP[m[4] as string]} (${num(m[6] as string)} s/min): an exposed position.`,
  ],
  // reports made before 2026-12-25 (seconds in all)
  [
    /^Ficou (\d+) s sob CC, ([\d,]+)× a média dos (curadores|DPS|tanques|suportes) (da guilda?|aliados) \((\d+) s\): posição exposta\.$/,
    (m) =>
      `Spent ${m[1]} s under CC, ${num(m[2] as string)}× the average of the ${m[4] !== 'aliados' ? "guild's " : 'allied '}${ROLE_GROUP[m[3] as string]} (${m[5]} s): an exposed position.`,
  ],
  [
    /^Recebeu ([\d.,k]+) de dano por minuto, ([\d,]+)× a média dos curadores (da guilda?|aliados)(?: \(([\d.,k]+)\/min\))?: foi muito focado, posição exposta\.$/,
    (m) =>
      `Took ${num(m[1] as string)} damage per minute, ${num(m[2] as string)}× the average of the ${m[3] !== 'aliados' ? "guild's" : 'allied'} healers${m[4] ? ` (${num(m[4])}/min)` : ''}: heavily focused, an exposed position.`,
  ],
  [
    /^(\d+)% da cura efetiva dele foi nele mesmo \(apanhou muito, sobrou menos para o grupo\)\.$/,
    '$1% of their effective healing went on themselves (they took a lot; less was left for the group).',
  ],
  [
    /^(Cura|Dano|CC) por minuto na luta: (\d+)º de (\d+) com (.+)\.$/,
    (m, tr) =>
      `${METRIC[m[1] as string]} per minute in the fight: ${ordinal(m[2] as string)} of ${m[3]} with ${m[4] === 'a mesma arma' ? 'the same weapon' : tr(m[4] as string)}.`,
  ],
  [
    /^Esteve na luta só (\d+) s: pouco tempo para os números dizerem muito, e sem comparação com os outros\.$/,
    'In the fight for only $1 s: too little time for the numbers to say much, and no comparison with the others.',
  ],
  [
    /^Visto em (\d+)% da luta: o que fez longe de quem gravava não aparece, então dano, cura e acertos podem estar abaixo do real(; só drops e mortes com defensiva pronta contam como erro)?\.$/,
    (m) =>
      `Seen in ${m[1]}% of the fight: what they did far from the recorders does not show, so damage, healing and hits may be below the real ones${m[2] ? ONLY_IN_SIGHT : ''}.`,
  ],
  [
    /^Morreu aos (\d+:\d+) com (.+) (?:prontos?|disponíve(?:l|is))\.$/,
    (m, tr) => `Died at ${m[1]} with ${readyList(m[2] as string, tr)} ready.`,
  ],
  [/^Morreu aos (\d+:\d+) com as defensivas em recarga\.$/, 'Died at $1 with the defensives on cooldown.'],
  [
    /^Morreu aos (\d+:\d+) com (.+) de volta da recarga só ([\d,]+) s antes, sem tempo de usar\.$/,
    (m, tr) =>
      `Died at ${m[1]} with ${readyList(m[2] as string, tr)} back from cooldown only ${num(m[3] as string)} s before, no time to use it.`,
  ],
  [
    /^Morreu aos (\d+:\d+) com (.+) de volta da recarga com certeza só ([\d,]+) s antes; pode ter voltado (?:há até ([\d,]+) s|antes)\.$/,
    (m, tr) =>
      `Died at ${m[1]} with ${readyList(m[2] as string, tr)} surely back from cooldown only ${num(m[3] as string)} s before; it may have been back ${m[4] ? `up to ${num(m[4])} s before` : 'earlier'}.`,
  ],
  [
    /^Morreu aos (\d+:\d+) fora da vista dos gravadores: sem dado das defensivas\.$/,
    "Died at $1 out of the recorders' sight: no data on the defensives.",
  ],
  [
    /^Chegou a (\d+)% de vida aos (\d+:\d+) com a poção pronta e não tomou\.$/,
    "Got down to $1% health at $2 with the potion ready and didn't drink it.",
  ],
  [
    /^E mais (\d+) vez(?:es)? com vida baixa e poção pronta\.$/,
    (m) => `And ${n(m[1] as string, 'more time')} with low health and the potion ready.`,
  ],
  [
    /^Atingido em (\d+) engages inimigos; usou defensiva, poção ou bota em (\d+)\.$/,
    'Hit in $1 enemy engages; used a defensive, potion or boots in $2.',
  ],
  [
    /^Em perigo em (\d+) engages inimigos \(caiu ou ficou abaixo de (\d+)% de vida\); usou defensiva, poção ou bota em (\d+)\.$/,
    'In danger in $1 enemy engages (went down or dropped under $2% health); used a defensive, potion or boots in $3.',
  ],
  [
    /^Reagiu \(defensiva, poção ou bota\) em (\d+) dos (\d+) engages inimigos em que ficou em perigo\.$/,
    'Reacted (defensive, potion or boots) in $1 of the $2 enemy engages they were in danger in.',
  ],
  [
    /^Reagiu \(defensiva, poção ou bota\) em (\d+) dos (\d+) engages inimigos em que foi atingido\.$/,
    'Reacted (defensive, potion or boots) in $1 of the $2 enemy engages they were hit in.',
  ],
  [
    /^(\S+) \((.+)\) ficou pronta e parada por trechos de 8 s ou mais (enquanto os aliados tomavam muito dano|em contato com o inimigo): (\d+) s no total \(maior (\d+) s, aos (\d+:\d+)\)\.$/,
    (m, tr) =>
      `${m[1]} (${tr(m[2] as string)}) sat ready and unused for stretches of 8 s or more ${m[3]?.startsWith('enquanto') ? 'while the allies took heavy damage' : 'in contact with the enemy'}: ${m[4]} s in total (longest ${m[5]} s, at ${m[6]}).`,
  ],
  [
    /^(\S+) \((.+)\): ([\d,]+) usos\/min; (o outro|os outros (\d+)) com (.+): ([\d,]+)\/min\.$/,
    (m, tr) =>
      `${m[1]} (${tr(m[2] as string)}): ${n(num(m[3] as string), 'use')}/min; ${m[5] ? `the other ${m[5]}` : 'the other one'} with ${m[6] === 'a mesma arma' ? 'the same weapon' : tr(m[6] as string)}: ${num(m[7] as string)}/min.`,
  ],
  [
    /^(\d+)% da cura foi overheal: muita cura caiu em quem já estava cheio\.$/,
    '$1% of the healing was overheal: a lot of it landed on players already at full health.',
  ],
  [
    /^(\d+)% da cura foi overheal e (\d+) aliados? morre(?:u|ram) enquanto ela caía em quem já estava cheio(?:; com a mesma arma: (\d+)%)?\.$/,
    (m) =>
      `${m[1]}% of the healing was overheal and ${n(m[2] as string, 'ally', 'allies')} died while it landed on players already at full health${m[3] ? `; with the same weapon: ${m[3]}%` : ''}.`,
  ],
  [
    /^(\d+)% da cura foi overheal, como os outros com a mesma arma \((\d+)%\)\.$/,
    '$1% of the healing was overheal, like the others with the same weapon ($2%).',
  ],
  [
    /^(\d+)% da cura foi overheal, sem aliado morrendo enquanto ela sobrava(?:; com a mesma arma: (\d+)%)?\.$/,
    (m) =>
      `${m[1]}% of the healing was overheal, with no ally dying while it was spilling over${m[2] ? `; with the same weapon: ${m[2]}%` : ''}.`,
  ],
  [
    /^(\d+)% da cura foi overheal \(comum com cura contínua e em área numa luta grande\)\.$/,
    '$1% of the healing was overheal (common with heals over time and area heals in a big fight).',
  ],
  [
    /^Sem nenhuma skill ou acerto em (\d+) de (\d+) drops e engages em que estava vivo e à vista: pode estar reposicionando, mas vale conferir\.$/,
    'No skill or hit in $1 of $2 drops and engages they were alive and in view for: may be repositioning, but worth checking.',
  ],
  [
    /^(Cura|Dano|CC) por minuto na luta: (\d+)º de (\d+) (curadores|DPS|tanques|suportes)( \(cada arma rende diferente: compare com cuidado\))?\.$/,
    (m) =>
      `${METRIC[m[1] as string]} per minute in the fight: ${ordinal(m[2] as string)} of ${m[3]} ${ROLE_GROUP[m[4] as string]}${m[5] ? ' (each weapon yields differently: compare with care)' : ''}.`,
  ],
  // "Na luta: poção 2× (3:10) · bota 3×." arrives split on " · " (localizeText): each piece on its own
  [/^Na luta: (.+?)(\.?)$/, (m, tr) => `In the fight: ${usedThing(m[1] as string, tr)}${m[2]}`],
  [
    /^Refletiu (.+) de dano em quem bateu nele \(reflexo nele: aura de uma Armadura Demoníaca ou o próprio; fora do dano causado\)\.$/,
    'Reflected $1 damage onto those who hit them (reflect on them: a Demon Armor aura or their own; not counted as damage dealt).',
  ],
  [/^(poção \d+× \(.+\)|nenhuma poção|bota \d+×|capa \d+ ativaç(?:ão|ões))(\.?)$/, (m, tr) => `${usedThing(m[1] as string, tr)}${m[2]}`],
]

/** "1st", "2nd", "3rd", "11th"… */
function ordinal(s: string): string {
  const v = Number(s)
  const tens = v % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : v % 10 === 1 ? 'st' : v % 10 === 2 ? 'nd' : v % 10 === 3 ? 'rd' : 'th'
  return `${v}${suffix}`
}

/** "poção 2× (3:10, 5:22)", "nenhuma poção", "bota 3×", "capa 1 ativação" (breakdown.ts "Na luta"). */
function usedThing(x: string, tr: (s: string) => string): string {
  let m = /^poção (\d+)× \((.+)\)$/.exec(x)
  if (m) return `potion ${m[1]}× (${m[2]})`
  m = /^bota (\d+)×$/.exec(x)
  if (m) return `boots ${m[1]}×`
  m = /^capa (\d+) ativaç(?:ão|ões)$/.exec(x)
  if (m) return `cape ${n(m[1] as string, 'activation')}`
  return tr(x)
}
