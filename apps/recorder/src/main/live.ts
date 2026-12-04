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
  private recent: number[] = []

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
