// Synthetic ZvZ recorded by TWO players with the app ("Caller" and "Socador"), with different PC
// clocks and partial views, so the whole pipeline (capture -> segments -> merge -> analysis) runs
// on known ground truth. Used by `ang demo` and the end-to-end tests.
//
// Timeline (seconds after the start of the fight; offsets are relative to each drop's anchor (the comp's anchorRole)):
//   20    attack   clean, except: Archeiro aims 12 m off; Socador throws his directional E backwards
//                  (wrong direction, hits nobody). Justiceiro's clap pulls 3 enemies. Danado kills one (Archeiro another on the third drop).
//   55    attack   Reinolino doesn't use E; Socador lands after the anchor; Talhador inside the last
//                  500 ms; Archeiro before the clap; Punhos eats Demon Armor reflect; Cravadinho was
//                  knocked down just before (must not be blamed).
//   70    defense  5 enemies drop on us. Golemzin opens Demon Armor in time, Justiceiro 2 s late.
//   73.2  counter  our drop ~3 s after their engage.
//   87.8  attack   both clappers late (after spiked/glaive), Danado after the anchor; Lanceiro is on
//                  nobody's screen (uncovered); Arpoador skips it because his E (30 s) was used in the
//                  counter-attack 14 s earlier (cooldown, not his fault).
//   70    potions  Punhos and Talhador drink a healing potion during the enemy engage.
//   77.5  hood     Talhador resets with the Assassin Hood after the counter, before the third drop.
// Caller (with the app) calls drops with his W (configured drop slot): ~1 s before every drop except
// the second (voice only, no key), plus a fake call at 40 s with no drop (feint / "check this").
//   100   trade    our drop and theirs start together.
// Recorder views: Fenda is only visible to Socador. Caller's capture has one retransmitted packet.

import { join } from 'node:path'
import type { GameData } from '@ang/game-data'
import { eventMessage, P, PcapWriter, PhotonPacketBuilder, requestMessage, responseMessage, type TypedParameters } from '@ang/protocol'
import { REPO_ROOT } from '../paths'

const GUILD = 'SLICED'
const ENEMY_GUILD = 'RIVAIS'
const SERVER = 'live01-win-23.dc02.albiononline.com:5056'
const CLUSTER = '0309'
/** Server tick when the fight starts. */
export const T0 = 16_000_000
const FIGHT_LENGTH = 112_000
const CLUMP: [number, number] = [100, 50]
const OUR_LINE: [number, number] = [80, 50]

const OURS: [name: string, weapon: string, chest?: string][] = [
  ['Rotten', 'MAIN_CURSEDSTAFF_UNDEAD'],
  ['Danado', '2H_CURSEDSTAFF_MORGANA'],
  ['Talhador', '2H_CLEAVER_HELL'],
  ['Arpoador', '2H_HARPOON_HELL'],
  ['Reinolino', '2H_AXE_AVALON'],
  ['Golemzin', '2H_SHAPESHIFTER_KEEPER', 'ARMOR_PLATE_HELL'],
  ['Justiceiro', '2H_HAMMER_AVALON', 'ARMOR_PLATE_HELL'],
  ['Socador', '2H_KNUCKLES_SET3'],
  ['Punhos', '2H_KNUCKLES_SET3'],
  ['Cravadinho', '2H_KNUCKLES_SET3'],
  ['Archeiro', '2H_GLAIVE'],
  ['Fenda', '2H_GLAIVE_CRYSTAL'],
  ['Lanceiro', '2H_GLAIVE'],
  ['Geleira', '2H_ICECRYSTAL_UNDEAD'],
  ['Prismatico', '2H_ICECRYSTAL_UNDEAD'],
]
const ENEMY_WEAPON = '2H_DUALSWORD'
const DEMON_SPELL = 'REFLECTAREA'
const POTION_SPELL = 'POTION_HEAL_P1'
const HOOD_SPELL = 'SUMMONER_CD_REDUCTION'

/** Items and spells the simulation needs from the game data (drives the mini fixture). */
export const SIM_ITEM_BASES = [...OURS.map(([, weapon]) => weapon), 'MAIN_HOLYSTAFF', ENEMY_WEAPON, 'ARMOR_PLATE_HELL']
export const SIM_FALLBACK_SPELL = 'SHAPESHIFT_ROCK_ELEMENTAL'
export const SIM_EXTRA_SPELLS = [SIM_FALLBACK_SPELL, DEMON_SPELL, POTION_SPELL, HOOD_SPELL]

// ms relative to each drop's anchor (the comp's anchorRole); null = does not use the skill.
type Plan = Record<string, number | null>
const BASE_PLAN: Plan = {
  Rotten: -2250,
  Danado: -2150,
  Talhador: -2050,
  Arpoador: -1950,
  Reinolino: -1850,
  Golemzin: -1600,
  Justiceiro: -1500,
  Socador: -1050,
  Punhos: -1000,
  Cravadinho: -950,
  Archeiro: -900,
  Fenda: -850,
  Lanceiro: -800,
  Geleira: 0,
  Prismatico: 60,
}

interface OurDrop {
  at: number
  plan: Plan
  aimOffset?: Record<string, [number, number]>
  /** Directional skill thrown away from the clump: no target is hit. */
  backwards?: string[]
  reflectOn?: string
  pullBy?: string
  /** Knocked down by an enemy shortly before the drop. */
  knockdown?: string
}

export const SIM_DROPS = {
  first: 20_000,
  second: 55_000,
  defense: 70_000,
  counter: 75_500,
  third: 90_000,
  trade: 102_500,
} as const

const OUR_DROPS: OurDrop[] = [
  { at: SIM_DROPS.first, plan: BASE_PLAN, aimOffset: { Archeiro: [12, 0] }, backwards: ['Socador'], pullBy: 'Justiceiro' },
  {
    at: SIM_DROPS.second,
    plan: { ...BASE_PLAN, Reinolino: null, Socador: 250, Talhador: -450, Archeiro: -2100, Cravadinho: null },
    reflectOn: 'Punhos',
    knockdown: 'Cravadinho',
  },
  // Lanceiro skips the counter, so in the next attack his E is ready and only the missing view explains it.
  { at: SIM_DROPS.counter, plan: { ...BASE_PLAN, Lanceiro: null } },
  { at: SIM_DROPS.third, plan: { ...BASE_PLAN, Golemzin: -600, Justiceiro: -550, Danado: 120, Arpoador: null } },
  { at: SIM_DROPS.trade, plan: BASE_PLAN },
]
/** Enemy bursts on us (start of their burst). The second one starts with our trade drop. */
const ENEMY_DROPS = [SIM_DROPS.defense, SIM_DROPS.trade - 2250]
const POTIONS: [name: string, offsetMs: number][] = [
  ['Punhos', 600],
  ['Talhador', 900],
]
/** Assassin Hood "reset" casts (ms after the start of the fight). */
const HOODS: [name: string, t: number][] = [['Talhador', SIM_DROPS.counter + 2000]]
const DEMON_REACTIONS: [name: string, offsetMs: number][] = [
  ['Golemzin', -200],
  ['Justiceiro', 2000],
]
/** The caller's drop slot in the simulation (loadout slot 1 = W). */
export const SIM_CALLER = { name: 'Caller', dropSlot: 'W' as const }
/** The comp the synthetic fight was written for (its roles, order and anchor). */
export const SIM_COMP_FILE = join(REPO_ROOT, 'configs', 'comps', 'kite-sliced.json')
const CALLS = [SIM_DROPS.first, SIM_DROPS.counter, SIM_DROPS.third, SIM_DROPS.trade].map((at) => at - 3300).concat([40_000])

/** Players nobody can see during [from, to). */
const HIDDEN: [name: string, from: number, to: number][] = [['Lanceiro', 82_000, 96_000]]

export interface Actor {
  name: string
  id: number
  weapon: string
  chest: string | null
  friendly: boolean
  e: number
  eEffect: number
  armorSpell: number
  potion: number
  seq: number
}

interface WorldMessage {
  tick: number
  message: Buffer
  /** Entities that must be visible for a recorder to receive it. */
  about: Actor[]
  only?: Recorder
}

interface Recorder {
  name: string
  actor: Actor
  clockOffset: number
  visible: (actor: Actor) => boolean
}

export interface SimRecording {
  recorder: string
  pcap: Buffer
}

export function buildSimFightCaptures(gd: GameData, startTs = Date.UTC(2026, 10, 26, 23, 0, 0)): SimRecording[] {
  const rand = mulberry32(42)
  const spell = (name: string) => gd.spellIndex(name)
  const eOf = (weapon: string) => gd.weaponESpells(weapon)[0] ?? SIM_FALLBACK_SPELL
  const actor = (name: string, id: number, weapon: string, chest: string | null, friendly: boolean): Actor => {
    const e = eOf(weapon)
    const effect = spell(`${e}_EFFECT`)
    return {
      name,
      id,
      weapon,
      chest,
      friendly,
      e: Math.max(spell(e), 1),
      eEffect: effect > 0 ? effect : Math.max(spell(e), 1),
      armorSpell: chest === 'ARMOR_PLATE_HELL' ? spell(DEMON_SPELL) : -1,
      potion: spell(POTION_SPELL),
      seq: 0,
    }
  }

  const caller = actor('Caller', 100, 'MAIN_HOLYSTAFF', null, true)
  const ours = OURS.map(([name, weapon, chest], i) => actor(name, 200 + i, weapon, chest ?? null, true))
  const enemies = Array.from({ length: 18 }, (_, i) =>
    actor(`Inimigo${String(i + 1).padStart(2, '0')}`, 400 + i, ENEMY_WEAPON, null, false),
  )
  const everyone = [caller, ...ours, ...enemies]
  const byName = new Map(everyone.map((a) => [a.name, a]))
  const get = (name: string) => byName.get(name) as Actor

  const hiddenAt = (a: Actor, t: number) => HIDDEN.some(([name, from, to]) => name === a.name && t >= from && t < to)
  const recorders: Recorder[] = [
    { name: 'Caller', actor: caller, clockOffset: startTs - T0, visible: (a) => a.name !== 'Fenda' },
    // A PC clock 37 s ahead of the other one: merging must rely on server ticks, not wall clocks.
    { name: 'Socador', actor: get('Socador'), clockOffset: startTs - T0 + 37_000, visible: () => true },
  ]

  const world: WorldMessage[] = []
  const emit = (t: number, message: Buffer, about: Actor[] = [], only?: Recorder) =>
    world.push({ tick: T0 + Math.round(t), message, about, ...(only ? { only } : {}) })
  const op = (name: string) => gd.operations[name] as number
  const ev = (name: string) => gd.events[name] as number

  // --- arrival on the map, per recorder ---
  for (const r of recorders) {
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
        9: P.floats(OUR_LINE),
        58: P.str(GUILD),
        79: P.str(''),
      }),
      [],
      r,
    )
  }
  for (const [i, a] of everyone.entries()) emit(-900 + i * 5, newCharacter(gd, a, a.friendly ? GUILD : ENEMY_GUILD), [a])

  // --- background: clock sync, presence, recorder movement, auto attacks ---
  for (let t = 0; t < FIGHT_LENGTH; t += 10_000) emit(t, eventMessage(ev('TimeSync'), { 0: P.int(T0 + t), 1: P.int(2_000_000_000 + t) }))
  for (let t = 0; t < FIGHT_LENGTH; t += 1000) {
    for (const a of everyone) {
      if (!hiddenAt(a, t))
        emit(
          t + rand() * 900,
          eventMessage(3, { 0: P.int(a.id), 1: P.bytes(Array.from({ length: 16 }, () => Math.floor(rand() * 256))) }),
          [a],
        )
    }
  }
  for (let t = 0; t < FIGHT_LENGTH; t += 250) {
    for (const r of recorders)
      emit(t, requestMessage(op('Move'), { 0: P.long(0), 1: P.floats(OUR_LINE), 3: P.floats(OUR_LINE), 4: P.float(5) }), [], r)
  }
  for (let t = 1000; t < FIGHT_LENGTH; t += 400) {
    const a = pick(ours, rand)
    const e = pick(enemies, rand)
    if (hiddenAt(a, t)) continue
    emit(t, health(gd, t, e, -(80 + rand() * 60), a, 0, 0), [a, e])
    emit(t + 150, health(gd, t + 150, a, -(60 + rand() * 40), e, 0, 0), [a, e])
  }

  // --- the caller's drop calls (his own key presses: only his recorder sees them) ---
  const callerRecorder = recorders[0] as Recorder
  for (const t of CALLS) {
    emit(t, requestMessage(op('CastStart'), { 0: P.long(0), 1: P.int(1), 4: P.short(caller.e), 6: P.floats(CLUMP) }), [], callerRecorder)
  }

  // --- our drops ---
  for (const drop of OUR_DROPS) {
    const targetsOf = new Map<string, Actor[]>()
    for (const a of ours) {
      const offset = drop.plan[a.name]
      if (offset == null) continue
      const t = drop.at + offset
      const castT = t - 150
      const seq = ++a.seq
      const off = drop.aimOffset?.[a.name] ?? [0, 0]
      const backwards = drop.backwards?.includes(a.name)
      const aim: [number, number] = backwards
        ? [OUR_LINE[0] - 20, OUR_LINE[1]]
        : [CLUMP[0] + off[0] + (rand() - 0.5) * 2, CLUMP[1] + off[1] + (rand() - 0.5) * 2]
      emit(castT, castSpell(gd, castT, a, a.e, seq, aim), [a])
      const recorder = recorders.find((r) => r.actor === a)
      if (recorder)
        emit(castT - 30, requestMessage(op('CastStart'), { 0: P.long(0), 1: P.int(2), 4: P.short(a.e), 6: P.floats(aim) }), [], recorder)
      if (backwards || hiddenAt(a, castT)) continue

      const isPerma = a.weapon === '2H_ICECRYSTAL_UNDEAD'
      const targets = pickMany(enemies, isPerma ? 12 : 3 + Math.floor(rand() * 4), rand)
      targetsOf.set(a.name, targets)
      for (const [k, target] of targets.entries()) {
        const ht = t + k * 25 + rand() * 20
        emit(ht - 5, eventMessage(ev('CastHit'), { 0: P.int(target.id), 1: P.int(a.id), 2: P.short(a.e), 3: P.int(1), 4: P.int(seq) }), [
          a,
          target,
        ])
        emit(ht, health(gd, ht, target, -(isPerma ? 400 : 650) - rand() * 300, a, a.eEffect, 3), [a, target])
        if (a.weapon.includes('CURSEDSTAFF')) {
          for (const tick of [500, 1000]) emit(ht + tick, health(gd, ht + tick, target, -120, a, a.eEffect, 5), [a, target])
        }
      }
    }
    if (drop.pullBy) {
      const puller = get(drop.pullBy)
      for (const target of (targetsOf.get(puller.name) ?? []).slice(0, 3)) {
        emit(drop.at - 1450, forcedMovement(gd, drop.at - 1450, target, puller, [CLUMP[0] + 6, CLUMP[1] + 4], CLUMP), [puller, target])
      }
    }
    if (drop.reflectOn) {
      const victim = get(drop.reflectOn)
      for (let k = 0; k < 4; k++) {
        emit(drop.at - 700 + k * 40, health(gd, drop.at - 700 + k * 40, victim, -(300 + rand() * 100), enemies[k] as Actor, 0, 6), [victim])
      }
    }
    if (drop.knockdown) {
      const victim = get(drop.knockdown)
      const by = enemies[1] as Actor
      emit(drop.at - 4000, eventMessage(ev('KnockedDown'), { 0: P.int(victim.id), 2: P.int(by.id), 3: P.str(by.name) }), [victim])
    }
    // a public battle needs people dying: Danado kills one on the first drop, Archeiro another on the third
    const kill =
      drop.at === SIM_DROPS.first ? { victim: 0, by: 'Danado' } : drop.at === SIM_DROPS.third ? { victim: 2, by: 'Archeiro' } : null
    if (kill) {
      const victim = enemies[kill.victim] as Actor
      const killer = get(kill.by)
      emit(drop.at + 400, eventMessage(ev('KilledPlayer'), { 0: P.int(killer.id), 1: P.int(victim.id), 2: P.str(victim.name) }), [
        killer,
        victim,
      ])
      emit(
        drop.at + 400,
        eventMessage(ev('Died'), {
          1: P.int(victim.id),
          2: P.str(victim.name),
          3: P.str(ENEMY_GUILD),
          9: P.int(killer.id),
          10: P.str(killer.name),
          11: P.str(GUILD),
        }),
        [killer, victim],
      )
    }
  }

  // --- enemy drops on us ---
  for (const at of ENEMY_DROPS) {
    for (const [k, enemy] of enemies.slice(0, 5).entries()) {
      const castT = at + k * 150
      const seq = ++enemy.seq
      emit(castT, castSpell(gd, castT, enemy, enemy.e, seq, OUR_LINE), [enemy])
      for (const [j, target] of pickMany(ours.slice(0, 10), 3, rand).entries()) {
        const ht = castT + 150 + j * 20
        emit(
          ht - 5,
          eventMessage(ev('CastHit'), { 0: P.int(target.id), 1: P.int(enemy.id), 2: P.short(enemy.e), 3: P.int(1), 4: P.int(seq) }),
          [enemy, target],
        )
        emit(ht, health(gd, ht, target, -(500 + rand() * 200), enemy, enemy.eEffect, 3), [enemy, target])
      }
    }
  }
  for (const [name, offset] of POTIONS) {
    const a = get(name)
    emit(SIM_DROPS.defense + offset, castSpell(gd, SIM_DROPS.defense + offset, a, a.potion, ++a.seq, OUR_LINE), [a])
  }
  for (const [name, t] of HOODS) {
    const a = get(name)
    emit(t, castSpell(gd, t, a, spell(HOOD_SPELL), ++a.seq, OUR_LINE), [a])
  }
  for (const [name, offset] of DEMON_REACTIONS) {
    const a = get(name)
    emit(SIM_DROPS.defense + offset, castSpell(gd, SIM_DROPS.defense + offset, a, a.armorSpell, ++a.seq, OUR_LINE), [a])
  }

  // --- per-recorder captures ---
  return recorders.map((r, ri) => {
    const pcap = new PcapWriter()
    const builder = new PhotonPacketBuilder()
    const mine = world
      .filter((m) => (m.only ? m.only === r : m.about.every((a) => r.visible(a) && !hiddenAt(a, m.tick - T0))))
      .sort((a, b) => a.tick - b.tick)
    let retransmitted = false
    for (const m of mine) {
      const ts = m.tick + r.clockOffset + 5 + rand() * 15
      const packets = builder.packets(m.message)
      for (const packet of packets) pcap.udp(ts, packet)
      // Caller's capture: the first damage packet after the first drop is resent and must count once.
      if (ri === 0 && !retransmitted && m.tick - T0 > SIM_DROPS.first && isHealth(gd, m.message)) {
        for (const packet of packets) pcap.udp(ts + 180, packet)
        retransmitted = true
      }
    }
    return { recorder: r.name, pcap: pcap.toBuffer() }
  })
}

function isHealth(gd: GameData, message: Buffer): boolean {
  // [0xF3][4][code][count] ... parameter 252 (short) is appended last by eventMessage.
  const code = message.readInt16LE(message.length - 2)
  return message[1] === 4 && code === gd.events.HealthUpdate
}

export function equipment(gd: GameData, a: Actor): number[] {
  const item = (base: string | null) => (base ? Math.max(gd.itemIndex(`T8_${base}`), 0) : 0)
  return [item(a.weapon), 0, 0, item(a.chest), 0, 0, 0, 0, 0, 0]
}

function loadout(a: Actor): number[] {
  const slots = Array.from({ length: 14 }, () => -1)
  slots[2] = a.e
  slots[3] = a.armorSpell
  slots[12] = a.potion
  return slots
}

export function newCharacter(gd: GameData, a: Actor, guild: string, alliance = ''): Buffer {
  return eventMessage(gd.events.NewCharacter as number, {
    0: P.int(a.id),
    1: P.str(a.name),
    7: P.bytes(Array.from({ length: 16 }, (_, i) => (a.id + i) % 256)),
    8: P.str(guild),
    40: P.shorts(equipment(gd, a)),
    43: P.shorts(loadout(a)),
    51: P.str(alliance),
  })
}

export function castSpell(gd: GameData, t: number, caster: Actor, spell: number, seq: number, aim: [number, number]): Buffer {
  const params: TypedParameters = { 0: P.int(caster.id), 2: P.floats(aim), 3: P.short(spell), 4: P.int(T0 + Math.round(t)), 6: P.int(seq) }
  return eventMessage(gd.events.CastSpell as number, params)
}

export function health(gd: GameData, t: number, target: Actor, change: number, causer: Actor, spell: number, origin: number): Buffer {
  return eventMessage(gd.events.HealthUpdate as number, {
    0: P.int(target.id),
    1: P.int(T0 + Math.round(t)),
    2: P.float(change),
    3: P.float(1000),
    4: P.byte(1),
    5: P.byte(origin),
    6: P.int(causer.id),
    7: P.short(spell),
  })
}

function forcedMovement(gd: GameData, t: number, moved: Actor, caster: Actor, from: [number, number], to: [number, number]): Buffer {
  return eventMessage(gd.events.ForcedMovement as number, {
    0: P.int(moved.id),
    3: P.int(T0 + Math.round(t) + 400),
    5: P.floats([...from, ...to]),
    7: P.short(caster.e),
    9: P.int(caster.id),
  })
}

export function pick<T>(list: T[], rand: () => number): T {
  return list[Math.floor(rand() * list.length)] as T
}

export function pickMany<T>(list: T[], n: number, rand: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j] as T, copy[i] as T]
  }
  return copy.slice(0, n)
}

export function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
