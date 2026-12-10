// What the app knows right now from the live capture: who I am (character, guild, alliance — straight
// from the game server, so nobody can claim to be someone else), which map, whether there is combat,
// and whether the decoders still fit the game (patch).

import type { DecodedMessage } from '@ang/albion'
import type { LocalStatus } from '@ang/session'

export interface Identity {
  name: string
  guild: string
  alliance: string
}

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
  /** The last WINDOW messages (1 = failed validation), in a ring, and how many of them failed. */
  private readonly recent = new Uint8Array(WINDOW)
  private seen = 0
  private failed = 0

  constructor(private readonly now: () => number = Date.now) {}

  onDatagram(): void {
    this.lastPacketAt = this.now()
  }

  onMessage(m: DecodedMessage): void {
    // a ring: the rate was a slice of the last 500 copied on every message
    const slot = this.seen % WINDOW
    const bad = m.invalid > 0 ? 1 : 0
    this.failed += bad - (this.recent[slot] as number)
    this.recent[slot] = bad
    this.seen++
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
        case 'character':
          this.players.set(e.objectId, { name: e.name, guild: e.guild, alliance: e.alliance })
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

  anomalyRate(): number {
    const n = Math.min(this.seen, WINDOW)
    if (n < 100) return 0
    return this.failed / n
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
