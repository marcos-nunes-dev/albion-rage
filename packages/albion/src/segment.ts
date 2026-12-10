// RecordingSegment: what one recorder captured on one map instance. It is the unit the desktop app
// uploads and the input of the analysis. Serialized as NDJSON (meta line, then events and raw
// messages), gzip applied by the caller.

import type { GameData } from '@ang/game-data'
import type { Parameters } from '@ang/protocol'
import { assignTicks, type ClockEstimate, estimateClock } from './clock'
import { fromJson, toJson } from './codec'
import { type DecodedMessage, type Direction, redecode } from './decode'
import type { AlbionEvent } from './events'
import { keepRaw, rawParams } from './privacy'
import { validateEvent } from './validate'

export const SEGMENT_FORMAT = 'ang-segment'
export const SEGMENT_VERSION = 1

/** A tick that goes back more than this means the server restarted: new instance. */
const TICK_RESET_MS = 10 * 60_000
/** Without a ChangeCluster response (login), a Join this soon after the previous one is the same map. */
const JOIN_WITHOUT_CLUSTER_GRACE_MS = 30_000

export interface Recorder {
  name: string
  guid: string | null
  objectId: number
}

export interface SegmentStats {
  messages: number
  events: number
  /** Messages per name whose decoded events failed validation. */
  anomalies: Record<string, number>
  retransmissions: number
  fragmentsDropped: number
  decodeErrors: number
}

export interface SegmentMeta {
  format: typeof SEGMENT_FORMAT
  version: typeof SEGMENT_VERSION
  recorder: Recorder | null
  appVersion: string
  gameDataVersion: string
  server: string | null
  cluster: string | null
  start: number
  end: number
  clock: ClockEstimate
  stats: SegmentStats
}

export interface RawMessage {
  ts: number
  direction: Direction
  name: string
  code: number
  params: Parameters
}

export interface RecordingSegment {
  meta: SegmentMeta
  events: AlbionEvent[]
  raw: RawMessage[]
}

export interface CaptureCounters {
  retransmissions: number
  fragmentsDropped: number
  decodeErrors: number
}

interface Draft {
  server: string | null
  cluster: string | null
  /** The character recording this stretch (a run may switch characters). */
  recorder: RecordingSegment['meta']['recorder']
  messages: number
  events: AlbionEvent[]
  raw: RawMessage[]
  anomalies: Record<string, number>
}

export interface SegmentBuilderOptions {
  /**
   * Keep the raw game messages (keepRaw) in the segments (default). The desktop app does not: they were
   * 9/10 of its memory over a session, the upload never carries them, and its capture journal (the
   * pcap) holds every byte anyway.
   */
  keepRaw?: boolean
}

/**
 * Splits a recorder's decoded messages into segments, one per map instance: a ChangeCluster
 * response (or a fresh Join) starts a new segment, as does a server tick going back in time.
 */
export class SegmentBuilder {
  /** Finished maps not handed out yet (drain). */
  private done: Draft[] = []
  private current: Draft = emptyDraft(null, null)
  private recorder: Recorder | null = null
  private server: string | null = null
  private lastClusterTs = Number.NEGATIVE_INFINITY
  private lastTick: number | null = null
  /** Last kept presence time per object (keepPresence). */
  private readonly lastPresence = new Map<number, number>()
  private readonly keepRaw: boolean

  constructor(
    private readonly gd: GameData,
    private readonly appVersion: string,
    options: SegmentBuilderOptions = {},
  ) {
    this.keepRaw = options.keepRaw ?? true
  }

  add(message: DecodedMessage): void {
    for (const event of message.events) this.route(event)
    this.current.messages++
    if (message.invalid > 0) this.current.anomalies[message.name] = (this.current.anomalies[message.name] ?? 0) + message.invalid
    if (this.keepRaw && keepRaw(message)) {
      this.current.raw.push({
        ts: message.ts,
        direction: message.direction,
        name: message.name,
        code: message.code,
        params: rawParams(message.name, message.params),
      })
    }
  }

  /** Events produced by the app itself (e.g. the caller's drop key), not decoded from the network. */
  addLocal(event: AlbionEvent): void {
    this.route(event)
  }

  /** Maps finished (a later one started) and not handed out yet by drain(). */
  get finishedMaps(): number {
    return this.done.length
  }

  /** Events of the map being recorded so far (a save skips a map that did not grow). */
  get currentEvents(): number {
    return this.current.events.length
  }

  private route(event: AlbionEvent): void {
    // The game server answer arrives after the ChangeCluster response, so it belongs to the new segment.
    if (event.type === 'gameServer') {
      this.server = event.host
      this.current.server = event.host
    }
    if (event.type === 'cluster') {
      this.startNew(event.cluster)
      this.lastClusterTs = event.ts
    }
    if (event.type === 'join') {
      this.recorder = { name: event.name, guid: event.guid, objectId: event.objectId }
      const sameLoad = event.ts - this.lastClusterTs < JOIN_WITHOUT_CLUSTER_GRACE_MS
      if (!sameLoad) this.startNew(event.cluster)
      else if (this.current.cluster == null) this.current.cluster = event.cluster
      this.current.recorder = this.recorder
    }
    if (event.tick != null && !event.tickEstimated) {
      if (this.lastTick != null && event.tick < this.lastTick - TICK_RESET_MS) this.startNew(this.current.cluster)
      this.lastTick = event.tick
    }
    if (!keepPresence(this.lastPresence, event)) return
    this.current.events.push(event)
  }

  private startNew(cluster: string | null): void {
    if (this.current.events.length) this.done.push(this.current)
    this.current = emptyDraft(this.server, cluster, this.recorder)
    this.lastTick = null
    this.lastPresence.clear()
  }

  /**
   * The finished maps (a later one started), in order, built and let go of: a finished map never changes
   * again, so the app writes it out right away and keeps nothing of it. The app kept every map of the
   * day in memory until it quit (959 MB after 8.5 h, 2026-12-10 review).
   */
  drain(): RecordingSegment[] {
    const drafts = this.done
    this.done = []
    return drafts.map((d) => this.build(d, null))
  }

  /**
   * Every map not drained yet, then the one being recorded (when it has events), which carries the
   * capture's counters. The current map stays open: the app calls this again on every save.
   */
  finish(counters: CaptureCounters): RecordingSegment[] {
    const drafts = [...this.done, this.current].filter((d) => d.events.length > 0)
    return drafts.map((draft, i) => this.build(draft, i === drafts.length - 1 ? counters : null))
  }

  private build(draft: Draft, counters: CaptureCounters | null): RecordingSegment {
    const events = [...draft.events].sort((a, b) => a.ts - b.ts)
    const clock = estimateClock(events)
    return {
      meta: {
        format: SEGMENT_FORMAT,
        version: SEGMENT_VERSION,
        // its own character (a later switch must not relabel it); before any Join, the run's
        recorder: draft.recorder ?? this.recorder,
        appVersion: this.appVersion,
        gameDataVersion: this.gd.version,
        // only a server seen for this stretch: a later map's host would keep it from merging (the
        // merge places a segment with no server by the characters it shares with the others)
        server: draft.server,
        cluster: draft.cluster,
        start: (events[0] as AlbionEvent).ts,
        end: (events.at(-1) as AlbionEvent).ts,
        clock,
        stats: {
          messages: draft.messages,
          events: events.length,
          anomalies: draft.anomalies,
          // Capture-level counters are reported once, on the last segment.
          retransmissions: counters?.retransmissions ?? 0,
          fragmentsDropped: counters?.fragmentsDropped ?? 0,
          decodeErrors: counters?.decodeErrors ?? 0,
        },
      },
      events: assignTicks(events, clock),
      // a copy: capture keeps going while a save writes this out
      raw: [...draft.raw],
    }
  }
}

function emptyDraft(server: string | null, cluster: string | null, recorder: Draft['recorder'] = null): Draft {
  return { server, cluster, recorder, messages: 0, events: [], raw: [], anomalies: {} }
}

export function serializeSegment(segment: RecordingSegment): string {
  let out = ''
  for (const chunk of serializedChunks(segment)) out += chunk
  return out
}

/**
 * serializeSegment's text in pieces of `lines` lines: a big map is written out piece by piece (into a
 * stream, the app free between pieces) instead of one string that blocked the app for seconds.
 */
export function* serializedChunks(segment: RecordingSegment, lines = 2000): Generator<string> {
  let batch: string[] = [toJson({ meta: segment.meta })]
  const flush = () => {
    const text = `${batch.join('\n')}\n`
    batch = []
    return text
  }
  for (const e of segment.events) {
    batch.push(toJson({ e }))
    if (batch.length >= lines) yield flush()
  }
  for (const r of segment.raw) {
    batch.push(toJson({ r }))
    if (batch.length >= lines) yield flush()
  }
  if (batch.length) yield flush()
}

/** At most one presence event per character in this long (see keepPresence). */
export const PRESENCE_STEP_MS = 500

/**
 * Presence (any visible character moved) comes many times a second per character and is most of a
 * recording; it only says "seen at t" (coverage, in 3 s windows): one per PRESENCE_STEP_MS is all the
 * analysis uses. Applied while recording (memory flat over hours of ZvZ) and when reading (older
 * recordings, many recordings of a fight). `last`: the last kept presence time per object.
 */
function keepPresence(last: Map<number, number>, e: AlbionEvent): boolean {
  if (e.type !== 'presence') return true
  const prev = last.get(e.objectId)
  if (prev != null && e.ts - prev < PRESENCE_STEP_MS) return false
  last.set(e.objectId, e.ts)
  return true
}

export interface ParsedSegment {
  segment: RecordingSegment
  /** Events dropped because they failed validation (uploads are never trusted). */
  rejected: number
}

/**
 * What a recorder alone has, the rest of a fight being seen by many: its own moves, skills, cooldowns
 * and signals, its identity and clock, who is who, and the falls. A fight with many recorders gets
 * the whole recording of a few and this light copy of the others (the app sends it, the worker keeps
 * it when over its memory budget).
 */
export const LIGHT_EVENT_TYPES: ReadonlySet<string> = new Set([
  'selfMove',
  'selfCast',
  'cooldown',
  'join',
  'cluster',
  'gameServer',
  'signal',
  'timeSync',
  'character',
  'equipment',
  'party',
  'death',
  'kill',
  'knockdown',
])

export function lightSegment(segment: RecordingSegment): RecordingSegment {
  return { ...segment, events: segment.events.filter((e) => LIGHT_EVENT_TYPES.has(e.type)), raw: [] }
}

/** A segment covers minutes of play: hours in one file is not a recording. */
const MAX_SEGMENT_MS = 6 * 3600_000
/** A recording with this many invalid events (and this share of them) was edited: refused whole. */
const IMPLAUSIBLE_MIN = 50
const IMPLAUSIBLE_SHARE = 0.05

/**
 * Reads (and re-validates) a saved segment. Its `raw` keeps only the messages of the re-decoded types
 * (REDECODED); the events are what the analysis reads.
 */
export function parseSegment(text: string, gd: GameData): ParsedSegment {
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  const head = fromJson<{ meta?: SegmentMeta }>(lines[0] ?? '{}')
  const meta = head.meta
  if (meta?.format !== SEGMENT_FORMAT) throw new Error('não é um segmento ang-segment')
  if (meta.version !== SEGMENT_VERSION) throw new Error(`versão de segmento não suportada: ${meta.version}`)
  // the app writes its events in time order between meta.start and meta.end: anything else was edited by hand
  if (!Number.isFinite(meta.start) || !Number.isFinite(meta.end) || meta.end < meta.start || meta.end - meta.start > MAX_SEGMENT_MS)
    throw new Error('segmento com horário impossível')

  const events: AlbionEvent[] = []
  const raw: RawMessage[] = []
  let rejected = 0
  let total = 0
  let lastTs = meta.start
  const lastPresence = new Map<number, number>()
  for (const line of lines.slice(1)) {
    // raw messages are read only for the decoders fixed since (REDECODED): the rest were 4/5 of a read
    // segment's memory and a good part of its parse time, for nothing
    if (line.startsWith('{"r":') && !REDECODED_LINE.test(line)) continue
    // decoded events are plain JSON (numbers, strings, arrays): the codec's reviver, which restores the
    // raw messages' buffers and bigints, made reading a big fight ~4x slower for nothing
    const item = (line.startsWith('{"r":') ? fromJson(line) : JSON.parse(line)) as { e?: AlbionEvent; r?: RawMessage }
    if (item.e) {
      total++
      const ts = item.e.ts
      if (!Number.isFinite(ts) || ts < meta.start || ts > meta.end || ts < lastTs) {
        rejected++
        continue
      }
      lastTs = ts
      if (validateEvent(item.e, gd) !== null) {
        rejected++
        continue
      }
      if (keepPresence(lastPresence, item.e)) events.push(item.e)
    } else if (item.r) raw.push(item.r)
  }
  if (rejected > IMPLAUSIBLE_MIN && rejected > total * IMPLAUSIBLE_SHARE) throw new Error('segmento com eventos inválidos demais')
  return { segment: { meta, events: withFixedDecoders(events, raw, gd), raw }, rejected }
}

/**
 * Event types whose decoder was fixed after apps had recorded with the old one: rebuilt from the
 * segment's raw messages, so old recordings are read right too. (Mounted: mount vs dismount, 2026-11-29.)
 */
const REDECODED: Record<string, AlbionEvent['type']> = { Mounted: 'mounted' }
/** A raw message line of one of those (the only raw lines read). */
const REDECODED_LINE = new RegExp(`"name":"(?:${Object.keys(REDECODED).join('|')})"`)

function withFixedDecoders(events: AlbionEvent[], raw: RawMessage[], gd: GameData): AlbionEvent[] {
  let out = events
  for (const [name, type] of Object.entries(REDECODED)) {
    const messages = raw.filter((r) => r.name === name)
    if (!messages.length) continue
    const fixed = messages.flatMap((r) => redecode(r.direction, r.name, r.params, r.ts)).filter((e) => validateEvent(e, gd) === null)
    out = [...out.filter((e) => e.type !== type), ...fixed].sort((a, b) => a.ts - b.ts)
  }
  return out
}
