import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  buildWorld,
  computeMetrics,
  fightWindows,
  markHitsUnseen,
  mergeSegments,
  type PlayerBreakdown,
  parseComp,
  playerBreakdowns,
} from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''], 12: ['BIG_HEAL', 30, ''] },
  items: { 7: ['T8_MAIN_HOLYSTAFF', 'Holy Staff'] },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
// a healer (holy staff); loadout by slot: Q 10, W 11, E 12
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [7], loadout: [10, 11, 12] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent

function world(events: AlbionEvent[]) {
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end: 60_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

describe('a player over the fight', () => {
  // the two sides trade damage from 10 s to 55 s (several hits a second); Rec heals once with W at 12 s
  const events: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
  for (let t = 10_000; t <= 55_000; t += 250) events.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
  events.push(cast(12_000, 1, 11, 1), health(12_200, 1, 1, 300, 11))
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const w = world(events)

  it('finds when the sides were fighting', () => {
    const [win] = fightWindows(w)
    expect(win?.[0]).toBeLessThanOrEqual(w.battle.start + 10_000)
    expect(win?.[1]).toBeGreaterThanOrEqual(w.battle.start + 55_000)
  })

  it('breaks down only our players, with the time a skill sat ready and unused', () => {
    const all = playerBreakdowns(w, gd, 3000)
    expect(Object.keys(all)).toEqual(['Rec'])
    const b = all.Rec
    expect(b?.source).toBe('app')
    const heal = b?.slots.find((s) => s.key === 'W')
    expect(heal?.uses).toHaveLength(1)
    expect(heal?.healing).toBeGreaterThan(0)
    // back at 22 s; our side under pressure the whole time: ~35 s ready and unused, one stretch of 8 s or more
    expect(heal?.idleS).toBeGreaterThanOrEqual(30)
    expect(heal?.idle).toHaveLength(1)
    // nothing theoretical: no "uses that fit", no potential
    expect(heal).not.toHaveProperty('missed')
    expect(b).not.toHaveProperty('potential')
    expect(b?.totals.taken).toBeGreaterThan(0)
    expect(b?.notes.some((n) => n.tone === 'warn' && n.text.includes('pronta e parada') && n.at != null)).toBe(true)
  })

  it('splits the damage into skills and basic attacks, with hits, targets and the biggest hit', () => {
    const extra = [...events, health(30_050, 1, 2, -25, 0), health(30_060, 1, 2, -30, 0)]
    extra.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const b = playerBreakdowns(world(extra), gd, 3000).Rec as PlayerBreakdown
    const q = b.slots.find((s) => s.key === 'Q')
    expect(q?.hits).toBe(181)
    expect(q?.damage).toBe(181 * 40)
    expect(q?.targets).toBe(1)
    expect(q?.maxHit).toBe(40)
    expect(b.autoAttack).toMatchObject({ hits: 2, damage: 55, targets: 1, maxHit: 30 })
    expect(b.autoAttack.perMin).toBeGreaterThan(0)
    // Rec's heal on themselves: its biggest is the heal, not a hit
    expect(b.slots.find((s) => s.key === 'W')).toMatchObject({ hits: 1, targets: 1, maxHit: 300 })
    expect(b.other.damage).toBe(0)
    expect((q?.damage ?? 0) + b.autoAttack.damage + b.other.damage).toBe(b.totals.damage)
  })

  // "Recebido" is the other side's damage everywhere (metrics.damageFromOpponents): an ally's hit (friendly
  // fire, a self-damaging skill) or a mob's does not make the player look focused
  it("counts as taken only the other side's damage, as the players' table does", () => {
    const extra = [...events, char(3, 'Mate', 'OURS'), health(30_050, 3, 1, -500, 10), health(30_060, 1, 1, -200, 10)]
    extra.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const b = playerBreakdowns(world(extra), gd, 3000).Rec as PlayerBreakdown
    expect(b.totals.taken).toBe(181 * 50)
  })

  // one sum: the player's page totals are the table's (metrics.ts), the breakdown's own sums agree with them
  it("takes the stay's totals from the players' numbers", () => {
    const w2 = world(events)
    const metrics = computeMetrics(w2, gd, 3000)
    const own = playerBreakdowns(w2, gd, 3000).Rec as PlayerBreakdown
    const read = playerBreakdowns(w2, gd, 3000, [], metrics).Rec as PlayerBreakdown
    const m = metrics.get('Rec')
    expect(read.totals).toMatchObject({ damage: m?.damageToPlayers, healing: m?.healing, taken: m?.damageFromOpponents, deaths: m?.deaths })
    expect(own.totals).toMatchObject({ damage: read.totals.damage, healing: read.totals.healing, taken: read.totals.taken })
  })

  it('never counts a healing skill as idle while nobody needs healing', () => {
    // same fight, but only Rec hits: our side takes no damage, so the heal sitting ready is fine
    const calm: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
    for (let t = 10_000; t <= 40_000; t += 250) calm.push(health(t, 1, 2, -40, 10))
    calm.push(cast(12_000, 1, 11, 1), health(12_200, 1, 1, 300, 11))
    calm.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const heal = playerBreakdowns(world(calm), gd, 3000).Rec?.slots.find((s) => s.key === 'W')
    expect(heal?.idleS).toBe(0)
  })

  it('counts a kill for whoever hit the victim shortly before it fell', () => {
    const fight: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
    for (let t = 10_000; t <= 30_000; t += 250) fight.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
    fight.push({
      ...at(30_200),
      tickEstimated: true,
      type: 'death',
      victim: 2,
      victimName: 'Foe',
      victimGuild: 'THEIRS',
      killer: 1,
      killerName: 'Rec',
      killerGuild: 'OURS',
    } as AlbionEvent)
    const b = playerBreakdowns(world(fight), gd, 3000).Rec
    expect(b?.kills).toEqual({ took: 1, of: 1 })
  })

  // the killing blow lands a tick after the death event (~0.1 s); an enemy a third party killed is nobody's of ours
  it("counts the killing blow that lands just after the death, and only our side's kills", () => {
    const death = (tick: number, victim: number, victimName: string, killer: number, killerName: string, killerGuild: string) =>
      ({
        ...at(tick),
        tickEstimated: true,
        type: 'death',
        victim,
        victimName,
        victimGuild: 'THEIRS',
        killer,
        killerName,
        killerGuild,
      }) as AlbionEvent
    const fight: AlbionEvent[] = [
      char(1, 'Rec', 'OURS'),
      char(2, 'Foe', 'THEIRS'),
      char(3, 'Mate', 'OURS'),
      char(4, 'Foe2', 'THEIRS'),
      char(5, 'Foe3', 'THEIRS'),
      char(6, 'Other', 'THIRD'),
    ]
    for (let t = 10_000; t <= 30_000; t += 250) fight.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
    // Mate kills Foe2 at 20 s; Rec's hit lands 0.1 s after the death event
    fight.push(health(19_000, 3, 4, -300, 10), death(20_000, 4, 'Foe2', 3, 'Mate', 'OURS'), health(20_100, 1, 4, -40, 10))
    // a third party kills Foe3 at 25 s, after Rec hit it
    fight.push(health(24_500, 1, 5, -40, 10), death(25_000, 5, 'Foe3', 6, 'Other', 'THIRD'))
    fight.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const b = playerBreakdowns(world(fight), gd, 3000).Rec
    expect(b?.kills).toEqual({ took: 1, of: 1 })
  })
  // their own kill counts wherever it fell, also outside the time they were seen fighting (A-23-15: "Participou de 0
  // dos 3 abates" for one who killed a player 2 min in)
  it('counts the kill they gave themselves even outside their fighting time', () => {
    const fight: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS'), char(3, 'Mate', 'OURS'), char(4, 'Foe2', 'THEIRS')]
    // the sides trade from 10 s to 50 s; Mate is seen fighting only till 20 s, then out of view
    for (let t = 10_000; t <= 50_000; t += 250) fight.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
    for (let t = 10_000; t <= 20_000; t += 250) fight.push(health(t + 50, 3, 4, -40, 10))
    // Mate's own kill of Foe2 at 45 s (the Died message reaches the recorder from anywhere)
    fight.push({
      ...at(45_000),
      tickEstimated: true,
      type: 'death',
      victim: 4,
      victimName: 'Foe2',
      victimGuild: 'THEIRS',
      killer: 3,
      killerName: 'Mate',
      killerGuild: 'OURS',
    } as AlbionEvent)
    fight.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
    const b = playerBreakdowns(world(fight), gd, 3000).Mate
    expect(b?.kills).toEqual({ took: 1, of: 1 })
  })
})

describe('hits out of the recorders view', () => {
  const dps = (casts: { spell: string; uses: number; damage: number }[], totals: Partial<PlayerBreakdown['totals']> = {}, role = 'Dano') =>
    ({
      role,
      totals: { damage: 0, healing: 0, ccS: 0, casts: casts.reduce((n, c) => n + c.uses, 0), ...totals },
      slots: casts.map((c) => ({ spell: c.spell, uses: Array(c.uses).fill(0), damage: c.damage })),
    }) as unknown as PlayerBreakdown
  it('a DPS casting a damaging skill (others hit with it) with no damage seen: out of view, not ranked', () => {
    const all = {
      seen: dps([{ spell: 'OCCULT_E', uses: 30, damage: 9000 }], { damage: 9000 }),
      far: dps([{ spell: 'OCCULT_E', uses: 25, damage: 0 }]),
    }
    markHitsUnseen(all, 40)
    expect(all.far.hitsUnseen).toBe(true)
    expect(all.seen.hitsUnseen).toBeUndefined()
  })
  it('no output at all: out of view only in a big fight; a support build seen healing stays judged', () => {
    const quiet = () => dps([{ spell: 'SHIELDFRIENDLY', uses: 30, damage: 0 }])
    const small = { a: quiet() }
    markHitsUnseen(small, 44)
    expect(small.a.hitsUnseen).toBeUndefined()
    const big = {
      a: quiet(),
      healer: dps([{ spell: 'MIMIC', uses: 30, damage: 0 }], { healing: 966 }),
      tank: dps([{ spell: 'X', uses: 30, damage: 0 }], {}, 'Tanque / engage'),
    }
    markHitsUnseen(big, 360)
    expect(big.a.hitsUnseen).toBe(true)
    expect(big.healer.hitsUnseen).toBeUndefined()
    expect(big.tank.hitsUnseen).toBeUndefined()
  })

  // the tolerance follows how much the recorders could see, not the fight's size alone
  it('a fight of 150 recorded whole by two is not out of view; by one it is', () => {
    const quiet = () => dps([{ spell: 'SHIELDFRIENDLY', uses: 30, damage: 0 }])
    const two = { a: quiet() }
    markHitsUnseen(two, 150, 2)
    expect(two.a.hitsUnseen).toBeUndefined()
    const one = { a: quiet() }
    markHitsUnseen(one, 150, 1)
    expect(one.a.hitsUnseen).toBe(true)
  })
})
