import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { parseSegment, recordPcap } from '@ang/albion'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { readAlbionUdp } from '@ang/protocol'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures } from '../../cli/src/sim/zvz-fight'
import { Recorder } from '../src/main/recorder'

const gd = loadGameData(MINI_FIXTURE_DIR)
const [caller] = buildSimFightCaptures(gd)
if (!caller) throw new Error('sim')

/** The capture fed as the helper's pipe would, in odd-sized chunks. */
function feed(rec: Recorder, pcap: Buffer, from = 0, to = pcap.length): void {
  for (let offset = from, size = 1000; offset < to; offset += size, size = (size * 7) % 4093 || 999)
    rec.handleChunk(pcap.subarray(offset, Math.min(offset + size, to)))
}

const filesIn = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f))

describe('the recorder', () => {
  it('writes the same segments as the CLI reads from the pcap, without raw messages, and a gzipped journal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'))
    const rec = new Recorder(gd, dir, 'test')
    feed(rec, caller.pcap)
    const files = await rec.close()
    const expected = recordPcap(caller.pcap, gd).segments
    expect(files).toHaveLength(expected.length)
    for (const [i, file] of files.entries()) {
      const text = gunzipSync(readFileSync(file)).toString('utf8')
      expect(text).not.toContain('{"r":')
      const { segment } = parseSegment(text, gd)
      expect(segment.events.length).toBe(expected[i]?.events.length)
      expect(segment.meta.cluster).toBe(expected[i]?.meta.cluster)
    }
    const journal = filesIn(dir).find((f) => /captura-.*\.pcap\.gz$/.test(f)) as string
    expect([...readAlbionUdp(readFileSync(journal))].length).toBe([...readAlbionUdp(caller.pcap)].length)
    // nothing open once closed
    expect(rec.openFiles().size).toBe(0)
  })

  it('saves the map being recorded only when it grew, and never keeps a journal when told not to', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'))
    const rec = new Recorder(gd, dir, 'test', { rawCapture: false })
    const half = caller.pcap.length >> 1
    feed(rec, caller.pcap, 0, half)
    const [first] = await rec.save()
    const written = rec.bytesWritten()
    expect(written).toBeGreaterThan(0)
    expect(rec.openFiles()).toEqual(new Set([first]))
    await rec.save()
    expect(rec.bytesWritten()).toBe(written)
    feed(rec, caller.pcap, half)
    await rec.save()
    expect(rec.bytesWritten()).toBeGreaterThan(written)
    await rec.close()
    expect(filesIn(dir).filter((f) => f.includes('captura-'))).toEqual([])
  })

  it('starts a new journal, in the new day folder, at UTC midnight (each a valid pcap)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rec-'))
    let now = Date.parse('2026-12-09T23:59:00Z')
    let rotated = 0
    const rec = new Recorder(gd, dir, 'test', { now: () => now, onRotate: () => rotated++ })
    const half = caller.pcap.length >> 1
    feed(rec, caller.pcap, 0, half)
    now = Date.parse('2026-12-10T00:00:01Z')
    feed(rec, caller.pcap, half)
    await rec.close()
    expect(rotated).toBe(1)
    const journals = filesIn(dir)
      .filter((f) => f.endsWith('.pcap.gz'))
      .sort()
    expect(journals.map((f) => f.split(/[\\/]/).at(-2))).toEqual(['2026-12-09', '2026-12-10'])
    const counts = journals.map((f) => [...readAlbionUdp(readFileSync(f))].length)
    expect(counts.every((n) => n > 0)).toBe(true)
    expect((counts[0] ?? 0) + (counts[1] ?? 0)).toBe([...readAlbionUdp(caller.pcap)].length)
  })
})
