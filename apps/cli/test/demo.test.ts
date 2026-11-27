import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Drop } from '@ang/analysis'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { analyzeFile } from '../src/commands/analyze'
import { buildKiteFightPcap } from '../src/sim/kite-fight'

describe('demo fight', () => {
  it('detects drops and the planted mistakes', () => {
    const gameData = loadGameData(MINI_FIXTURE_DIR)
    const dir = mkdtempSync(join(tmpdir(), 'albion-'))
    const file = join(dir, 'demo.pcap')
    writeFileSync(file, buildKiteFightPcap(gameData))

    const { analysis, stats, session } = analyzeFile(file, { outDir: dir, gameData })

    expect(stats.decodeErrors).toBe(0)
    expect(session.local?.name).toBe('Caller')
    expect(analysis.drops).toHaveLength(3)

    const status = (drop: Drop, name: string) =>
      drop.participants.find((e) => e.player.name === name)?.status ?? drop.missing.find((m) => m.player.name === name)?.status

    const [d1, d2, d3] = analysis.drops as [Drop, Drop, Drop]
    expect(d1.score).toBe(1)
    expect(d1.roleOrder.correct).toBe(true)

    expect(status(d2, 'Reinolino')).toBe('missing')
    expect(status(d2, 'Socador')).toBe('late')
    expect(status(d2, 'Talhador')).toBe('late')
    expect(status(d2, 'Archeiro')).toBe('early')
    expect(d2.participants.find((e) => e.player.name === 'Punhos')?.reflected).toBeGreaterThan(0)

    expect(d3.roleOrder.correct).toBe(false)
    expect(status(d3, 'Danado')).toBe('late')
  })
})
