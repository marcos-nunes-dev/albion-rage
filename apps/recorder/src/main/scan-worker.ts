// The fights search's reader, in a worker thread (dist/scan-worker.mjs): the recordings not digested yet
// (a new start, a day of old files) are streamed here, so the app's main thread (the capture, the window)
// never waits on them. It gets the file paths and answers their digests, then ends.

import { parentPort, Worker, workerData } from 'node:worker_threads'
import { type DigestRead, readDigests, UNREAD } from './digest'

if (parentPort && (workerData as { scan?: string[] } | null)?.scan) {
  const port = parentPort
  const files = (workerData as { scan: string[] }).scan
  void readDigests(files).then(
    (digests) => port.postMessage(digests),
    () => port.postMessage(files.map(() => UNREAD)),
  )
}

/**
 * Reads the files' digests in a worker thread from `script` (this file, bundled). If the thread fails,
 * every file comes back UNREAD (tried again on the next scan): never read on the app's own thread
 * instead, where a file that brought the thread down would hold the capture and the window.
 */
export function readInWorker(script: string, files: string[]): Promise<DigestRead[]> {
  return inWorker(script, files).catch((error: unknown) => {
    console.error('leitura das lutas', error)
    return files.map(() => UNREAD)
  })
}

function inWorker(script: string, files: string[]): Promise<DigestRead[]> {
  return new Promise((resolve, reject) => {
    // a bounded heap: one file's lines at a time, never the app's memory
    const worker = new Worker(script, { workerData: { scan: files }, resourceLimits: { maxOldGenerationSizeMb: 256 } })
    worker.once('message', (digests: DigestRead[]) => {
      resolve(digests)
      void worker.terminate()
    })
    worker.once('error', reject)
    worker.once('exit', (code) => reject(Object.assign(new Error('scan_worker_exit'), { code })))
  })
}
