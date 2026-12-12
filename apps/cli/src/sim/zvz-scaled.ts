// A synthetic ZvZ of any size and style, for the scale budgets and the fight matrix's axes the demo fight
// (zvz-fight.ts, kept as it is) does not cover: N players a side, a fight with a count, a brawl or both
// (mixed: one guild of ours drops on a count, the other brawls), one recorder per side, a second recorder
// of ours whose copy the test sends light, someone who came late, someone who fell early and left, and
// someone whose weapon nobody saw. Every name is made up (Player1, Guild1…).
//
// Same messages as the demo (zvz-fight.ts helpers), so the whole pipeline runs: capture -> segments ->
// merge -> analysis -> report. Deterministic (seeded).

import type { GameData } from '@ang/game-data'
import { eventMessage, P, PcapWriter, PhotonPacketBuilder, requestMessage, responseMessage } from '@ang/protocol'
import {
  type Actor,
  castSpell,
  equipment,
  health,
  mulberry32,
  newCharacter,
  pick,
  pickMany,
  SIM_EXTRA_SPELLS,
  SIM_FALLBACK_SPELL,
  T0,
} from './zvz-fight'

export type ScaledStyle = 'count' | 'brawl' | 'mixed'

export interface ScaledFightOptions {
  /** Players on each side (the special players below included). */
  perSide: number
  /** Players on their side, when not perSide (a fight with uneven sides). */
  theirs?: number
  /**
   * Each player as busy as in a real big fight, not only drops and swings: potions, the hood, plate armors'
   * reflects (with their effect on the allies around), healers topping their side up, four times the swings,
   * four minutes long.
   * The scale budgets read it (a sparse fight measured a third of a real one's player pages and stored report).
   */
  dense?: boolean
  /**
   * This many passers-by of another alliance on their side (Third1…, guild Guild4, alliance Alliance4) who barely
   * fight: a few swings at us; their main guild then has an alliance too (Alliance3). A third party's share.
   */
  thirdParty?: number
  /** Share of the fight Far1 is in some recorder's sight (default 0.3). */
  farSeen?: number
  style: ScaledStyle
  /** 'both': each side has a recorder (a report per side); 'ours': only our side recorded. */
  recorders?: 'ours' | 'both'
  /** A second recorder of ours (its capture is meant to be sent light: lightSegment). */
  light?: boolean
  /** Fight length (ms). */
  lengthMs?: number
  seed?: number
}

/** Guilds and alliances of the scaled fight (mixed: our side is two guilds of one alliance). */
export const SCALED = {
  ours: 'Guild1',
  oursBrawl: 'Guild2',
  alliance: 'Alliance1',
  theirs: 'Guild3',
  /** Arrives 40 s before the end. */
  late: 'Late1',
  /** Dies 20 s into the fight and is never seen again. */
  early: 'Early1',
  /** Takes damage, never casts, gear never seen. */
  unseen: 'Unseen1',
  /** Fights the whole fight, out of every recorder's sight after its first 30% (farSeen). */
  far: 'Far1',
  /** Their side's alliance when a third party is there, and the third party's. */
  theirAlliance: 'Alliance3',
  thirdGuild: 'Guild4',
  thirdAlliance: 'Alliance4',
} as const

/** Share of the fight Far1 is in some recorder's sight. */
const FAR_SEEN = 0.3

/** Damage dealers' weapons (the mini game data has them), and a healer's. */
const DEALERS = [
  '2H_GLAIVE',
  '2H_KNUCKLES_SET3',
  '2H_CLEAVER_HELL',
  '2H_ICECRYSTAL_UNDEAD',
  '2H_AXE_AVALON',
  '2H_HAMMER_AVALON',
  '2H_CURSEDSTAFF_MORGANA',
  '2H_DUALSWORD',
  '2H_GLAIVE_CRYSTAL',
  '2H_HARPOON_HELL',
]
const HEALER = 'MAIN_HOLYSTAFF'
const SERVER = 'live01-win-23.dc02.albiononline.com:5056'
const CLUSTER = '0309'

interface Fighter extends Actor {
  side: 0 | 1
  guild: string
  alliance: string
  /** Index on its side. */
  n: number
  healer: boolean
  /** Count or brawl (mixed: per guild). */
  brawl: boolean
  arrive: number
  /** When they died (and left): never again in any event. */
  gone: number
  home: [number, number]
}

interface WorldMessage {
  tick: number
  message: Buffer
  about: Fighter[]
  only?: Recorder
}

interface Recorder {
  name: string
  actor: Fighter
  clockOffset: number
  sees: (f: Fighter) => boolean
}

export interface ScaledRecording {
  recorder: string
  /** Its side: 0 ours, 1 theirs. */
  side: 0 | 1
  /** Meant to be sent light (lightSegment). */
  light: boolean
  pcap: Buffer
}

export function buildScaledFightCaptures(
  gd: GameData,
  options: ScaledFightOptions,
  startTs = Date.UTC(2026, 10, 27, 23, 0, 0),
): ScaledRecording[] {
  const { perSide, style } = options
  // a dense fight lasts as long as a real zerg's (4 min), a sparse one 2.5
  const length = options.lengthMs ?? (options.dense ? 240_000 : 150_000)
  const rand = mulberry32(options.seed ?? 7)
  const spell = (name: string) => gd.spellIndex(name)
  const op = (name: string) => gd.operations[name] as number
  const ev = (name: string) => gd.events[name] as number

  const fighter = (side: 0 | 1, n: number, name: string, weapon: string, guild: string, brawl: boolean): Fighter => {
    const e = weapon ? (gd.weaponESpells(weapon)[0] ?? SIM_FALLBACK_SPELL) : null
    const effect = e ? spell(`${e}_EFFECT`) : -1
    const eIndex = e ? Math.max(spell(e), 1) : -1
    return {
      name,
      id: 1000 + side * 10_000 + n,
      weapon,
      chest: null,
      friendly: side === 0,
      e: eIndex,
      eEffect: effect > 0 ? effect : eIndex,
      armorSpell: -1,
      potion: -1,
      seq: 0,
      side,
      guild,
      alliance: side === 0 && style === 'mixed' ? SCALED.alliance : side === 1 && options.thirdParty ? SCALED.theirAlliance : '',
      n,
      healer: weapon === HEALER,
      brawl,
      arrive: -900,
      gone: Number.POSITIVE_INFINITY,
      // a front 40 m wide, 4 m between players (a zerg spreads; a brawl hits all over it)
      home: [(side === 0 ? 60 : 120) + (n % 10) * 4, 40 + Math.floor(n / 10) * 4],
    }
  }

  // our side: index 0 records; 1 records too when there is a light recorder; the special players last
  const sides: [Fighter[], Fighter[]] = [[], []]
  for (const side of [0, 1] as const) {
    const count = side === 0 ? perSide : (options.theirs ?? perSide)
    for (let n = 0; n < count; n++) {
      const special = side === 0 ? [SCALED.late, SCALED.early, SCALED.unseen, SCALED.far][perSide - 1 - n] : undefined
      const name = special ?? `Player${side * perSide + n + 1}`
      // mixed: our second half is the second guild, and it brawls (with weapons of its own: a big fight's
      // style is read per weapon group too)
      const second = side === 0 && style === 'mixed' && n >= perSide / 2
      const half = DEALERS.length / 2
      const dealer = side === 0 && style === 'mixed' ? DEALERS[(second ? half : 0) + (n % half)] : DEALERS[n % DEALERS.length]
      const weapon = special === SCALED.unseen ? '' : n % 8 === 5 ? HEALER : (dealer as string)
      const guild = side === 1 ? SCALED.theirs : second ? SCALED.oursBrawl : SCALED.ours
      const brawl = style === 'brawl' || second
      const f = fighter(side, n, name, weapon, guild, side === 1 ? style === 'brawl' : brawl)
      if (special === SCALED.late) f.arrive = length - 40_000
      // a dense fight: one in six wears a plate armor with its reflect (a defensive), not the healers
      if (options.dense && n % 6 === 2 && f.weapon && !f.healer) {
        f.chest = 'ARMOR_PLATE_HELL'
        f.armorSpell = spell(SIM_EXTRA_SPELLS[1] as string)
      }
      sides[side].push(f)
    }
  }
  // the passers-by: on their side, another alliance, apart from its drops and swings (no recorder is one of them)
  const passers: Fighter[] = []
  for (let k = 0; k < (options.thirdParty ?? 0); k++) {
    const f = fighter(1, sides[1].length + k, `Third${k + 1}`, DEALERS[k % DEALERS.length] as string, SCALED.thirdGuild, true)
    f.alliance = SCALED.thirdAlliance
    passers.push(f)
  }
  const [ours, theirs] = sides
  const everyone = [...ours, ...theirs, ...passers]
  const byName = new Map(everyone.map((f) => [f.name, f]))
  const there = (f: Fighter, t: number) => t >= f.arrive && t < f.gone

  const recorders: Recorder[] = [
    // each side's recorder sees its own side and 4 in 5 of the other
    { name: (ours[0] as Fighter).name, actor: ours[0] as Fighter, clockOffset: startTs - T0, sees: (f) => f.side === 0 || f.n % 5 !== 4 },
  ]
  if (options.light)
    recorders.push({
      name: (ours[1] as Fighter).name,
      actor: ours[1] as Fighter,
      clockOffset: startTs - T0 + 3_000,
      sees: (f) => f.side === 0 || f.n % 5 !== 3,
    })
  if (options.recorders === 'both')
    recorders.push({
      name: (theirs[0] as Fighter).name,
      actor: theirs[0] as Fighter,
      clockOffset: startTs - T0 - 11_000,
      sees: (f) => f.side === 1 || f.n % 5 !== 2,
    })
  const recordersIds = new Set(recorders.map((r) => r.actor.id))

  const world: WorldMessage[] = []
  const emit = (t: number, message: Buffer, about: Fighter[] = [], only?: Recorder) =>
    world.push({ tick: T0 + Math.round(t), message, about, ...(only ? { only } : {}) })

  // --- deaths, decided along the way (kills after each drop, Early1 at 20 s); the capture drops what came after ---
  const kills: { t: number; victim: Fighter; by: Fighter }[] = []
  const mortal = (list: Fighter[]) => list.filter((f) => !recordersIds.has(f.id) && !(Object.values(SCALED) as string[]).includes(f.name))
  const kill = (t: number, victim: Fighter, by: Fighter) => {
    if (victim.gone !== Number.POSITIVE_INFINITY || !there(victim, t) || !there(by, t)) return
    victim.gone = t + 1
    kills.push({ t, victim, by })
  }
  const early = byName.get(SCALED.early)
  if (early) kill(20_000, early, theirs[1] as Fighter)

  // --- arrival on the map, per recorder ---
  for (const r of recorders) {
    const guild = r.actor.guild
    emit(-3000, responseMessage(op('ChangeCluster'), { 0: P.str(CLUSTER) }), [], r)
    emit(-2500, responseMessage(op('GetGameServerByCluster'), { 0: P.str(SERVER) }), [], r)
    emit(
      -1001,
      eventMessage(ev('CharacterEquipmentChanged'), { 0: P.int(r.actor.id), 1: P.int(T0 - 1001), 2: P.shorts(equipment(gd, r.actor)) }),
      [],
      r,
    )
    emit(
      -1000,
      responseMessage(op('Join'), {
        0: P.int(r.actor.id),
        2: P.str(r.name),
        8: P.str(CLUSTER),
        9: P.floats(r.actor.home),
        58: P.str(guild),
        79: P.str(r.actor.alliance),
      }),
      [],
      r,
    )
  }
  for (const f of everyone) emit(f.arrive + (f.n % 50) * 5, character(gd, f), [f])

  // --- the fight's plan: our drops and theirs (count), or everyone's E at their own time (brawl) ---
  const dropTimes = (first: number) => Array.from({ length: 20 }, (_, i) => first + i * 25_000).filter((t) => t < length - 5000)
  const ourDrops = dropTimes(20_000)
  const theirDrops = dropTimes(32_000)

  // background: clock sync, presence, recorder movement, basic attacks between the fronts
  for (let t = 0; t < length; t += 10_000) emit(t, eventMessage(ev('TimeSync'), { 0: P.int(T0 + t), 1: P.int(2_000_000_000 + t) }))
  for (let t = 0; t < length; t += 1000)
    for (const f of everyone)
      if (there(f, t))
        emit(
          t + rand() * 900,
          eventMessage(3, { 0: P.int(f.id), 1: P.bytes(Array.from({ length: 16 }, () => Math.floor(rand() * 256))) }),
          [f],
        )
  for (let t = 0; t < length; t += 500)
    for (const r of recorders)
      emit(t, requestMessage(op('Move'), { 0: P.long(0), 1: P.floats(r.actor.home), 3: P.floats(r.actor.home), 4: P.float(5) }), [], r)
  // basic attacks: brawl sides hit far more between drops (their damage is not in drops)
  const swings = Math.max(1, Math.round(perSide / (options.dense ? 2 : 8)))
  for (let t = 1000; t < length; t += 400) {
    for (let k = 0; k < swings; k++) {
      const a = pick(ours, rand)
      const b = pick(theirs, rand)
      if (!there(a, t) || !there(b, t) || a.healer || b.healer) continue
      const ourHit = a.brawl ? 420 + rand() * 160 : 60 + rand() * 40
      const theirHit = b.brawl ? 420 + rand() * 160 : 60 + rand() * 40
      if (a.weapon) emit(t, health(gd, t, b, -ourHit, a, 0, 0), [a, b])
      emit(t + 150, health(gd, t + 150, a, -theirHit, b, 0, 0), [a, b])
    }
  }

  if (options.dense) {
    const potion = spell(SIM_EXTRA_SPELLS[2] as string)
    const hood = spell(SIM_EXTRA_SPELLS[3] as string)
    const effects = (t: number, f: Fighter, spells: number[]) =>
      emit(t, eventMessage(ev('ActiveSpellEffectsUpdate'), { 0: P.int(f.id), 1: P.shorts(spells) }), [f])
    for (const f of everyone) {
      const side = f.side === 0 ? ours : theirs
      // a potion every ~40 s, with its heal; the hood every ~45 s
      for (let t = 4000 + rand() * 20_000; t < length; t += 36_000 + rand() * 8000)
        if (there(f, t)) {
          emit(t, castSpell(gd, t, f, potion, ++f.seq, f.home), [f])
          emit(t + 300, health(gd, t + 300, f, 250 + rand() * 150, f, potion, 3), [f])
        }
      for (let t = 6000 + rand() * 20_000; t < length; t += 40_000 + rand() * 10_000)
        if (there(f, t)) emit(t, castSpell(gd, t, f, hood, ++f.seq, f.home), [f])
      // a plate's reflect every ~30 s: on them and on a few allies around for 5 s
      if (f.armorSpell > 0)
        for (let t = 8000 + rand() * 15_000; t < length; t += 28_000 + rand() * 6000) {
          if (!there(f, t)) continue
          emit(t, castSpell(gd, t, f, f.armorSpell, ++f.seq, f.home), [f])
          for (const g of [f, ...pickMany(side, 3, rand)])
            if (there(g, t + 200)) {
              effects(t + 200, g, [f.armorSpell])
              effects(t + 5200, g, [])
            }
        }
      // healers top their side up all fight long
      if (f.healer)
        for (let t = 2000 + rand() * 1500; t < length; t += 1500 + rand() * 500) {
          const target = pick(side, rand)
          if (there(f, t) && there(target, t) && target !== f) emit(t, health(gd, t, target, 180 + rand() * 220, f, 0, 0), [f, target])
        }
    }
  }

  const useE = (a: Fighter, t: number, targets: Fighter[], aim: [number, number], damage: number) => {
    if (!there(a, t) || !a.weapon) return
    const castT = t - 150
    const seq = ++a.seq
    emit(castT, castSpell(gd, castT, a, a.e, seq, aim), [a])
    const r = recorders.find((x) => x.actor === a)
    if (r) emit(castT - 30, requestMessage(op('CastStart'), { 0: P.long(0), 1: P.int(2), 4: P.short(a.e), 6: P.floats(aim) }), [], r)
    for (const [k, target] of targets.entries()) {
      const ht = t + k * 25 + rand() * 20
      if (!there(target, ht)) continue
      if (a.healer) {
        emit(ht, health(gd, ht, target, 300 + rand() * 200, a, a.eEffect, 3), [a, target])
        continue
      }
      emit(ht - 5, eventMessage(ev('CastHit'), { 0: P.int(target.id), 1: P.int(a.id), 2: P.short(a.e), 3: P.int(1), 4: P.int(seq) }), [
        a,
        target,
      ])
      emit(ht, health(gd, ht, target, -damage - rand() * 300, a, a.eEffect, 3), [a, target])
    }
  }
  const clump = (list: Fighter[]): [number, number] => {
    const alive = list.filter((f) => f.gone === Number.POSITIVE_INFINITY)
    const c = (alive[0] ?? list[0]) as Fighter
    return c.home
  }

  // a side's drop: its count players' E within ~2 s, then a few of the other side die
  const drop = (side: Fighter[], foes: Fighter[], at: number) => {
    const dropping = side.filter((f) => !f.brawl)
    if (dropping.length < 3) return
    const point = clump(foes)
    for (const [i, a] of dropping.entries()) {
      const offset = -1800 + (i / dropping.length) * 2000
      const aim: [number, number] = [point[0] + (rand() - 0.5) * 4, point[1] + (rand() - 0.5) * 4]
      const targets = a.healer ? pickMany(side, 4, rand) : pickMany(foes, 3 + Math.floor(rand() * 4), rand)
      useE(a, at + offset, targets, aim, 650)
    }
    const victims = pickMany(mortal(foes), Math.max(1, Math.round(dropping.length / 25)), rand)
    for (const [k, v] of victims.entries()) kill(at + 600 + k * 120, v, pick(dropping, rand))
  }
  // a brawler: their E every 14-22 s at their own time, anywhere on the other side's front
  const brawl = (a: Fighter, foes: Fighter[], side: Fighter[], drops: number[]) => {
    for (let t = 3000 + rand() * 8000; t < length - 2000; t += 14_000 + rand() * 8000) {
      // a brawler next to a guild on a count goes on its own time, not in that guild's drops (each one their own
      // delay: a fixed one lined the brawlers up a few seconds after every drop, together)
      if (drops.some((d) => Math.abs(d - t) < 5000)) t += 6000 + rand() * 8000
      const target = pick(foes, rand)
      const aim: [number, number] = [target.home[0] + (rand() - 0.5) * 30, target.home[1] + (rand() - 0.5) * 30]
      useE(a, t, a.healer ? pickMany(side, 3, rand) : pickMany(foes, 2 + Math.floor(rand() * 3), rand), aim, 250)
      // brawls kill along the way
      if (!a.healer && rand() < 0.1) {
        const victim = pick(mortal(foes), rand)
        if (victim) kill(t + 800, victim, a)
      }
    }
  }
  for (const at of ourDrops) drop(ours, theirs, at)
  for (const at of theirDrops) drop(theirs, ours, at)
  const counting = (side: Fighter[], drops: number[]) => (side.some((f) => !f.brawl) ? drops : [])
  for (const a of ours) if (a.brawl) brawl(a, theirs, ours, counting(ours, ourDrops))
  for (const a of theirs) if (a.brawl) brawl(a, ours, theirs, counting(theirs, theirDrops))
  // the passers-by trade a few blows with us, a sliver of their side's fighting
  for (const p of passers)
    for (let t = 9000 + rand() * 5000; t < length; t += 30_000) {
      const a = pick(ours, rand)
      if (!there(a, t) || !a.weapon) continue
      emit(t, health(gd, t, a, -120, p, 0, 0), [a, p])
      emit(t + 200, health(gd, t + 200, p, -120, a, 0, 0), [a, p])
    }
  // the player whose weapon nobody saw is hit now and then (so they were in the fight)
  const unseen = byName.get(SCALED.unseen)
  if (unseen)
    for (let t = 5000; t < length; t += 9000) {
      const by = pick(theirs, rand)
      if (there(by, t)) emit(t, health(gd, t, unseen, -150, by, 0, 0), [unseen, by])
    }

  for (const { t, victim, by } of kills) {
    emit(t, eventMessage(ev('KilledPlayer'), { 0: P.int(by.id), 1: P.int(victim.id), 2: P.str(victim.name) }), [by, victim])
    emit(
      t,
      eventMessage(ev('Died'), {
        1: P.int(victim.id),
        2: P.str(victim.name),
        3: P.str(victim.guild),
        9: P.int(by.id),
        10: P.str(by.name),
        11: P.str(by.guild),
      }),
      [by, victim],
    )
  }

  // --- per-recorder captures (a message about players reaches a recorder that sees all of them) ---
  // the deaths were decided along the way: nothing about anyone before they came or after they left
  const kept = world.filter((m) => m.about.every((f) => there(f, m.tick - T0))).sort((a, b) => a.tick - b.tick)
  return recorders.map((r, ri) => {
    const pcap = new PcapWriter()
    const builder = new PhotonPacketBuilder()
    for (const m of kept) {
      const hidden = (f: Fighter) => f.name === SCALED.far && m.tick - T0 >= length * (options.farSeen ?? FAR_SEEN)
      if (m.only ? m.only !== r : !m.about.every((f) => r.sees(f) && !hidden(f))) continue
      const ts = m.tick + r.clockOffset + 5 + rand() * 15
      for (const packet of builder.packets(m.message)) pcap.udp(ts, packet)
    }
    return { recorder: r.name, side: r.actor.side, light: options.light === true && ri === 1, pcap: pcap.toBuffer() }
  })
}

/** NewCharacter with the fighter's guild and alliance; gear unseen for the player whose weapon nobody saw. */
function character(gd: GameData, f: Fighter): Buffer {
  return newCharacter(gd, f, f.guild, f.alliance)
}
