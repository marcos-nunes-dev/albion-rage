// Photon (UDP) command layer: headers, reliable/unreliable commands and fragment
// reassembly. Message payloads are handed to the Protocol18 deserializer.
// Based on ao-loot-logger's photon-parser and StatisticsAnalysisTool's PhotonParser.cs.

import { EventEmitter } from 'node:events'
import { Reader, eventData, operationRequest, operationResponse } from './protocol18.js'

const PHOTON_HEADER_LENGTH = 12
const COMMAND_HEADER_LENGTH = 12
const FRAGMENT_HEADER_LENGTH = 20
const FRAGMENT_TIMEOUT_MS = 15_000

const FLAG_ENCRYPTED = 0x01
const FLAG_CRC = 0xcc

const COMMAND = {
  DISCONNECT: 4,
  SEND_RELIABLE: 6,
  SEND_UNRELIABLE: 7,
  SEND_FRAGMENT: 8,
}

const MESSAGE = {
  OPERATION_REQUEST: 2,
  OPERATION_RESPONSE: 3,
  EVENT: 4,
}

/**
 * Emits:
 *  - 'event'    ({ code, parameters }, meta)
 *  - 'request'  ({ operationCode, parameters }, meta)
 *  - 'response' ({ operationCode, returnCode, debugMessage, parameters }, meta)
 *  - 'decode-error' (error, buffer, meta)
 * `meta` is whatever was passed to `handlePayload` (timestamp, addresses).
 * Counters live in `parser.stats`.
 */
export class PhotonParser extends EventEmitter {
  constructor() {
    super()
    this.pendingFragments = new Map()
    this.stats = {
      packets: 0,
      encryptedPackets: 0,
      encryptedMessages: 0,
      messages: 0,
      decodeErrors: 0,
      fragmentsCompleted: 0,
      fragmentsDropped: 0,
    }
  }

  // A UDP payload may contain several concatenated Photon packets.
  handlePayload(payload, meta = {}) {
    let offset = 0
    while (offset < payload.length) {
      const length = packetLength(payload, offset)
      if (length <= 0) return
      this.handlePacket(payload.subarray(offset, offset + length), meta)
      offset += length
    }
  }

  handlePacket(buf, meta) {
    if (buf.length < PHOTON_HEADER_LENGTH) return
    this.stats.packets++
    this.expireFragments(meta.ts)

    const peerId = buf.readUInt16BE(0)
    const flags = buf[2]
    const commandCount = buf[3]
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

      switch (commandType) {
        case COMMAND.SEND_UNRELIABLE:
          start += 4
          this.handleMessage(buf.subarray(start, end), meta)
          break
        case COMMAND.SEND_RELIABLE:
          this.handleMessage(buf.subarray(start, end), meta)
          break
        case COMMAND.SEND_FRAGMENT:
          this.handleFragment(buf.subarray(start, end), `${peerId}:${challenge}:${channelId}`, meta)
          break
        default:
          break
      }

      offset = end
    }
  }

  handleFragment(buf, peerKey, meta) {
    if (buf.length <= FRAGMENT_HEADER_LENGTH) return

    const startSequence = buf.readInt32BE(0)
    const fragmentCount = buf.readInt32BE(4)
    const fragmentNumber = buf.readInt32BE(8)
    const totalLength = buf.readInt32BE(12)
    const fragmentOffset = buf.readInt32BE(16)
    const data = buf.subarray(FRAGMENT_HEADER_LENGTH)

    if (
      totalLength <= 0 ||
      totalLength > 16 * 1024 * 1024 ||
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
      assembly = { totalLength, payload: Buffer.alloc(totalLength), received: new Set(), fragmentCount, lastSeen: meta.ts ?? 0 }
      this.pendingFragments.set(key, assembly)
    }

    if (!assembly.received.has(fragmentNumber)) {
      data.copy(assembly.payload, fragmentOffset)
      assembly.received.add(fragmentNumber)
    }
    assembly.lastSeen = meta.ts ?? assembly.lastSeen

    if (assembly.received.size >= assembly.fragmentCount) {
      this.pendingFragments.delete(key)
      this.stats.fragmentsCompleted++
      this.handleMessage(assembly.payload, meta)
    }
  }

  expireFragments(now) {
    if (now == null) return
    for (const [key, assembly] of this.pendingFragments) {
      if (now - assembly.lastSeen > FRAGMENT_TIMEOUT_MS) {
        this.pendingFragments.delete(key)
        this.stats.fragmentsDropped++
      }
    }
  }

  // [signal byte 0xF3][message type][protocol18 body]
  handleMessage(buf, meta) {
    if (buf.length < 2) return
    const messageType = buf[1]

    if (messageType > 128) {
      this.stats.encryptedMessages++
      return
    }

    const r = new Reader(buf, 2)
    try {
      switch (messageType) {
        case MESSAGE.OPERATION_REQUEST:
          this.stats.messages++
          this.emit('request', operationRequest(r), meta)
          break
        case MESSAGE.OPERATION_RESPONSE:
          this.stats.messages++
          this.emit('response', operationResponse(r), meta)
          break
        case MESSAGE.EVENT:
          this.stats.messages++
          this.emit('event', eventData(r), meta)
          break
        default:
          break
      }
    } catch (error) {
      this.stats.decodeErrors++
      this.emit('decode-error', error, buf, meta)
    }
  }
}

function packetLength(payload, offset) {
  const remaining = payload.length - offset
  if (remaining < PHOTON_HEADER_LENGTH) return -1

  const flags = payload[offset + 2]
  if (flags === FLAG_ENCRYPTED) return remaining

  let cursor = offset + PHOTON_HEADER_LENGTH + (flags === FLAG_CRC ? 4 : 0)
  const commandCount = payload[offset + 3]
  for (let i = 0; i < commandCount; i++) {
    if (cursor + COMMAND_HEADER_LENGTH > payload.length) return -1
    const commandLength = payload.readInt32BE(cursor + 4)
    if (commandLength < COMMAND_HEADER_LENGTH || cursor + commandLength > payload.length) return -1
    cursor += commandLength
  }
  return cursor - offset
}
