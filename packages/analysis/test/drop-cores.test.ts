// 2026-12-20 audit: a drop of 9 with the 3 CCs in 1,4 s and 5 kills, right after their engage opened inside a burst of
// ours that began with a few loose skills, was cut away as "peel" and judged nowhere; a drop of 9 behind a first wave
// 7 s earlier read "rajada sem drop" by the whole phase's spread. A synced core of ours is a drop of its own.
import { describe, expect, it } from 'vitest'
import {
  type AttackResult,
  type Burst,
  type BurstEvidence,
  type Comp,
  coreSpread,
  type MajorAction,
  type Player,
  parseComp,
  splitAtCores,
  syncedCores,
} from '../src'

const comp: Comp = parseComp({
  name: 't',
  attack: {
    anchorRole: 'cc',
    anchorMode: 'start',
    roles: [
      { id: 'cc', label: 'CC', order: 1, match: { weapons: ['C'] } },
      { id: 'burst', label: 'Burst', order: 2, match: { weapons: ['B'] } },
    ],
  },
})
const role = (id: string) => comp.attack.roles.find((r) => r.id === id)
const player = (name: string, r: string | null) => ({ name, guild: 'Guild1', friendly: true, attackRole: r ? role(r) : null }) as Player
const cast = (p: Player, castT: number, side: 'ours' | 'theirs' = 'ours') =>
  ({ player: p, side, castT, effectT: castT + 300, follows: false, targets: new Set([1]) }) as unknown as MajorAction
const burst = (actions: MajorAction[]): Burst => ({
  side: actions[0]?.side ?? 'ours',
  start: Math.min(...actions.map((x) => x.castT)),
  end: Math.max(...actions.map((x) => x.castT + 300)),
  actions,
})
// enough evidence for a few loose skills to stand as a burst of their own (two landed, a kill)
const evidence: BurstEvidence = { calls: [], falls: [], damage: [], kills: [{ t: 500 } as never], enemyDamage: [] }

const cc = ['Player1', 'Player2', 'Player3'].map((n) => player(n, 'cc'))
const dps = ['Player4', 'Player5', 'Player6', 'Player7', 'Player8', 'Player9'].map((n) => player(n, 'burst'))
const ranged = player('Player10', 'burst')
const enemy = player('Enemy1', null)

describe('synced cores', () => {
  it('3 CCs and 6 others inside 2 s are a core; 3 loose players are none', () => {
    const actions = [cast(ranged, 0), cast(cc[0] as Player, 150), ...[...cc, ...dps].map((p, i) => cast(p, 5300 + i * 150))]
    const cores = syncedCores(actions, comp)
    expect(cores.map((c) => c.t)).toEqual([5300])
    expect(cores[0]?.players.size).toBe(9)
  })
})

describe('splitAtCores', () => {
  // 2026-12-21: one E 1.9 s before a drop of 9 kept a first wave 7.5 s earlier in its phase ("atrasado 7 s"); only a
  // phantom engage of theirs (their Q's proc read as their E) had split them
  it("a lone straggler's skill never chains a first wave to a core seconds later", () => {
    const first = [cast(dps[0] as Player, 0), cast(cc[0] as Player, 500), cast(dps[1] as Player, 1400), cast(dps[2] as Player, 2050)]
    const straggler = cast(dps[3] as Player, 5400)
    const core = [cc[1] as Player, cc[2] as Player, dps[4] as Player, dps[5] as Player, ranged].map((p, i) => cast(p, 7550 + i * 150))
    const parts = splitAtCores([burst([...first, straggler, ...core])], [], comp, evidence)
    expect(parts.map((b) => b.start)).toEqual([0, 7550])
  })

  it('a counter-drop on their divers right after their engage is its own burst, never peel (bc29bd88)', () => {
    // loose skills (a ranged's rain, a CC's slam, the rain again), their engage at +4,7 s, our 9 with the 3 CCs at +5,3-6,7 s
    const before = [cast(ranged, 0), cast(cc[0] as Player, 170), cast(ranged, 3000)]
    const core = [...cc, ...dps].map((p, i) => cast(p, 5300 + i * 170))
    const theirs = [burst([cast(enemy, 4700, 'theirs'), cast(player('Enemy2', null), 7000, 'theirs')])]
    const parts = splitAtCores([burst([...before, ...core])], theirs, comp, evidence)
    // the loose skills before it are no burst of their own here (two players): left out, as loose skills are
    expect(parts.map((b) => b.start)).toEqual([5300])
    expect(new Set(parts[0]?.actions.map((a) => a.player.name)).size).toBe(9)
    // with a kill of their own, they stand as a burst before it
    const kill: BurstEvidence = { ...evidence, kills: [{ t: 200, victimName: 'Enemy3' } as never] }
    const withKill = splitAtCores([burst([...before, cast(dps[5] as Player, 400), ...core])], theirs, comp, kill)
    expect(withKill.map((b) => b.start)).toEqual([0, 5300])
  })

  it('a second wave behind loose skills is its own drop (31f3f13c #7)', () => {
    // a first wave of 3 (no core), nothing for 4,5 s, then 9 with the 3 CCs in 1,5 s
    const first = [cast(dps[0] as Player, 0), cast(cc[0] as Player, 500), cast(dps[1] as Player, 1300)]
    const second = [...cc, ...dps].map((p, i) => cast(p, 5800 + i * 180))
    const parts = splitAtCores([burst([...first, ...second])], [], comp, evidence)
    expect(parts.map((b) => b.start)).toEqual([0, 5800])
  })

  it('the CC opening and the bombers landing 2,5 s later stay one drop', () => {
    const opener = cc.map((p, i) => cast(p, i * 300))
    const bombers = dps.map((p, i) => cast(p, 2500 + i * 200))
    expect(splitAtCores([burst([...opener, ...bombers])], [], comp, evidence)).toHaveLength(1)
  })

  it('our drop still landing when they engaged is one drop, not a counter (stragglers after our core)', () => {
    const core = [...cc, dps[0] as Player, dps[1] as Player].map((p, i) => cast(p, 2100 + i * 200))
    const late = [ranged, ...dps.slice(2)].map((p, i) => cast(p, 4300 + i * 200))
    const theirs = [burst([cast(enemy, 3000, 'theirs')])]
    expect(splitAtCores([burst([cast(cc[0] as Player, 0), ...core, ...late])], theirs, comp, evidence)).toHaveLength(1)
  })
})

describe('coreSpread', () => {
  const result = (name: string, r: string, castT: number, d: number) =>
    ({ player: { name }, role: role(r), castT, distanceToReference: d }) as unknown as AttackResult
  it('reads the core around the CC, not a first wave 25 m away', () => {
    const results = [
      result('Player1', 'burst', 0, 26),
      result('Player2', 'burst', 500, 27),
      result('Player3', 'burst', 900, 25),
      ...['Player4', 'Player5', 'Player6', 'Player7'].map((n, i) => result(n, i === 0 ? 'cc' : 'burst', 7500 + i * 300, 3 + i)),
    ]
    const core = { t: 7500, players: new Set(['Player4', 'Player5', 'Player6', 'Player7']) }
    expect(coreSpread(results, [core])).toBeLessThan(12)
    // no core in the drop: only the whole drop's spread
    expect(coreSpread(results, [])).toBeNull()
  })
})
