// 2026-12-22 audit (albion-expert, raw): a front's drop asks the drop skill only of its drop members (a Bloodletter who
// used it once alone all fight is not part of the clap), and no drop asks it under an enemy Demon's reflect at the
// point (two bows holding their E while the enemy Demon reflected: the right play).
import { describe, expect, it } from 'vitest'
import { type PhaseEvaluation, type Player, trimHeldDrops, type World } from '../src'

const player = (name: string, friendly = true) => ({ name, guild: friendly ? 'GuildG' : 'Them', friendly }) as Player
const p1 = player('Player1')
const p2 = player('Player2')
const p3 = player('Player3')
const demon = player('Enemy1', false)
const row = (p: Player, status: string) => ({ player: p, status, issues: [], castT: status === 'ok' ? 1000 : null })
const drop = () =>
  ({
    phase: { ours: { start: 1000, end: 3000, actions: [] } },
    attack: { results: [row(p1, 'ok'), row(p2, 'notUsed'), row(p3, 'notUsed')], reference: [0, 0] },
  }) as unknown as PhaseEvaluation
const world = (demonCasts: { t: number; at: [number, number] }[]) =>
  ({
    players: new Map([p1, p2, p3, demon].map((p) => [p.name, p])),
    spellsByPlayer: new Map([[demon.name, demonCasts.map((c) => ({ t: c.t, target: c.at, spellInfo: { name: 'REFLECTAREA' } }))]]),
    positions: new Map(),
  }) as unknown as World

describe('who a drop asks its skill of', () => {
  it("a front's drop: a player who is no drop member leaves it, a member stays 'não usou'", () => {
    const ev = drop()
    trimHeldDrops([{ ev, front: { members: new Set(['Player1', 'Player2']), at: [0, 0] } }], world([]))
    expect(ev.attack?.results.map((r) => [r.player.name, r.status])).toEqual([
      ['Player1', 'ok'],
      ['Player2', 'notUsed'],
    ])
  })

  it("an enemy Demon reflecting at the point: holding the drop skill is not 'não usou'", () => {
    const ev = drop()
    trimHeldDrops([{ ev }], world([{ t: 800, at: [5, 5] }]))
    expect(ev.attack?.results.map((r) => r.status)).toEqual(['ok', 'calm', 'calm'])
  })

  it('a Demon far from the point, or long before it, changes nothing', () => {
    const far = drop()
    trimHeldDrops([{ ev: far }], world([{ t: 800, at: [40, 0] }]))
    expect(far.attack?.results.map((r) => r.status)).toEqual(['ok', 'notUsed', 'notUsed'])
    const before = drop()
    trimHeldDrops([{ ev: before }], world([{ t: -9000, at: [0, 0] }]))
    expect(before.attack?.results.map((r) => r.status)).toEqual(['ok', 'notUsed', 'notUsed'])
  })
})
