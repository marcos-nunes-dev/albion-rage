// Consolidates segments from several recorders into battles (one per map instance) with every
// event once. Each recorder sees what is on their screen; the battle is the union.
//
// Dedup rule: every event gets an identity key (who, what, which spell, cast seq…) and a time
// tolerance. Occurrences of a key from different recorders within the tolerance are the same event;
// two occurrences from the SAME recorder are always distinct (a spell can really hit twice). So the
// merged multiplicity of a key is the max over recorders, not the sum.

import { type AlbionEvent, LIGHT_EVENT_TYPES, median, type RecordingSegment } from '@ang/albion'
import { firstAt } from './util'

/** Ticks a recorder estimated from its own clock can drift by the network jitter. */
const ESTIMATED_TOLERANCE_MS = 250
/**
 * Deaths, kills and knockdowns carry no server tick: theirs comes from the recorder's clock, off by its
 * latency at that moment (a lag spike in a ZvZ is well over 250 ms). A player cannot fall twice this
 * close together, so the same fall seen by two recorders is matched within it.
 */
export const FALL_TOLERANCE_MS = 4000
const FALLS = new Set<AlbionEvent['type']>(['death', 'kill', 'knockdown'])
/**
 * A cast with a server sequence number (CastHit/CastSpell…, seq > 0) is unique per caster for far longer
 * than a lag spike: matched within this when its tick is estimated (seq 0 and areas keep the jitter).
 */
const SEQ_CAST_TOLERANCE_MS = 2000
/**
 * The same event (one key) this many times inside one window is no game's (a crafted recording: thousands of one cast
 * at one tick): the match looks no further, so merging stays linear (2026-12-19 security review).
 */
const MATCH_SCAN = 512
const toleranceOf = (e: AlbionEvent) =>
  FALLS.has(e.type) ? FALL_TOLERANCE_MS : e.type === 'cast' && (e.seq ?? 0) > 0 ? SEQ_CAST_TOLERANCE_MS : ESTIMATED_TOLERANCE_MS
/**
 * Segments of the same server+cluster more than this apart (server ticks) are different visits: a real
 * session showed one player crossing the same map 6 times in 30 min, which merged into one "fight".
 * Recorders of the same fight overlap, and a ZvZ that comes back to the map within 2 min stays one.
 */
const INSTANCE_GAP_MS = 2 * 60_000

export type MergedEvent = AlbionEvent & {
  /** Server tick (ms): the battle timeline. */
  t: number
  /** Recorders that saw the event (index into Battle.recorders). */
  seenBy: number[]
}

export interface BattleRecorder {
  name: string
  guid: string | null
  /** Object id of the recorder's character in this instance (null for pre-Join segments). */
  objectId: number | null
  segments: number
  /**
   * The account that uploaded its segments (the server's record, never the file's own say), when known: with
   * the character's name, the recorder's identity. Absent: a local reading (the CLI) or older data.
   */
  account?: string
  /**
   * Every segment of it was a light copy (@ang/albion lightSegment: its own moves, skills and the falls,
   * nothing about the others): it does not see itself, nor anyone, the whole fight. Absent: whole.
   */
  light?: boolean
}

/**
 * Events that tell how things stand, not that anything happened: the map and server, who is who and their gear,
 * a mount, a mob, a party, a clock sample, someone out of sight. The game sends them on joining a map or meeting
 * someone, and the app's file carries them over at the top of a fight it sends (Battle.start skips them).
 */
export const STATE_EVENT_TYPES: ReadonlySet<string> = new Set([
  'join',
  'cluster',
  'gameServer',
  'timeSync',
  'party',
  'character',
  'equipment',
  'leave',
  'mob',
  'mounted',
])

/** A light copy of a recording (the app's, or the worker's over its budget): only the types it keeps. */
export const isLightSegment = (s: RecordingSegment): boolean =>
  s.raw.length === 0 && s.events.length > 0 && s.events.every((e) => LIGHT_EVENT_TYPES.has(e.type))

export interface Battle {
  server: string | null
  cluster: string | null
  recorders: BattleRecorder[]
  events: MergedEvent[]
  /** ts - t for display (median over recorders). */
  clockOffset: number
  /** The stay's first happening: never a state event (STATE_EVENT_TYPES) sent before it. */
  start: number
  end: number
  /** Recorder-only events (own moves and key presses), by recorder index. */
  own: Map<number, MergedEvent[]>
  stats: { inputEvents: number; mergedEvents: number; corroborated: number }
}

/** The account that uploaded a segment (the server's record), when known. */
export type AccountOf = (segment: RecordingSegment) => string | null | undefined

/** A recorder's cast request is answered by its CastSpell within this window (capture clock). */
const SELF_CAST_BEFORE_MS = 200
const SELF_CAST_AFTER_MS = 1500
const SELF_CAST_MIN_MATCHES = 3

const OWN_TYPES = new Set<AlbionEvent['type']>(['selfMove', 'selfCast', 'cooldown', 'join', 'cluster', 'gameServer', 'signal'])

export function mergeSegments(segments: RecordingSegment[], accountOf: AccountOf = () => null): Battle[] {
  return segmentInstances(segments).map((instance) => mergeInstance(instance, accountOf))
}

/** The segments of each map instance, as mergeSegments groups them (one list per battle, same order). */
export function segmentInstances(segments: RecordingSegment[]): RecordingSegment[][] {
  return groupInstances(segments.filter((s) => s.meta.clock.offset != null))
}

function groupInstances(segments: RecordingSegment[]): RecordingSegment[][] {
  type Group = { key: string; segments: RecordingSegment[]; min: number; max: number }
  const groups: Group[] = []
  const overlaps = (g: Group, min: number, max: number) => min <= g.max + INSTANCE_GAP_MS && max >= g.min - INSTANCE_GAP_MS
  const add = (g: Group, segment: RecordingSegment, min: number, max: number) => {
    g.segments.push(segment)
    g.min = Math.min(g.min, min)
    g.max = Math.max(g.max, max)
  }
  // server-tick order: a PC clock that is off must not decide which fight a segment belongs to
  const ordered = segments.map((s) => ({ s, range: tickRange(s) })).sort((a, b) => a.range[0] - b.range[0])
  const unplaced: typeof ordered = []
  for (const { s: segment, range } of ordered) {
    const [min, max] = range
    if (segment.meta.server == null || segment.meta.cluster == null) {
      unplaced.push({ s: segment, range })
      continue
    }
    const key = `${segment.meta.server}|${segment.meta.cluster}`
    const group = groups.find((g) => g.key === key && overlaps(g, min, max) && coherent(g.segments, segment))
    if (group) add(group, segment, min, max)
    else groups.push({ key, segments: [segment], min, max })
  }
  // A recorder that started inside the map knows neither: it joins the fight its objects belong to
  // (same time, the same characters under the same ids), else stands alone.
  for (const { s: segment, range } of unplaced) {
    const [min, max] = range
    const group = groups.find((g) => overlaps(g, min, max) && sameObjects(g.segments, segment))
    if (group) add(group, segment, min, max)
    else groups.push({ key: `${segment.meta.server}|${segment.meta.cluster}`, segments: [segment], min, max })
  }
  return groups.map((g) => g.segments)
}

/** Strong evidence that a segment with no known map saw the group's instance: 5+ shared characters, none conflicting. */
function sameObjects(group: RecordingSegment[], candidate: RecordingSegment): boolean {
  const names = new Map<number, string>()
  for (const s of group) for (const e of s.events) if (e.type === 'character') names.set(e.objectId, e.name)
  const shared = new Set<number>()
  for (const e of candidate.events) {
    if (e.type !== 'character') continue
    const known = names.get(e.objectId)
    if (known === undefined) continue
    if (known !== e.name) return false
    shared.add(e.objectId)
  }
  return shared.size >= 5
}

function tickRange(segment: RecordingSegment): [number, number] {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const e of segment.events) {
    if (e.tick == null) continue
    if (e.tick < min) min = e.tick
    if (e.tick > max) max = e.tick
  }
  return [min, max]
}

/** Same instance => the same object id names the same character for every recorder. */
function coherent(group: RecordingSegment[], candidate: RecordingSegment): boolean {
  const names = new Map<number, string>()
  for (const s of group) for (const e of s.events) if (e.type === 'character') names.set(e.objectId, e.name)
  let shared = 0
  let conflicts = 0
  for (const e of candidate.events) {
    if (e.type !== 'character') continue
    const known = names.get(e.objectId)
    if (known === undefined) continue
    shared++
    if (known !== e.name) conflicts++
  }
  return shared === 0 || conflicts / shared < 0.2
}

/**
 * The recorder's own object id. From its Join; a session opened inside the map has none (real session,
 * 2026-11-29), so then from its key presses: the caster whose CastSpell follows the recorder's own cast
 * requests (116 of 117 on that session).
 */
function selfObjectId(events: AlbionEvent[]): number | null {
  const join = events.find((e) => e.type === 'join')
  if (join?.type === 'join') return join.objectId
  const presses = events.filter((e) => e.type === 'selfCast').sort((a, b) => a.ts - b.ts)
  const casts = events.filter((e) => e.type === 'cast' && e.kind === 'spell').sort((a, b) => a.ts - b.ts)
  const votes = new Map<number, number>()
  let from = 0
  for (const press of presses) {
    if (press.type !== 'selfCast') continue
    while (from < casts.length && (casts[from] as AlbionEvent).ts < press.ts - SELF_CAST_BEFORE_MS) from++
    const casters = new Set<number>()
    for (let i = from; i < casts.length; i++) {
      const c = casts[i] as AlbionEvent
      if (c.ts > press.ts + SELF_CAST_AFTER_MS) break
      if (c.type === 'cast' && c.spell === press.spell) casters.add(c.caster)
    }
    for (const caster of casters) votes.set(caster, (votes.get(caster) ?? 0) + 1)
  }
  const [best, second] = [...votes].sort((a, b) => b[1] - a[1])
  if (!best || best[1] < SELF_CAST_MIN_MATCHES || best[1] < 2 * (second?.[1] ?? 0)) return null
  return best[0]
}

/** The one recorder every segment without a recorder name (and no known account) goes to. */
const UNNAMED_RECORDER = 'gravador sem nome'

function mergeInstance(segments: RecordingSegment[], accountOf: AccountOf): Battle {
  const recorders: BattleRecorder[] = []
  // A recorder is the character recording (its name) under the account that uploaded it, when the server knows
  // it: two characters of one account are two recorders (each sees its own part of the fight), one character
  // sent by two accounts too. A local reading (no accounts) goes by the name. Segments without a name are one
  // recorder per account, never a new one each.
  const byKey = new Map<string, number>()
  const recorderIndex = (s: RecordingSegment): number => {
    const account = accountOf(s) ?? undefined
    const name = s.meta.recorder?.name ?? null
    const key = JSON.stringify([account ?? null, name])
    let i = byKey.get(key) ?? -1
    if (i < 0) {
      recorders.push({
        name: name ?? (account != null ? `gravador ${recorders.length + 1}` : UNNAMED_RECORDER),
        guid: s.meta.recorder?.guid ?? null,
        objectId: null,
        segments: 0,
        ...(account != null ? { account } : {}),
      })
      i = recorders.length - 1
      byKey.set(key, i)
    }
    const recorder = recorders[i] as BattleRecorder
    recorder.objectId ??= selfObjectId(s.events)
    // light only while every segment of it is
    if (isLightSegment(s) && (recorder.segments === 0 || recorder.light)) recorder.light = true
    else delete recorder.light
    recorder.segments++
    return i
  }

  const clusters = new Map<string, Occurrence[]>()
  const own = new Map<number, MergedEvent[]>()
  let inputEvents = 0

  // Process every recorder's events interleaved in server-tick order: matches are then found near the
  // end of each key's list and inserts are (almost always) appends, keeping the merge ~linear.
  // seg: the segment an event came from. A recorder's segments may overlap (the same stretch uploaded
  // again, an autosave and a final save): an event matches only occurrences no event of ITS segment
  // took, so overlapping segments of one recorder collapse like two recorders do, while two equal
  // events inside one segment stay two.
  const stream: { r: number; seg: number; event: AlbionEvent & { tick: number } }[] = []
  segments.forEach((segment, seg) => {
    const r = recorderIndex(segment)
    for (const event of segment.events) if (event.tick != null) stream.push({ r, seg, event: event as AlbionEvent & { tick: number } })
  })
  stream.sort((a, b) => a.event.tick - b.event.tick)
  // the recorder's own events (its moves, casts, key signals): the same one from overlapping segments once
  const ownSeen = new Map<number, Map<string, number>>()

  for (const { r, seg, event } of stream) {
    inputEvents++
    if (OWN_TYPES.has(event.type)) {
      const seen = ownSeen.get(r) ?? new Map<string, number>()
      ownSeen.set(r, seen)
      // keyed on the capture time, not the tick: two saves of one stretch estimate ticks a few ms apart
      const { tick: _tick, tickEstimated: _estimated, ...content } = event as AlbionEvent & { tickEstimated?: boolean }
      const key = JSON.stringify(content)
      const from = seen.get(key)
      if (from !== undefined && from !== seg) continue
      seen.set(key, seg)
      const list = own.get(r) ?? []
      list.push({ ...event, t: event.tick, seenBy: [r] })
      own.set(r, list)
      continue
    }
    const key = identity(event)
    const tick = event.tick
    let candidates = clusters.get(key)
    if (!candidates) {
      candidates = []
      clusters.set(key, candidates)
    }
    // Same event seen by another recorder: same key, close in time, not already taken by this recorder.
    // Exact ticks must match exactly; when EITHER side's tick is estimated, ±250 ms. Candidates are
    // kept sorted by t, so only that window is scanned.
    let match: Occurrence | undefined
    let matchIndex = -1
    const window = toleranceOf(event)
    const first = firstAt(candidates, tick - window)
    for (let i = first; i < candidates.length && i - first < MATCH_SCAN; i++) {
      const c = candidates[i] as Occurrence
      if (c.t > tick + window) break
      const tolerance = event.tickEstimated || c.event.tickEstimated ? window : 0
      if (Math.abs(c.t - tick) <= tolerance && !c.segs.has(seg)) {
        match = c
        matchIndex = i
        break
      }
    }
    if (match) {
      match.seenBy.add(r)
      match.segs.add(seg)
      // Prefer a real tick over an estimated one (and keep the list sorted by t).
      if (!event.tickEstimated && match.event.tickEstimated) {
        candidates.splice(matchIndex, 1)
        match.event = event
        match.t = tick
        candidates.splice(firstAt(candidates, tick), 0, match)
      }
    } else {
      candidates.splice(firstAt(candidates, tick), 0, { t: tick, event, seenBy: new Set([r]), segs: new Set([seg]) })
    }
  }

  const events: MergedEvent[] = []
  let corroborated = 0
  for (const list of clusters.values()) {
    for (const c of list) {
      if (c.seenBy.size > 1) corroborated++
      events.push({ ...c.event, t: c.t, seenBy: [...c.seenBy].sort() })
    }
  }
  events.sort((a, b) => a.t - b.t || a.ts - b.ts)

  const known = segments.find((s) => s.meta.server != null && s.meta.cluster != null) ?? (segments[0] as RecordingSegment)
  // the stay starts at its first happening, never at a state the game sent: a recording sent from the app's local
  // file opens with the map's state as it stood (who is who, gear, mounts), ticks up to ~10 min before anything
  // happened (2026-12-28 audit: "Fase 1 aos 10:39" in a 1:30 fight). Only state: the first event, as before.
  const first = events.find((e) => !STATE_EVENT_TYPES.has(e.type)) ?? events[0]
  return {
    server: known.meta.server,
    cluster: known.meta.cluster,
    recorders,
    events,
    clockOffset: median(segments.map((s) => s.meta.clock.offset as number)),
    start: first?.t ?? 0,
    end: events.at(-1)?.t ?? 0,
    own,
    stats: { inputEvents, mergedEvents: events.length, corroborated },
  }
}

interface Occurrence {
  t: number
  event: AlbionEvent
  /** Recorders that saw it. */
  seenBy: Set<number>
  /** Segments that saw it (a recorder's segments may overlap). */
  segs: Set<number>
}

/** Identity of an event across recorders (time handled separately). */
function identity(e: AlbionEvent): string {
  switch (e.type) {
    case 'health':
      return `h|${e.target}|${e.causer}|${e.spell}|${e.change.toFixed(1)}|${e.effectOrigin}`
    case 'cast':
      // CastHit/CastSpell/CastStart/CastFinished of one cast share (caster, seq); seq 0 = sub-effect.
      // Areas have no seq: their position tells two areas of the same spell apart.
      if (e.kind === 'area' && e.target) return `c|area|${e.caster}|${e.spell}|${Math.round(e.target[0])},${Math.round(e.target[1])}`
      return `c|${e.kind}|${e.caster}|${e.spell}|${e.seq ?? '-'}|${e.targetObject ?? '-'}`
    case 'forcedMovement':
      return `fm|${e.objectId}|${e.spell}|${e.endTick}`
    case 'character':
      return `ch|${e.objectId}|${e.name}`
    case 'equipment':
      return `eq|${e.objectId}|${e.equipment.join(',')}`
    case 'effects':
      return `ef|${e.objectId}|${e.spells.join(',')}`
    case 'kill':
      return `k|${e.killer}|${e.victim}`
    case 'death':
      return `d|${e.victim}|${e.killer}`
    case 'knockdown':
      return `kd|${e.victim}|${e.by}`
    case 'loot':
      return `l|${e.looter}|${e.from}|${e.item}|${e.quantity}`
    case 'party':
      return `pa|${e.kind}|${e.names.join(',')}|${e.guids.join(',')}`
    case 'presence':
    case 'leave':
    case 'mounted':
    case 'mob':
      return `${e.type}|${e.objectId}`
    case 'hitPoints':
      return `hp|${e.objectId}|${e.current}|${e.max}`
    case 'attack':
      return `a|${e.attacker}|${e.target}`
    case 'timeSync':
      return 'ts'
    default:
      return e.type
  }
}
