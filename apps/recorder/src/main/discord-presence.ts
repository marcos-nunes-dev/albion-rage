// "Playing Albion Rage" on the player's Discord profile while they play (Discord Rich Presence), through
// the Discord app's local pipe: nothing goes over the network from here and nothing passes through our
// server. The pipe is spoken to, never listened to: the app sends the handshake and its activity, and
// reads replies only to know the handshake went through (no subscriptions, no join or spectate, nothing
// received reaches the window, the disk or a browser). The card is fixed text: no character, guild, map
// or "in a fight now", which would tell an enemy on the friends list where and when.
// The pipe is opened only while the game is being recorded; closing it clears the card on Discord's side.

import { connect as netConnect } from 'node:net'
import type { Duplex } from 'node:stream'

/** The Albion Rage application on the Discord Developer Portal (public, not a secret). */
export const DISCORD_CLIENT_ID = '1575938039149101217'
/** The card's button (a constant: never a URL from anywhere else). */
const SITE_URL = 'https://albionrage.com'
/** Discord's pipes: the first that answers (several Discord installs take the next numbers). */
const PIPES = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`)
/** Without the recording this long, the game is taken as closed (a loading screen or a quiet hideout is not). */
export const PRESENCE_HOLD_MS = 2 * 60_000
/** Discord not open (or gone): tried again after these waits, then every last one. */
export const RETRY_MS = [15_000, 30_000, 60_000, 120_000, 300_000]
/** No reply to the handshake in this long: the pipe is dropped and tried again later. */
const HANDSHAKE_TIMEOUT_MS = 5_000
/** A frame longer than this is not Discord's: the pipe is dropped before anything is kept. */
export const MAX_FRAME = 64 * 1024

export const OP = { handshake: 0, frame: 1, close: 2, ping: 3, pong: 4 } as const

/** One frame: opcode and length (little-endian int32) and the JSON. */
export function encodeFrame(op: number, body: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(body), 'utf8')
  const head = Buffer.alloc(8)
  head.writeInt32LE(op, 0)
  head.writeInt32LE(json.length, 4)
  return Buffer.concat([head, json])
}

/** Frames out of the pipe's chunks (a frame may come in pieces, or several in one chunk); null for anything not Discord's. */
export class FrameReader {
  private buf = Buffer.alloc(0)

  push(chunk: Buffer): { op: number; body: unknown }[] | null {
    if (this.buf.length + chunk.length > MAX_FRAME + 8) return null
    this.buf = Buffer.concat([this.buf, chunk])
    const out: { op: number; body: unknown }[] = []
    while (this.buf.length >= 8) {
      const op = this.buf.readInt32LE(0)
      const len = this.buf.readInt32LE(4)
      if (op < 0 || op > 4 || len < 0 || len > MAX_FRAME) return null
      if (this.buf.length < 8 + len) break
      const json = this.buf.subarray(8, 8 + len).toString('utf8')
      this.buf = this.buf.subarray(8 + len)
      try {
        out.push({ op, body: JSON.parse(json) })
      } catch {
        return null
      }
    }
    return out
  }
}

/** What the card says: the app's text, in its language. */
export interface PresenceText {
  details: string
}

/** The SET_ACTIVITY command: fixed text, the logo, the time since the game was first seen, the site. */
export function activityCommand(pid: number, since: number, text: PresenceText, nonce: string) {
  return {
    cmd: 'SET_ACTIVITY',
    nonce,
    args: {
      pid,
      activity: {
        type: 0,
        details: text.details,
        timestamps: { start: since },
        assets: { large_image: 'logo', large_text: 'Albion Rage' },
        buttons: [{ label: 'albionrage.com', url: SITE_URL }],
        instance: false,
      },
    },
  }
}

export interface PresenceOptions {
  enabled: boolean
  pid?: number
  now?: () => number
  /** Opens a pipe (tests use their own). */
  connect?: (path: string) => Duplex
}

/**
 * The card's state: on while the game is recorded (held PRESENCE_HOLD_MS through quiet moments), with
 * its start kept for the whole stretch. The controller calls update() on its heartbeat; only a change
 * touches the pipe.
 */
export class DiscordPresence {
  private enabled: boolean
  private readonly pid: number
  private readonly now: () => number
  private readonly open: (path: string) => Duplex
  /** When this stretch of play began, and when the recording was last seen; null = not playing. */
  private since: number | null = null
  private seenAt = 0
  private text: PresenceText | null = null
  private socket: Duplex | null = null
  private ready = false
  /** What Discord shows now (the JSON of the text and start), so the same card is not sent twice. */
  private sent: string | null = null
  private retry: NodeJS.Timeout | null = null
  private failures = 0
  private disposed = false
  private nonce = 0

  constructor(o: PresenceOptions) {
    this.enabled = o.enabled
    this.pid = o.pid ?? process.pid
    this.now = o.now ?? Date.now
    this.open = o.connect ?? ((path) => netConnect(path))
  }

  /** The heartbeat: is the game being recorded now, and the card's text. */
  update(recording: boolean, text: PresenceText): void {
    const now = this.now()
    if (recording) {
      this.seenAt = now
      this.since ??= now
    } else if (this.since != null && now - this.seenAt >= PRESENCE_HOLD_MS) {
      // the game closed: the next stretch tries Discord at once, whatever this one waited
      this.since = null
      this.failures = 0
    }
    this.text = text
    this.sync()
  }

  /** The switch in Configs: off clears the card at once (the pipe closes). */
  setEnabled(on: boolean): void {
    this.enabled = on
    this.failures = 0
    this.sync()
  }

  /** The app is quitting: the card goes with it. */
  dispose(): void {
    this.disposed = true
    this.close()
  }

  private get wanted(): boolean {
    return this.enabled && !this.disposed && this.since != null && this.text != null
  }

  private sync(): void {
    if (!this.wanted) {
      this.close()
      return
    }
    if (this.socket) {
      if (this.ready) this.send()
    } else if (!this.retry) this.connect(0)
  }

  /** Tries the pipes in order; none answering waits for the next retry. */
  private connect(index: number): void {
    if (!this.wanted) return
    if (index >= PIPES.length) {
      this.scheduleRetry()
      return
    }
    let socket: Duplex
    try {
      socket = this.open(PIPES[index] as string)
    } catch {
      this.connect(index + 1)
      return
    }
    const reader = new FrameReader()
    // a pipe that fails before the handshake (no Discord on this number, or something else squatting it
    // and never answering): the next number; after the handshake, a retry later
    const fail = () => {
      clearTimeout(timeout)
      socket.destroy()
      if (this.socket !== socket) return
      if (this.ready) this.lost()
      else {
        this.socket = null
        this.connect(index + 1)
      }
    }
    const timeout = setTimeout(fail, HANDSHAKE_TIMEOUT_MS)
    timeout.unref?.()
    socket.on('error', fail)
    socket.on('close', fail)
    socket.on('data', (chunk: Buffer) => {
      const frames = reader.push(chunk)
      if (!frames) {
        fail()
        return
      }
      for (const f of frames) {
        if (f.op === OP.ping) {
          // a pipe that pings and never reads would grow the write buffer: dropped
          if (socket.writableLength > MAX_FRAME) return fail()
          socket.write(encodeFrame(OP.pong, f.body))
        } else if (f.op === OP.close) return fail()
        else if (f.op === OP.frame && !this.ready && isReady(f.body)) {
          clearTimeout(timeout)
          this.ready = true
          this.failures = 0
          this.send()
        }
        // anything else Discord says (replies, errors) is not acted on
      }
    })
    this.socket = socket
    this.ready = false
    this.sent = null
    socket.write(encodeFrame(OP.handshake, { v: 1, client_id: DISCORD_CLIENT_ID }))
  }

  private send(): void {
    const socket = this.socket
    if (!socket || !this.ready || this.since == null || !this.text) return
    const key = JSON.stringify([this.since, this.text])
    if (key === this.sent) return
    this.sent = key
    socket.write(encodeFrame(OP.frame, activityCommand(this.pid, this.since, this.text, String(++this.nonce))))
  }

  /** The pipe is gone (Discord closed or restarting): tried again later, if still wanted. */
  private lost(): void {
    this.socket = null
    this.ready = false
    this.sent = null
    this.scheduleRetry()
  }

  private scheduleRetry(): void {
    if (!this.wanted || this.retry) return
    const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)] as number
    this.failures++
    this.retry = setTimeout(() => {
      this.retry = null
      if (!this.socket) this.connect(0)
    }, wait)
    this.retry.unref?.()
  }

  private close(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    const socket = this.socket
    this.socket = null
    this.ready = false
    this.sent = null
    socket?.destroy()
  }
}

/** Discord's answer to the handshake: { cmd: 'DISPATCH', evt: 'READY' }. */
function isReady(body: unknown): boolean {
  const b = body as { cmd?: unknown; evt?: unknown } | null
  return !!b && b.cmd === 'DISPATCH' && b.evt === 'READY'
}
