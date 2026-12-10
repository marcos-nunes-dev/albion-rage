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
})
