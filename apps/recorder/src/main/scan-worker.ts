// The fights search's reader, in a worker thread (dist/scan-worker.mjs): the recordings not digested yet
// (a new start, a day of old files) are streamed here, so the app's main thread (the capture, the window)
// never waits on them. It gets the file paths and answers their digests, then ends.

import { parentPort, Worker, workerData } from 'node:worker_threads'
import { readDigests, type SegmentDigest } from './digest'

if (parentPort && (workerData as { scan?: string[] } | null)?.scan) {
  const port = parentPort
  void readDigests((workerData as { scan: string[] }).scan).then((digests) => port.postMessage(digests))
}

/** Reads the files' digests in a worker thread from `script` (this file, bundled); rejects if it fails. */
export function readInWorker(script: string, files: string[]): Promise<(SegmentDigest | null)[]> {
  return new Promise((resolve, reject) => {
    // a bounded heap: one file's lines at a time, never the app's memory
    const worker = new Worker(script, { workerData: { scan: files }, resourceLimits: { maxOldGenerationSizeMb: 256 } })
    worker.once('message', (digests: (SegmentDigest | null)[]) => {
      resolve(digests)
      void worker.terminate()
    })
    worker.once('error', reject)
    worker.once('exit', (code) => reject(Object.assign(new Error('scan_worker_exit'), { code })))
  })
}
