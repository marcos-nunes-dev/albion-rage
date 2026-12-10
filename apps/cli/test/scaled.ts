// Helpers for the tests on the scaled synthetic fight (src/sim/zvz-scaled.ts): its recordings as the worker
// reads them (a light recorder's copy made light), one side's reading with the live comp, and the
// invariants every report must hold whatever the fight.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lightSegment, type RecordingSegment, recordPcap } from '@ang/albion'
import {
  analyzeBattles,
  type BattleReport,
  type BattleSummary,
  battleScore,
  type Comp,
  parseComp,
  SEEN_BARELY,
  scoreOf,
  UNSEEN_WEAPON,
} from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { expect } from 'vitest'
import { REPO_ROOT } from '../src/paths'
import { buildScaledFightCaptures, type ScaledFightOptions } from '../src/sim/zvz-scaled'

export const gd = loadGameData(MINI_FIXTURE_DIR)
/** The comp the worker uses for every fight. */
export const GENERIC: Comp = parseComp(JSON.parse(readFileSync(join(REPO_ROOT, 'configs', 'comps', 'zvz-generica.json'), 'utf8')))

/** The fight's recordings, decoded; a light recorder's as the app sends it (lightSegment). */
export function scaledSegments(options: ScaledFightOptions): RecordingSegment[] {
  return buildScaledFightCaptures(gd, options).flatMap((c) => {
    const segments = recordPcap(c.pcap, gd, { appVersion: 'test' }).segments
    return c.light ? segments.map(lightSegment) : segments
  })
}

/** One side's reading of every recording, as the worker does it (battle-report.ts read): its guilds are "ours". */
export function readSide(segments: RecordingSegment[], guilds: string[], alliances: string[] = []): BattleReport {
  return analyzeBattles(segments, gd, { ...GENERIC, guilds, alliances }).report
}

const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0)

/**
 * The score is one number everywhere: the recorded score = the falls = the players' metrics (no third party in
 * these fights), and each side's guilds add up to it.
 */
export function expectOneScore(b: BattleSummary): void {
  const score = scoreOf(b)
  expect(b.score).toEqual(battleScore(b))
  const deaths = (b.falls ?? []).filter((f) => f.type === 'death')
  expect(score.kills).toBe(deaths.filter((f) => !f.ours).length)
  expect(score.deaths).toBe(deaths.filter((f) => f.ours).length)
  const side = (friendly: boolean) => b.players.filter((p) => p.friendly === friendly)
  expect(sum(side(false), (p) => p.metrics.deaths)).toBe(score.kills)
  expect(sum(side(true), (p) => p.metrics.deaths)).toBe(score.deaths)
  expect(sum(side(true), (p) => p.metrics.kills)).toBe(score.kills)
  expect(score.allDeaths).toBe(score.kills + score.deaths)
  const guilds = (friendly: boolean) => score.byGuild.filter((g) => g.friendly === friendly)
  expect(sum(guilds(true), (g) => g.kills)).toBe(score.kills)
  expect(sum(guilds(true), (g) => g.deaths)).toBe(score.deaths)
  expect(sum(guilds(false), (g) => g.kills)).toBe(score.deaths)
  expect(sum(guilds(false), (g) => g.deaths)).toBe(score.kills)
}

/** Barely seen: nothing held against them (no fault, no tone); a weapon nobody saw: compared with no one. */
export function expectFairToTheUnseen(b: BattleSummary): void {
  for (const [name, x] of Object.entries(b.breakdowns ?? {})) {
    if (x.seenShare < SEEN_BARELY) {
      expect(
        x.notes.filter((n) => n.tone === 'warn' || n.tone === 'bad'),
        name,
      ).toEqual([])
      expect(
        Object.values(x.tones ?? {}).filter((t) => t != null),
        name,
      ).toEqual([])
    }
    if (x.role === UNSEEN_WEAPON) {
      expect(x.average, name).toBeNull()
      expect(x.rank, name).toBeNull()
    }
  }
}
