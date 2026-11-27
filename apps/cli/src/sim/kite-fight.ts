// Synthetic ZvZ capture: our kite comp does 3 drops (one clean, two with mistakes) against
// an enemy zerg. Used by `ang demo` and the end-to-end test. Mistakes planted:
//   drop 2: Reinolino doesn't drop, Socador lands after the explosion, Talhador lands inside
//           the last 500ms, Archeiro lands before the clap; Punhos eats Demon Armor reflect.
//   drop 3: both clappers are late (after spiked/glaive) and Danado lands after the explosion.

import type { GameData } from '@ang/game-data'
import { eventMessage, P, type PacketOptions, PcapWriter, PhotonPacketBuilder, responseMessage, type UdpOptions } from '@ang/protocol'

const GUILD = 'SLICED'
const ENEMY_GUILD = 'RIVAIS'

const OURS: [name: string, weaponBase: string][] = [
  ['Rotten', 'MAIN_CURSEDSTAFF_UNDEAD'],
  ['Danado', '2H_CURSEDSTAFF_MORGANA'],
  ['Talhador', '2H_CLEAVER_HELL'],
  ['Arpoador', '2H_HARPOON_HELL'],
  ['Reinolino', '2H_AXE_AVALON'],
  ['Golemzin', '2H_SHAPESHIFTER_KEEPER'],
  ['Justiceiro', '2H_HAMMER_AVALON'],
  ['Socador', '2H_KNUCKLES_SET3'],
  ['Punhos', '2H_KNUCKLES_SET3'],
  ['Cravadinho', '2H_KNUCKLES_SET3'],
  ['Archeiro', '2H_GLAIVE'],
  ['Fenda', '2H_GLAIVE_CRYSTAL'],
  ['Lanceiro', '2H_GLAIVE'],
  ['Geleira', '2H_ICECRYSTAL_UNDEAD'],
  ['Prismatico', '2H_ICECRYSTAL_UNDEAD'],
]

/** Weapons and spells the simulation needs from the game data (also drives the mini fixture). */
export const SIM_ITEM_BASES = [...OURS.map(([, base]) => base), 'MAIN_HOLYSTAFF', '2H_DUALSWORD']
export const SIM_FALLBACK_SPELL = 'SHAPESHIFT_ROCK_ELEMENTAL'

// ms relative to the prism explosion (0). `null` = didn't drop.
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
const DROPS: { at: number; plan: Plan; reflectOn?: string }[] = [
  { at: 20_000, plan: { ...BASE_PLAN } },
  { at: 55_000, plan: { ...BASE_PLAN, Reinolino: null, Socador: 250, Talhador: -450, Archeiro: -2100 }, reflectOn: 'Punhos' },
  { at: 90_000, plan: { ...BASE_PLAN, Golemzin: -600, Justiceiro: -550, Danado: 120 } },
]
const FIGHT_LENGTH = 110_000

type SendOptions = PacketOptions & UdpOptions

interface SimPlayer {
  name: string
  base: string
  id: number
  spell: number
}

export function buildKiteFightPcap(gd: GameData, startTs = Date.UTC(2026, 10, 26, 23, 0, 0)): Buffer {
  const rand = mulberry32(42)
  const pcap = new PcapWriter()
  const builder = new PhotonPacketBuilder()
  const messages: { t: number; message: Buffer; opts: SendOptions }[] = []
  const send = (t: number, message: Buffer, opts: SendOptions = {}) => messages.push({ t, message, opts })
  const pickFrom = <T>(list: T[]): T => list[Math.floor(rand() * list.length)] as T

  const itemIndex = (base: string) => gd.itemIndex(`T8_${base}`)
  const dropSpell = (base: string) => {
    const e = gd.weaponESpells(base)[0] ?? SIM_FALLBACK_SPELL
    const effect = gd.spellIndex(`${e}_EFFECT`)
    return effect > 0 ? effect : Math.max(gd.spellIndex(e), 1)
  }

  // Local player (the one recording): joins the map.
  send(0, responseMessage(gd.operations.Join as number, { 0: P.int(100), 2: P.str('Caller'), 58: P.str(GUILD), 79: P.str('') }))
  send(5, newCharacter(gd, 100, 'Caller', GUILD, itemIndex('MAIN_HOLYSTAFF')))

  const ours: SimPlayer[] = OURS.map(([name, base], i) => ({ name, base, id: 200 + i, spell: dropSpell(base) }))
  const enemies = Array.from({ length: 18 }, (_, i) => ({ name: `Inimigo${String(i + 1).padStart(2, '0')}`, id: 400 + i }))

  for (const [i, p] of ours.entries()) {
    send(50 + i * 10, newCharacter(gd, p.id, p.name, GUILD, itemIndex(p.base)), { fragmentSize: i % 4 === 0 ? 48 : 0 })
  }
  for (const [i, e] of enemies.entries()) send(300 + i * 10, newCharacter(gd, e.id, e.name, ENEMY_GUILD, itemIndex('2H_DUALSWORD')))

  // Presence: everyone moves every second.
  for (let t = 1000; t < FIGHT_LENGTH; t += 1000) {
    for (const p of ours) {
      send(t + rand() * 900, eventMessage(3, { 0: P.int(p.id), 1: P.bytes(Array.from({ length: 16 }, () => Math.floor(rand() * 256))) }))
    }
  }

  // Background noise: auto attacks both ways.
  for (let t = 2000; t < FIGHT_LENGTH; t += 350) {
    const a = pickFrom(ours)
    const e = pickFrom(enemies)
    send(t, health(gd, e.id, -(80 + rand() * 60), a.id, 0, 0))
    send(t + 120, health(gd, a.id, -(60 + rand() * 40), e.id, 0, 0))
  }

  for (const drop of DROPS) {
    for (const p of ours) {
      const offset = drop.plan[p.name]
      if (offset == null) continue
      const isPerma = p.base === '2H_ICECRYSTAL_UNDEAD'
      const targets = pick(enemies, isPerma ? 12 : 3 + Math.floor(rand() * 4), rand)
      targets.forEach((target, k) => {
        const t = drop.at + offset + k * 25 + rand() * 20
        const amount = -(isPerma ? 400 : 650) - rand() * 300
        if (isPerma && k === 0) {
          send(t, healthMulti(gd, target.id, [amount, amount / 2], [p.id, p.id], [p.spell, p.spell]), { ipMtu: 64 })
        } else {
          send(t, health(gd, target.id, amount, p.id, p.spell, 3))
        }
        if (p.base.includes('CURSEDSTAFF')) {
          for (const tick of [500, 1000]) send(t + tick, health(gd, target.id, -120, p.id, p.spell, 5))
        }
      })
    }
    const victim = drop.reflectOn ? ours.find((p) => p.name === drop.reflectOn) : undefined
    if (victim) {
      for (let k = 0; k < 4; k++) {
        send(drop.at - 700 + k * 40, health(gd, victim.id, -(300 + rand() * 100), (enemies[k] as { id: number }).id, 0, 6))
      }
    }
  }

  messages.sort((a, b) => a.t - b.t)
  for (const { t, message, opts } of messages) {
    for (const packet of builder.packets(message, opts)) pcap.udp(startTs + t, packet, opts)
  }
  return pcap.toBuffer()
}

function newCharacter(gd: GameData, id: number, name: string, guild: string, mainHand: number): Buffer {
  return eventMessage(gd.events.NewCharacter as number, {
    0: P.int(id),
    1: P.str(name),
    8: P.str(guild),
    40: P.shorts([mainHand, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    51: P.str(''),
  })
}

function health(gd: GameData, target: number, change: number, causer: number, spell: number, origin: number): Buffer {
  return eventMessage(gd.events.HealthUpdate as number, {
    0: P.int(target),
    1: P.long(0),
    2: P.float(change),
    3: P.float(1000),
    4: P.byte(1),
    5: P.byte(origin),
    6: P.int(causer),
    7: P.short(spell),
  })
}

function healthMulti(gd: GameData, target: number, changes: number[], causers: number[], spells: number[]): Buffer {
  return eventMessage(gd.events.HealthUpdates as number, {
    0: P.int(target),
    2: P.floats(changes),
    3: P.floats(changes.map(() => 1000)),
    5: P.bytes(changes.map(() => 3)),
    6: P.ints(causers),
    7: P.shorts(spells),
  })
}

function pick<T>(list: T[], n: number, rand: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j] as T, copy[i] as T]
  }
  return copy.slice(0, n)
}

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
