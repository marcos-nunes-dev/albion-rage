// What finding fights (past-fights.ts) needs of one segment: who the players are, the hits between sides
// that are not allied and the deaths, as points in time. Built event by event, so the recorder keeps the
// map being recorded's digest in memory as it records (no save nor read of its file for a search), and
// read from a file by streaming only the lines it needs (a scan never builds a whole segment in memory).
// No game data and no Electron here: it also runs in the scan's worker thread (scan-worker.ts).

import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { StringDecoder } from 'node:string_decoder'
import { createGunzip } from 'node:zlib'
import { type AlbionEvent, FALL_TOLERANCE_MS, isLethalHit, type SegmentMeta, segmentMeta, untoldDeaths, wornGear } from '@ang/albion'

export type Player = { name: string; guild: string; alliance: string }

/** A hit between two players of sides that are not allied, or a player's death. */
export interface Point {
  t: number
  /** The pair's last hit in the same second (a hit point stands for all of them). */
  until?: number
  names: string[]
  hit?: true
  death?: { victim: string; killer: string; victimGuild: string; killerGuild: string }
}

/**
 * One segment's digest, small enough to keep per file between scans. Who each object is comes from the
 * segment itself: object ids are given per map instance.
 */
export interface SegmentDigest {
  /** Its own first event: a later piece of a map starts at its pieceStart (the state it carries is older). */
  start: number
  end: number
  /** A later piece of the map before it (SegmentMeta.pieceStart): the fight's margins may cross into it. */
  piece?: true
  cluster: string | null
  recorder: string | null
  /** Each player seen (join, character): the last of the segment per name. */
  players: Player[]
  /** In time order; one point per pair of players and second for the hits (`until`: its last). */
  points: Point[]
}

/** The event types a digest reads (a file's other lines are skipped unread). */
const DIGEST_TYPES = new Set(['join', 'character', 'health', 'death', 'cluster', 'equipment'])

/** Same alliance (when both have one) or same guild (when both have one): never hurt each other. */
export function allied(a: Player, b: Player): boolean {
  if (a.alliance && b.alliance) return a.alliance === b.alliance
  return !!a.guild && a.guild === b.guild
}

export class DigestBuilder {
  private readonly byId = new Map<number, Player>()
  private readonly players = new Map<string, Player>()
  private readonly points: Point[] = []
  /** Each pair's point for the second of its last hit. */
  private readonly lastHit = new Map<string, Point>()
  private first = Number.POSITIVE_INFINITY
  private last = Number.NEGATIVE_INFINITY
  private cluster: string | null = null
  private recorder: string | null = null
  /**
   * A death with no Died (@ang/albion untoldDeaths, the analysis' own rule): the recorder gets no Died after its
   * own death. Only what it needs: lethal hits on players and when a player's gear came zeroed (both rare).
   */
  private readonly lethal: { t: number; victim: string; target: Player; killer: Player | null }[] = []
  private readonly zeroedAt = new Map<string, number[]>()
  /** Events added (the map being recorded's saves compare it). */
  events = 0

  /** `pieceStart`: a later piece of a map (its own events start there). */
  constructor(private readonly pieceStart: number | null = null) {}

  add(e: AlbionEvent): void {
    this.events++
    if (e.ts < this.first) this.first = e.ts
    if (e.ts > this.last) this.last = e.ts
    if (e.type === 'cluster') this.cluster = e.cluster
    else if (e.type === 'join' || e.type === 'character') {
      const p = { name: e.name, guild: e.guild, alliance: e.alliance }
      this.byId.set(e.objectId, p)
      this.players.delete(e.name)
      this.players.set(e.name, p)
      if (e.type === 'join') {
        this.recorder = e.name
        this.cluster ??= e.cluster ?? null
      }
    } else if (e.type === 'equipment') {
      const p = this.byId.get(e.objectId)
      if (p && !wornGear(e.equipment)) this.zeroedAt.set(p.name, [...(this.zeroedAt.get(p.name) ?? []), e.ts])
    } else if (e.type === 'health' && e.change < 0) {
      if (isLethalHit(e)) {
        const target = this.byId.get(e.target)
        if (target) this.lethal.push({ t: e.ts, victim: target.name, target, killer: this.byId.get(e.causer) ?? null })
      }
      const a = this.byId.get(e.causer)
      const b = this.byId.get(e.target)
      if (!a || !b || a.name === b.name || allied(a, b)) return
      const pair = `${a.name}\n${b.name}`
      const same = this.lastHit.get(pair)
      if (same && Math.floor(same.t / 1000) === Math.floor(e.ts / 1000)) {
        same.until = Math.max(same.until ?? same.t, e.ts)
        return
      }
      const point: Point = { t: e.ts, names: [a.name, b.name], hit: true }
      this.lastHit.set(pair, point)
      this.points.push(point)
    } else if (e.type === 'death' && e.victimName) {
      this.points.push({
        t: e.ts,
        names: [e.victimName, ...(e.killerName ? [e.killerName] : [])],
        death: { victim: e.victimName, killer: e.killerName, victimGuild: e.victimGuild, killerGuild: e.killerGuild },
      })
    }
  }

  /** The deaths no Died told, as points (never one a Died of the same player near it already has). */
  private untold(): Point[] {
    const told = (h: { t: number; victim: string }) =>
      this.points.some((p) => p.death?.victim === h.victim && Math.abs(p.t - h.t) <= FALL_TOLERANCE_MS)
    return untoldDeaths(this.lethal, this.zeroedAt, told).map(({ t, target, killer }) => {
      const by = killer && killer.name !== target.name ? killer : null
      return {
        t,
        names: [target.name, ...(by ? [by.name] : [])],
        death: { victim: target.name, killer: by?.name ?? '', victimGuild: target.guild, killerGuild: by?.guild ?? '' },
      }
    })
  }

  /** The digest so far; a written segment's meta (its map, its recorder, its times) wins over what was seen. */
  result(meta?: Pick<SegmentMeta, 'start' | 'end' | 'cluster' | 'recorder' | 'pieceStart'>): SegmentDigest {
    const pieceStart = meta ? (meta.pieceStart ?? null) : this.pieceStart
    return {
      start: pieceStart ?? meta?.start ?? this.first,
      end: meta?.end ?? this.last,
      ...(pieceStart != null ? { piece: true as const } : {}),
      cluster: meta ? meta.cluster : this.cluster,
      recorder: meta ? (meta.recorder?.name ?? null) : this.recorder,
      players: [...this.players.values()],
      points: [...this.points, ...this.untold()].sort((a, b) => a.t - b.t),
    }
  }
}

/**
 * A file that could not be read right now (gone, held by an antivirus or the indexer, no permission): not
 * a verdict on the file, so it is never kept as one; the next scan tries it again.
 */
export const UNREAD = 'unread'
/** A file's digest as read: the digest, null (not a segment: never sendable) or UNREAD (try again). */
export type DigestRead = SegmentDigest | null | typeof UNREAD

/** An error of the file system (it carries the call that failed), not of the file's content. */
const ioError = (error: unknown): boolean => typeof (error as { syscall?: unknown } | null)?.syscall === 'string'

/**
 * A segment file's digest, streamed: the meta line checked like a full read would (format, version, a
 * possible time span), then only the lines of the types a digest reads are parsed. Null when the file is
 * not a segment (it could not be sent either); UNREAD when reading it failed (tried again later).
 */
export async function readDigest(file: string): Promise<DigestRead> {
  try {
    let meta: SegmentMeta | null = null
    const b = new DigestBuilder()
    const line = (text: string) => {
      if (!meta) {
        meta = segmentMeta(text)
        return
      }
      if (!text.startsWith('{"e":')) return
      // `{"e":{"ts":…,"tick":…,"type":"health",…`: the type comes within the first few fields
      const at = text.indexOf('"type":"')
      if (at < 0 || at > 120) return
      const type = text.slice(at + 8, text.indexOf('"', at + 8))
      if (DIGEST_TYPES.has(type)) b.add((JSON.parse(text) as { e: AlbionEvent }).e)
    }
    const decoder = new StringDecoder('utf8')
    let rest = ''
    // pipeline: an error of the file (gone, locked) or of the gzip ends the read with it; piped by hand,
    // the read stream's error was never seen, the loop never ended and the thread went down
    await pipeline(createReadStream(file), createGunzip(), async (chunks: AsyncIterable<Buffer>) => {
      for await (const chunk of chunks) {
        const text = rest + decoder.write(chunk)
        let from = 0
        for (let nl = text.indexOf('\n'); nl >= 0; nl = text.indexOf('\n', from)) {
          if (nl > from) line(text.slice(from, nl))
          from = nl + 1
        }
        rest = text.slice(from)
      }
    })
    rest += decoder.end()
    if (rest.trim()) line(rest)
    return meta ? b.result(meta) : null
  } catch (error) {
    return ioError(error) ? UNREAD : null
  }
}

/** Several files' digests, one at a time (the scan's memory is one file's lines, not the folder's). */
export async function readDigests(files: string[]): Promise<DigestRead[]> {
  const out: DigestRead[] = []
  for (const file of files) out.push(await readDigest(file))
  return out
}
