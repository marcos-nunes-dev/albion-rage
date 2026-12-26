import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { mountedRetreats } from '../src/retreats'
import type { Player, World } from '../src/world'

// 2026-12-24 audit A-24-10: our group got on its mounts under their pressure and rode off; who stayed on foot and died
// after it, and what the data shows of each (held, free a while then hunted, knocked off), never a verdict
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['HIT_TEST', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const seen = Array.from({ length: 200 }, (_, i) => i * 1000)
const player = (name: string, friendly = true): Player =>
  ({ name, guild: friendly ? 'Guild1' : 'Guild2', friendly, seen, recorder: null, loadout: [], equipment: [] }) as unknown as Player
const ours = Array.from({ length: 10 }, (_, i) => player(`Player${i + 1}`))
const foe = player('Foe1', false)

/** `rides`: who got on when (and off when, else never); `hits`: their hits on ours; `deaths`: ours that died. */
function world(rides: [string, number, number?][], hits: [string, number][], deaths: [string, number][]): World {
  const mounts = new Map<string, { t: number; mounted: boolean }[]>()
  for (const [name, on, off] of rides) {
    const list = mounts.get(name) ?? []
    list.push({ t: on, mounted: true }, ...(off != null ? [{ t: off, mounted: false }] : []))
    mounts.set(name, list)
  }
  const by = (name: string) => ours.find((p) => p.name === name) as Player
  return {
    battle: { events: [], start: 0, end: 200_000, recorders: [], own: new Map() },
    players: new Map([...ours, foe].map((p) => [p.name, p])),
    mounts,
    spellsByPlayer: new Map(),
    hits: hits
      .map(([name, t]) => ({
        t,
        change: -200,
        causerEntity: { kind: 'player', player: foe },
        targetEntity: { kind: 'player', player: by(name) },
      }))
      .sort((a, b) => a.t - b.t),
    casts: [],
    marks: deaths.map(([name, t]) => ({ type: 'death', t, victim: { kind: 'player', player: by(name) }, victimName: name })),
    positions: new Map(),
  } as unknown as World
}
const fight: [number, number][] = [[0, 150_000]]
const at = (t: number) => new Date(t).toISOString()
const run = (w: World) => mountedRetreats(w, gd, null, fight, 3000, at)

describe('a mounted retreat', () => {
  // six of ten get on within 4 s at 100 s, under their hits, and ride off
  const rides: [string, number, number?][] = ours.slice(0, 6).map((p, i) => [p.name, 100_000 + i * 800])
  const pressure: [string, number][] = [['Player1', 95_000]]

  it('who stayed on foot and died after it, each with why', () => {
    const w = world(
      [...rides, ['Player9', 122_000, 125_000]],
      // Player7 caught in the fight from the start; Player8 free for a long while; Player9 got on late: followed the group
      [...pressure, ['Player7', 100_500], ['Player7', 102_500], ['Player7', 104_500], ['Player7', 106_500], ['Player8', 130_000]],
      [
        ['Player7', 108_000],
        ['Player8', 131_000],
        ['Player9', 126_000],
      ],
    )
    const [r] = run(w)
    expect(r).toMatchObject({ offsetMs: 100_000, guild: 'Guild1', mounted: 6, of: 10 })
    expect(r?.left.map((x) => [x.name, x.fate])).toEqual([
      ['Player7', 'held'],
      ['Player8', 'chased'],
    ])
  })

  it('nobody dead on foot after it, no pressure before it, too few, or back on foot soon (a rotation): none', () => {
    expect(run(world(rides, pressure, []))).toEqual([])
    expect(run(world(rides, [], [['Player8', 110_000]]))).toEqual([])
    expect(run(world(rides.slice(0, 3), pressure, [['Player8', 110_000]]))).toEqual([])
    const rotation = rides.map(([n, t]): [string, number, number] => [n, t, t + 5000])
    expect(run(world(rotation, pressure, [['Player8', 110_000]]))).toEqual([])
  })

  it("a death after two retreats is the last one's; only the call group, never players with no guild", () => {
    const again: [string, number, number?][] = ours.slice(0, 6).map((p, i) => [p.name, 140_000 + i * 800])
    const first = rides.map(([n, t]): [string, number, number] => [n, t, t + 20_000])
    const w = world([...first, ...again], [...pressure, ['Player2', 130_000], ['Player8', 158_000]], [['Player8', 160_000]])
    const out = run(w)
    expect(out.map((r) => [r.offsetMs, r.left.map((x) => x.name)])).toEqual([[140_000, ['Player8']]])
    // the call group without Player8: nobody of it stayed
    expect(mountedRetreats(w, gd, new Set(ours.slice(0, 7).map((p) => p.name)), fight, 3000, at)).toEqual([])
    // the same players with no guild: no group of their own
    for (const p of ours) p.guild = ''
    expect(run(w)).toEqual([])
    for (const p of ours) p.guild = 'Guild1'
  })

  it('out of sight in the window, or no hit seen before the death: never listed', () => {
    const w = world(
      rides,
      [...pressure, ['Player8', 130_000]],
      [
        ['Player8', 131_000],
        ['Player10', 140_000],
      ],
    )
    const p8 = ours[7] as Player
    const keep = p8.seen
    // Player8 out of the recorders' sight from 5 s to 20 s into it (they may have got on away from us)
    p8.seen = keep.filter((t) => t < 105_000 || t > 120_000)
    expect(run(w)).toEqual([])
    p8.seen = keep
    // Player10 seen all along, but no hit of theirs on them before the death: not said either
    expect(run(w)[0]?.left.map((x) => x.name)).toEqual(['Player8'])
  })

  it("one who got on late followed the group; a death after the group got off is the next fight's", () => {
    // the group gets off at 150 s; Player9 got on at 125 s (late) and died at 160 s; Player8 died on foot at 155 s
    const off = rides.map(([n, t]): [string, number, number] => [n, t, 150_000])
    const w = world(
      [...off, ['Player9', 125_000, 150_000]],
      [...pressure, ['Player8', 130_000], ['Player9', 158_000]],
      [
        ['Player8', 155_000],
        ['Player9', 160_000],
      ],
    )
    expect(run(w)).toEqual([])
    const w2 = world([...off, ['Player9', 125_000, 150_000]], [...pressure, ['Player8', 130_000]], [['Player8', 140_000]])
    expect(run(w2)[0]?.left.map((x) => x.name)).toEqual(['Player8'])
  })

  // review 2026-12-25 (A4-5): the time on the ground after a knockdown read as "livre N s" (a knockdown did not end it, as
  // a death does), and the blow that kills, a tick after the death event, was left out of what held them
  it('a knockdown ends the time on foot as a death does; the killing blow just after the death counts', () => {
    // Player8 hit every 2 s from 100 s, knocked down at 109 s, executed at 125 s: on the ground, never free
    const hits: [string, number][] = [
      ...pressure,
      ...[100_500, 102_500, 104_500, 106_500, 108_500].map((t): [string, number] => ['Player8', t]),
    ]
    const down = world(rides, [...hits, ['Player8', 125_100]], [['Player8', 125_000]])
    ;(down.marks as unknown[]).push({ type: 'knockdown', t: 109_000, victim: { kind: 'player', player: ours[7] }, victimName: 'Player8' })
    down.marks.sort((a, b) => a.t - b.t)
    expect(run(down)[0]?.left.map((x) => [x.name, x.fate])).toEqual([['Player8', 'held']])
    // Player8 free from 100 s, only the killing blow seen (0.1 s after the death event): free, then hunted
    const blow = world(rides, [...pressure, ['Player8', 120_100]], [['Player8', 120_000]])
    expect(run(blow)[0]?.left).toMatchObject([{ name: 'Player8', fate: 'chased', freeS: 20 }])
  })
})
