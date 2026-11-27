// Builds the fight state from normalized events: who is who (name, guild, weapon, role),
// which side they are on, and the combat log with entities resolved at event time
// (object ids are reused after zone changes, so resolution must happen in order).

export const EFFECT_ORIGIN = {
  0: 'melee',
  1: 'ranged',
  2: 'spell',
  3: 'area',
  4: 'passive',
  5: 'dot',
  6: 'reflect',
  7: 'cost',
  8: 'server',
}

export function buildSession(events, gd, config) {
  const entities = new Map()
  const players = new Map() // name -> player (stable across object ids)
  const partyNames = new Set()
  const hits = []
  const casts = []
  const pendingEquipment = new Map()
  let local = null

  const player = (name) => {
    if (!players.has(name)) players.set(name, { name, guild: '', alliance: '', weapon: null, role: null, activity: [] })
    return players.get(name)
  }

  const setWeapon = (p, equipment) => {
    const item = equipment?.[0] > 0 ? gd.item(equipment[0]) : null
    if (!item) return
    p.weapon = item
    p.role = roleForWeapon(config, item.base)
  }

  for (const ev of events) {
    switch (ev.type) {
      case 'join': {
        const p = player(ev.name)
        Object.assign(p, { guild: ev.guild || p.guild, alliance: ev.alliance || p.alliance })
        // The local player's equipment arrives right before the Join response.
        if (pendingEquipment.has(ev.objectId)) setWeapon(p, pendingEquipment.get(ev.objectId))
        entities.set(ev.objectId, p)
        local = p
        break
      }
      case 'character': {
        const p = player(ev.name)
        Object.assign(p, { guild: ev.guild, alliance: ev.alliance })
        setWeapon(p, ev.equipment)
        entities.set(ev.objectId, p)
        break
      }
      case 'equipment': {
        const p = entities.get(ev.objectId)
        if (p) setWeapon(p, ev.equipment)
        else pendingEquipment.set(ev.objectId, ev.equipment)
        break
      }
      case 'leave':
        entities.delete(ev.objectId)
        break
      case 'party':
        for (const name of ev.names) partyNames.add(name)
        break
      case 'health': {
        const causer = entities.get(ev.causer) ?? null
        const target = entities.get(ev.target) ?? null
        const spell = ev.spell > 0 ? gd.spell(ev.spell) : { index: 0, name: 'AUTO_ATTACK', recast: 0 }
        hits.push({ ...ev, causerPlayer: causer, targetPlayer: target, spellInfo: spell, origin: EFFECT_ORIGIN[ev.effectOrigin] ?? '?' })
        causer?.activity.push(ev.ts)
        target?.activity.push(ev.ts)
        break
      }
      case 'cast': {
        const caster = entities.get(ev.caster) ?? null
        casts.push({ ...ev, casterPlayer: caster, spellInfo: ev.spell != null ? gd.spell(ev.spell) : null })
        caster?.activity.push(ev.ts)
        break
      }
      case 'move':
        entities.get(ev.objectId)?.activity.push(ev.ts)
        break
      default:
        break
    }
  }

  const friendly = friendlyPredicate(config, local, partyNames)
  for (const p of players.values()) p.friendly = friendly(p)

  return { players, hits, casts, local, partyNames }
}

export function roleForWeapon(config, base) {
  return config.roles.find((role) => role.weapons.includes(base)) ?? null
}

function friendlyPredicate(config, local, partyNames) {
  const guilds = new Set(config.guilds ?? [])
  const alliances = new Set(config.alliances ?? [])
  if (!guilds.size && !alliances.size && local) {
    if (local.alliance) alliances.add(local.alliance)
    else if (local.guild) guilds.add(local.guild)
  }
  return (p) =>
    p === local ||
    partyNames.has(p.name) ||
    (p.guild && guilds.has(p.guild)) ||
    (p.alliance && alliances.has(p.alliance))
}
