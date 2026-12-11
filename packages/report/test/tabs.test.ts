import { EN } from '@ang/i18n'
import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'
import { isLazyTab, REPORT_TABS } from '../src/tabs'

const ids = REPORT_TABS.map((t) => t.id as string)

describe("the report's tabs (one list: tabs.ts)", () => {
  it('each has its own id and its own address', () => {
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(REPORT_TABS.map((t) => t.slug)).size).toBe(REPORT_TABS.length)
    // the first one is the battle's own address
    expect(REPORT_TABS[0].slug).toBe('')
  })

  it('the page script and its tour name only tabs of the list', () => {
    const named = [...CLIENT_JS.matchAll(/\b(?:tab|openTab|panelOf|tabOf)\('(\w+)'/g)].map((m) => m[1] as string)
    expect(named.length).toBeGreaterThan(5)
    expect(named.filter((id) => !ids.includes(id))).toEqual([])
  })

  it('the tab routes send only the lazy ones', () => {
    expect(ids.filter(isLazyTab)).toEqual(['phases', 'events'])
    expect(isLazyTab('players')).toBe(false)
    expect(isLazyTab(null)).toBe(false)
  })

  it('every name has its English (or is the same word in English)', () => {
    const SAME = ['Brawl', 'Comps']
    const names = REPORT_TABS.flatMap((t) => [t.label, ...('brawlLabel' in t ? [t.brawlLabel] : []), ...('short' in t ? [t.short] : [])])
    expect(names.filter((n) => !SAME.includes(n) && EN[n] == null)).toEqual([])
  })
})
