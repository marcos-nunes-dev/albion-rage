// The fights list's digests: the recorder's own (event by event, the map being recorded never saved nor
// read for a search) and a file's (streamed, only the lines needed) must give the same fights as reading
// the whole segment did.

import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { describe, expect, it } from 'vitest'
import { buildSimFightCaptures } from '../../cli/src/sim/zvz-fight'
import { type DigestRead, readDigest, readDigests, UNREAD } from '../src/main/digest'
import { digest, fightsIn, loadScanCache, newScanCache, readSegmentFile, saveScanCache, scanPastFights } from '../src/main/past-fights'
import { LIVE_KEY, Recorder } from '../src/main/recorder'
import { readInWorker } from '../src/main/scan-worker'

const gd = loadGameData(MINI_FIXTURE_DIR)
const [caller] = buildSimFightCaptures(gd)
if (!caller) throw new Error('sim')
const pcap = caller.pcap
const now = Date.UTC(2026, 10, 27, 12)

function feed(rec: Recorder, from = 0, to = pcap.length): void {
  for (let offset = from; offset < to; offset += 4093) rec.handleChunk(pcap.subarray(offset, Math.min(offset + 4093, to)))
}

describe('the fights list without reading the map being recorded', () => {
  it("the recorder's digest, the streamed file's and the whole segment's find the same fights", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dig-'))
    const written = new Map<string, { key: string; digest: ReturnType<typeof digest> }>()
    const rec = new Recorder(gd, dir, 'test', { rawCapture: false, onWritten: (file, key, d) => written.set(file, { key, digest: d }) })
    feed(rec)
    const live = rec.currentDigest()
    expect(live?.key.startsWith(LIVE_KEY)).toBe(true)
    const files = await rec.save()
    const whole = await Promise.all(files.map((f) => readSegmentFile(f, gd)))
    const fromFiles = whole.map((s) => (s ? digest(s) : null))
    const streamed = await Promise.all(files.map((f) => readDigest(f)))
    const fights = (ds: (DigestRead | undefined)[]) =>
      fightsIn(ds.filter((d) => d != null && d !== UNREAD)).map((f) => [f.from, f.to, f.deaths, f.players.length])
    expect(fights(fromFiles).length).toBeGreaterThan(0)
    expect(fights(streamed)).toEqual(fights(fromFiles))
    expect(fights(files.map((f) => written.get(f)?.digest))).toEqual(fights(fromFiles))
    // before any save, the map being recorded is listed from memory
    const unsaved = new Recorder(gd, mkdtempSync(join(tmpdir(), 'dig-')), 'test', { rawCapture: false })
    feed(unsaved)
    const mine = unsaved.currentDigest()
    if (!mine) throw new Error('no digest')
    const found = await scanPastFights(dir, gd, newScanCache(), now, { known: new Map([[mine.file, mine]]), read: async () => [] })
    expect(found.map((f) => f.files)).toEqual(found.map(() => [mine.file]))
    expect(found.map((f) => [f.from, f.to])).toEqual(fightsIn([mine.digest]).map((f) => [f.from, f.to]))
    await rec.close()
    await unsaved.close()
  })

  it('reads each file once, kept on disk for the next start', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dig-'))
    const rec = new Recorder(gd, dir, 'test', { rawCapture: false })
    feed(rec)
    await rec.close()
    let reads = 0
    const read = async (files: string[]) => {
      reads += files.length
      return Promise.all(files.map(readDigest))
    }
    const cache = newScanCache()
    const first = await scanPastFights(dir, gd, cache, now, { read })
    expect(reads).toBeGreaterThan(0)
    const cacheDir = join(dir, '..', `${readdirSync(dir)[0]}-cache`)
    await saveScanCache(cacheDir, cache, (k) => k.startsWith(LIVE_KEY))
    const again = newScanCache()
    await loadScanCache(cacheDir, again)
    const before = reads
    const second = await scanPastFights(dir, gd, again, now, { read })
    expect(reads).toBe(before)
    expect(second.map((f) => f.id)).toEqual(first.map((f) => f.id))
  })

  it('tells a file that is not a segment from one it could not read now, and keeps only the first', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dig-'))
    const rec = new Recorder(gd, dir, 'test', { rawCapture: false })
    feed(rec)
    const files = await rec.close()
    const garbage = join(dir, 'lixo.ndjson.gz')
    writeFileSync(garbage, 'not gzip at all')
    // gone (as locked or forbidden would be): an error of the file system, not of the file
    expect(await readDigest(join(dir, 'gone.ndjson.gz'))).toBe(UNREAD)
    // a folder where a file was expected: the read fails with the call's error too, and the loop ends
    expect(await readDigest(dir)).toBe(UNREAD)
    expect(await readDigest(garbage)).toBeNull()
    expect(await readDigests([garbage, files[0] as string])).toEqual([null, expect.objectContaining({ start: expect.any(Number) })])

    // the scan: a file unread this time is not cached (its fights come back on the next scan)
    let failing = true
    const read = async (list: string[]) => (failing ? list.map((): DigestRead => UNREAD) : readDigests(list))
    const cache = newScanCache()
    expect(await scanPastFights(dir, gd, cache, now, { read })).toEqual([])
    expect([...cache.files.keys()]).toEqual([])
    failing = false
    const later = await scanPastFights(dir, gd, cache, now, { read })
    expect(later.length).toBeGreaterThan(0)
  })

  it('answers every file unread when the reading thread fails, never reading them here instead', async () => {
    const files = ['a.ndjson.gz', 'b.ndjson.gz']
    expect(await readInWorker(join(tmpdir(), 'no-such-scan-worker.mjs'), files)).toEqual([UNREAD, UNREAD])
  })
})
