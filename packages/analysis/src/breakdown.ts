// One of our players over the fight, only while there was fighting: what each skill did, how long it
// sat ready and unused, what that idle time could have been worth, the potions, boots and cape, the
// stretches standing still, dead or out of sight, and a few plain facts for the player's role.
//
// Cooldowns are conservative: players without the app get the full recast from spells.xml (no
// cooldown reduction), so "ready and unused" is only claimed when it held even without reduction;
// recorders get the server's own recalculations. Resets (Assassin Hood…) bring a skill back early.

import type { GameData } from '@ang/game-data'
import { SLOTS, type SlotName } from './comp'
import { effectiveHeal, inFamily, maxHpOf } from './util'
import { type WeaponRole, weaponRole } from './weapon-roles'
import { type Cast, covered, type Entity, type Player, type World } from './world'

/** Loadout slots in the breakdown, with the key shown (R chest, D head, F shoes, 1 potion, 2 food). */
const KEYS: [SlotName, string][] = [
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'R'],
  ['head', 'D'],
  ['shoes', 'F'],
  ['potion', '1'],
  ['food', '2'],
]
/** Skills whose idle time is the job (weapon skills); the rest are situational (armor, boots, potion…). */
const WEAPON_KEYS = new Set(['Q', 'W', 'E'])
const CAPE_SLOT = 6

/** Fighting: a second with at least this many hits between the two sides (one stray hit is a poke, not a fight). */
const FIGHT_HITS = 3
/** Pauses up to this long stay in the window. */
const FIGHT_GAP_MS = 6000
/** A window needs this many fighting seconds, and is padded by this much on each side. */
const FIGHT_MIN_SECONDS = 4
const FIGHT_PAD_MS = 2000
/** Ready-and-unused stretches shorter than this are reaction time, not idling. */
const IDLE_MIN_MS = 1500
/** No action at all for this long while in the fight counts as standing still. */
const STILL_MS = 5000
/** The player is in the fight this close to something of their own (a skill, a hit dealt, taken or healed). */
const NEAR_MS = 12_000
/** Q and skills that come back this fast are fillers: their idle time shows, but not as "uses that fit". */
const SPAM_RECAST_MS = 5000
/** After a death the player is out until they act again, at least this long. */
const DEAD_MIN_MS = 5000
const SLICE_MS = 2000

type Span = [number, number]

export interface SlotBreakdown {
  /** Q W E R D F 1 2, or C for the cape's passive. */
  key: string
  /** Unique name of the skill (icon, label). */
  spell: string | null
  recastS: number | null
  /** Seconds from the battle start of each use (cape: each proc). */
  uses: number[]
  /** When the skill was ready and unused while the player was in the fight. */
  idle: Span[]
  idleS: number
  /** Uses that fit in the idle time (idle ÷ recast). */
  missed: number
  /** Weapon skill (Q/W/E): idle time is lost output; the others are situational. */
  core: boolean
  damage: number
  healing: number
  overheal: number
  ccS: number
  hits: number
}

export interface PlayerBreakdown {
  role: WeaponRole
  /** 'app': exact (the player recorded); 'estimate': seen through the recorders, cooldowns from spells.xml. */
  source: 'app' | 'estimate'
  /** Stretches of the fight in which this player could act: alive and in sight of a recorder. */
  active: Span[]
  activeS: number
  dead: Span[]
  /** Fighting while no recorder saw the player: nothing there is known. */
  unseen: Span[]
  /** The group was fighting and this player did, dealt and took nothing for a while: away from the fight. */
  away: Span[]
  mounted: Span[]
  /** In the fight and no action at all for 5 s or more. */
  still: Span[]
  slots: SlotBreakdown[]
  autoAttack: { hits: number; damage: number }
  /** [slice, damage dealt to players, effective healing, overheal, damage taken], 2 s slices, non-empty only. */
  series: number[][]
  sliceSeconds: number
  totals: {
    damage: number
    healing: number
    overheal: number
    /** Effective healing the player put on themselves. */
    selfHealing: number
    taken: number
    ccS: number
    casts: number
    potions: number
    deaths: number
  }
  /** What the weapon skills' idle time was worth at the player's own average per use (estimate). */
  potential: { damage: number; healing: number }
  /** Plain facts for the role, most useful first. */
  notes: string[]
}

/** When the two sides were actually fighting (ms on the battle clock). */
export function fightWindows(world: World): Span[] {
  const { start, end } = world.battle
  const hits = new Map<number, number>()
  for (const h of world.hits) {
    if (h.change >= 0) continue
    const a = asPlayer(h.causerEntity)
    const b = asPlayer(h.targetEntity)
    if (!a || !b || a.friendly === b.friendly) continue
    const s = Math.floor((h.t - start) / 1000)
    hits.set(s, (hits.get(s) ?? 0) + 1)
  }
  const sorted = [...hits]
    .filter(([, n]) => n >= FIGHT_HITS)
    .map(([s]) => s)
    .sort((x, y) => x - y)
  const windows: { from: number; to: number; n: number }[] = []
  for (const s of sorted) {
    const t = start + s * 1000
    const last = windows[windows.length - 1]
    if (last && t - last.to <= FIGHT_GAP_MS) {
      last.to = t + 1000
      last.n++
    } else windows.push({ from: t, to: t + 1000, n: 1 })
  }
  return windows
    .filter((w) => w.n >= FIGHT_MIN_SECONDS)
    .map((w): Span => [Math.max(start, w.from - FIGHT_PAD_MS), Math.min(end, w.to + FIGHT_PAD_MS)])
}

export function playerBreakdowns(world: World, gd: GameData, coverageMs: number): Record<string, PlayerBreakdown> {
  const fight = fightWindows(world)
  const out: Record<string, PlayerBreakdown> = {}
  if (!fight.length) return out
  const maxHp = maxHpOf(world)
  for (const p of world.players.values()) {
    if (!p.friendly || (p.recorder == null && !p.seen.length)) continue
    out[p.name] = breakdownOf(p, world, gd, fight, coverageMs, maxHp)
  }
  return out
}

function breakdownOf(
  p: Player,
  world: World,
  gd: GameData,
  fight: Span[],
  coverageMs: number,
  maxHp: Map<number, number>,
): PlayerBreakdown {
  const { start, end } = world.battle
  const sec = (t: number) => Math.round((t - start) / 100) / 10
  const span = (s: Span): Span => [sec(s[0]), sec(s[1])]
  const casts = (world.spellsByPlayer.get(p.name) ?? []).filter((c) => c.spellInfo && (c.seq == null || c.seq > 0))

  // ---- when the player could act: alive, in sight, during the fight, near their own action
  const actions: number[] = casts.map((c) => c.t)
  const involved: number[] = [...actions]
  for (const h of world.hits) {
    if (asPlayer(h.causerEntity) === p) {
      actions.push(h.t)
      involved.push(h.t)
    } else if (asPlayer(h.targetEntity) === p) involved.push(h.t)
  }
  actions.sort((a, b) => a - b)
  const dead: Span[] = []
  for (const m of world.marks) {
    if (m.type !== 'death' || (asPlayer(m.victim) ?? world.players.get(m.victimName)) !== p) continue
    const back = actions.find((t) => t > m.t + DEAD_MIN_MS) ?? end
    dead.push([m.t, back])
  }
  const alive = subtract(fight, dead)
  const seenSpans = p.recorder != null ? [[start, end] as Span] : sightOf(p, alive, coverageMs)
  const visible = intersect(alive, seenSpans)
  const unseen = subtract(alive, seenSpans)
  // fighting nearby: within NEAR_MS of something of their own; the rest of the fight they were away
  const near = merge(involved.map((t): Span => [t - NEAR_MS, t + NEAR_MS]))
  const active = intersect(visible, near)
  const away = subtract(visible, near).filter((s) => s[1] - s[0] >= 3000)
  const activeMs = total(active)

  // ---- per slot: uses, cooldown, idle, what it did
  const loadout = KEYS.map(([slot, key]) => ({ key, slot: SLOTS[slot], index: p.loadout[SLOTS[slot]] ?? -1 })).filter((s) => s.index > 0)
  const slots: SlotBreakdown[] = loadout.map(({ key, slot, index }) => {
    const spell = gd.spell(index)
    const uses = casts.filter((c) => c.spell === index)
    const recastMs = spell.recast * 1000
    const food = key === '2'
    const busy = food || recastMs <= 0 ? [] : cooldowns(p, world, slot, uses, recastMs)
    const idle = food || recastMs <= 0 ? [] : subtract(active, busy).filter((s) => s[1] - s[0] >= IDLE_MIN_MS)
    const idleMs = total(idle)
    return {
      key,
      spell: spell.name,
      recastS: recastMs > 0 ? Math.round(recastMs / 100) / 10 : null,
      uses: uses.map((c) => sec(c.t)),
      idle: idle.map(span),
      idleS: Math.round(idleMs / 1000),
      // only the weapon's W/E: armor, boots and potion are situational, Q is a filler
      missed: WEAPON_KEYS.has(key) && key !== 'Q' && recastMs >= SPAM_RECAST_MS ? Math.floor(idleMs / recastMs) : 0,
      core: WEAPON_KEYS.has(key),
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
    }
  })
  // the cape's passive: its procs and what they did
  const cape = p.equipment[CAPE_SLOT]
  const capeSpells = cape ? gd.itemSpells(cape.base) : []
  if (capeSpells.length) {
    const procs = (world.spellsByPlayer.get(p.name) ?? []).filter(
      (c) => c.spellInfo && capeSpells.some((s) => inFamily(c.spellInfo?.name ?? '', s)),
    )
    slots.push({
      key: 'C',
      spell: capeSpells[0] ?? null,
      recastS: null,
      uses: procs.map((c) => sec(c.t)),
      idle: [],
      idleS: 0,
      missed: 0,
      core: false,
      damage: 0,
      healing: 0,
      overheal: 0,
      ccS: 0,
      hits: 0,
    })
  }
  const slotOf = (spellName: string): SlotBreakdown | null => {
    for (const s of slots) {
      if (s.key === 'C' ? capeSpells.some((c) => inFamily(spellName, c)) : s.spell && inFamily(spellName, s.spell)) return s
    }
    return null
  }

  // ---- what the player did: hits, heals, CC, per slot and per 2 s slice
  const series = new Map<number, number[]>()
  const row = (t: number) => {
    const i = Math.max(0, Math.floor((t - start) / SLICE_MS))
    let r = series.get(i)
    if (!r) {
      r = [i, 0, 0, 0, 0]
      series.set(i, r)
    }
    return r
  }
  const totals = {
    damage: 0,
    healing: 0,
    overheal: 0,
    selfHealing: 0,
    taken: 0,
    ccS: 0,
    casts: casts.length,
    potions: 0,
    deaths: dead.length,
  }
  const autoAttack = { hits: 0, damage: 0 }
  for (const h of world.hits) {
    const causer = asPlayer(h.causerEntity)
    const target = asPlayer(h.targetEntity)
    if (target === p && h.change < 0) {
      totals.taken += -h.change
      ;(row(h.t)[4] as number) += -h.change
    }
    if (causer !== p) continue
    const s = h.spellInfo.name === 'AUTO_ATTACK' || h.spell <= 0 ? null : slotOf(h.spellInfo.name)
    if (h.change < 0 && target && target.friendly !== p.friendly && h.origin !== 'reflect') {
      totals.damage += -h.change
      ;(row(h.t)[1] as number) += -h.change
      if (s) {
        s.damage += -h.change
        s.hits++
      } else if (h.spell <= 0 || h.spellInfo.name === 'AUTO_ATTACK') {
        autoAttack.damage += -h.change
        autoAttack.hits++
      }
    } else if (h.change > 0) {
      const effective = effectiveHeal(h, maxHp)
      totals.healing += effective
      totals.overheal += h.change - effective
      if (target === p) totals.selfHealing += effective
      const r = row(h.t)
      ;(r[2] as number) += effective
      ;(r[3] as number) += h.change - effective
      if (s) {
        s.healing += effective
        s.overheal += h.change - effective
        s.hits++
      }
    }
  }
  for (const c of world.casts) {
    if (c.kind !== 'hit' || asPlayer(c.casterEntity) !== p || !c.spellInfo) continue
    const target = asPlayer(c.targetEntity)
    if (!target || target.friendly === p.friendly) continue
    const cc = gd.spellEffects(c.spellInfo.name).cc.reduce((n, [, seconds]) => n + seconds, 0)
    if (!cc) continue
    totals.ccS += cc
    const s = slotOf(c.spellInfo.name)
    if (s) s.ccS += cc
  }
  totals.potions = slots.find((s) => s.key === '1')?.uses.length ?? casts.filter((c) => c.spellInfo?.name.startsWith('POTION_')).length

  // ---- mounted and standing still during the fight
  const mounted: Span[] = []
  let since: number | null = null
  for (const m of world.mounts.get(p.name) ?? []) {
    if (m.mounted && since == null) since = m.t
    else if (!m.mounted && since != null) {
      mounted.push([since, m.t])
      since = null
    }
  }
  if (since != null) mounted.push([since, end])
  const mountedInFight = intersect(mounted, active)
  const still: Span[] = []
  for (const [a, b] of active) {
    let last = a
    for (const t of actions) {
      if (t < a) continue
      if (t > b) break
      if (t - last >= STILL_MS) still.push([last, t])
      last = t
    }
    if (b - last >= STILL_MS) still.push([last, b])
  }
  // standing still while dead-mounted or out of sight is already elsewhere; on a mount it is travel
  const stillInFight = subtract(still, mountedInFight)

  // ---- what the idle weapon skills were worth, at the player's own average per use
  const potential = { damage: 0, healing: 0 }
  for (const s of slots) {
    if (!s.core || !s.uses.length || !s.missed) continue
    potential.damage += (s.damage / s.uses.length) * s.missed
    potential.healing += (s.healing / s.uses.length) * s.missed
  }
  potential.damage = Math.round(potential.damage)
  potential.healing = Math.round(potential.healing)

  const result: PlayerBreakdown = {
    role: weaponRole(p.equipment[0]?.base),
    source: p.recorder != null ? 'app' : 'estimate',
    active: active.map(span),
    activeS: Math.round(activeMs / 1000),
    dead: dead.map(span),
    unseen: unseen.filter((s) => s[1] - s[0] >= 2000).map(span),
    away: away.map(span),
    mounted: mountedInFight.map(span),
    still: stillInFight.map(span),
    slots: slots.map((s) => ({
      ...s,
      damage: Math.round(s.damage),
      healing: Math.round(s.healing),
      overheal: Math.round(s.overheal),
      ccS: Math.round(s.ccS * 10) / 10,
    })),
    autoAttack: { hits: autoAttack.hits, damage: Math.round(autoAttack.damage) },
    series: [...series.values()].sort((a, b) => (a[0] as number) - (b[0] as number)).map((r) => r.map(Math.round)),
    sliceSeconds: SLICE_MS / 1000,
    totals: {
      ...totals,
      damage: Math.round(totals.damage),
      healing: Math.round(totals.healing),
      overheal: Math.round(totals.overheal),
      selfHealing: Math.round(totals.selfHealing),
      taken: Math.round(totals.taken),
      ccS: Math.round(totals.ccS * 10) / 10,
    },
    potential,
    notes: [],
  }
  result.notes = notesOf(result, gd)
  return result
}

/** Cooldown stretches of one slot: from each use until the skill was ready again. */
function cooldowns(p: Player, world: World, slot: number, uses: Cast[], recastMs: number): Span[] {
  const updates = (world.cooldownUpdates.get(p.name) ?? []).filter((u) => u.slot === slot)
  const boosts = world.boosts.get(p.name) ?? []
  // before the first use we don't know: assume the skill was on cooldown for one recast from the start
  const out: Span[] = [[world.battle.start - 1, world.battle.start + recastMs]]
  uses.forEach((c, i) => {
    const next = uses[i + 1]?.t ?? Number.POSITIVE_INFINITY
    let ready = c.t + recastMs
    // the server's recalculation (recorders): the latest one before the next use wins
    for (const u of updates) if (u.t >= c.t && u.t < next) ready = u.end
    for (const b of boosts) {
      if (b.t <= c.t || b.t >= ready) continue
      for (const [resetSlot, amount, relative] of b.reset) {
        if (resetSlot !== 'all' && SLOTS[resetSlot as SlotName] !== slot) continue
        ready = Math.max(b.t, ready - (relative ? amount * (ready - b.t) : amount * 1000))
      }
      for (const [value, seconds] of b.haste) ready = Math.max(b.t, ready - seconds * 1000 * value)
    }
    out.push([c.t, ready])
  })
  return merge(out)
}

/** The parts of `within` during which a recorder saw the player (seen ticks ± the coverage window). */
function sightOf(p: Player, within: Span[], coverageMs: number): Span[] {
  const out: Span[] = []
  for (const [a, b] of within) {
    let from: number | null = null
    for (let t = a; t < b; t += 1000) {
      const on = covered(p, t, coverageMs)
      if (on && from == null) from = t
      if (!on && from != null) {
        out.push([from, t])
        from = null
      }
    }
    if (from != null) out.push([from, b])
  }
  return out
}

const asPlayer = (e: Entity | null): Player | null => (e?.kind === 'player' ? e.player : null)

function merge(spans: Span[]): Span[] {
  const sorted = [...spans].filter((s) => s[1] > s[0]).sort((a, b) => a[0] - b[0])
  const out: Span[] = []
  for (const s of sorted) {
    const last = out[out.length - 1]
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1])
    else out.push([s[0], s[1]])
  }
  return out
}

function intersect(a: Span[], b: Span[]): Span[] {
  const out: Span[] = []
  for (const x of merge(a))
    for (const y of merge(b)) {
      const from = Math.max(x[0], y[0])
      const to = Math.min(x[1], y[1])
      if (to > from) out.push([from, to])
    }
  return merge(out)
}

function subtract(a: Span[], b: Span[]): Span[] {
  let out = merge(a)
  for (const [from, to] of merge(b)) {
    const next: Span[] = []
    for (const [x, y] of out) {
      if (to <= x || from >= y) next.push([x, y])
      else {
        if (from > x) next.push([x, from])
        if (to < y) next.push([to, y])
      }
    }
    out = next
  }
  return out
}

const total = (spans: Span[]) => spans.reduce((n, s) => n + s[1] - s[0], 0)

const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('pt-BR'))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const pct = (part: number, whole: number) => `${Math.round((part / Math.max(1, whole)) * 100)}%`

/** Plain facts for the player's role, most useful first: what was done, what sat unused. */
function notesOf(b: PlayerBreakdown, gd: GameData): string[] {
  const notes: string[] = []
  const label = (s: SlotBreakdown) => `${s.key} (${s.spell ? gd.spellLabel(s.spell) : '?'})`
  const core = b.slots.filter((s) => s.core)
  const minutes = Math.max(1, b.activeS / 60)
  const t = b.totals

  if (b.role === 'Cura') {
    notes.push(
      `Curou ${k(t.healing)} em ${Math.round(b.activeS)} s de luta (${k(t.healing / minutes)}/min), ${pct(t.selfHealing, t.healing)} em si mesmo; overheal ${pct(t.overheal, t.healing + t.overheal)}.`,
    )
    if (b.potential.healing > 0)
      notes.push(
        `Com as skills de cura prontas e paradas, cabiam ~${k(b.potential.healing)} de cura a mais (estimativa pela média de cada uso).`,
      )
  } else if (b.role === 'Tanque / engage' || b.role === 'Suporte') {
    const e = b.slots.find((s) => s.key === 'E')
    notes.push(
      `${e ? `${label(e)} usada ${e.uses.length}× · ` : ''}CC aplicado ${t.ccS.toFixed(1)} s (nominal) · dano recebido ${k(t.taken)}.`,
    )
  } else {
    notes.push(`Dano ${k(t.damage)} em ${Math.round(b.activeS)} s de luta (${k(t.damage / minutes)}/min).`)
    if (b.potential.damage > 0)
      notes.push(
        `Com as skills de dano prontas e paradas, cabiam ~${k(b.potential.damage)} de dano a mais (estimativa pela média de cada uso).`,
      )
  }

  for (const s of core) {
    if (s.idleS < 10) continue
    const longest = Math.max(0, ...s.idle.map((x) => x[1] - x[0]))
    notes.push(
      s.missed
        ? `${label(s)} ficou ${s.idleS} s pronta sem uso na luta (maior trecho ${Math.round(longest)} s): cabiam ~${s.missed} ${s.missed === 1 ? 'uso' : 'usos'}.`
        : `${label(s)} (skill de spam) ficou ${s.idleS} s sem uso na luta (maior trecho ${Math.round(longest)} s).`,
    )
  }
  const potion = b.slots.find((s) => s.key === '1')
  if (potion?.uses.length) notes.push(`Poção: ${potion.uses.length}× (${potion.uses.map(clock).join(', ')}).`)
  else if (t.taken > 0) notes.push(`Não usou poção; tomou ${k(t.taken)} de dano.`)
  const boots = b.slots.find((s) => s.key === 'F')
  if (boots) notes.push(boots.uses.length ? `Bota: ${boots.uses.length}× na luta.` : 'Não usou a bota na luta.')
  const cape = b.slots.find((s) => s.key === 'C')
  if (cape?.uses.length) notes.push(`Capa (passiva): ${cape.uses.length} ${cape.uses.length === 1 ? 'ativação' : 'ativações'}.`)
  const still = b.still.reduce((n, s) => n + s[1] - s[0], 0)
  if (still >= 10) {
    const longest = b.still.reduce((m, s) => (s[1] - s[0] > m[1] - m[0] ? s : m))
    notes.push(
      `Ficou ${Math.round(still)} s sem nenhuma ação em plena luta (maior: ${Math.round(longest[1] - longest[0])} s aos ${clock(longest[0])}).`,
    )
  }
  const away = b.away.reduce((n, s) => n + s[1] - s[0], 0)
  if (away >= 15) notes.push(`Afastado da luta por ${Math.round(away)} s: o grupo lutava e ele não fez, causou nem tomou nada.`)
  const mounted = b.mounted.reduce((n, s) => n + s[1] - s[0], 0)
  if (mounted >= 5) notes.push(`Montado ${Math.round(mounted)} s durante a luta.`)
  for (const d of b.dead) notes.push(`Morreu aos ${clock(d[0])}${d[1] > d[0] ? `: ${Math.round(d[1] - d[0])} s fora` : ''}.`)
  if (b.source === 'estimate') notes.push('Sem o app: visto pelos gravadores; recargas pela base do jogo, sem redução.')
  return notes
}
