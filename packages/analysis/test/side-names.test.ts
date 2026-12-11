import { describe, expect, it } from 'vitest'
import type { PlayerReport } from '../src/report'
import { alliancesOf, battleSideNames, sideNameOf } from '../src/side-names'

const p = (guild: string, alliance: string, friendly: boolean, damage: number) =>
  ({ guild, alliance, friendly, metrics: { damageToPlayers: damage, damageFromOpponents: 0, healing: 0 } }) as unknown as PlayerReport

describe("a side's name", () => {
  it('is its alliances that fought, a third party barely in it left out', () => {
    const ours = [
      p('Guild1', 'ALLY1', true, 50_000),
      p('Guild2', 'ALLY1', true, 30_000),
      p('Guild3', 'ALLY2', true, 20_000),
      p('Guild4', 'ALLY3', true, 1000),
    ]
    expect(sideNameOf(alliancesOf(ours))).toEqual(['ALLY1', 'ALLY2'])
  })

  it('without alliances: the guilds', () => {
    const theirs = [p('Guild5', '', false, 10), p('Guild5', '', false, 10), p('Guild6', '', false, 10)]
    expect(sideNameOf(alliancesOf(theirs))).toEqual(['Guild5', 'Guild6'])
    expect(battleSideNames({ players: theirs })).toEqual({ ours: [], theirs: ['Guild5', 'Guild6'] })
  })

  // guilds without an alliance compete by how much they fought, as the alliances do: two or three players
  // with an alliance passing by never name a side whose fighters have none
  it('a side without alliances is named by its guilds, not by an alliance passing by', () => {
    const side = [
      ...Array.from({ length: 12 }, () => p('Fighters', '', true, 20_000)),
      ...Array.from({ length: 6 }, () => p('Friends', '', true, 10_000)),
      p('Passer', 'PASSING', true, 300),
      p('Passer', 'PASSING', true, 200),
      p('Passer', 'PASSING', true, 100),
    ]
    expect(sideNameOf(alliancesOf(side))).toEqual(['Fighters', 'Friends'])
  })

  it('an alliance and a guild without one that both fought name the side together, the one most in it first', () => {
    const side = [
      ...Array.from({ length: 10 }, () => p('Guild1', 'ALLY1', true, 10_000)),
      ...Array.from({ length: 8 }, () => p('Solo', '', true, 15_000)),
      p('Tiny', '', true, 100),
    ]
    expect(sideNameOf(alliancesOf(side))).toEqual(['Solo', 'ALLY1'])
  })

  it('players without a guild never name a side beside the ones that have one', () => {
    const side = [
      ...Array.from({ length: 5 }, () => p('', '', true, 9000)),
      ...Array.from({ length: 5 }, () => p('Guild1', 'ALLY1', true, 10_000)),
    ]
    expect(sideNameOf(alliancesOf(side))).toEqual(['ALLY1'])
  })
})
