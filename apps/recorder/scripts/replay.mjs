// Fake capture helper for development: streams a pcap file to stdout in chunks, like record.py --stdout.
// ANG_CAPTURE_CMD="node scripts/replay.mjs captures/demo-caller.pcap" pnpm --filter @ang/recorder start
// Like a live capture, packet times are moved to now (+ ANG_REPLAY_DELAY_S, default 15 s, time to sign in
// and join a session): the app only sends what was recorded while it was in a session.
import { readFileSync } from 'node:fs'

const file = process.argv[2]
const bytes = Buffer.from(readFileSync(file))
const delayS = Number(process.env.ANG_REPLAY_DELAY_S ?? 15)

// classic little-endian pcap: 24-byte header, then 16-byte record headers (sec, usec, incl, orig)
if (bytes.readUInt32LE(0) === 0xa1b2c3d4 && bytes.length > 40) {
  const first = bytes.readUInt32LE(24)
  const shift = Math.floor(Date.now() / 1000) + delayS - first
  for (let at = 24; at + 16 <= bytes.length; ) {
    bytes.writeUInt32LE(bytes.readUInt32LE(at) + shift, at)
    at += 16 + bytes.readUInt32LE(at + 8)
  }
}

console.error(`ANG ${JSON.stringify({ event: 'capturing', iface: `replay:${file}` })}`)
let offset = 0
const timer = setInterval(() => {
  if (offset >= bytes.length) return clearInterval(timer)
  process.stdout.write(bytes.subarray(offset, offset + 64 * 1024))
  offset += 64 * 1024
}, 50)
process.stdin.on('end', () => process.exit(0))
process.stdin.resume()
