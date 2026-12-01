// The game's own killboard (gameinfo API) confirms a battle before the site lists it: the deaths the
// recordings saw must exist there, between the same players, at the same time. A made-up recording
// would have to match real deaths of real players, so only real fights get listed. The official
// battles they belong to also say whether the fight was relevant (fame, kills).
// The API keeps only each player's last 10 kills/deaths: verify soon after the fight.

import type { BattleReport, BattleSummary } from '@ang/analysis'
import type { SupabaseClient } from '@supabase/supabase-js'

const HOSTS = {
  americas: 'gameinfo.albiononline.com',
  europe: 'gameinfo-ams.albiononline.com',
  asia: 'gameinfo-sgp.albiononline.com',
} as const
type Region = keyof typeof HOSTS

/** A recorded death and its killboard event are the same when this close (recorder clocks drift). */
const SAME_DEATH_MS = 4 * 60_000
/** Deaths looked up per attempt (each costs 1-4 requests). */
const DEATHS_PER_TRY = 8
/** Confirmed deaths for a battle to count as verified (fewer when the recording saw fewer). */
const MIN_CONFIRMED = 2
/** Official fame (all official battles of the fight together) for a fight to be listed. */
export const MIN_FAME = 300_000
/** Official kills for a fight to be listed. */
export const MIN_OFFICIAL_KILLS = 2
/** Minutes to wait before each new try (the killboard lags a few minutes behind the game). */
const RETRY_MINUTES = [3, 5, 10, 20, 40, 60, 120, 240]

interface KillEvent {
  EventId: number
  TimeStamp: string
  BattleId: number
  Killer: { Name: string }
  Victim: { Name: string }
}

interface OfficialBattle {
  id: number
  startTime: string
  endTime: string
  totalFame: number
  totalKills: number
  players: Record<string, { name: string }>
}

export interface Verification {
  region: Region | null
  /** Recorded deaths looked up, and those the killboard confirmed. */
  checked: number
  confirmed: number
  battles: { id: number; fame: number; kills: number; players: number; start: string }[]
  fame: number
  kills: number
  /** Share of the official battles' players that the recordings also saw. */
  overlap: number
  verified: boolean
  relevant: boolean
  reason: string | null
  at: string
}

/** Albion timestamps carry 7-9 decimals; keep milliseconds so every engine parses them. */
const parseTime = (t: string) => Date.parse(t.replace(/(\.\d{3})\d*/, '$1'))
const same = (a: string, b: string | null | undefined) => b != null && a.toLowerCase() === b.toLowerCase()

/** The API limits request rates (429): one request at a time, this far apart. */
const GAP_MS = 350
let nextSlot = 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The API failed (down, slow or rate limited): the check is retried later, never judged on it. */
class KillboardDown extends Error {}

/** One GET on the API: null when it does not exist (404); throws KillboardDown when it keeps failing. */
async function api<T>(region: Region, path: string): Promise<T | null> {
  for (let i = 0; i < 4; i++) {
    const wait = nextSlot - Date.now()
    nextSlot = Math.max(Date.now(), nextSlot) + GAP_MS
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
  throw new KillboardDown(`killboard indisponível (${path.split('/')[1]})`)
}

/** The killboard region of a game server (its host name says it; Americas otherwise). */
export function regionsOf(server: string | null): Region[] {
  const first: Region = server?.includes('ams') ? 'europe' : server?.includes('sgp') ? 'asia' : 'americas'
  return [first, ...(Object.keys(HOSTS) as Region[]).filter((r) => r !== first)]
}

class Killboard {
  private ids = new Map<string, string | null>()
  constructor(readonly region: Region) {}

  /** The player's id by exact name (names are unique per region). */
  async idOf(name: string): Promise<string | null> {
    const key = name.toLowerCase()
    if (!this.ids.has(key)) {
      const found = await api<{ players?: { Id: string; Name: string }[] }>(this.region, `/search?q=${encodeURIComponent(name)}`)
      this.ids.set(key, found?.players?.find((p) => same(name, p.Name))?.Id ?? null)
    }
    return this.ids.get(key) ?? null
  }

  async events(name: string, kind: 'deaths' | 'kills'): Promise<KillEvent[]> {
    const id = await this.idOf(name)
    return id ? ((await api<KillEvent[]>(this.region, `/players/${id}/${kind}`)) ?? []) : []
  }
}

export interface RecordedDeath {
  victim: string
  by: string | null
  at: string
}

/** The killboard event of a recorded death: the victim's deaths, else the killer's kills. */
async function confirm(kb: Killboard, d: RecordedDeath, names: Set<string>): Promise<KillEvent | null> {
  const at = Date.parse(d.at)
  const near = (e: KillEvent) => Math.abs(parseTime(e.TimeStamp) - at) <= SAME_DEATH_MS
  // the last hit we saw may not be the game's killer: any player of the fight will do
  const byFight = (e: KillEvent) => same(e.Killer.Name, d.by) || names.has(e.Killer.Name.toLowerCase())
  const death = (await kb.events(d.victim, 'deaths')).find((e) => near(e) && same(d.victim, e.Victim.Name) && byFight(e))
  if (death || !d.by) return death ?? null
  return (await kb.events(d.by, 'kills')).find((e) => near(e) && same(d.victim, e.Victim.Name)) ?? null
}

/** Checks a fight's recorded deaths against the killboard, then reads the official battles they are in. */
export async function verifyFight(server: string | null, deaths: RecordedDeath[], names: Set<string>): Promise<Verification> {
  try {
    return await check(server, deaths, names)
  } catch (error) {
    if (!(error instanceof KillboardDown)) throw error
    return { ...empty(Math.min(DEATHS_PER_TRY, deaths.length)), reason: error.message }
  }
}

function empty(checked: number): Verification {
  return {
    region: null,
    checked,
    confirmed: 0,
    battles: [],
    fame: 0,
    kills: 0,
    overlap: 0,
    verified: false,
    relevant: false,
    reason: null,
    at: new Date().toISOString(),
  }
}

async function check(server: string | null, deaths: RecordedDeath[], names: Set<string>): Promise<Verification> {
  const sample = pick(deaths, DEATHS_PER_TRY)
  const need = Math.min(MIN_CONFIRMED, deaths.length)
  const base = empty(sample.length)
  if (!sample.length) return { ...base, reason: 'nenhuma morte gravada' }
  for (const region of regionsOf(server)) {
    const kb = new Killboard(region)
    // a region where none of the fight's players exists is the wrong one
    if (!(await kb.idOf(sample[0]?.victim as string)) && !(sample[0]?.by && (await kb.idOf(sample[0].by)))) continue
    const events: KillEvent[] = []
    for (const d of sample) {
      const e = await confirm(kb, d, names)
      if (e && !events.some((x) => x.EventId === e.EventId)) events.push(e)
    }
    const battleIds = [...new Set(events.map((e) => e.BattleId).filter(Boolean))].slice(0, 5)
    const official: OfficialBattle[] = []
    for (const id of battleIds) {
      const b = await api<OfficialBattle>(region, `/battles/${id}`)
      if (b) official.push(b)
    }
    const theirNames = new Set(official.flatMap((b) => Object.values(b.players).map((p) => p.name.toLowerCase())))
    const seen = [...theirNames].filter((n) => names.has(n)).length
    const v: Verification = {
      ...base,
      region,
      confirmed: events.length,
      battles: official.map((b) => ({
        id: b.id,
        fame: b.totalFame,
        kills: b.totalKills,
        players: Object.keys(b.players).length,
        start: b.startTime,
      })),
      fame: official.reduce((n, b) => n + b.totalFame, 0),
      kills: official.reduce((n, b) => n + b.totalKills, 0),
      overlap: theirNames.size ? Math.round((seen / theirNames.size) * 100) / 100 : 0,
    }
    // deaths found but no official battle (yet): checked again later
    v.verified = need > 0 && events.length >= need && official.length > 0
    v.relevant = v.fame >= MIN_FAME && v.kills >= MIN_OFFICIAL_KILLS
    v.reason = !v.verified ? 'mortes não encontradas no killboard' : !v.relevant ? 'luta pequena demais no killboard (fama/abates)' : null
    return v
  }
  return { ...base, reason: 'jogadores não encontrados no killboard' }
}

/** Up to `n` deaths spread over the fight, the ones with a known killer first. */
function pick(deaths: RecordedDeath[], n: number): RecordedDeath[] {
  const sorted = [...deaths].sort((a, b) => Number(b.by != null) - Number(a.by != null))
  if (sorted.length <= n) return sorted
  const step = sorted.length / n
  return Array.from({ length: n }, (_, i) => sorted[Math.floor(i * step)] as RecordedDeath)
}

/** The deaths and player names of a battle, from the reports of all its sessions. */
async function battleFacts(db: SupabaseClient, battleId: string): Promise<{ deaths: RecordedDeath[]; names: Set<string> }> {
  const { data } = await db.from('battle_sessions').select('battle_index, sessions(deleted_at, reports(report))').eq('battle_id', battleId)
  const deaths = new Map<string, RecordedDeath>()
  const names = new Set<string>()
  for (const link of data ?? []) {
    const s = link.sessions as unknown as { deleted_at: string | null; reports: { report: BattleReport | null } | null } | null
    if (!s || s.deleted_at) continue
    const b: BattleSummary | undefined = s.reports?.report?.battles[link.battle_index]
    if (!b) continue
    for (const p of b.players) names.add(p.name.toLowerCase())
    for (const f of b.falls ?? []) {
      if (f.type !== 'death') continue
      // the same death seen by several sessions: once
      const key = `${f.victim.toLowerCase()}|${Math.round(Date.parse(f.at) / 30_000)}`
      if (!deaths.has(key)) deaths.set(key, { victim: f.victim, by: f.by, at: f.at })
    }
  }
  return { deaths: [...deaths.values()], names }
}

/** Battles due for a killboard check: checked, listed when confirmed and relevant, retried otherwise. */
export async function verifyBattles(db: SupabaseClient, limit = 3): Promise<{ battleId: string; v: Verification; final: boolean }[]> {
  const { data } = await db
    .from('battles')
    .select('id, server, verify_tries')
    .is('verified_at', null)
    .lt('verify_tries', RETRY_MINUTES.length)
    .lte('verify_at', new Date().toISOString())
    .order('verify_at')
    .limit(limit)
  const out: { battleId: string; v: Verification; final: boolean }[] = []
  for (const b of data ?? []) {
    const { deaths, names } = await battleFacts(db, b.id)
    const v = await verifyFight(b.server, deaths, names)
    const tries = (b.verify_tries as number) + 1
    if (v.verified) {
      await db.from('battles').update({ verified_at: v.at, verification: v, listed: v.relevant, verify_tries: tries }).eq('id', b.id)
    } else {
      const wait = RETRY_MINUTES[tries]
      await db
        .from('battles')
        .update({
          verification: v,
          verify_tries: tries,
          verify_at: wait == null ? null : new Date(Date.now() + wait * 60_000).toISOString(),
        })
        .eq('id', b.id)
    }
    out.push({ battleId: b.id, v, final: v.verified || RETRY_MINUTES[tries] == null })
  }
  return out
}
