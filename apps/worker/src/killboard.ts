// The game's own killboard (gameinfo API) confirms a battle: the deaths the recordings saw must exist
// there, the same victims and killers with their guilds, at the same moments. It confirms the deaths happened in
// game; it does not tell who recorded them (SECURITY.md). The official battles they belong to also say whether the
// fight was relevant.
// The killboard lags hours behind the game, and each player's kills/deaths list keeps only the last 10
// (a busy player's death may roll off before it shows). So a battle is listed at once as "not confirmed
// yet", checked every so often for ~24 h, and also looked up in the official battles of the fight's
// guilds (no last-10 limit): an official battle in which the recorded dead died, at those moments, confirms
// them. The seal proves THIS fight: every confirmation is a recorded death found on the killboard (its own
// event, or the victim dying in an official battle at that moment), never "these guilds fought around now"
// (2026-12-20: a 6 x 15 wipe got the official battle of the same guilds' fight 4 min before, 0 deaths confirmed).

import type { SupabaseClient } from '@supabase/supabase-js'
import { battleFights, type FightLine } from './battles'

const HOSTS = {
  americas: 'gameinfo.albiononline.com',
  europe: 'gameinfo-ams.albiononline.com',
  asia: 'gameinfo-sgp.albiononline.com',
} as const
type Region = keyof typeof HOSTS

/**
 * A recorded death and its killboard event are the same when this close (the closest one is taken).
 * Recorded times are the recorder PC's clock, which may be minutes off.
 */
const SAME_DEATH_MS = 4 * 60_000
/**
 * A recorded death happened in an official battle when the victim died in it and the death falls inside the
 * battle's span, this much slack each side, once the recorders' clock is known (its offset from the deaths'
 * own events): recorded times then run ~1 s from the killboard's (2026-12-20: 41 deaths of two fights, all
 * within 0.9-1.0 s), and the same guilds' next fight began 3 min after the last one. With no event to tell
 * the clock, SAME_DEATH_MS of slack, and the share of the sample confirmed keeps a neighbor fight out.
 */
const DEATH_IN_BATTLE_MS = 90_000

/** How a recorded time maps to the killboard's: shift (ms) to add, and the slack left. */
export interface DeathClock {
  shift: number
  slack: number
}
/** The recorders' clock is not known (no death event found): their times as they are, minutes of slack. */
export const UNKNOWN_CLOCK: DeathClock = { shift: 0, slack: SAME_DEATH_MS }
/** Deaths looked up per attempt (each costs 1-4 requests). */
const DEATHS_PER_TRY = 8
/** Recorded dead an official battle must have died in it to be this fight (fewer when fewer died). */
const MIN_CONFIRMED = 2
/**
 * Share of the looked-up deaths the killboard must confirm for the battle to count as verified: a couple
 * of real deaths among made-up ones is not a confirmation.
 */
export const CONFIRMED_SHARE = 0.75
/** The recordings may count this many times the official battles' kills (deaths just outside them). */
export const DEATHS_OVER_OFFICIAL = 1.25
/** Official fame (all official battles of the fight together) for a fight to stay listed. */
export const MIN_FAME = 300_000
/** Official kills for a fight to stay listed. */
export const MIN_OFFICIAL_KILLS = 2
/**
 * Minutes to wait after each try (the n-th try waits RETRY_MINUTES[n - 1]): the killboard often lags hours.
 * One try more than entries, ~31 h in all, then it gives up.
 */
const RETRY_MINUTES = [10, 15, 20, 30, 45, 60, 60, 90, 90, 120, 120, 180, 240, 360, 480]
/** Guilds of the fight whose official battles are looked up, the largest first. */
const GUILDS_PER_TRY = 3
/** An official battle overlapping the recording (this much clock slack), sharing this many of its players (and this share), is the fight. */
const CLOCK_SLACK_MS = 3 * 60_000
const MIN_SHARED_PLAYERS = 3
const MIN_SHARED_SHARE = 0.4
/** Accounts of the same name whose kills/deaths are read (the fight's one is usually among the first). */
const ACCOUNTS_PER_NAME = 3
/**
 * Share of ALL the recorded deaths the matched official battles must account for (each victim's recorded
 * deaths in a battle count up to the deaths it lists for them): the sample alone does not speak for the rest.
 */
export const ATTRIBUTED_SHARE = 0.8
/**
 * A killboard outage does not use up tries: the checks keep waiting this long after they (re)started, then
 * give up as an unconfirmed fight does.
 */
const OUTAGE_LIMIT_MS = 48 * 3_600_000
/** Wait between checks while the killboard is down: an eighth of the time since the checks began, within these. */
const OUTAGE_RETRY_MIN_MS = 10 * 60_000
const OUTAGE_RETRY_MAX_MS = 2 * 3_600_000
/**
 * A confirmed battle a session joins later is checked again only when the deaths it brings pass this share of the
 * deaths the killboard already accounted for (Marcos, 2026-12-22): a forged session must not ride a real seal with
 * many made-up deaths, and a few late deaths are not worth ~80 calls to the game's API.
 */
export const RECHECK_SHARE = 0.2
/** Checks again of one battle, all in all: sessions joined one after another cannot make it spend calls without end. */
export const RECHECK_MAX = 3
/** Rechecks per pass, only when the first checks left room in it: never more calls in a pass than a full one. */
const RECHECKS_PER_PASS = 1
/** The killboard lags: a recheck it did not confirm waits this long before the next one (minutes, by recheck). */
const RECHECK_RETRY_MINUTES = [30, 120]
/** Official battles of each guild read in one pass of checks (several battles of one night share guilds). */
export type GuildBattlesCache = Map<string, Promise<OfficialBattle[]>>

interface KillEvent {
  EventId: number
  TimeStamp: string
  BattleId: number
  Killer: { Name: string; GuildName?: string }
  Victim: { Name: string; GuildName?: string }
}

export interface OfficialBattle {
  id: number
  startTime: string
  endTime: string
  totalFame: number
  totalKills: number
  /** Its players (both sides), with their guild and how many times each killed and died in it. */
  players: Record<string, { name: string; guildName?: string; kills?: number; deaths?: number }>
}

export interface GuildTally {
  guild: string
  deaths: number
  kills: number
}

/**
 * The guilds' deaths and kills in the official battles that overlap the fight (overlapsFight), from the battles' own
 * players: an earlier fight of ours on the same map, its own official battle, never counts as missed here.
 */
export function tallyGuilds(
  battles: readonly OfficialBattle[],
  guilds: readonly string[],
  fight: Pick<RecordedFight, 'start' | 'end'>,
  clock: DeathClock = UNKNOWN_CLOCK,
): GuildTally[] {
  const during = battles.filter((b) => overlapsFight(fight, b, clock))
  return guilds.map((guild) => {
    const players = during.flatMap((b) => Object.values(b.players)).filter((p) => same(guild, p.guildName))
    return {
      guild,
      deaths: players.reduce((n, p) => n + (p.deaths ?? 0), 0),
      kills: players.reduce((n, p) => n + (p.kills ?? 0), 0),
    }
  })
}

export interface Verification {
  region: Region | null
  /** Recorded deaths looked up, and those the killboard confirmed. */
  checked: number
  confirmed: number
  /** Official battles found through the guilds (when the deaths' own events were not enough). */
  byGuild: number
  battles: { id: number; fame: number; kills: number; players: number; start: string }[]
  fame: number
  kills: number
  /** Recorded deaths the matched official battles account for (ATTRIBUTED_SHARE of them needed). */
  attributed?: number
  /** One of the characters that recorded it is among the official battles' players (absent: not known). */
  recorderIn?: boolean
  /**
   * The default side's guilds in the official battles: their deaths and kills there. The battles' total kills count
   * other guilds' fights on the map too (2026-12-28 audit: 25 kills, 20 of them a fight without us), so what the
   * recording missed is told by these. Absent: the side was not known, or a check before 2026-12-28.
   */
  ours?: GuildTally[]
  /** The killboard did not answer: this check does not count as a try. */
  unavailable?: boolean
  /** When this round of checks began (the first check, or the first after a session joined). */
  since?: string
  /** Recorded deaths when it was confirmed (a later session's are counted against them: Recheck). */
  deaths?: number
  /** The check again of a confirmed battle a session joined later. */
  recheck?: Recheck
  verified: boolean
  relevant: boolean
  reason: string | null
  at: string
}

/**
 * A confirmed battle's check again, after a session joined it. The seal stays while it waits and if it fails: the
 * deaths confirmed first still are. A failed one says the later session's deaths are not on the killboard.
 */
export interface Recheck {
  /** Waiting for its turn (verify_at). */
  pending: boolean
  /** When this round began (the latest session that joined). */
  since: string
  /** Checks again that called the killboard (RECHECK_MAX at most). */
  count: number
  /** Recorded deaths more than when it was confirmed. */
  newDeaths?: number
  /** skipped: too few new deaths to call the API; capped: RECHECK_MAX reached; unavailable: the killboard stayed down. */
  result?: 'ok' | 'failed' | 'skipped' | 'capped' | 'unavailable'
  /**
   * Deaths of a later session are under the seal without the killboard having them: set on a final failure, on
   * 'capped' or on giving up 'unavailable' with enough new deaths; only an 'ok' clears it. Kept across joins: the
   * page's notice never goes away without a check that passed.
   */
  unconfirmed?: boolean
  reason?: string | null
  at?: string
}

/** Whether a confirmed battle's new deaths call for a check again (RECHECK_SHARE of those it accounted for). */
export function recheckNeeded(newDeaths: number, accounted: number): boolean {
  return newDeaths > Math.max(0, accounted) * RECHECK_SHARE
}

/** Albion timestamps carry 7-9 decimals; keep milliseconds so every engine parses them. */
const parseTime = (t: string) => Date.parse(t.replace(/(\.\d{3})\d*/, '$1'))
const same = (a: string, b: string | null | undefined) => b != null && a.toLowerCase() === b.toLowerCase()

/** The API limits request rates (429): one request at a time, this far apart (tests set 0). */
export const pacing = { gapMs: 350 }
let nextSlot = 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The API failed (down, slow or rate limited): the check is retried later, never judged on it. */
class KillboardDown extends Error {}

/** One GET on the API: null when it does not exist (404); throws KillboardDown when it keeps failing. */
async function api<T>(region: Region, path: string): Promise<T | null> {
  for (let i = 0; i < 4; i++) {
    const wait = nextSlot - Date.now()
    nextSlot = Math.max(Date.now(), nextSlot) + pacing.gapMs
    if (wait > 0) await sleep(wait)
    try {
      const res = await fetch(`https://${HOSTS[region]}/api/gameinfo${path}`, { signal: AbortSignal.timeout(20_000) })
      if (res.status === 404) return null
      if (res.ok) return (await res.json()) as T
      if (res.status === 429) await sleep(3_000 * (i + 1))
    } catch {
      // timeout or network: try again
    }
  }
  throw new KillboardDown(`killboard indisponível (${path.split(/[/?]/)[1]})`)
}

/** The killboard region of a game server (its host name says it; Americas otherwise). */
export function regionsOf(server: string | null): Region[] {
  const first: Region = server?.includes('ams') ? 'europe' : server?.includes('sgp') ? 'asia' : 'americas'
  return [first, ...(Object.keys(HOSTS) as Region[]).filter((r) => r !== first)]
}

class Killboard {
  private accounts = new Map<string, { id: string; guild: string }[]>()
  constructor(
    readonly region: Region,
    private readonly guildCache: GuildBattlesCache = new Map(),
  ) {}

  /**
   * Every account with exactly this name: names repeat inside a region too (old, deleted or renamed
   * accounts: "Matorok" was four, the first without a guild, and a 163-player fight never got confirmed).
   */
  private async named(name: string): Promise<{ id: string; guild: string }[]> {
    const key = name.toLowerCase()
    let found = this.accounts.get(key)
    if (!found) {
      const res = await api<{ players?: { Id: string; Name: string; GuildName?: string }[] }>(
        this.region,
        `/search?q=${encodeURIComponent(name)}`,
      )
      found = (res?.players ?? []).filter((x) => same(name, x.Name)).map((x) => ({ id: x.Id, guild: x.GuildName ?? '' }))
      this.accounts.set(key, found)
    }
    return found
  }

  /** Some account has this name in this region. */
  async idOf(name: string): Promise<string | null> {
    return (await this.named(name))[0]?.id ?? null
  }

  /** The player is in this region, and (when the recording says their guild) in that guild: names repeat across regions. */
  async knows(name: string, guild: string | undefined): Promise<boolean> {
    const found = await this.named(name)
    return guild ? found.some((a) => same(guild, a.guild)) : found.length > 0
  }

  /** The kills or deaths of the accounts with this name (the one in the fight among them). */
  async events(name: string, kind: 'deaths' | 'kills'): Promise<KillEvent[]> {
    const out: KillEvent[] = []
    for (const a of (await this.named(name)).slice(0, ACCOUNTS_PER_NAME)) {
      out.push(...((await api<KillEvent[]>(this.region, `/players/${a.id}/${kind}`)) ?? []))
    }
    return out
  }

  /** The official battles of a guild in the last week, newest first (the list carries the players). */
  async guildBattles(guild: string): Promise<OfficialBattle[]> {
    const key = `${this.region}|${guild.toLowerCase()}`
    const hit = this.guildCache.get(key)
    if (hit) return hit
    const battles = this.readGuildBattles(guild)
    this.guildCache.set(key, battles)
    // a failed read is not kept
    battles.catch(() => this.guildCache.delete(key))
    return battles
  }

  private async readGuildBattles(guild: string): Promise<OfficialBattle[]> {
    const found = await api<{ guilds?: { Id: string; Name: string }[] }>(this.region, `/search?q=${encodeURIComponent(guild)}`)
    const id = found?.guilds?.find((g) => same(guild, g.Name))?.Id
    if (!id) return []
    return (await api<OfficialBattle[]>(this.region, `/battles?range=week&offset=0&limit=50&sort=recent&guildId=${id}`)) ?? []
  }
}

export interface RecordedDeath {
  victim: string
  /** The victim's guild as recorded: picks the killboard region (the same name may exist in another). */
  guild?: string
  by: string | null
  /** The last hitter's guild as recorded (lines saved before 2026-12-21 lack it). */
  byGuild?: string
  at: string
  /** The accounts whose recordings saw it: the sample takes deaths of every account in turn. */
  accounts?: string[]
}

/** What the recordings say about a fight: where, when, who died, who was there. */
export interface RecordedFight {
  server: string | null
  start: string
  end: string
  deaths: RecordedDeath[]
  /** Every player seen (lower case). */
  names: Set<string>
  /** Guilds whose official battles may confirm it, the largest first: the default side's when it is known. */
  guilds: string[]
  /** The default side's guilds (its friendly ones), when the battle's own line names them. */
  ours?: string[]
  /** The characters that recorded it (lower case): one of them fought in the official battle. Empty: not known. */
  recorders?: Set<string>
  /** Varies the deaths looked up from one try to the next (the battle and the try). */
  seed?: number
}

/** The killboard event of a recorded death: the victim's deaths, else the killer's kills. */
async function confirm(kb: Killboard, d: RecordedDeath, names: Set<string>): Promise<KillEvent | null> {
  const at = Date.parse(d.at)
  const near = (e: KillEvent) => Math.abs(parseTime(e.TimeStamp) - at) <= SAME_DEATH_MS
  // the last hit we saw may not be the game's killer: any player of the fight will do
  const byFight = (e: KillEvent) => same(e.Killer.Name, d.by) || names.has(e.Killer.Name.toLowerCase())
  // the guilds the recording saw are the killboard's (a guild left blank on either side is not checked)
  const guildOk = (recorded: string | undefined, theirs: string | undefined) => !recorded || !theirs || same(recorded, theirs)
  const guilds = (e: KillEvent) =>
    guildOk(d.guild, e.Victim.GuildName) && (!same(e.Killer.Name, d.by) || guildOk(d.byGuild, e.Killer.GuildName))
  // the closest one: a player dies in several fights a night, minutes apart
  const closest = (list: KillEvent[]) =>
    list.sort((x, y) => Math.abs(parseTime(x.TimeStamp) - at) - Math.abs(parseTime(y.TimeStamp) - at))[0] ?? null
  const death = closest(
    (await kb.events(d.victim, 'deaths')).filter((e) => near(e) && same(d.victim, e.Victim.Name) && byFight(e) && guilds(e)),
  )
  if (death || !d.by) return death
  return closest((await kb.events(d.by, 'kills')).filter((e) => near(e) && same(d.victim, e.Victim.Name) && guilds(e)))
}

/** How far a recorded death falls outside an official battle's span (0 inside), on the killboard's clock. */
const distance = (b: OfficialBattle, d: Pick<RecordedDeath, 'at'>, clock: DeathClock) => {
  const t = Date.parse(d.at) + clock.shift
  return Math.max(0, parseTime(b.startTime) - t, t - parseTime(b.endTime))
}

/**
 * The victim died in this official battle, at the moment recorded (its span, the clock's slack), and the
 * last hitter recorded fought in it too.
 */
export function diedIn(
  b: OfficialBattle,
  d: Pick<RecordedDeath, 'victim' | 'at'> & { by?: string | null; guild?: string; byGuild?: string },
  clock: DeathClock = UNKNOWN_CLOCK,
): boolean {
  if (distance(b, d, clock) > clock.slack) return false
  // the guilds the recording saw are the battle's (one left blank is not checked)
  const sameGuild = (recorded: string | undefined, theirs: string | undefined) => !recorded || !theirs || same(recorded, theirs)
  const players = Object.values(b.players)
  if (d.by && !players.some((p) => same(d.by as string, p.name) && sameGuild(d.byGuild, p.guildName))) return false
  return players.some((p) => same(d.victim, p.name) && sameGuild(d.guild, p.guildName) && (p.deaths ?? 0) > 0)
}

/**
 * Recorded deaths the official battles account for: each victim's recorded deaths mapped to a battle count
 * up to the deaths that battle lists for them (one real death is not three recorded ones).
 */
export function attributed(of: Map<RecordedDeath, OfficialBattle | null>): number {
  const count = new Map<string, { b: OfficialBattle; name: string; n: number }>()
  for (const [d, b] of of) {
    if (!b) continue
    const key = `${b.id}|${d.victim.toLowerCase()}`
    const c = count.get(key) ?? { b, name: d.victim, n: 0 }
    c.n++
    count.set(key, c)
  }
  let total = 0
  for (const { b, name, n } of count.values()) total += Math.min(n, Object.values(b.players).find((p) => same(name, p.name))?.deaths ?? 0)
  return total
}

/** The official battle a recorded death happened in: the closest one the victim died in (a player dies in several fights a night). */
function battleOf(battles: OfficialBattle[], d: RecordedDeath, clock: DeathClock): OfficialBattle | null {
  return battles.filter((b) => diedIn(b, d, clock)).sort((x, y) => distance(x, d, clock) - distance(y, d, clock))[0] ?? null
}

/** The middle one of some times (the upper of the two middle ones). */
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

/** The recorders' clock from the deaths' own events: the median shift, then a tight slack. */
function clockOf(found: Map<RecordedDeath, KillEvent>): DeathClock {
  if (!found.size) return UNKNOWN_CLOCK
  return { shift: median([...found].map(([d, e]) => parseTime(e.TimeStamp) - Date.parse(d.at))), slack: DEATH_IN_BATTLE_MS }
}

/** Checks a fight against the killboard: its deaths, else its guilds' official battles. */
export async function verifyFight(fight: RecordedFight, guildCache?: GuildBattlesCache): Promise<Verification> {
  try {
    return await check(fight, guildCache)
  } catch (error) {
    if (!(error instanceof KillboardDown)) throw error
    return { ...empty(Math.min(DEATHS_PER_TRY, fight.deaths.length)), reason: error.message, unavailable: true }
  }
}

function empty(checked: number): Verification {
  return {
    region: null,
    checked,
    confirmed: 0,
    byGuild: 0,
    battles: [],
    fame: 0,
    kills: 0,
    verified: false,
    relevant: false,
    reason: null,
    at: new Date().toISOString(),
  }
}

/** Confirmed deaths needed out of a sample of `n`. */
export const confirmedNeeded = (n: number) => Math.ceil(n * CONFIRMED_SHARE)

/**
 * The verdict on what the killboard returned: official battles with the fight's dead in them; enough of the
 * sample confirmed (its kill event, or the victim dying in one of those battles at that moment: a death
 * rolled off the players' last-10 lists is still in the battle); and no more recorded deaths than those
 * battles had kills (DEATHS_OVER_OFFICIAL of slack). A fight padded with deaths the game never had is not
 * confirmed by its real part, and an official battle of the same guilds without these deaths confirms
 * nothing: the check waits (the killboard lags) and tries again.
 */
export function judge(v: {
  sample: number
  confirmed: number
  battles: number
  kills: number
  deaths: number
  /** Recorded deaths the battles account for (absent: not counted). */
  attributed?: number
}): {
  verified: boolean
  reason: string | null
} {
  if (!v.battles) return { verified: false, reason: 'ainda não apareceu no killboard' }
  if (v.confirmed < confirmedNeeded(v.sample)) return { verified: false, reason: 'poucas mortes confirmadas no killboard' }
  if (v.attributed != null && v.attributed < Math.ceil(v.deaths * ATTRIBUTED_SHARE))
    return { verified: false, reason: 'mortes gravadas que o killboard não tem' }
  if (v.deaths > Math.ceil(v.kills * DEATHS_OVER_OFFICIAL))
    return { verified: false, reason: 'mais mortes gravadas que abates no killboard' }
  return { verified: true, reason: null }
}

async function check(fight: RecordedFight, guildCache?: GuildBattlesCache): Promise<Verification> {
  const { deaths, names } = fight
  const sample = pick(deaths, DEATHS_PER_TRY, fight.seed)
  const need = confirmedNeeded(sample.length)
  const base = empty(sample.length)
  if (!sample.length) return { ...base, reason: 'nenhuma morte gravada' }
  for (const region of regionsOf(fight.server)) {
    const kb = new Killboard(region, guildCache)
    // the right region knows the fight's players, in the guild the recording saw (the same name may be
    // someone else in another region)
    const probe = sample.find((d) => d.guild) ?? (sample[0] as RecordedDeath)
    if (!(await kb.knows(probe.victim, probe.guild)) && !(probe.by && !probe.guild && (await kb.idOf(probe.by)))) continue
    // each sample death's own kill event (one event confirms one death)
    const found = new Map<RecordedDeath, KillEvent>()
    for (const d of sample) {
      const e = await confirm(kb, d, names)
      if (e && ![...found.values()].some((x) => x.EventId === e.EventId)) found.set(d, e)
    }
    const official = new Map<number, OfficialBattle>()
    for (const id of [...new Set([...found.values()].map((e) => e.BattleId).filter(Boolean))].slice(0, 5)) {
      const b = await api<OfficialBattle>(region, `/battles/${id}`)
      if (b) official.set(b.id, b)
    }
    const fromEvents = new Set(official.keys())
    // the deaths may have rolled off the players' last-10 lists: the guilds' official battles then
    const clock = clockOf(found)
    let byGuilds = false
    const fromGuilds = async () => {
      byGuilds = true
      for (const b of await guildFights(kb, fight, clock)) official.set(b.id, b)
    }
    if (found.size < need) await fromGuilds()
    // only the official battles the recorded dead died in are this fight's (its fame and kills): each death
    // goes to the closest one the victim died in, so one of the same guilds minutes before or after is left out
    const mapDeaths = () => {
      const candidates = [...official.values()]
      return new Map(deaths.map((d) => [d, battleOf(candidates, d, clock)]))
    }
    let of = mapDeaths()
    // a long fight spans several official battles the sample's events may not all name: its guilds' then
    if (!byGuilds && attributed(of) < Math.ceil(deaths.length * ATTRIBUTED_SHARE)) {
      await fromGuilds()
      of = mapDeaths()
    }
    const battles = [...official.values()].filter((b) => [...of.values()].includes(b))
    const byGuild = battles.filter((b) => !fromEvents.has(b.id)).length
    // a sample death is confirmed by its own event, or by the victim dying in one of those battles then
    const confirmed = sample.filter((d) => found.has(d) || of.get(d)).length
    const theirNames = new Set(battles.flatMap((b) => Object.values(b.players).map((p) => p.name.toLowerCase())))
    const recorders = fight.recorders ?? new Set<string>()
    const v: Verification = {
      ...base,
      region,
      confirmed,
      byGuild,
      battles: battles.map((b) => ({
        id: b.id,
        fame: b.totalFame,
        kills: b.totalKills,
        players: Object.keys(b.players).length,
        start: b.startTime,
      })),
      fame: battles.reduce((n, b) => n + b.totalFame, 0),
      kills: battles.reduce((n, b) => n + b.totalKills, 0),
      attributed: attributed(of),
      // a sign for the audit, not a gate: a recorder who fought without a kill, death or assist is not among
      // the official battle's players (2026-12-16: 1 of 15 real fights)
      recorderIn: recorders.size ? [...recorders].some((r) => theirNames.has(r)) : undefined,
      ...(fight.ours?.length ? { ours: tallyGuilds(battles, fight.ours, fight, clock) } : {}),
    }
    // deaths found but no official battle (yet), or too few of them: checked again later
    const verdict = judge({
      sample: sample.length,
      confirmed,
      battles: battles.length,
      kills: v.kills,
      deaths: deaths.length,
      attributed: v.attributed,
    })
    v.verified = verdict.verified
    v.relevant = v.fame >= MIN_FAME && v.kills >= MIN_OFFICIAL_KILLS
    v.reason = verdict.reason ?? (!v.relevant ? 'luta pequena demais no killboard (fama/abates)' : null)
    return v
  }
  return { ...base, reason: 'jogadores não encontrados no killboard' }
}

/**
 * Official battles of the fight's guilds that are this fight: overlapping its time (a few minutes of
 * clock slack), sharing enough of its players, and with its dead DYING in them at the recorded moments. A
 * guild fights several times a night with the same people: a window of minutes and shared players alone
 * took the fight before it (2026-12-02: a 00:23 fight matched the guild's 00:16 battle), and so did the
 * dead merely being there (2026-12-20: a wipe at 01:36 matched the 01:31 battle, where the same people
 * fought and some of them died, but not these deaths).
 */
/** The official battle's span meets the fight's (the recorders' clock, CLOCK_SLACK_MS each side). */
export function overlapsFight(
  fight: Pick<RecordedFight, 'start' | 'end'>,
  b: Pick<OfficialBattle, 'startTime' | 'endTime'>,
  clock: DeathClock = UNKNOWN_CLOCK,
): boolean {
  const from = Date.parse(fight.start) + clock.shift - CLOCK_SLACK_MS
  const to = Date.parse(fight.end) + clock.shift + CLOCK_SLACK_MS
  return parseTime(b.endTime) >= from && parseTime(b.startTime) <= to
}

export function sameFight(
  fight: Pick<RecordedFight, 'start' | 'end' | 'names' | 'deaths'>,
  b: OfficialBattle,
  clock: DeathClock = UNKNOWN_CLOCK,
): boolean {
  if (!overlapsFight(fight, b, clock)) return false
  const players = new Set(Object.values(b.players).map((p) => p.name.toLowerCase()))
  const shared = [...players].filter((n) => fight.names.has(n)).length
  if (shared < MIN_SHARED_PLAYERS || shared < players.size * MIN_SHARED_SHARE) return false
  const victims = new Set(fight.deaths.map((d) => d.victim.toLowerCase()))
  const died = new Set(fight.deaths.filter((d) => diedIn(b, d, clock)).map((d) => d.victim.toLowerCase()))
  return victims.size > 0 && died.size >= Math.min(MIN_CONFIRMED, victims.size)
}

async function guildFights(kb: Killboard, fight: RecordedFight, clock: DeathClock): Promise<OfficialBattle[]> {
  const out = new Map<number, OfficialBattle>()
  for (const guild of fight.guilds.slice(0, GUILDS_PER_TRY)) {
    for (const b of await kb.guildBattles(guild)) if (sameFight(fight, b, clock)) out.set(b.id, b)
    if (out.size) break
  }
  return [...out.values()]
}

/** A number in [0, 1) from a seed: the same seed, the same number. */
function unit(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/**
 * Up to `n` deaths spread over the fight, the ones with a known killer first; where in each stretch the
 * death is taken moves with the seed (each try looks at other deaths).
 */
function spread(deaths: RecordedDeath[], n: number, seed?: number): RecordedDeath[] {
  const sorted = [...deaths].sort((a, b) => Number(b.by != null) - Number(a.by != null))
  if (sorted.length <= n) return sorted
  const step = sorted.length / n
  const shift = seed == null ? 0 : unit(seed)
  return Array.from({ length: n }, (_, i) => sorted[Math.floor((i + shift) * step)] as RecordedDeath)
}

/**
 * Up to `n` deaths to look up, taken in turn from every account that recorded the fight (each account's
 * own deaths spread over the fight): one account can neither fill the sample alone nor stay out of it.
 * Deaths without accounts are one account.
 */
export function pick(deaths: RecordedDeath[], n: number, seed?: number): RecordedDeath[] {
  if (deaths.length <= n) return spread(deaths, n)
  const byAccount = new Map<string, RecordedDeath[]>()
  for (const d of deaths) for (const a of d.accounts?.length ? d.accounts : ['']) byAccount.set(a, [...(byAccount.get(a) ?? []), d])
  const queues = [...byAccount.keys()].sort().map((a, i) => spread(byAccount.get(a) ?? [], n, seed == null ? undefined : seed + i))
  const out = new Set<RecordedDeath>()
  for (let i = 0; out.size < n && queues.some((q) => i < q.length); i++)
    for (const q of queues) {
      const d = q[i]
      if (d && out.size < n) out.add(d)
    }
  // accounts with few deaths of their own leave room: the rest spread over the whole fight
  for (const d of spread(deaths, deaths.length)) if (out.size < n) out.add(d)
  return [...out]
}

/** What the reports of all its sessions say about a battle. */
async function battleFight(
  db: SupabaseClient,
  battle: { id: string; server: string | null; start_at: string; end_at: string; fight: FightLine | null },
): Promise<RecordedFight> {
  // battleFights throws on a failed read: it must not look like "no death recorded" (off the list)
  const fights = await battleFights(db, battle.id)
  const { data: uploads, error } = await db
    .from('recordings')
    .select('session_id, user_id, character')
    .in(
      'session_id',
      fights.map((f) => f.sessionId),
    )
    .limit(10_000)
  if (error) throw new Error(error.message)
  return recordedFight(battle, fights, uploads ?? [], battle.fight)
}

/** A stable number for a battle and a try (the sample's seed). */
export function seedOf(battleId: string, tries: number): number {
  let h = tries
  for (const c of battleId) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
  return h
}

/**
 * When a battle is checked next. A killboard outage keeps its tries (an all-day outage must not unlist real
 * fights) and waits longer the longer it lasts, up to OUTAGE_LIMIT_MS after this round of checks began
 * (`since`: a fight sent late or checked again gets its own time); then it gives up like an unconfirmed fight.
 */
export function nextCheck(
  v: Pick<Verification, 'verified' | 'unavailable'>,
  tries: number,
  since: string,
  now = Date.now(),
): { tries: number; verifyAt: string | null; unlist: boolean } {
  if (v.unavailable) {
    const elapsed = Math.max(0, now - Date.parse(since))
    if (elapsed > OUTAGE_LIMIT_MS) return { tries, verifyAt: null, unlist: true }
    const wait = Math.min(OUTAGE_RETRY_MAX_MS, Math.max(OUTAGE_RETRY_MIN_MS, elapsed / 8))
    return { tries, verifyAt: new Date(now + wait).toISOString(), unlist: false }
  }
  const next = tries + 1
  // the last try gives up: out of the list
  const wait = next <= RETRY_MINUTES.length ? RETRY_MINUTES[next - 1] : undefined
  return {
    tries: next,
    verifyAt: v.verified || wait == null ? null : new Date(now + wait * 60_000).toISOString(),
    unlist: !v.verified && wait == null,
  }
}

/** Two sessions' deaths of one victim farther apart than this are not taken as one when reading their clocks' offset. */
const CLOCK_PAIR_MS = SAME_DEATH_MS
/**
 * Once their clocks agree, two sessions' deaths of one victim this close are the same death: link_fight's "same
 * death" (supabase migrations, ±10 s), with no clock to read there. After the shift the same death runs within 0.2 s.
 */
export const SAME_DEATH_ALIGNED_MS = 10_000

/**
 * Every death the sessions saw, once, with the accounts that saw it. Each session's times are its recorder PC's
 * clock, seconds or minutes off the others' (2026-12-23: one 19 s behind turned 339 deaths into 556 in 30 s
 * buckets, and a recheck failed on deaths it had confirmed): the session with the most deaths sets the clock,
 * each other one is shifted by the median offset of the deaths it shares with those already in (the same victim,
 * the closest one within CLOCK_PAIR_MS), then its deaths join the closest one of the same victim within
 * SAME_DEATH_ALIGNED_MS (the same killer first), one to one: two deaths of one session are never one, so a
 * victim who died twice stays twice. A death no other session saw is kept, on the shared clock.
 */
export function mergeDeaths(sessions: { accounts: string[]; deaths: FightLine['deaths'] }[]): RecordedDeath[] {
  const out: (RecordedDeath & { t: number })[] = []
  const byVictim = new Map<string, (RecordedDeath & { t: number })[]>()
  const order = sessions
    .map((s) => ({ ...s, deaths: s.deaths.filter((d) => Number.isFinite(Date.parse(d.at))) }))
    .sort((a, b) => b.deaths.length - a.deaths.length)
  for (const s of order) {
    const mine = s.deaths.map((f) => ({ f, t: Date.parse(f.at), key: f.victim.toLowerCase() }))
    // this session's clock against the deaths already in
    const offsets: number[] = []
    for (const m of mine) {
      let best: number | null = null
      for (const d of byVictim.get(m.key) ?? []) {
        const gap = d.t - m.t
        if (Math.abs(gap) <= CLOCK_PAIR_MS && (best == null || Math.abs(gap) < Math.abs(best))) best = gap
      }
      if (best != null) offsets.push(best)
    }
    const shift = offsets.length ? median(offsets) : 0
    // the same deaths, closest first, one to one
    const pairs: { i: number; d: RecordedDeath & { t: number }; gap: number; otherKiller: boolean }[] = []
    mine.forEach((m, i) => {
      for (const d of byVictim.get(m.key) ?? []) {
        const gap = Math.abs(d.t - (m.t + shift))
        if (gap <= SAME_DEATH_ALIGNED_MS) pairs.push({ i, d, gap, otherKiller: !!m.f.by && !!d.by && !same(m.f.by, d.by) })
      }
    })
    pairs.sort((x, y) => Number(x.otherKiller) - Number(y.otherKiller) || x.gap - y.gap)
    const taken = new Set<number>()
    const joined = new Set<RecordedDeath>()
    for (const p of pairs) {
      if (taken.has(p.i) || joined.has(p.d)) continue
      taken.add(p.i)
      joined.add(p.d)
      const f = (mine[p.i] as (typeof mine)[number]).f
      p.d.accounts = [...new Set([...(p.d.accounts ?? []), ...s.accounts])]
      p.d.by ??= f.by
      p.d.guild ??= f.victimGuild || undefined
      p.d.byGuild ??= f.byGuild || undefined
    }
    mine.forEach((m, i) => {
      if (taken.has(i)) return
      const t = m.t + shift
      const d = {
        victim: m.f.victim,
        guild: m.f.victimGuild || undefined,
        by: m.f.by,
        byGuild: m.f.byGuild || undefined,
        at: new Date(t).toISOString(),
        accounts: [...s.accounts],
        t,
      }
      out.push(d)
      byVictim.set(m.key, [...(byVictim.get(m.key) ?? []), d])
    })
  }
  return out.map(({ t: _, ...d }) => d)
}

/**
 * The fight the killboard checks, from its sessions' lines: every death once, with the accounts that saw
 * it. The guilds whose official battles may confirm it are the default side's (the battle's own line,
 * `own`, when it was built), else everyone's.
 */
export function recordedFight(
  battle: { server: string | null; start_at: string; end_at: string },
  fights: { sessionId: string; fight: FightLine | null }[],
  uploads: { session_id: string; user_id: string; character?: string | null }[],
  own?: FightLine | null,
): RecordedFight {
  const names = new Set<string>()
  const guilds = new Map<string, Set<string>>()
  const countGuild = (p: FightLine['players'][number]) => {
    if (p.guild) guilds.set(p.guild, (guilds.get(p.guild) ?? new Set<string>()).add(p.name))
  }
  const seen: { accounts: string[]; deaths: FightLine['deaths'] }[] = []
  for (const { sessionId, fight: b } of fights) {
    if (!b) continue
    const accounts = [...new Set(uploads.filter((u) => u.session_id === sessionId).map((u) => u.user_id))]
    for (const p of b.players) {
      names.add(p.name.toLowerCase())
      if (!own?.players?.length) countGuild(p)
    }
    seen.push({ accounts, deaths: b.deaths ?? [] })
  }
  if (own?.players?.length) for (const p of own.players) if (p.friendly) countGuild(p)
  return {
    server: battle.server,
    start: battle.start_at,
    end: battle.end_at,
    deaths: mergeDeaths(seen),
    names,
    guilds: [...guilds.entries()].sort((x, y) => y[1].size - x[1].size).map(([g]) => g),
    ...(own?.players?.length ? { ours: [...guilds.keys()] } : {}),
    recorders: new Set(
      uploads
        .filter((u) => u.character && fights.some((f) => f.sessionId === u.session_id))
        .map((u) => (u.character as string).toLowerCase()),
    ),
  }
}

/**
 * Battles due for a killboard check. A battle is listed from the start as "not confirmed yet"; once
 * confirmed it stays listed if the official fight was relevant; if the killboard never shows it, it
 * leaves the list (still reachable by its link).
 */
export async function verifyBattles(
  db: SupabaseClient,
  limit = 3,
): Promise<{ battleId: string; v: Verification; final: boolean; recheck?: Recheck }[]> {
  const { data, error } = await db
    .from('battles')
    .select('id, server, start_at, end_at, verify_tries, verify_at, verification, fight')
    .is('verified_at', null)
    .lte('verify_tries', RETRY_MINUTES.length)
    .lte('verify_at', new Date().toISOString())
    .order('verify_at')
    .limit(limit)
  // a failed read must not look like "nothing to check" (nor a failed write like a check done)
  if (error) throw new Error(error.message)
  const out: { battleId: string; v: Verification; final: boolean; recheck?: Recheck }[] = []
  const guildCache: GuildBattlesCache = new Map()
  for (const b of data ?? []) {
    const fight = await battleFight(db, b)
    const v = await verifyFight({ ...fight, seed: seedOf(b.id as string, b.verify_tries as number) }, guildCache)
    // this round's start: kept in the verification, cleared when a session joins (linkBattles)
    const since = (b.verification as Verification | null)?.since ?? new Date().toISOString()
    const next = nextCheck(v, b.verify_tries as number, since)
    // saved only if no session joined meanwhile: linkBattles starts the checks over (verify_at = now) with
    // the new session's deaths, and a check of the old deaths must not close it (same race as the rebuild's)
    const { data: saved, error: saveError } = v.verified
      ? await db
          .from('battles')
          .update({
            verified_at: v.at,
            verification: { ...v, since, deaths: fight.deaths.length },
            listed: v.relevant,
            verify_tries: next.tries,
          })
          .eq('id', b.id)
          .eq('verify_at', b.verify_at)
          .select('id')
      : await db
          .from('battles')
          .update({
            // an outage keeps the last real try's numbers (only the round's start is added)
            verification: v.unavailable ? { ...((b.verification as Verification | null) ?? {}), since } : { ...v, since },
            verify_tries: next.tries,
            verify_at: next.verifyAt,
            ...(next.unlist ? { listed: false } : {}),
          })
          .eq('id', b.id)
          .eq('verify_at', b.verify_at)
          .select('id')
    if (saveError) throw new Error(saveError.message)
    // a session joined meanwhile: nothing saved, checked again with its deaths on the next pass
    if (!saved?.length) continue
    out.push({ battleId: b.id, v, final: v.verified || next.verifyAt == null })
  }
  // lower priority: a check again only in a pass the first checks left room in (the pass never grows past them)
  if ((data?.length ?? 0) < limit) out.push(...(await recheckBattles(db, guildCache)))
  return out
}

/** Whether a confirmed battle's check again calls the killboard: its new deaths, and the cap. */
export function planRecheck(old: Verification, deathsNow: number): { call: boolean; newDeaths: number; result?: 'skipped' | 'capped' } {
  const before = old.deaths ?? old.attributed ?? 0
  const newDeaths = Math.max(0, deathsNow - before)
  if (!recheckNeeded(newDeaths, old.attributed ?? before)) return { call: false, newDeaths, result: 'skipped' }
  if ((old.recheck?.count ?? 0) >= RECHECK_MAX) return { call: false, newDeaths, result: 'capped' }
  return { call: true, newDeaths }
}

/**
 * What a check again leaves: the seal and the list are never touched. Confirmed: the battle's numbers count every
 * session now. Not on the killboard: the first numbers stay, checked again later (the killboard lags) up to
 * RECHECK_MAX, then marked failed. Down: waits like a first check, never unlisted.
 */
export function afterRecheck(
  old: Verification,
  plan: { call: boolean; newDeaths: number; result?: 'skipped' | 'capped' },
  v: Verification | null,
  deathsNow: number,
  now = Date.now(),
): { verification: Verification; recheck: Recheck; verifyAt: string | null } {
  const at = new Date(now).toISOString()
  // `count` already holds this check (counted before the call: recheckBattles)
  const r: Recheck = old.recheck ?? { pending: true, since: at, count: 0 }
  const { newDeaths } = plan
  if (!plan.call || !v) {
    // capped: enough new deaths and no check left, they stay unconfirmed; skipped: as it was
    const unconfirmed = plan.result === 'capped' ? true : r.unconfirmed
    return { verification: old, recheck: { ...r, pending: false, newDeaths, result: plan.result, unconfirmed, at }, verifyAt: null }
  }
  if (v.unavailable) {
    const next = nextCheck(v, 0, r.since, now)
    // the killboard down uses no check (given back) and never unlists; given up after 48 h, the deaths stay unconfirmed
    const count = Math.max(0, r.count - 1)
    return next.unlist
      ? {
          verification: old,
          recheck: { ...r, pending: false, count, newDeaths, result: 'unavailable', reason: v.reason, unconfirmed: true, at },
          verifyAt: null,
        }
      : { verification: old, recheck: { ...r, pending: true, count, newDeaths, reason: v.reason, at }, verifyAt: next.verifyAt }
  }
  // the same official fight, bigger: every official battle confirmed first is still in it; another one (a bigger fight
  // at the same time) does not take over the battle's numbers
  const sameFight = old.battles.every((o) => v.battles.some((b) => b.id === o.id))
  if (v.verified && sameFight)
    return {
      // a check again never changes whether the battle is relevant for the list
      verification: { ...v, since: old.since, deaths: deathsNow, relevant: old.relevant },
      recheck: { ...r, pending: false, newDeaths, result: 'ok', reason: null, unconfirmed: false, at },
      verifyAt: null,
    }
  const wait = r.count < RECHECK_MAX ? RECHECK_RETRY_MINUTES[r.count - 1] : undefined
  const reason = v.verified ? 'outra batalha oficial' : v.reason
  return {
    verification: old,
    recheck: { ...r, pending: wait != null, newDeaths, result: 'failed', reason, unconfirmed: wait == null ? true : r.unconfirmed, at },
    verifyAt: wait != null ? new Date(now + wait * 60_000).toISOString() : null,
  }
}

/**
 * Confirmed battles a session joined later (linkBattles marks them): checked again when their new deaths pass
 * RECHECK_SHARE, at most RECHECKS_PER_PASS a pass, after the first checks, and RECHECK_MAX times a battle. The seal
 * is never taken away nor the battle unlisted here: the deaths confirmed first still are.
 */
export async function recheckBattles(
  db: SupabaseClient,
  guildCache: GuildBattlesCache = new Map(),
  limit = RECHECKS_PER_PASS,
  now = Date.now(),
): Promise<{ battleId: string; v: Verification; final: boolean; recheck: Recheck }[]> {
  const { data, error } = await db
    .from('battles')
    .select('id, server, start_at, end_at, verify_at, verification, fight')
    .not('verified_at', 'is', null)
    .eq('verification->recheck->>pending', 'true')
    .lte('verify_at', new Date(now).toISOString())
    .order('verify_at')
    .limit(limit)
  if (error) throw new Error(error.message)
  const out: { battleId: string; v: Verification; final: boolean; recheck: Recheck }[] = []
  for (const b of data ?? []) {
    const old = b.verification as Verification
    const fight = await battleFight(db, b)
    const plan = planRecheck(old, fight.deaths.length)
    let base = old
    if (plan.call) {
      // counted before the call: a check whose save is lost still counts toward RECHECK_MAX
      const prev = old.recheck as Recheck
      base = { ...old, recheck: { ...prev, count: prev.count + 1 } }
      const { data: claimed, error: claimError } = await db
        .from('battles')
        .update({ verification: base })
        .eq('id', b.id)
        .eq('verify_at', b.verify_at)
        .select('id')
      if (claimError) throw new Error(claimError.message)
      if (!claimed?.length) continue
    }
    const v = plan.call ? await verifyFight({ ...fight, seed: seedOf(b.id as string, 100 + (old.recheck?.count ?? 0)) }, guildCache) : old
    const { verification, recheck, verifyAt } = afterRecheck(base, plan, plan.call ? v : null, fight.deaths.length, now)
    const { data: saved, error: saveError } = await db
      .from('battles')
      .update({ verification: { ...verification, recheck }, ...(recheck.pending ? { verify_at: verifyAt } : {}) })
      .eq('id', b.id)
      .eq('verify_at', b.verify_at)
      .select('id')
    if (saveError) throw new Error(saveError.message)
    // a session joined meanwhile: its round starts over (linkBattles)
    if (!saved?.length) continue
    out.push({ battleId: b.id as string, v, final: !recheck.pending, recheck })
  }
  return out
}
