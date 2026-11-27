// Synthetic ZvZ capture: our kite comp does 3 drops (one clean, two with mistakes) against
// an enemy zerg. Used by `npm run demo` and the end-to-end test. Mistakes planted:
//   drop 2: Reinolino doesn't drop, Socador lands after the explosion, Talhador lands inside
//           the last 500ms, Archeiro lands before the clap; Punhos eats Demon Armor reflect.
//   drop 3: both clappers are late (after spiked/glaive) and Danado lands after the explosion.

import { P, PcapWriter, eventMessage, photonPackets, responseMessage } from './encoder.js'

const GUILD = 'SLICED'
const ENEMY_GUILD = 'RIVAIS'

const OURS = [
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

// ms relative to the prism explosion (0). `null` = didn't drop.
const BASE_PLAN = {
  Rotten: -2250, Danado: -2150, Talhador: -2050, Arpoador: -1950, Reinolino: -1850,
  Golemzin: -1600, Justiceiro: -1500,
  Socador: -1050, Punhos: -1000, Cravadinho: -950,
  Archeiro: -900, Fenda: -850, Lanceiro: -800,
  Geleira: 0, Prismatico: 60,
}
const DROPS = [
  { at: 20_000, plan: { ...BASE_PLAN } },
  { at: 55_000, plan: { ...BASE_PLAN, Reinolino: null, Socador: 250, Talhador: -450, Archeiro: -2100 }, reflectOn: 'Punhos' },
  { at: 90_000, plan: { ...BASE_PLAN, Golemzin: -600, Justiceiro: -550, Danado: 120 } },
]
const FIGHT_LENGTH = 110_000

export function buildKiteFightPcap(gd, startTs = Date.UTC(2026, 10, 26, 23, 0, 0)) {
  const rand = mulberry32(42)
  const pcap = new PcapWriter()
  const messages = []
  const send = (t, message, opts) => messages.push({ t, message, opts })

  const itemIndex = (base) => gd.itemIndex(`T8_${base}`)
  const dropSpell = (base) => {
    const e = gd.weaponESpells(base)[0] ?? 'SHAPESHIFT_ROCK_ELEMENTAL'
    const effect = gd.spellIndex(`${e}_EFFECT`)
    return effect > 0 ? effect : Math.max(gd.spellIndex(e), 1)
  }

  // Local player (the one recording): joins the map.
  send(0, responseMessage(gd.operations.Join, { 0: P.int(100), 2: P.str('Caller'), 58: P.str(GUILD), 79: P.str('') }))
  send(5, newCharacter(gd, 100, 'Caller', GUILD, itemIndex('MAIN_HOLYSTAFF')))

  const ours = OURS.map(([name, base], i) => ({ name, base, id: 200 + i, spell: dropSpell(base) }))
  const enemies = Array.from({ length: 18 }, (_, i) => ({ name: `Inimigo${String(i + 1).padStart(2, '0')}`, id: 400 + i }))

  ours.forEach((p, i) => send(50 + i * 10, newCharacter(gd, p.id, p.name, GUILD, itemIndex(p.base)), { fragmentSize: i % 4 === 0 ? 48 : 0 }))
  enemies.forEach((e, i) => send(300 + i * 10, newCharacter(gd, e.id, e.name, ENEMY_GUILD, itemIndex('2H_DUALSWORD'))))

  // Presence: everyone moves every second.
  for (let t = 1000; t < FIGHT_LENGTH; t += 1000) {
    for (const p of ours) send(t + rand() * 900, eventMessage(3, { 0: P.int(p.id), 1: P.bytes([...Array(16)].map(() => (rand() * 256) | 0)) }))
  }

  // Background noise: auto attacks both ways.
  for (let t = 2000; t < FIGHT_LENGTH; t += 350) {
    const a = ours[(rand() * ours.length) | 0]
    const e = enemies[(rand() * enemies.length) | 0]
    send(t, health(gd, e.id, -(80 + rand() * 60), a.id, 0, 0))
    send(t + 120, health(gd, a.id, -(60 + rand() * 40), e.id, 0, 0))
  }

  for (const drop of DROPS) {
    for (const p of ours) {
      const offset = drop.plan[p.name]
      if (offset == null) continue
      const isPerma = p.base === '2H_ICECRYSTAL_UNDEAD'
      const targets = pick(enemies, isPerma ? 12 : 3 + ((rand() * 4) | 0), rand)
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
    if (drop.reflectOn) {
      const victim = ours.find((p) => p.name === drop.reflectOn)
      for (let k = 0; k < 4; k++) send(drop.at - 700 + k * 40, health(gd, victim.id, -(300 + rand() * 100), enemies[k].id, 0, 6))
    }
  }

  messages.sort((a, b) => a.t - b.t)
  for (const { t, message, opts = {} } of messages) {
    for (const packet of photonPackets(message, opts)) pcap.udp(startTs + t, packet, opts)
  }
  return pcap.toBuffer()
}

function newCharacter(gd, id, name, guild, mainHand) {
  return eventMessage(gd.events.NewCharacter, {
    0: P.int(id),
    1: P.str(name),
    8: P.str(guild),
    40: P.shorts([mainHand, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    51: P.str(''),
  })
}

function health(gd, target, change, causer, spell, origin) {
  return eventMessage(gd.events.HealthUpdate, {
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

function healthMulti(gd, target, changes, causers, spells) {
  return eventMessage(gd.events.HealthUpdates, {
    0: P.int(target),
    2: P.floats(changes),
    3: P.floats(changes.map(() => 1000)),
    5: P.bytes(changes.map(() => 3)),
    6: P.ints(causers),
    7: P.shorts(spells),
  })
}

function pick(list, n, rand) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, n)
}

function mulberry32(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
