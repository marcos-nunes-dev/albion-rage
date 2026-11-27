// What the app knows right now from the live capture: who I am (character, guild, alliance — straight
// from the game server, so nobody can claim to be someone else), which map, whether there is combat,
// which guild/alliance members are on screen, and whether the decoders still fit the game (patch).

import type { DecodedMessage } from '@ang/albion'
import type { LocalStatus } from '@ang/session'

export interface Identity {
  name: string
  guild: string
  alliance: string
}

/** A player counts as "on screen" for this long after the last event about them. */
const SEEN_MS = 60_000
/** Rolling window of decoded messages used for the anomaly rate. */
const WINDOW = 500
/** More than this share of messages failing validation = the game changed: data would be garbage. */
const OUTDATED_RATE = 0.2
/** No game packet for this long = not capturing the game. */
export const PACKET_TIMEOUT_MS = 30_000

export class LiveTracker {
  identity: Identity | null = null
  cluster: string | null = null
  lastPacketAt: number | null = null
  lastCombatAt: number | null = null
  private readonly players = new Map<number, Identity>()
  private readonly seen = new Map<string, { at: number; who: Identity }>()
  private recent: number[] = []
  /** Called for each of my own skill uses (slot index), e.g. to show the caller's drop call. */
  onSelfCast: ((slot: number) => void) | null = null

  constructor(private readonly now: () => number = Date.now) {}

  onDatagram(): void {
    this.lastPacketAt = this.now()
  }

  onMessage(m: DecodedMessage): void {
    this.recent.push(m.invalid > 0 ? 1 : 0)
    if (this.recent.length > WINDOW) this.recent = this.recent.slice(-WINDOW)
    const now = this.now()
    for (const e of m.events) {
      switch (e.type) {
        case 'join':
          this.identity = { name: e.name, guild: e.guild, alliance: e.alliance }
          this.cluster = e.cluster ?? this.cluster
          this.players.set(e.objectId, this.identity)
          break
        case 'cluster':
          this.cluster = e.cluster
          this.players.clear()
          break
        case 'character': {
          const who = { name: e.name, guild: e.guild, alliance: e.alliance }
          this.players.set(e.objectId, who)
          this.seen.set(e.name, { at: now, who })
          break
        }
        case 'presence': {
          const who = this.players.get(e.objectId)
          if (who) this.seen.set(who.name, { at: now, who })
          break
        }
        case 'selfCast':
          this.onSelfCast?.(e.slot)
          break
        case 'leave':
          this.players.delete(e.objectId)
          break
        case 'health': {
          const causer = this.players.get(e.causer)
          const target = this.players.get(e.target)
          if (e.change < 0 && causer && target && hostile(causer, target)) this.lastCombatAt = now
          break
        }
        default:
          break
      }
    }
  }

  /** Members of my guild (or alliance) on screen now, without me. */
  seenMembers(scope: 'guild' | 'alliance'): string[] {
    const me = this.identity
    if (!me) return []
    const now = this.now()
    const out: string[] = []
    for (const [name, { at, who }] of this.seen) {
      if (now - at > SEEN_MS) {
        this.seen.delete(name)
        continue
      }
      if (name === me.name) continue
      if (scope === 'guild' ? who.guild !== '' && who.guild === me.guild : who.alliance !== '' && who.alliance === me.alliance)
        out.push(name)
    }
    return out.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }

  anomalyRate(): number {
    if (this.recent.length < 100) return 0
    return this.recent.reduce((a, b) => a + b, 0) / this.recent.length
  }

  status(o: { captureError: boolean; gameRunning: boolean }): LocalStatus {
    if (o.captureError) return 'noCapture'
    if (this.anomalyRate() > OUTDATED_RATE) return 'outdated'
    if (this.lastPacketAt != null && this.now() - this.lastPacketAt < PACKET_TIMEOUT_MS) return 'recording'
    return o.gameRunning ? 'noTraffic' : 'outOfGame'
  }
}

function hostile(a: Identity, b: Identity): boolean {
  if (a.alliance && a.alliance === b.alliance) return false
  if (a.guild && a.guild === b.guild) return false
  return true
}
