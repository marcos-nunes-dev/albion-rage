// A player's notes: plain facts, most useful first, each with its tone (the page's tiles read the same tones).

import { fightClock as clock } from '../clock'
import { DANGER_HP } from '../evaluate/defense'
import { VIEW_METERS } from '../evaluate/types'
import { SEEN_BARELY, SEEN_PARTIAL, SEEN_WELL, type Span, total } from '../presence'
import { overhealShare } from '../util'
import { BATTLE_MOUNT, comparableRole, type PlayerRole, ROLE_PLURAL } from '../weapon-roles'
import { fewHitsSeen, MIN_ACTIVE_S, perMin } from './peers'
import {
  type BreakdownNote,
  dropShare,
  ENGAGE_NEEDS_HEAL,
  HIGH_HP,
  KILL_ASSIST_S,
  type PlayerBreakdown,
  type SlotBreakdown,
  type Tone,
} from './types'

/** A fall from high health to dead in this long (a drop landing on them) left no time to react. */
const BURST_FALL_S = 3

const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('pt-BR'))
const rate = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
/** Reflected damage worth a line (below it: a few hits on a Demon Armor). */
const REFLECT_SAID = 1000
const SLOT_WORD: Record<string, string> = { R: 'peito', D: 'cabeça', F: 'bota', '1': 'poção' }
/** A role's players in a sentence ("a média dos curadores"): weapon-roles.ts ROLE_PLURAL. */
const roleGroup = (role: PlayerRole) => (!comparableRole(role) ? '' : role === 'Dano' ? ROLE_PLURAL[role] : ROLE_PLURAL[role].toLowerCase())
const METRIC_WORD = { healing: 'Cura', damage: 'Dano', cc: 'CC' } as const

/** Plain facts, most useful first: only what the player can act on, with the context to read it. */
export function notesOf(
  b: PlayerBreakdown,
  spellLabel: (spell: string) => string,
  weapon: string | null,
  mount: string | null = null,
): BreakdownNote[] {
  const notes: BreakdownNote[] = []
  // every tone written, null when not judged: the page tones only from here (a report without `rank` is older)
  const tones: NonNullable<PlayerBreakdown['tones']> = {
    drops: null,
    overheal: null,
    kills: null,
    away: null,
    rank: null,
    output: null,
    healedEngages: null,
    supportedEngages: null,
    stops: null,
    presence: null,
  }
  b.tones = tones
  const add = (tone: BreakdownNote['tone'], text: string, at?: number, topic?: BreakdownNote['topic']): BreakdownNote => {
    const note: BreakdownNote = { tone, text, ...(at == null ? {} : { at }), ...(topic ? { topic } : {}) }
    notes.push(note)
    return note
  }
  // what is judged inside the time the player was seen: still a fault for a player seen in only part of the fight
  const judgedInSight = new Set<BreakdownNote>()
  const name = (s: SlotBreakdown) => `${s.key} (${s.spell ? spellLabel(s.spell) : '?'})`
  // a weapon skill that is a defense (a Guard Rune on W): its key and name
  const slotWord = (key: string) => {
    const s = b.slots.find((x) => x.key === key)
    return s ? name(s) : key
  }
  const t = b.totals

  // drops: the comp's own verdicts
  const d = b.drops
  // the drops their CC opened: said, and right for the tone (2026-12-24 audit A-24-5: the CC who opened 28 drops read
  // "certo em 0 de 6", a warning)
  const opened = d?.opened ?? 0
  if (d && (d.graded || opened)) {
    const off = [
      d.late && `${d.late} atrasado${d.late > 1 ? 's' : ''}`,
      d.early && `${d.early} adiantado${d.early > 1 ? 's' : ''}`,
      d.missed && `${d.missed} sem acertar ninguém`,
      d.off && `${d.off} longe do ponto do drop`,
      d.notUsed && `${d.notUsed} sem usar com a skill pronta e no alcance`,
    ]
      .filter(Boolean)
      .join(', ')
    const share = dropShare(d) ?? 0
    const tone = share >= DROPS_GOOD ? 'good' : share >= DROPS_WARN ? 'info' : 'warn'
    tones.drops = tone === 'info' ? null : tone
    // each drop is graded only when the player was in sight at it (evaluate.ts: out of sight is excused); which
    // situations do not count is the page's and the /ia's list (NOT_GRADED + the statuses' labels), never a copy here
    const graded = d.graded
      ? `${opened ? `abriu ${opened}; nos outros, certo` : 'certo'} em ${d.good} de ${d.graded}${off ? ` (${off})` : ''}`
      : `abriu ${opened}`
    const note = add(
      tone,
      `Drops: ${graded}${d.excused ? (d.excused === 1 ? '; mais 1 não conta' : `; outros ${d.excused} não contam`) : ''}.`,
      undefined,
      'drop',
    )
    judgedInSight.add(note)
  }
  // the role's job in enemy engages
  const he = b.healedEngages
  if (he?.of) {
    tones.healedEngages = he.healed / he.of >= HEALED_GOOD ? 'good' : 'warn'
    add(
      tones.healedEngages,
      `Engages inimigos que pegaram ${ENGAGE_NEEDS_HEAL}+ aliados: curou em ${he.healed} de ${he.of}${he.healed ? ` (média ${k(he.average)} por engage)` : ''}.`,
    )
  }
  const st = b.stops
  // judged only for the front line (the page shows the tile for anyone, toned only here)
  if (st && (st.did || st.could) && (b.role === 'Tanque / engage' || b.role === 'Suporte')) {
    tones.stops = st.could > st.did ? 'warn' : st.did ? 'good' : null
    if (st.did) add('good', `Parou ${st.did} engage${st.did > 1 ? 's' : ''} inimigo${st.did > 1 ? 's' : ''} com CC.`)
    if (st.could)
      add(
        'warn',
        `Em ${st.could} engage${st.could > 1 ? 's' : ''} inimigo${st.could > 1 ? 's' : ''} tinha CC pronto e quem abria no alcance, e não usou nem logo depois.`,
      )
  }
  // the role's job in our drops and kills
  const out = b.dropOutput
  if (out && out.drops >= DROP_OUTPUT_MIN) {
    const dps = b.role === 'Dano'
    const mine = dps ? out.damage : out.targets
    const tone =
      out.peer == null || out.peer <= 0 ? 'info' : mine >= out.peer * OUTPUT_GOOD ? 'good' : mine < out.peer * OUTPUT_WARN ? 'warn' : 'info'
    tones.output = tone === 'info' ? null : tone
    add(
      tone,
      dps
        ? `Nos ${out.drops} drops em que soltou a skill: média de ${k(out.damage)} de dano e ${rate(out.targets)} inimigos acertados por drop${out.peer ? `; mediana dos DPS aliados: ${k(out.peer)}` : ''}.${out.debuffed ? ` Fora da conta: ${out.debuffed} drop${out.debuffed > 1 ? 's' : ''} sob redução de dano do inimigo.` : ''}`
        : `Nos ${out.drops} drops em que soltou a skill: pegou em média ${rate(out.targets)} inimigos por drop${out.peer ? `; mediana dos ${roleGroup(b.role)} aliados: ${rate(out.peer)}` : ''}.`,
      undefined,
      'drop',
    )
  }
  const su = b.setup
  if (su && su.drops >= SETUP_MIN && b.role !== 'Cura')
    add(
      'good',
      `Preparou ${su.drops} drop${su.drops > 1 ? 's' : ''} com ${[su.cc && `${su.cc} CC`, su.purges && `${su.purges} purge${su.purges > 1 ? 's' : ''}`].filter(Boolean).join(' e ')} nos inimigos em volta.`,
      undefined,
      'drop',
    )
  const se = b.supportedEngages
  if (se?.of) {
    tones.supportedEngages = se.helped / se.of >= SUPPORTED_GOOD ? 'good' : 'warn'
    add(
      tones.supportedEngages,
      `Engages inimigos que pegaram ${ENGAGE_NEEDS_HEAL}+ aliados: ajudou (escudo, limpeza, buff ou cura) em ${se.helped} de ${se.of}${se.allies ? ` (até ${rate(se.allies)} aliados por vez, em média)` : ''}.`,
    )
  }
  if (b.hitsUnseen)
    add(
      'info',
      `Usou ${t.casts} skills, mas quase nenhum acerto dele chegou a quem gravou: os alvos estavam longe da gravação (o jogo só manda os acertos para quem está perto). O dano dele não entra no ranking nem nos abates.`,
    )
  // a battle mount's rider: their work is the mount's (buffs, barrels), told by its card, not by kills
  if (b.kills.of >= KILLS_MIN && b.role !== 'Cura' && b.role !== BATTLE_MOUNT && !b.hitsUnseen) {
    const share = b.kills.took / b.kills.of
    const peer = b.kills.peer
    const tone =
      b.role !== 'Dano' || fewHitsSeen(b)
        ? 'info'
        : peer != null
          ? (peerTone(share, peer) ?? 'info')
          : share >= KILLS_GOOD
            ? 'good'
            : share < KILLS_WARN
              ? 'warn'
              : 'info'
    tones.kills = tone === 'info' ? null : tone
    add(
      tone,
      `Participou de ${b.kills.took} dos ${b.kills.of} abates nossos (${Math.round(share * 100)}%) enquanto lutava (acertou a vítima nos ${KILL_ASSIST_S} s antes ou deu o golpe final)${peer != null ? `; mediana dos ${roleGroup(b.role)} aliados: ${Math.round(peer * 100)}%` : ''}.`,
    )
  }
  const fr = b.frontRank
  if (fr) add('info', `Dano recebido por minuto: ${fr.place}º de ${fr.of} tanques (quem mais segurou a frente).`)
  // the first of ours to fall, early: where they stood
  const early = b.earlyDeath
  const front = b.role === 'Tanque / engage' || b.role === 'Suporte'
  if (early)
    add(
      front ? 'info' : 'warn',
      `Foi ${early.order === 1 ? 'o primeiro' : `o ${early.order}º`} dos nossos a morrer, aos ${clock(early.at)}, no começo da luta: ${front ? 'comum para quem abre na frente' : 'vale rever a posição'}.`,
      early.at,
    )
  // deaths: a fault only when something could have been pressed (not under CC, not a burst of a second or two)
  for (const x of b.deaths) {
    const ready = x.ready.map((key) => SLOT_WORD[key] ?? slotWord(key)).join(', ')
    const avail = x.ready.length > 1 ? 'disponíveis' : 'disponível'
    const burst = x.fallS != null && x.fallS <= BURST_FALL_S
    // out of sight: nobody knows what was ready (never "em recarga")
    if (x.seen === false) add('info', `Morreu aos ${clock(x.t)} fora da vista dos gravadores: sem dado das defensivas.`, x.t)
    else if (!x.ready.length && x.justBack?.length) {
      // back from cooldown under a reaction time before the death: never "disponível" (slots.ts defensivesAtDeath)
      const back = x.justBack.map((j) => SLOT_WORD[j.key] ?? slotWord(j.key)).join(', ')
      const agoS = Math.max(...x.justBack.map((j) => j.agoS))
      // "sem tempo de usar" only when the server fixed when it came back; an estimate knows only when it was surely
      // back, and may have been back well before (cooldown.ts describeCooldown, the same honest wording)
      const may = x.justBack.every((j) => j.pinned) ? null : x.justBack.map((j) => (j.pinned ? j.agoS : j.mayAgoS))
      if (!may) add('info', `Morreu aos ${clock(x.t)} com ${back} de volta da recarga só ${rate(agoS)} s antes, sem tempo de usar.`, x.t)
      else {
        const known = may.every((m) => m != null)
        const upTo = known ? ` há até ${rate(Math.max(...(may as number[])))} s` : ' antes'
        add(
          'info',
          `Morreu aos ${clock(x.t)} com ${back} de volta da recarga com certeza só ${rate(agoS)} s antes; pode ter voltado${upTo}.`,
          x.t,
        )
      }
    } else if (!x.ready.length) add('info', `Morreu aos ${clock(x.t)} com as defensivas em recarga.`, x.t)
    else if (x.controlled) add('info', `Morreu aos ${clock(x.t)} sob CC: ${ready} ${avail}, mas sem como usar.`, x.t)
    else if (burst)
      add(
        'info',
        `Morreu aos ${clock(x.t)} numa rajada (de ${Math.round(HIGH_HP * 100)}% de vida a morto em ${rate(x.fallS ?? 0)} s): ${ready} ${avail}, sem tempo de reagir.`,
        x.t,
      )
    else
      judgedInSight.add(
        add(
          'bad',
          `Morreu aos ${clock(x.t)} com ${ready} ${avail}${x.fallS != null ? ` (caiu de ${Math.round(HIGH_HP * 100)}% de vida em ${rate(x.fallS)} s)` : ''}.`,
          x.t,
        ),
      )
  }
  // a fault whenever a recorder saw it, one or several (the user's decision, 2026-12-10: judge on the data)
  const lowHealth = b.lowHealth
  for (const x of lowHealth.slice(0, 2)) add('warn', `Chegou a ${x.pct}% de vida aos ${clock(x.t)} com a poção pronta e não tomou.`, x.t)
  if (lowHealth.length > 2)
    add('warn', `E mais ${lowHealth.length - 2} vez${lowHealth.length > 3 ? 'es' : ''} com vida baixa e poção pronta.`)
  // only the engages they were in danger in (SurvivalEntry.pressed); older reports: every one that hit them
  const e = b.engages
  if (e.pressed == null) {
    if (e.hit >= 3)
      e.reacted / e.hit < 0.5
        ? add('warn', `Atingido em ${e.hit} engages inimigos; usou defensiva, poção ou bota em ${e.reacted}.`)
        : add('good', `Reagiu (defensiva, poção ou bota) em ${e.reacted} dos ${e.hit} engages inimigos em que foi atingido.`)
  } else if (e.pressed >= 3) {
    const reacted = e.pressedReacted ?? 0
    reacted / e.pressed < 0.5
      ? add(
          'warn',
          `Em perigo em ${e.pressed} engages inimigos (caiu ou ficou abaixo de ${Math.round(DANGER_HP * 100)}% de vida); usou defensiva, poção ou bota em ${reacted}.`,
        )
      : add('good', `Reagiu (defensiva, poção ou bota) em ${reacted} dos ${e.pressed} engages inimigos em que ficou em perigo.`)
  }
  // weapon skills: long stretches ready, and the same weapon's rhythm
  for (const s of b.slots) {
    if (s.situational || s.idleS < (s.healing > s.damage ? 30 : 20)) continue
    const longest = s.idle.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m), [0, 0] as Span)
    const heals = s.healing > s.damage
    add(
      'warn',
      `${name(s)} ficou pronta e parada por trechos de 8 s ou mais ${heals ? 'enquanto os aliados tomavam muito dano' : 'em contato com o inimigo'}: ${s.idleS} s no total (maior ${Math.round(longest[1] - longest[0])} s, aos ${clock(longest[0])}).`,
      longest[0],
      // the drop skill held for the call: idle only in a brawl
      s.held ? 'brawl' : undefined,
    )
  }
  for (const s of b.slots) {
    const peers = s.peers
    // never asked above what its own recast allows (a 72 s freeze: ~0.83/min), whatever the others' resets gave them
    const most = s.recastS ? 60 / s.recastS : Number.POSITIVE_INFINITY
    if (!peers || s.perMin >= Math.min(peers.median, most) * 0.6 || peers.median < 0.5) continue
    add(
      // their hits out of view: their casts likely were too (cast events only reach recorders nearby)
      fewHitsSeen(b) ? 'info' : 'warn',
      `${name(s)}: ${rate(s.perMin)} usos/min; os outros ${peers.n} com ${weapon ?? 'a mesma arma'}: ${rate(peers.median)}/min.`,
      undefined,
      // the drop skill is held for the call with a count: its rhythm matters only in a brawl
      s.held ? 'brawl' : undefined,
    )
  }
  // presence: alive and in sight but away from the action, or mounted in the middle of it
  const awayS = Math.round(total(b.away))
  if (awayS >= AWAY_NOTE_S && awayS >= (b.activeS + awayS) * AWAY_NOTE_SHARE) tones.away = 'warn'
  // hitting someone through the fight (a brawl's damage dealer): against our median in a big fight, else fixed bars
  // (a battle mount's rider is not there to hit: their work is the mount's)
  const pr = b.presence
  if (pr && b.role !== BATTLE_MOUNT)
    tones.presence =
      pr.median != null ? peerTone(pr.share, pr.median) : pr.share >= PRESENCE_GOOD ? 'good' : pr.share < PRESENCE_WARN ? 'warn' : null
  if (tones.away)
    add(
      'warn',
      `Ficou ${awayS} s longe da ação durante a luta (vivo, à vista e a pé, sem usar skill, bater, curar ou apanhar).`,
      b.away[0]?.[0],
    )
  const mountedS = Math.round(total(b.mounted))
  // the stretch on the mount through the most of the group's drops (A-2026-12-18-7): when and how many
  const ride = (b.rides ?? []).reduce<NonNullable<PlayerBreakdown['rides']>[number] | null>(
    (x, r) => (!x || r.drops > x.drops ? r : x),
    null,
  )
  if (ride) {
    const [from, to] = ride.at
    // shown, never a fault: a regroup or a chase the caller called is riding too
    add(
      'info',
      `Ficou montado de ${clock(from)} a ${clock(to)} (${Math.round(to - from)} s), em ${ride.drops === 1 ? '1 drop' : `${ride.drops} drops`} do grupo.`,
      from,
    )
  } else if (mountedS >= MOUNTED_NOTE_S)
    add(
      // shown, never a fault (Marcos, 2026-12-21: in a brawl the DPS remount to reposition, even behind them)
      'info',
      `Ficou ${mountedS} s montado durante a luta (montado não usa skill).`,
      b.mounted[0]?.[0],
    )
  // on a battle mount (a Tower Chariot, a Juggernaut): fighting, with its spells (what it cast: the page's mount card)
  const battleMountS = Math.round(total(b.battleMount ?? []))
  if (battleMountS >= MOUNTED_NOTE_S)
    add(
      'info',
      mount ? `Lutou ${battleMountS} s na montaria de batalha (${mount}).` : `Lutou ${battleMountS} s na montaria de batalha.`,
      b.battleMount?.[0]?.[0],
    )
  // exposure: the backline under CC or taking damage far beyond the same role (the front is meant to take it)
  const A = b.average
  // under CC per minute in combat, as the damage taken (a player who fought twice as long is not twice as exposed)
  const ccS = Math.round(total(b.controlled))
  const ccPerMin = perMin(b, total(b.controlled))
  if (
    (b.role === 'Cura' || b.role === 'Dano') &&
    A?.controlledPerMinRole &&
    b.activeS >= MIN_ACTIVE_S &&
    ccS >= EXPOSED_MIN_CC_S &&
    ccPerMin >= A.controlledPerMinRole * EXPOSED_FACTOR
  )
    add(
      'warn',
      `Ficou ${ccS} s sob CC, ${rate(ccPerMin)} s por minuto de luta, ${rate(ccPerMin / A.controlledPerMinRole)}× a média dos ${roleGroup(b.role)} ${A.scope === 'guild' ? 'da guilda' : 'aliados'} (${rate(A.controlledPerMinRole)} s/min): posição exposta.`,
    )
  const takenPerMin = perMin(b, t.taken)
  if (b.role === 'Cura' && A?.takenPerMinRole && b.activeS >= MIN_ACTIVE_S && takenPerMin >= A.takenPerMinRole * EXPOSED_FACTOR)
    add(
      'warn',
      `Recebeu ${k(takenPerMin)} de dano por minuto, ${rate(takenPerMin / A.takenPerMinRole)}× a média dos curadores ${A.scope === 'guild' ? 'da guilda' : 'aliados'} (${k(A.takenPerMinRole)}/min): foi muito focado, posição exposta.`,
    )
  // role context
  if (b.role === 'Cura') {
    const self = t.selfHealing / Math.max(1, t.healing)
    if (t.healing > 0 && self >= SELF_HEAL_SHARE)
      add('info', `${Math.round(self * 100)}% da cura efetiva dele foi nele mesmo (apanhou muito, sobrou menos para o grupo).`)
    const over = overhealShare(t.healing, t.overheal)
    // half the healing on full bars is ordinary in a ZvZ (heals over time, area heals): only far past it, past
    // the others with the same weapon (a channeled heal overheals by design), and with allies falling while
    // it went on full health, is a fault
    const pct = Math.round(over * 100)
    const peer = b.overhealPeer
    const peerText = peer != null ? `; com a mesma arma: ${Math.round(peer * 100)}%` : ''
    const falls = b.overhealFalls ?? 0
    if (over >= OVERHEAL_HIGH) {
      // nobody else with the weapon to compare with: a channeled or area heal overheals by design, so context
      if (peer == null) add('info', `${pct}% da cura foi overheal (comum com cura contínua e em área numa luta grande).`)
      else if (falls && over >= peer + OVERHEAL_PEER_GAP) {
        tones.overheal = 'warn'
        add(
          'warn',
          `${pct}% da cura foi overheal e ${falls} aliado${falls > 1 ? 's' : ''} morre${falls > 1 ? 'ram' : 'u'} enquanto ela caía em quem já estava cheio${peerText}.`,
        )
      } else if (over < peer + OVERHEAL_PEER_GAP)
        add('info', `${pct}% da cura foi overheal, como os outros com a mesma arma (${Math.round(peer * 100)}%).`)
      else add('info', `${pct}% da cura foi overheal, sem aliado morrendo enquanto ela sobrava${peerText}.`)
    } else if (over >= OVERHEAL_NOTE) add('info', `${pct}% da cura foi overheal (comum com cura contínua e em área numa luta grande).`)
  }
  const q = b.quietPhases
  if (q.quiet >= 3 && q.quiet / Math.max(1, q.of) >= 0.25)
    add(
      'warn',
      `Sem nenhuma skill ou acerto em ${q.quiet} de ${q.of} drops e engages em que estava vivo e à vista: pode estar reposicionando, mas vale conferir.`,
    )
  const r = b.rank
  if (r) {
    tones.rank = r.place <= Math.ceil(r.of / RANK_GOOD_PART) ? 'good' : null
    add(
      tones.rank ?? 'info',
      r.weapon
        ? `${METRIC_WORD[r.metric]} por minuto na luta: ${r.place}º de ${r.of} com ${weapon ?? 'a mesma arma'}.`
        : `${METRIC_WORD[r.metric]} por minuto na luta: ${r.place}º de ${r.of} ${roleGroup(b.role)}${r.metric === 'cc' ? '' : ' (cada arma rende diferente: compare com cuidado)'}.`,
    )
  }
  // the damage per minute above and on the page left out what an enemy's damage cut took (damageSeconds)
  if (b.role === 'Dano' && b.damageCut)
    add('info', `Esteve ${b.damageCut.s} s sob redução de dano do inimigo: o dano por minuto conta ${b.damageCut.lostS} s a menos.`)
  // what was used, for reference
  const potion = b.slots.find((s) => s.key === '1')
  const boots = b.slots.find((s) => s.key === 'F')
  const cape = b.slots.find((s) => s.key === 'C')
  const used = [
    potion && (potion.uses.length ? `poção ${potion.uses.length}× (${potion.uses.map(clock).join(', ')})` : 'nenhuma poção'),
    boots && `bota ${boots.uses.length}×`,
    cape?.uses.length && `capa ${cape.uses.length} ativaç${cape.uses.length > 1 ? 'ões' : 'ão'}`,
  ].filter(Boolean)
  if (used.length) add('info', `Na luta: ${used.join(' · ')}.`)
  // 2026-12-13/14 audits: a Demon Armor wearer with 0 damage and 3.9k reflected showed it nowhere. What was reflected through
  // them (a Demon's aura on them, their own reflect): the overview's "Dano refletido" credits it to the Demon instead
  const reflected = b.totals.reflected ?? 0
  if (reflected >= REFLECT_SAID)
    add(
      'info',
      `Refletiu ${k(reflected)} de dano em quem bateu nele (reflexo nele: aura de uma Armadura Demoníaca ou o próprio; fora do dano causado).`,
    )
  if (b.source === 'estimate') add('info', 'Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.')
  // little fighting time (came late, fell early): the numbers have little behind them, and no comparisons
  if (b.activeS < MIN_ACTIVE_S)
    notes.unshift({
      tone: 'info',
      text: `Esteve na luta só ${b.activeS} s: pouco tempo para os números dizerem muito, e sem comparação com os outros.`,
    })
  // seen only from the moment they came: said so, not "far from the recorders"
  const seen = Math.round(b.seenShare * 100)
  // partly seen (Marcos, 2026-12-10): only what is judged inside the time seen stays a fault (the graded drops, a
  // death with a defensive ready); the rest (healing and support in engages, kills, time away, rhythm) leans on
  // the time nobody saw, so it is said, never held against them
  const partial = b.seenShare >= SEEN_BARELY && b.seenShare < SEEN_PARTIAL
  if (partial) {
    for (const note of notes) if ((note.tone === 'warn' || note.tone === 'bad') && !judgedInSight.has(note)) note.tone = 'info'
    for (const key of Object.keys(tones) as (keyof typeof tones)[]) if (key !== 'drops') tones[key] = null
  }
  const onlyInSight = partial ? '; só drops e mortes com defensiva pronta contam como erro' : ''
  if (b.seenShare >= SEEN_BARELY && b.seenShare < SEEN_WELL)
    notes.unshift({
      tone: 'info',
      text:
        b.arrived != null
          ? `Chegou aos ${clock(b.arrived)}: visto só a partir dali (${seen}% da luta), então dano, cura e acertos contam só dali em diante${onlyInSight}.`
          : `Visto em ${seen}% da luta: o que fez longe de quem gravava não aparece, então dano, cura e acertos podem estar abaixo do real${onlyInSight}.`,
    })
  // barely seen: what is missing is unknown, so nothing is held against them (a player seen in 24% of the
  // fight read "hit 0 of the 24 kills", 2026-12-04)
  if (b.seenShare != null && b.seenShare < SEEN_BARELY) {
    for (const note of notes) if (note.tone === 'warn' || note.tone === 'bad') note.tone = 'info'
    for (const k of Object.keys(tones) as (keyof typeof tones)[]) tones[k] = null
    notes.unshift({
      tone: 'info',
      text:
        b.arrived != null
          ? `Chegou aos ${clock(b.arrived)}: visto só a partir dali (${seen}% da luta), então os números dele são parciais e nada aqui conta como erro.`
          : `Visto em só ${seen}% da luta (longe de quem gravava): os números dele são parciais, então nada aqui conta como erro.`,
    })
  }
  // what had no data, in plain sight, and how to get it (the user's decision, 2026-12-10: more people recording)
  const noData = b.noData ?? 0
  if (noData || b.seenShare < SEEN_PARTIAL)
    notes.push({
      tone: 'info',
      text: `${noData ? `Sem dado em ${noData} julgamento${noData > 1 ? 's' : ''} dele: não deu para ver onde ele estava (ou se o golpe acertou), então não conta como erro. ` : ''}Mais gente gravando completa o quadro: o jogo só manda a posição de quem grava, e cada gravador vê ~${VIEW_METERS} m ao redor.`,
    })
  return notes
}

/**
 * Away from the action this long, and this share of the fight, is worth a word: the note, the player's
 * page and the Brawl tab's presence table read the same rule (PlayerBreakdown.tones.away).
 */
/** The player's page shows its "Sob CC" card from this many seconds under CC (fewer is noise). */
export const CC_CARD_MIN_S = 3
export const AWAY_NOTE_S = 20
export const AWAY_NOTE_SHARE = 0.15
/** Drops right: from this share good, under the other worth a look (the note, the page's tile and the overview's ring). */
export const DROPS_GOOD = 0.7
export const DROPS_WARN = 0.5
/** Kill participation of a damage dealer when too few of the same role fought to take their median. */
const KILLS_GOOD = 0.4
const KILLS_WARN = 0.15
/** A healer's overheal: said from OVERHEAL_NOTE; a fault only from OVERHEAL_HIGH, above the same weapon by OVERHEAL_PEER_GAP, with allies falling meanwhile. */
const OVERHEAL_NOTE = 0.5
export const OVERHEAL_HIGH = 0.7
const OVERHEAL_PEER_GAP = 0.1
/** Mounted this long while fighting. */
const MOUNTED_NOTE_S = 15
/** A backline player this many times the same role's CC or damage taken stood exposed. */
const EXPOSED_FACTOR = 1.6
const EXPOSED_MIN_CC_S = 10
/** A healer's own share of their healing from which it is said. */
const SELF_HEAL_SHARE = 0.4
/** Shown and judged from this many: kills while fighting, drops the drop skill went out in, drops set up. */
export const KILLS_MIN = 3
export const DROP_OUTPUT_MIN = 2
export const SETUP_MIN = 2
/** Big enemy engages healed (healers) / helped (supports): good from this share, worth a look under it. */
export const HEALED_GOOD = 0.8
export const SUPPORTED_GOOD = 0.7
/** Output per drop against the same role's median: good from this many times it, worth a look under the other. */
const OUTPUT_GOOD = 1.2
const OUTPUT_WARN = 0.4
/** A share (kills, presence) against the same role's median: good from 1.5×, worth a look under half. */
const PEER_GOOD = 1.5
const PEER_WARN = 0.5
const peerTone = (share: number, peer: number): Tone =>
  share >= peer * PEER_GOOD && share > 0 ? 'good' : share < peer * PEER_WARN ? 'warn' : null
/** Presence with no median to read it against (a fight under 60 of ours): good from this share, worth a look under the other. */
const PRESENCE_GOOD = 0.6
const PRESENCE_WARN = 0.35
/** Ranked in the top third (1 / this) of the same role or weapon: good. */
const RANK_GOOD_PART = 3
