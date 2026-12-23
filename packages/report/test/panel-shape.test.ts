import type { BattleReport } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { panelInShape, panelShape, renderReportPanel } from '../src/html'

// only what the shape reads: fights with engagements (a fight without any has no tabs), their drops, events
// and players' pages
const report = {
  battles: [
    { engagements: [], singles: [], breakdowns: {} },
    { engagements: [{ phases: [{}, {}] }, { phases: [{}] }], singles: [{}], breakdowns: { Alice: {}, Bob: {} } },
  ],
} as unknown as BattleReport

describe("a report's panels without the report (the site refuses what is not there before reading the file)", () => {
  const shape = panelShape(report)

  it('counts the fights with tabs, their drops, events and players', () => {
    expect(shape).toEqual({ fights: [{ phases: 3, events: 1, players: ['Alice', 'Bob'] }] })
  })

  it('what is there is asked; nothing else', () => {
    expect(panelInShape(shape, 0, 'phases')).toBe(true)
    expect(panelInShape(shape, 0, 'phase', { phase: 2 })).toBe(true)
    expect(panelInShape(shape, 0, 'phase', { phase: 3 })).toBe(false)
    expect(panelInShape(shape, 0, 'event', { event: 0 })).toBe(true)
    expect(panelInShape(shape, 0, 'event', { event: 1 })).toBe(false)
    expect(panelInShape(shape, 0, 'player', { player: 'Bob' })).toBe(true)
    expect(panelInShape(shape, 0, 'player', { player: 'Nobody' })).toBe(false)
    // an object's own keys only, never what every object has
    expect(panelInShape(shape, 0, 'player', { player: 'constructor' })).toBe(false)
    expect(panelInShape(shape, 1, 'events')).toBe(false)
  })

  it('renderReportPanel renders nothing the shape refuses (one rule for both)', () => {
    expect(renderReportPanel(report, 0, 'phase', {}, { phase: 3 })).toBeNull()
    expect(renderReportPanel(report, 0, 'event', {}, { event: 1 })).toBeNull()
    expect(renderReportPanel(report, 0, 'player', {}, { player: 'Nobody' })).toBeNull()
    expect(renderReportPanel(report, 1, 'events')).toBeNull()
  })
})
