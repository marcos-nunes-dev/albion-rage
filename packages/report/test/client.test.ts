import { alliancesIn, damageLostIn, fightClock, MAX_LOST_SHARE, sideNameIn } from '@ang/analysis'
import { duration } from '@ang/i18n/web'
import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'
import { CORE_JS } from '../src/client/core'
import { OVERVIEW_DUEL_JS } from '../src/client/overview/duel'
import { OVERVIEW_MATCHUP_JS } from '../src/client/overview/matchup'
import { PLAYER_SUMMARY_JS } from '../src/client/player/summary'

type Node = { type: string; [k: string]: unknown }

/** Every identifier the node uses, outside the functions it declares (those run later, not right away). */
function usedNow(node: unknown, out: Set<string>): Set<string> {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const n of node) usedNow(n, out)
    return out
  }
  const n = node as Node
  if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') return out
  if (n.type === 'Identifier') out.add(n.name as string)
  for (const [k, v] of Object.entries(n)) {
    // a property name (x.root, { root: … }) is not the variable
    if ((n.type === 'MemberExpression' && k === 'property' && !n.computed) || (n.type === 'Property' && k === 'key' && !n.computed))
      continue
    usedNow(v, out)
  }
  return out
}

describe('the report page script', () => {
  // a string inside a template: a syntax error would only show in the browser
  it('is valid JavaScript', () => {
    expect(() => new Function(CLIENT_JS)).not.toThrow()
  })

  // nothing type-checks the script: a const used before its line throws as the page opens (the report
  // embedded on the session page used `root` 30 lines before declaring it, 2026-12-04)
  it('uses no top-level const or let before its declaration', () => {
    const program = parse(CLIENT_JS, { ecmaVersion: 'latest' }) as unknown as { body: Node[] }
    const iife = (program.body[0] as { expression: { callee: { body: { body: Node[] } } } }).expression.callee.body.body
    const later = new Map<string, number>()
    iife.forEach((st, i) => {
      if (st.type !== 'VariableDeclaration' || st.kind === 'var') return
      for (const d of st.declarations as { id: Node }[]) if (d.id.type === 'Identifier') later.set(d.id.name as string, i)
    })
    const early: string[] = []
    iife.forEach((st, i) => {
      for (const name of usedNow(st, new Set())) {
        const at = later.get(name)
        if (at != null && at > i) early.push(`${name} (statement ${i}, declared at ${at})`)
      }
    })
    expect(early).toEqual([])
  })

  // 2026-12-25 review (D1): the role duel read the damage cut from our breakdowns only, so only our side's damage per
  // minute left it out; both sides read it from the series, a stretch with the analysis' own function
  it('the role duel reads both sides’ damage cut, a stretch with the analysis’ damageLostIn', () => {
    expect(OVERVIEW_DUEL_JS).not.toMatch(/\bb\.damageCut|breakdowns\[[^\]]*\]\.damageCut/)
    expect(OVERVIEW_DUEL_JS).toContain('battle.series && battle.series.damageCut')
    const first = OVERVIEW_DUEL_JS.slice(0, OVERVIEW_DUEL_JS.indexOf('// --- role against role'))
    const shared = new Function(`${first} return damageLostIn`)() as typeof damageLostIn
    const lost: [number, number, number][] = [
      [2, 9, 0.4],
      [30, 40, 0.2],
    ]
    for (const range of [
      [5, 20],
      [0, 60],
      [35, 36],
      [0, 4],
    ] as [number, number][])
      expect(shared(lost, range, 15, MAX_LOST_SHARE)).toBe(damageLostIn(lost, range, 15, MAX_LOST_SHARE))
  })

  // review 2026-12-25 (uma-verdade Q3): the player's "Drops certos" tip called it the overview ring's accuracy, but the
  // tile counts the drops their CC opened as right (dropShare) and the ring does not (tally): the /ia glossary's meaning
  it("says the player's drops count the ones their CC opened, never that they are the overview ring's", () => {
    expect(CLIENT_JS).not.toContain('o mesmo acerto do anel da visão geral')
    expect(CLIENT_JS).toContain('Os drops que o CC dele abriu contam como certos')
  })

  // review 2026-12-25 (A4-1): three hand-made m:ss rounded the seconds ("1:60", "1m60s" at 119.6 s); the script reads the
  // analysis' fightClock and the site's duration, their own source, and has no other m:ss
  it('writes the clock and lengths with the canonical fightClock and duration, never a rounded m:ss', () => {
    expect(CLIENT_JS).not.toMatch(/Math\.round\([^)]*% 60\)/)
    expect(CLIENT_JS.match(/% 60\)\)\.padStart/g) ?? []).toHaveLength(0)
    const open = CORE_JS.indexOf('(() => {')
    const head = CORE_JS.slice(open + '(() => {'.length, CORE_JS.indexOf('const data ='))
    const got = new Function(`${head} return { fightClock, duration }`)() as { fightClock: typeof fightClock; duration: typeof duration }
    for (const s of [0, 59.6, 119.6, 125, 3599.5]) {
      expect(got.fightClock(s)).toBe(fightClock(s))
      expect(got.duration(s)).toBe(duration(s))
    }
    expect(got.fightClock(119.6)).toBe('1:59')
    expect(got.duration(119.6)).toBe('2m00s')
  })

  // review 2026-12-25 (A4-2): the matchup's alliances and side name were copied by hand from side-names.ts; the script
  // carries the analysis' own source and no second grouping
  it("regroups a stretch's sides with the analysis' own alliancesIn and sideNameIn", () => {
    expect(OVERVIEW_MATCHUP_JS).not.toMatch(/function (alliancesOf|sideNameOf)\b/)
    expect(OVERVIEW_MATCHUP_JS).toContain(alliancesIn.toString())
    expect(OVERVIEW_MATCHUP_JS).toContain(sideNameIn.toString())
  })

  // review 2026-12-25 (A4-3): the rhythm chart had its own copy of the retreat's fates (with a stale one); it reads the
  // payload's words (labels.ts retreatFateText)
  it("has no map of its own for a retreat's fates", () => {
    expect(CLIENT_JS).not.toContain('sob dano ou CC até cair')
    expect(CLIENT_JS).not.toContain('fora da vista de quem gravava')
    expect(CLIENT_JS).toContain('x.why')
  })

  // review 2026-12-25 (A4-8): a frozen report's skill rhythm against one other player of the weapon stays unsaid too
  it("compares a skill's rhythm with the same weapon only with the analysis' PEERS_MIN behind it", () => {
    expect(CLIENT_JS).toContain('x.peers && x.peers.n >= PB_RULES.peersMin')
    expect(CLIENT_JS).toContain('peersMin: data.peersMin')
  })

  // review 2026-12-25 (A4-9): the tour's rhythm step said nothing of the mounted retreat's dashed line
  it("the tour's rhythm step names the mounted retreat's dashed line, when the fight has one", () => {
    expect(CLIENT_JS).toContain(
      "data.battles.some((b) => b.retreats && b.retreats.length) ? ' ' + L('A linha tracejada é uma retirada montada nossa",
    )
  })

  // review 2026-12-25 (uma-verdade): the "Sob CC" card compared total seconds with the whole guild while the exposure
  // note compares seconds per minute with the same role; one ruler now, and no report falls back to the old one
  it('compares the "Sob CC" card per minute with the same role, as the exposure note, from the analysis threshold', () => {
    expect(PLAYER_SUMMARY_JS).toContain("controlled >= R.ccCardMinS ? [L('Sob CC')")
    expect(PLAYER_SUMMARY_JS).toContain(
      "cmp(controlled / minutes, A && A.controlledPerMinRole, (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + ' s/min', 0, true, true, 'role')",
    )
    expect(CLIENT_JS).not.toContain('controlledS')
    expect(CLIENT_JS).toContain("L('Comparado por minuto de luta com a média da mesma função.')")
  })
})
