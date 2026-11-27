import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Reader, deserialize, eventData } from '../src/photon/protocol18.js'
import { PhotonParser } from '../src/photon/photon-parser.js'
import { P, eventMessage, photonPackets } from '../src/sim/encoder.js'

const hasGameData = existsSync(new URL('../data/codes.json', import.meta.url))

test('protocol18 decodes the encoder output', () => {
  const msg = eventMessage(6, {
    0: P.int(-12345),
    1: P.long(9007199254740000),
    2: P.float(-512.5),
    3: P.str('Ação ✓'),
    4: P.floats([1.5, -2.25]),
    5: P.ints([0, -1, 300000]),
    6: P.shorts([-2, 7]),
    7: P.strings(['a', '']),
    8: P.bytes([1, 255]),
    9: P.byte(200),
  })
  const ev = eventData(new Reader(msg, 2))
  assert.equal(ev.parameters[252], 6)
  assert.equal(ev.parameters[0], -12345)
  assert.equal(ev.parameters[1], 9007199254740000)
  assert.equal(ev.parameters[2], -512.5)
  assert.equal(ev.parameters[3], 'Ação ✓')
  assert.deepEqual(ev.parameters[4], [1.5, -2.25])
  assert.deepEqual(ev.parameters[5], [0, -1, 300000])
  assert.deepEqual(ev.parameters[6], [-2, 7])
  assert.deepEqual(ev.parameters[7], ['a', ''])
  assert.deepEqual([...ev.parameters[8]], [1, 255])
  assert.equal(ev.parameters[9], 200)
})

test('protocol18 zero/short-form types', () => {
  // Int1Negative(12) 5, BooleanTrue(28), ShortZero(29), Int2(13) 0x0102 LE
  const buf = Buffer.from([12, 5, 28, 29, 13, 0x02, 0x01])
  const r = new Reader(buf)
  assert.equal(deserialize(r), -5)
  assert.equal(deserialize(r), true)
  assert.equal(deserialize(r), 0)
  assert.equal(deserialize(r), 0x0102)
})

test('photon parser reassembles fragmented reliable commands', () => {
  const msg = eventMessage(29, { 0: P.int(7), 1: P.str('x'.repeat(300)) })
  const packets = photonPackets(msg, { fragmentSize: 64 })
  assert.ok(packets.length > 3)
  const parser = new PhotonParser()
  const seen = []
  parser.on('event', (ev) => seen.push(ev))
  for (const p of packets.reverse()) parser.handlePayload(p, { ts: 0 })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].parameters[1].length, 300)
  assert.equal(parser.stats.fragmentsCompleted, 1)
})

test('demo fight: detects drops and the planted mistakes', { skip: !hasGameData && 'rode npm run setup' }, async () => {
  const { gameData } = await import('../src/albion/game-data.js')
  const { buildKiteFightPcap } = await import('../src/sim/kite-fight.js')
  const { analyzeFile } = await import('../src/analyze.js')

  const dir = mkdtempSync(join(tmpdir(), 'albion-'))
  const file = join(dir, 'demo.pcap')
  writeFileSync(file, buildKiteFightPcap(gameData()))
  const { analysis, stats, session } = analyzeFile(file, { outDir: dir })

  assert.equal(stats.decodeErrors, 0)
  assert.equal(session.local.name, 'Caller')
  assert.equal(analysis.drops.length, 3)

  const status = (drop, name) =>
    drop.participants.find((e) => e.player.name === name)?.status ?? drop.missing.find((m) => m.player.name === name)?.status

  const [d1, d2, d3] = analysis.drops
  assert.equal(d1.score, 1)
  assert.ok(d1.roleOrder.correct)

  assert.equal(status(d2, 'Reinolino'), 'missing')
  assert.equal(status(d2, 'Socador'), 'late')
  assert.equal(status(d2, 'Talhador'), 'late')
  assert.equal(status(d2, 'Archeiro'), 'early')
  assert.ok(d2.participants.find((e) => e.player.name === 'Punhos').reflected > 0)

  assert.equal(d3.roleOrder.correct, false)
  assert.equal(status(d3, 'Danado'), 'late')
})
