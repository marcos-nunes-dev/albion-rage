// The data the page script reads (the report-data JSON) and the parts of it a lazy tab brings later.

import {
  AWAY_NOTE_S,
  AWAY_NOTE_SHARE,
  BATTLE_MOUNT,
  type BattleReport,
  type BattleSummary,
  CC_CARD_MIN_S,
  CC_WORDS,
  coverageOf,
  DROP_OUTPUT_MIN,
  DROPS_GOOD,
  DROPS_WARN,
  dropShare,
  dropsOf,
  ENGAGE_NEEDS_HEAL,
  FALL_BEFORE_MS,
  FIGHT_GAP_MS,
  FIGHT_HITS,
  FOCUS_SLICE_MIN,
  FOLLOW_UP_MS,
  GUILDS_SHOWN,
  KILL_ASSIST_S,
  KILLS_MIN,
  LOW_HP,
  MAX_LOST_SHARE,
  MIN_ACTIVE_S,
  MIN_CELL,
  NAME_SHARE,
  NEAR_MS,
  NOT_GRADED,
  OVERHEAL_HIGH,
  PEERS_MIN,
  type PhaseReport,
  pressureOf,
  REAL_GROUP,
  RECOVERED_HP,
  ROLE_PLURAL,
  recordersOf,
  SEEN_BARELY,
  SEEN_PARTIAL,
  SEEN_WELL,
  SETUP_MIN,
  scoreOf,
  sideNamesOf,
  UNDERCOUNT_ALLIES,
  UNSEEN_WEAPON,
  unseenOf,
  WEAPON_ROLES,
  WHO_MS,
} from '@ang/analysis'
import { LOCALE, TIME_ZONE as ZONES } from '@ang/i18n'
import {
  attackStatusOf,
  DEFENSE_LABELS,
  defenseStatusOf,
  EFFECT_LABELS,
  ERROR_SEVERITY,
  KIND,
  retreatFateText,
  STATUS,
  statusOf,
  type Tone,
} from '../labels'
import { REPORT_TABS } from '../tabs'
import {
  attackSeverity,
  boostText,
  bySeverity,
  count,
  defenseSeverity,
  LOW_IMPACT_DAMAGE,
  phaseMaps,
  phasesOf,
  searchKey,
  survivalSeverity,
} from './cells'
import { type Ctx, clientTexts } from './localize'

/** A phase as the page script reads it (its charts, tables and the overview's numbers). */
export function phaseData(c: Ctx, b: BattleSummary, bi: number, p: PhaseReport, pi: number) {
  const { L } = c
  return {
    id: `b${bi}p${pi}`,
    battleKey: b.key,
    t: p.t,
    kind: p.kind,
    startSec: (p.t - b.startT) / 1000,
    endSec: (p.t + p.durationMs - b.startT) / 1000,
    index: pi + 1,
    clock: c.clock(p.at),
    label: L(KIND[p.kind]?.label ?? p.kind),
    ...(p.front ? { front: p.front } : {}),
    // a few's own damage in another front's drop: shown, no drop (dropTallyOf, the kinds' count)
    ...(p.few ? { few: true } : {}),
    ...stripOf(c, p),
    tally: Object.fromEntries(playerTally(c, [p])),
    attack: p.attack && {
      ...p.attack,
      players: bySeverity(p.attack.players, attackSeverity).map((r) => ({
        ...r,
        key: searchKey(r.name),
        severity: attackSeverity(r),
        boostText: boostText(c, r.boosts),
      })),
    },
    defense: p.defense && {
      ...p.defense,
      players: bySeverity(p.defense.players, defenseSeverity).map((r) => ({
        ...r,
        key: searchKey(r.name),
        severity: defenseSeverity(r),
      })),
      survival: p.defense.survival.map((x) => ({ ...x, key: searchKey(x.name), severity: survivalSeverity(x) })),
    },
  }
}

type PhaseData = ReturnType<typeof phaseData>

/** What only a phase's own card draws (its charts and tables): sent with the drops tab when it is fetched. */
const HEAVY_ATTACK = ['sequence', 'setup', 'combos', 'enemies', 'enemyDefenses', 'players'] as const

const HEAVY_DEFENSE = ['survival', 'enemyAttack', 'help', 'groups', 'stoppers', 'enemies', 'players'] as const

export const pick = <T extends object>(o: T, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)))

const omit = <T extends object>(o: T, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)))

/**
 * A phase without its card's details, for a page whose drops tab is fetched when opened: the overview
 * needs only when it was, its numbers and who could drop (the "skills de drop usadas" count).
 */
export function lightPhase(p: PhaseData) {
  return {
    ...p,
    attack: p.attack && {
      ...omit(p.attack, HEAVY_ATTACK),
      players: p.attack.players.map((r) => ({
        name: r.name,
        castMs: r.castMs,
        status: r.status,
        // the drop's grade (tally): right is on time and on the drop's point
        ...(r.outlier ? { outlier: true } : {}),
        ...(r.wrongDirection ? { wrongDirection: true } : {}),
        distance: r.distance ?? null,
        reach: r.reach ? { total: r.reach.total } : null,
      })),
    },
    defense: p.defense && omit(p.defense, HEAVY_DEFENSE),
  }
}

/** The details lightPhase left out of one phase (the page script merges them in when its card's body arrives). */
export function heavyPhase(c: Ctx, b: BattleSummary, bi: number, pi: number) {
  const d = phaseData(c, b, bi, phasesOf(b)[pi] as PhaseReport, pi)
  return { attack: d.attack && pick(d.attack, HEAVY_ATTACK), defense: d.defense && pick(d.defense, HEAVY_DEFENSE) }
}

type Breakdowns = NonNullable<BattleSummary['breakdowns']>
type Breakdown = Breakdowns[string]
/** A player's page as the page script gets it. */
type SentBreakdown = Omit<Breakdown, 'source' | 'drops'> & {
  drops: (NonNullable<Breakdown['drops']> & { share: number | null }) | null
}

/**
 * A player's page as sent: without `source` (whether a player recorded is never published), with the drops' share
 * done right as the analysis defines it (dropShare: the page script never has a formula of its own).
 */
export function breakdownOf(b: BattleSummary, name: string): SentBreakdown | null {
  const x = b.breakdowns && Object.hasOwn(b.breakdowns, name) ? b.breakdowns[name] : undefined
  if (!x) return null
  const { source: _, ...rest } = x
  return { ...rest, drops: rest.drops ? { ...rest.drops, share: dropShare(rest.drops) } : null }
}

/**
 * What the battle's own tabs read of each player's page (the players' table, presence, Brawl); the rest comes when
 * the page opens. The Função × função's damage cut is both sides', in the series (series.damageCut).
 */
const LIGHT_BREAKDOWN = ['dead', 'unseen', 'away', 'tones', 'hitsUnseen', 'presence', 'activeS'] as const

/**
 * Each of our players' page as the battle page needs it: in full (the CLI's file), or, when the pages are
 * fetched as they open (renderReportPanel 'player'), only what the battle's tabs read: spans dead, unseen and
 * away, the page's tones, hits out of view, the presence and fighting time the Brawl tab reads, and what they
 * looted (the bag by the name). `lazy` marks the rest as not here yet. A big fight's pages were 0.8 MB of the
 * battle page.
 */
function breakdownsOf(b: BattleSummary, lazy: boolean) {
  if (!b.breakdowns) return null
  return Object.fromEntries(
    Object.keys(b.breakdowns).map((name) => {
      const full = breakdownOf(b, name) as SentBreakdown
      if (!lazy) return [name, full]
      const loot = (full.loot ?? []).filter((l) => !l.silver && l.item).map((l) => ({ at: l.at, item: l.item, quantity: l.quantity }))
      return [name, { ...pick(full, LIGHT_BREAKDOWN), ...(loot.length ? { loot } : {}), lazy: true }]
    }),
  )
}

type Series = NonNullable<BattleSummary['series']>

/**
 * The fight's per-slice numbers, smaller and the same numbers (the page script's unpackSeries gives back the
 * same arrays): each player's row without its trailing zeros (a row's missing columns read as 0, as older
 * reports' shorter rows already do), and the slices each player was seen in as runs ([first, count]).
 */
export function packSeries(s: Series | null | undefined) {
  if (!s) return null
  const width = Math.max(0, ...Object.values(s.players).flatMap((rows) => rows.map((r) => r.length)))
  const players = Object.fromEntries(
    Object.entries(s.players).map(([name, rows]) => [
      name,
      rows.map((r) => {
        let n = r.length
        while (n > 1 && r[n - 1] === 0) n--
        return n === r.length ? r : r.slice(0, n)
      }),
    ]),
  )
  const seen = Object.fromEntries(Object.entries(s.seen).map(([name, slices]) => [name, runsOf(slices)]))
  return { ...s, players, seen, packed: { width } }
}

/** [3, 4, 5, 9] → [3, 3, 9, 1]: each run of consecutive slices as its first and its length, in order. */
function runsOf(list: number[]): number[] {
  const out: number[] = []
  for (const v of list) {
    const last = out.length - 2
    if (last >= 0 && v === (out[last] as number) + (out[last + 1] as number)) (out[last + 1] as number)++
    else out.push(v, 1)
  }
  return out
}

interface Tally {
  /** Execution errors (late, did not use, off target…). */
  errors: string[]
  /** Worth knowing, not a fault: skill on cooldown, knocked down, out of view. */
  notes: string[]
}

/** Problems of each player across the fight: one incident per player per phase (the worst), not one per flag. */
function playerTally({ L }: Ctx, phases: PhaseReport[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()
  const get = (name: string) => {
    const t = tally.get(name) ?? { errors: [], notes: [] }
    tally.set(name, t)
    return t
  }
  for (const p of phases) {
    for (const r of p.attack?.players ?? []) {
      const severity = attackSeverity(r)
      const label = L(attackStatusOf(r.status, r).label)
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
    for (const r of p.defense?.players ?? []) {
      const severity = statusOf(r.status).severity
      const label = L('Defesa: {s}', { s: L(defenseStatusOf(r.status).label).toLowerCase() })
      if (severity >= ERROR_SEVERITY) get(r.name).errors.push(label)
      else if (severity > 0) get(r.name).notes.push(label)
    }
  }
  return tally
}

/** Phase markers above the rhythm chart; markers that would overlap go to the next row. */
/** How a phase shows on the fight chart: color, short text, and the facts of its tooltip. */
function stripOf(c: Ctx, p: PhaseReport): { tone: Tone; short: string; facts: string[] } {
  const { L } = c
  if (p.attack) {
    const a = p.attack
    const fu = a.followUp
    return {
      tone: fu.kills ? 'good' : 'neutral',
      short: fu.kills ? `+${fu.kills}` : '',
      facts: [
        L(a.enemiesHit === 1 ? '{n} inimigo atingido' : '{n} inimigos atingidos', { n: a.enemiesHit }),
        fu.kills || fu.knockdowns
          ? L('{x} em {s} s', {
              s: FOLLOW_UP_MS / 1000,
              x: [
                fu.knockdowns ? count(c, fu.knockdowns, 'derrubado', 'derrubados') : '',
                fu.kills ? count(c, fu.kills, 'abate', 'abates') : '',
              ]
                .filter(Boolean)
                .join(' · '),
            })
          : L('ninguém caiu em {s} s', { s: FOLLOW_UP_MS / 1000 }),
      ].filter(Boolean),
    }
  }
  const d = p.defense
  const dead = d?.survival.filter((s) => s.died).map((s) => s.name) ?? []
  return {
    // an engage that barely touched us (little damage, nobody dead) is grey: it is not a fight to study
    tone: dead.length ? 'bad' : (d?.damageTaken ?? 0) < LOW_IMPACT_DAMAGE ? 'neutral' : 'warn',
    short: dead.length ? `${dead.length}†` : '',
    facts: d
      ? [
          count(c, new Set(d.enemies.map((e) => e.name)).size, 'inimigo no engage', 'inimigos no engage'),
          L(d.ourPlayersHit === 1 ? '{d} de dano em {n} aliado' : '{d} de dano em {n} aliados', {
            d: c.num(d.damageTaken),
            n: d.ourPlayersHit,
          }),
          dead.length ? L('mortos: {names}', { names: dead.join(', ') }) : L('ninguém morreu'),
        ]
      : [],
  }
}

/** What the page script reads (the report-data JSON): every fight in the page, and the rules it states. */
export function pageData(c: Ctx, report: BattleReport, fights: BattleSummary[], panelsUrl: string | undefined) {
  const lazy = !!panelsUrl
  const { L, lang, side, spellNames, clock } = c
  const data = {
    spellNames,
    perspective: side,
    // the page script's language: its texts (only the ones it uses), numbers and clock
    lang,
    locale: LOCALE[lang],
    timeZone: ZONES[lang],
    i18n: clientTexts(lang),
    itemNames: report.itemNames ?? {},
    battles: fights.map((b, bi) => ({
      id: bi,
      key: b.key,
      startT: b.startT,
      durationSeconds: b.durationSeconds,
      timeline: b.damageTimeline,
      falls: (b.falls ?? []).map((f) => ({ ...f, sec: f.offsetMs / 1000, clock: clock(f.at) })),
      // our mounted retreats with one of ours dead on foot after them (analysis retreats.ts): a fact, no verdict
      retreats: (b.retreats ?? []).map((r) => ({
        ...r,
        sec: r.offsetMs / 1000,
        clock: clock(r.at),
        // what the data shows of each one, in the reader's words (labels.ts retreatFateText)
        left: r.left.map((x) => ({ ...x, sec: x.offsetMs / 1000, why: retreatFateText(L, x) })),
      })),
      // the whole fight's score (analysis totals.ts); a stretch or one group of theirs is counted from the falls
      score: scoreOf(b),
      // the drops' accuracy (analysis totals.ts), the overview's ring for the whole fight
      drops: dropsOf(b),
      // each side's "visto" on average (analysis totals.ts), the overview's Cobertura
      coverage: coverageOf(b),
      // our players and verdicts with no data (analysis totals.ts), beside the Cobertura with the nudge to record
      unseen: unseenOf(b),
      // "Dano × cura deles" of the whole fight (analysis totals.ts), the overview's and the Brawl tab's
      pressure: pressureOf(b),
      // each side's name (analysis side-names.ts): the header's for the whole fight; a stretch is recounted
      sideNames: sideNamesOf(b),
      // who recorded is never published (a list of the tool's users): how many of ours sent their whole
      // recording (a light copy sees no one, the other side's see us from there), and our recorders' guilds
      recorderCount: recordersOf(b),
      recorderGuilds: b.recorders.flatMap((r) => {
        const p = b.players.find((x) => x.name === r.name)
        return p?.friendly ? [p.guild] : []
      }),
      clockStart: b.start,
      // several fights read as one: where each sits on the timeline, for the real clock of a moment
      parts: b.parts
        ? b.parts.map((p) => ({ start: p.start, offsetS: p.offsetS, seconds: p.seconds, zone: p.clusterName ?? p.cluster }))
        : null,
      minimaps: b.minimaps ?? null,
      // each engagement's span and who we fought in it: the overview can show the fight against one of them
      engagements: b.engagements.map((e) => ({
        startSec: (Date.parse(e.start) - Date.parse(b.start)) / 1000,
        endSec: (Date.parse(e.end) - Date.parse(b.start)) / 1000,
        opponents: e.opponents,
      })),
      players: b.players.map((p) => ({
        name: p.name,
        guild: p.guild,
        alliance: p.alliance,
        friendly: p.friendly,
        weapon: p.weapon,
        weaponId: p.weaponId ?? null,
        weaponRole: p.weaponRole ?? 'Dano',
        // every job they do: attack and defenses (CC + Runa Guarda); a battle mount's rider, the mount's first
        role:
          [p.weaponRole === BATTLE_MOUNT ? BATTLE_MOUNT : null, p.attackRole, p.defenseRole]
            .filter((x): x is string => !!x)
            .flatMap((x) => x.split(' + '))
            .map((x) => L(x))
            .join(' + ') || null,
        key: searchKey(p.name),
        metrics: p.metrics,
        // the whole build and the gear changed in the map (the Comps tab)
        build: p.gear ?? null,
        swaps: p.swaps ?? [],
        // what their battle mount did (analysis world.ts battleMountWork): the Comps tab and the player's page
        battleMount: p.battleMount ?? null,
      })),
      series: packSeries(b.series),
      // each of our players over the fight (breakdown.ts) and when the sides were fighting
      // without `source`: whether a player recorded is never published
      breakdowns: breakdownsOf(b, lazy),
      fight: b.fight ?? null,
      // with a count, brawl or mixed, and the brawl reading (analysis/styles.ts)
      style: b.style ?? null,
      sides: b.sides ?? null,
      // weapon icon + keyed loadout of each player, for the chart tooltips
      minimap: b.minimap ?? null,
      gear: Object.fromEntries(b.players.map((p) => [p.name, { guild: p.guild, weapon: p.weaponId ?? null, loadout: p.loadout ?? {} }])),
      phases: phasesOf(b).map((p, pi) => {
        const data = lazy ? lightPhase(phaseData(c, b, bi, p, pi)) : phaseData(c, b, bi, p, pi)
        // several fights read as one: the zone's map of the fight it was in
        const map = phaseMaps(b)[pi]
        return map == null ? data : { ...data, map }
      }),
    })),
  }

  // the order of the weapon roles (analysis/weapon-roles.ts), for the page script
  // ...and the status labels and tones (labels.ts), so the charts say what the tables say
  Object.assign(data, {
    weaponRoles: WEAPON_ROLES,
    // where the lazy tabs, cards and players' pages come from (renderReportPanel), in the reader's language
    panelsUrl: panelsUrl ?? null,
    // each tab's part of the site's address (tabs.ts REPORT_TABS)
    tabSlugs: Object.fromEntries(REPORT_TABS.map((t) => [t.id, t.slug])),
    // a side's name and its groups (analysis side-names.ts): the page script redraws them per stretch
    nameShare: NAME_SHARE,
    // health below this share is low (analysis util.ts): the Brawl tab's near kills
    lowHp: LOW_HP,
    // a near kill healed back above this share (analysis styles.ts)
    recoveredHp: RECOVERED_HP,
    // who hit a near kill: our damage on it this long before its low (analysis styles.ts)
    whoS: WHO_MS / 1000,
    focusSliceMin: FOCUS_SLICE_MIN,
    minCell: MIN_CELL,
    // a weapon nobody saw (analysis weapon-roles.ts): out of every average and duel
    unseenWeapon: UNSEEN_WEAPON,
    // a battle mount's rider (analysis weapon-roles.ts): a job of its own, out of the weapon roles' averages
    battleMountRole: BATTLE_MOUNT,
    realGroup: REAL_GROUP,
    undercountAllies: UNDERCOUNT_ALLIES,
    dropsGood: DROPS_GOOD,
    dropsWarn: DROPS_WARN,
    guildsShown: GUILDS_SHOWN,
    // each role's players (the role duel's headers)
    rolePlural: Object.fromEntries(Object.entries(ROLE_PLURAL).map(([k, v]) => [k, L(v)])),
    // the fighting time a player needs to be compared (breakdown.ts)
    minActiveS: MIN_ACTIVE_S,
    // a fall's story starts this long before it (analysis singles.ts): the tour says it
    fallBeforeS: FALL_BEFORE_MS / 1000,
    // the word for a player held by each kind of CC (analysis control.ts ccWord: a freeze is "congelado")
    ccWords: Object.fromEntries(Object.entries(CC_WORDS).map(([k, v]) => [k, L(v)])),
    // the most of a player's time an enemy's damage cut leaves out of damage per minute (damage-down.ts damageLostIn)
    damageCutMaxShare: MAX_LOST_SHARE,
    // the player's page states these rules (breakdown.ts)
    engageNeedsHeal: ENGAGE_NEEDS_HEAL,
    nearS: NEAR_MS / 1000,
    killAssistS: KILL_ASSIST_S,
    killsMin: KILLS_MIN,
    dropOutputMin: DROP_OUTPUT_MIN,
    peersMin: PEERS_MIN,
    setupMin: SETUP_MIN,
    overhealHigh: OVERHEAL_HIGH,
    awayNoteS: AWAY_NOTE_S,
    awayNoteShare: AWAY_NOTE_SHARE,
    // the player's "Sob CC" card shows from this many seconds (breakdown/notes.ts)
    ccCardMinS: CC_CARD_MIN_S,
    // what makes a second "fighting" (breakdown/spans.ts fightWindows)
    fightHits: FIGHT_HITS,
    fightGapS: FIGHT_GAP_MS / 1000,
    // how much of the fight a player has to be seen in (presence.ts)
    seen: { barely: SEEN_BARELY, partial: SEEN_PARTIAL, well: SEEN_WELL },
    // the statuses a drop's grade leaves out (evaluate.ts tally)
    notGraded: [...NOT_GRADED],
    status: Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, { ...v, label: L(v.label) }])),
    defenseLabels: Object.fromEntries(Object.entries(DEFENSE_LABELS).map(([k, v]) => [k, L(v)])),
    effectLabels: Object.fromEntries(Object.entries(EFFECT_LABELS).map(([k, v]) => [k, L(v)])),
  })
  return data
}
