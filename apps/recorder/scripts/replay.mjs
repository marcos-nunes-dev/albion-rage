// Fake capture helper for development: streams a pcap file to stdout in chunks, like record.py --stdout.
// ANG_CAPTURE_CMD="node scripts/replay.mjs captures/demo-caller.pcap" pnpm --filter @ang/recorder start
import { readFileSync } from 'node:fs'

const file = process.argv[2]
const bytes = readFileSync(file)
console.error(`ANG ${JSON.stringify({ event: 'capturing', iface: `replay:${file}` })}`)
let offset = 0
const timer = setInterval(() => {
  if (offset >= bytes.length) return clearInterval(timer)
  process.stdout.write(bytes.subarray(offset, offset + 64 * 1024))
  offset += 64 * 1024
}, 50)
process.stdin.on('end', () => process.exit(0))
process.stdin.resume()
