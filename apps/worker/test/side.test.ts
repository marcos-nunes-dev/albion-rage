import { alliancesOf, sideNameOf } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import {
  groupBySide,
  groupLabel,
  MAX_SIDES,
  sameSide,
  sessionTag,
  settleSides,
  sideKey,
  sideLabel,
  sideTitle,
  uniqueLabels,
} from '../src/battle-report'
import type { FightLine } from '../src/battles'

describe('groupBySide', () => {
  it('joins sessions of the same alliance (even through a guild they share) and keeps the enemy apart', () => {
    const groups = groupBySide([
      { item: 'sliced-1', side: new Set(['a:ALIANCA']) },
      { item: 'rivais', side: new Set(['g:RIVAIS']) },
      { item: 'sliced-2', side: new Set(['a:ALIANCA', 'g:SLICED']) },
      { item: 'sliced-3', side: new Set(['g:SLICED']) },
    ])
    expect(groups.map((g) => g.items.sort())).toEqual([['sliced-1', 'sliced-2', 'sliced-3'], ['rivais']])
  })
})

describe('side names and keys', () => {
  const p = (alliance: string, guild: string, n = 1) => Array.from({ length: n }, (_, i) => ({ name: `${guild}${i}`, alliance, guild }))
  it('the alliance most of the side is in, else the guild; a big second one too', () => {
    expect(sideLabel([...p('CURE', 'G1', 20), ...p('', 'SOLO', 2)])).toBe('CURE')
    expect(sideLabel(p('', 'SLICED', 5))).toBe('SLICED')
    expect(sideLabel([...p('CURE', 'G1', 12), ...p('TIMBA', 'G2', 6)])).toBe('CURE + TIMBA')
    expect(sideLabel(p('', '', 3))).toBe('Sem guilda')
    expect(sideLabel([])).toBe('Sem guilda')
  })
  // one rule with the report's header (analysis side-names.ts): an alliance that barely fought is a third party
  it("is the report header's side name: a third party that barely fought stays out of it", () => {
    const m = (damageToPlayers: number) => ({ damageToPlayers, damageFromOpponents: 0, healing: 0 })
    const side = [
      ...p('CURE', 'G1', 12).map((x) => ({ ...x, metrics: m(10_000) })),
      ...p('TIMBA', 'G2', 6).map((x) => ({ ...x, metrics: m(100) })),
    ]
    expect(sideLabel(side)).toBe('CURE')
    expect(sideLabel(side)).toBe(sideNameOf(alliancesOf(side as unknown as Parameters<typeof alliancesOf>[0])).join(' + '))
  })
  // the sessions' fight lines carry no metrics: read from their players alone, a third party that barely
  // fought was named too ("CURE + TIMBA" in ?lado= and the titles, "CURE" in the header)
  it("a side named from its sessions' lines is the header's name, without any metrics", () => {
    const players = [...p('CURE', 'G1', 12), ...p('TIMBA', 'G2', 6)].map((x) => ({ ...x, friendly: true, kills: 0, deaths: 0 }))
    const line = (ours: string[] | null): FightLine => ({
      durationSeconds: 60,
      phases: 1,
      players,
      deaths: [],
      ...(ours ? { sideNames: { ours, theirs: ['RIVAIS'] } } : {}),
    })
    // the report measured TIMBA as a third party: its header says CURE
    expect(groupLabel({ items: [{ recordings: 3, fight: line(['CURE']) }] })).toBe('CURE')
    // the biggest session's names
    expect(
      groupLabel({
        items: [
          { recordings: 1, fight: line(['TIMBA', 'CURE']) },
          { recordings: 5, fight: line(['CURE']) },
        ],
      }),
    ).toBe('CURE')
    // a line from before sideNames: from its players, every alliance
    expect(groupLabel({ items: [{ recordings: 3, fight: line(null) }] })).toBe('CURE + TIMBA')
    expect(sideTitle(['A', 'B', 'C'])).toBe('A + B')
    expect(sideTitle(['(sem guilda)', ''])).toBe('Sem guilda')
  })
  it('two sides never share a name or a key', () => {
    expect(uniqueLabels(['Sem guilda', 'CURE', 'Sem guilda'])).toEqual(['Sem guilda', 'CURE', 'Sem guilda (2)'])
    const taken = new Set<string>()
    expect(sideKey('S L I C E D', new Set())).toBe('sliced')
    expect(['CURE + TIMBA', 'Sem guilda', 'Sem guilda (2)', 'Ação', '天下', '天下 (2)'].map((l) => sideKey(l, taken))).toEqual([
      'cure-timba',
      'sem-guilda',
      'sem-guilda-2',
      'acao',
      'lado',
      'lado-2',
    ])
  })
})

describe('sameSide', () => {
  const players = (...names: string[]) => names.map((name) => ({ name }))
  it('another side whose players are mostly friends in this reading is this side', () => {
    expect(sameSide(players('Ana', 'Beto', 'Caio'), new Set(['ana', 'beto', 'x']))).toBe(true)
    expect(sameSide(players('Ana', 'Beto', 'Caio'), new Set(['ana']))).toBe(false)
    // nothing known of it: not merged
    expect(sameSide([], new Set(['ana']))).toBe(false)
  })
})

describe('a side names its sessions without their ids', () => {
  it('the sha256 of the id, as the database matches it (session_battles)', () => {
    const id = '6f1c2a9e-1b2c-4d3e-8f4a-5b6c7d8e9f00'
    // encode(sha256(convert_to(id, 'UTF8')), 'hex') in Postgres
    expect(sessionTag(id)).toBe('ef1531ce29343f30b50c49f4ebf18bc00f49067cc970a0e3c7d304386d1438f1')
  })
})

describe('settleSides: the sides read are bounded', () => {
  type G = { name: string; weight: number }
  const g = (name: string, weight: number): G => ({ name, weight })
  const run = async (groups: G[], alliesOf: (group: G, all: G[]) => G[]) => {
    const saved: string[] = []
    const result = await settleSides<G, string>(groups, {
      order: (a, b) => b.weight - a.weight,
      start: () => {},
      read: (group, all) => ({ reading: group.name, allies: alliesOf(group, all) }),
      merge: (group, allies) => ({
        name: [group, ...allies].map((x) => x.name).join('+'),
        weight: group.weight + allies.reduce((n, a) => n + a.weight, 0),
      }),
      save: async (reading) => {
        saved.push(reading)
      },
    })
    return { ...result, saved }
  }

  it(`reads only the ${MAX_SIDES} heaviest sides; the others are left (no report of their own)`, async () => {
    const r = await run([g('a', 1), g('b', 6), g('c', 5), g('d', 4), g('e', 3), g('f', 2)], () => [])
    expect(r.saved).toEqual(['b', 'c', 'd', 'e'])
    expect(r.left).toBe(2)
    expect(r.reads).toBe(MAX_SIDES)
  })

  it('merges an ally (one past the cap too) and reads again', async () => {
    const r = await run([g('a', 5), g('b', 4), g('c', 3), g('d', 2), g('e', 1)], (group, all) =>
      group.name === 'a' ? all.filter((o) => o.name === 'e') : [],
    )
    expect(r.saved).toEqual(['a+e', 'b', 'c', 'd'])
    expect(r.left).toBe(0)
  })

  it(`never more than ${2 * MAX_SIDES} readings, however many merges the sides would ask`, async () => {
    // every reading takes the next side as an ally: unbounded, 30 sessions would be merged one by one
    const many = Array.from({ length: 30 }, (_, i) => g(`s${i}`, 100 - i))
    const r = await run(many, (group, all) => all.filter((o) => o !== group).slice(0, 1))
    expect(r.reads).toBeLessThanOrEqual(2 * MAX_SIDES)
    expect(r.saved).toHaveLength(MAX_SIDES)
    expect(r.kept).toHaveLength(MAX_SIDES)
  })
})
