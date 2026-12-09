// Photon (UDP) command layer: headers, reliable/unreliable commands and fragment
// reassembly. Message payloads are handed to the Protocol18 deserializer.
// Based on ao-loot-logger's photon-parser and StatisticsAnalysisTool's PhotonParser.cs.

import {
  type EventData,
  eventData,
  type OperationRequest,
  type OperationResponse,
  operationRequest,
  operationResponse,
  Reader,
} from './protocol18'

const PHOTON_HEADER_LENGTH = 12
const COMMAND_HEADER_LENGTH = 12
const FRAGMENT_HEADER_LENGTH = 20
const FRAGMENT_TIMEOUT_MS = 15_000
const MAX_FRAGMENTED_LENGTH = 16 * 1024 * 1024
/**
 * Fragmented messages being assembled at once, and their bytes: each new one allocates its whole length on
 * its first fragment, so without a bound a few small datagrams could ask for gigabytes (the game has a
 * handful at a time).
 */
const MAX_PENDING_FRAGMENTS = 64
const MAX_PENDING_FRAGMENT_BYTES = 64 * 1024 * 1024

const FLAG_ENCRYPTED = 0x01
const FLAG_CRC = 0xcc

const COMMAND = {
  SEND_RELIABLE: 6,
  SEND_UNRELIABLE: 7,
  SEND_FRAGMENT: 8,
} as const

const MESSAGE = {
  OPERATION_REQUEST: 2,
  OPERATION_RESPONSE: 3,
  EVENT: 4,
} as const

/** Per-datagram context supplied by the capture layer and passed through to handlers. */
export interface PacketMeta {
  /** Capture time, milliseconds since epoch. */
  ts: number
  fromServer?: boolean
  /** Connection identity (e.g. "src:port>dst:port"). Scopes reliable sequence numbers and fragments. */
  connection?: string
}

export interface PhotonHandlers {
  onEvent?(event: EventData, meta: PacketMeta): void
  onRequest?(request: OperationRequest, meta: PacketMeta): void
  onResponse?(response: OperationResponse, meta: PacketMeta): void
  onDecodeError?(error: unknown, message: Buffer, meta: PacketMeta): void
}

export interface PhotonStats {
  packets: number
  /** Reliable commands seen again (resent after packet loss, or captured on two interfaces) and skipped. */
  retransmissions: number
  encryptedPackets: number
  encryptedMessages: number
  messages: number
  decodeErrors: number
  fragmentsCompleted: number
  fragmentsDropped: number
}

const RELIABLE_WINDOW = 4096
const RELIABLE_RESET_GAP = 100_000

interface ReliableWindow {
  highest: number
  seen: Set<number>
}

interface FragmentAssembly {
  totalLength: number
  fragmentCount: number
  payload: Buffer
  received: Set<number>
  lastSeen: number
}

export class PhotonParser {
  readonly stats: PhotonStats = {
    packets: 0,
    retransmissions: 0,
    encryptedPackets: 0,
    encryptedMessages: 0,
    messages: 0,
    decodeErrors: 0,
    fragmentsCompleted: 0,
    fragmentsDropped: 0,
  }

  private readonly pendingFragments = new Map<string, FragmentAssembly>()
  private pendingFragmentBytes = 0
  private readonly reliable = new Map<string, ReliableWindow>()

  constructor(private readonly handlers: PhotonHandlers = {}) {}

  /** A UDP payload may contain several concatenated Photon packets. */
  handlePayload(payload: Buffer, meta: PacketMeta): void {
    let offset = 0
    while (offset < payload.length) {
      const length = packetLength(payload, offset)
      if (length <= 0) return
      this.handlePacket(payload.subarray(offset, offset + length), meta)
      offset += length
    }
  }

  private handlePacket(buf: Buffer, meta: PacketMeta): void {
    if (buf.length < PHOTON_HEADER_LENGTH) return
    this.stats.packets++
    this.expireFragments(meta.ts)

    const peerId = buf.readUInt16BE(0)
    const flags = buf[2]
    const commandCount = buf[3] as number
    const challenge = buf.readInt32BE(8)
    let offset = PHOTON_HEADER_LENGTH

    if (flags === FLAG_ENCRYPTED) {
      this.stats.encryptedPackets++
      return
    }
    if (flags === FLAG_CRC) offset += 4

    for (let i = 0; i < commandCount; i++) {
      if (offset + COMMAND_HEADER_LENGTH > buf.length) return

      const commandType = buf[offset]
      const channelId = buf[offset + 1]
      const commandLength = buf.readInt32BE(offset + 4)
      if (commandLength < COMMAND_HEADER_LENGTH || offset + commandLength > buf.length) return

      let start = offset + COMMAND_HEADER_LENGTH
      const end = offset + commandLength
      const connection = `${meta.connection ?? ''}|${peerId}|${channelId}`

      if (
        (commandType === COMMAND.SEND_RELIABLE || commandType === COMMAND.SEND_FRAGMENT) &&
        this.isRetransmission(connection, buf.readInt32BE(offset + 8))
      ) {
        this.stats.retransmissions++
        offset = end
        continue
      }

      switch (commandType) {
        case COMMAND.SEND_UNRELIABLE:
          start += 4
          this.handleMessage(buf.subarray(start, end), meta)
          break
        case COMMAND.SEND_RELIABLE:
          this.handleMessage(buf.subarray(start, end), meta)
          break
        case COMMAND.SEND_FRAGMENT:
          this.handleFragment(buf.subarray(start, end), `${connection}|${challenge}`, meta)
          break
        default:
          break
      }

      offset = end
    }
  }

  /**
   * Reliable sequence numbers grow per connection/channel; a number already seen is a resend.
   * A number far below the window means the server reused the endpoint for a new connection.
   */
  private isRetransmission(connection: string, sequence: number): boolean {
    let window = this.reliable.get(connection)
    if (!window || sequence < window.highest - RELIABLE_RESET_GAP) {
      window = { highest: sequence, seen: new Set() }
      this.reliable.set(connection, window)
    }
    if (window.seen.has(sequence)) return true
    window.seen.add(sequence)
    if (sequence > window.highest) window.highest = sequence
    // pruned at twice the window: right after a prune it is still about one window, and pruning at the
    // window itself scanned all its ~4096 entries on every packet of a fight
    if (window.seen.size > 2 * RELIABLE_WINDOW) {
      for (const s of window.seen) {
        if (s < window.highest - RELIABLE_WINDOW) window.seen.delete(s)
      }
    }
    return false
  }

  private handleFragment(buf: Buffer, peerKey: string, meta: PacketMeta): void {
    if (buf.length <= FRAGMENT_HEADER_LENGTH) return

    const startSequence = buf.readInt32BE(0)
    const fragmentCount = buf.readInt32BE(4)
    const fragmentNumber = buf.readInt32BE(8)
    const totalLength = buf.readInt32BE(12)
    const fragmentOffset = buf.readInt32BE(16)
    const data = buf.subarray(FRAGMENT_HEADER_LENGTH)

    if (
      totalLength <= 0 ||
      totalLength > MAX_FRAGMENTED_LENGTH ||
      fragmentNumber < 0 ||
      fragmentNumber >= fragmentCount ||
      fragmentOffset < 0 ||
      fragmentOffset + data.length > totalLength
    ) {
      this.stats.fragmentsDropped++
      return
    }

    const key = `${peerKey}:${startSequence}`
    let assembly = this.pendingFragments.get(key)
    if (!assembly || assembly.totalLength !== totalLength) {
      if (assembly) this.dropFragments(key, assembly)
      if (this.pendingFragments.size >= MAX_PENDING_FRAGMENTS || this.pendingFragmentBytes + totalLength > MAX_PENDING_FRAGMENT_BYTES) {
        this.stats.fragmentsDropped++
        return
      }
      assembly = { totalLength, fragmentCount, payload: Buffer.alloc(totalLength), received: new Set(), lastSeen: meta.ts }
      this.pendingFragments.set(key, assembly)
      this.pendingFragmentBytes += totalLength
    }

    if (!assembly.received.has(fragmentNumber)) {
      data.copy(assembly.payload, fragmentOffset)
      assembly.received.add(fragmentNumber)
    }
    assembly.lastSeen = meta.ts

    if (assembly.received.size >= assembly.fragmentCount) {
      this.dropFragments(key, assembly)
      this.stats.fragmentsCompleted++
      this.handleMessage(assembly.payload, meta)
    }
  }

  private expireFragments(now: number): void {
    for (const [key, assembly] of this.pendingFragments) {
      if (now - assembly.lastSeen > FRAGMENT_TIMEOUT_MS) {
        this.dropFragments(key, assembly)
        this.stats.fragmentsDropped++
      }
    }
  }

  private dropFragments(key: string, assembly: FragmentAssembly): void {
    if (this.pendingFragments.delete(key)) this.pendingFragmentBytes -= assembly.totalLength
  }

  // [signal byte 0xF3][message type][protocol18 body]
  private handleMessage(buf: Buffer, meta: PacketMeta): void {
    if (buf.length < 2) return
    const messageType = buf[1] as number

    if (messageType > 128) {
      this.stats.encryptedMessages++
      return
    }

    const r = new Reader(buf, 2)
    try {
      switch (messageType) {
        case MESSAGE.OPERATION_REQUEST:
          this.stats.messages++
          this.handlers.onRequest?.(operationRequest(r), meta)
          break
        case MESSAGE.OPERATION_RESPONSE:
          this.stats.messages++
          this.handlers.onResponse?.(operationResponse(r), meta)
          break
        case MESSAGE.EVENT:
          this.stats.messages++
          this.handlers.onEvent?.(eventData(r), meta)
          break
        default:
          break
      }
    } catch (error) {
      this.stats.decodeErrors++
      this.handlers.onDecodeError?.(error, buf, meta)
    }
  }
}

function packetLength(payload: Buffer, offset: number): number {
  const remaining = payload.length - offset
  if (remaining < PHOTON_HEADER_LENGTH) return -1

  const flags = payload[offset + 2]
  if (flags === FLAG_ENCRYPTED) return remaining

  let cursor = offset + PHOTON_HEADER_LENGTH + (flags === FLAG_CRC ? 4 : 0)
  const commandCount = payload[offset + 3] as number
  for (let i = 0; i < commandCount; i++) {
    if (cursor + COMMAND_HEADER_LENGTH > payload.length) return -1
    const commandLength = payload.readInt32BE(cursor + 4)
    if (commandLength < COMMAND_HEADER_LENGTH || cursor + commandLength > payload.length) return -1
    cursor += commandLength
  }
  return cursor - offset
}
