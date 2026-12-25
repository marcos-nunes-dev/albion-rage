// A job's analysis runs on the process's only thread: a recording made to make it run for ever (anyone can upload
// one; 2026-12-19 security review) would hold every queue with it, lease and attempts never counting again. A
// watchdog thread watches the main thread's beat; when it stops longer than the limit, it parks the job it was on
// (attempts = 3: a session is not claimed again until it changes; a battle also gets parked_at, its own mark, so
// a session coming and going never undoes the park while it still starts over the tries of a battle that only
// failed 3 times in passing), writes the stall to ops_runs and ends the process (Railway starts it again; the
// other jobs go on).

import { Worker } from 'node:worker_threads'

/** A beat older than this is a stalled thread (the biggest real fight, 3M events, analyzes in about a minute). */
const STALL_MS = Number(process.env.ANG_STALL_MS) || 10 * 60_000
const BEAT_MS = 1000

/** The job the main thread is on: the row that claimed it (its claim counts attempts). */
export interface WatchedJob {
  table: 'reports' | 'battles'
  key: 'session_id' | 'id'
  id: string
}

let watchdog: Worker | null = null

/** Starts the watchdog (once; the one-pass mode does not need it). */
export function startWatchdog(url: string, key: string, version: string): void {
  if (watchdog) return
  const beat = new Float64Array(new SharedArrayBuffer(8))
  beat[0] = Date.now()
  setInterval(() => {
    beat[0] = Date.now()
  }, BEAT_MS).unref()
  watchdog = new Worker(WATCHDOG_JS, { eval: true, workerData: { beat, url, key, version, stallMs: STALL_MS } })
  watchdog.on('error', (error: Error) => console.error(`vigia do processo: ${error.message}`))
  watchdog.unref()
}

/** The job now on the main thread (null: none): parked if the thread stalls in it. */
export function watchJob(job: WatchedJob | null): void {
  watchdog?.postMessage(job)
}

// plain JS: the thread runs without the TypeScript loader
const WATCHDOG_JS = `
const { workerData, parentPort } = require('node:worker_threads')
const { beat, url, key, version, stallMs } = workerData
let job = null
parentPort.on('message', (m) => { job = m })
const headers = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json', prefer: 'return=minimal' }
const send = (path, method, body) =>
  fetch(url + '/rest/v1/' + path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) }).catch(() => {})
setInterval(async () => {
  const stalled = Date.now() - beat[0]
  if (stalled < stallMs) return
  const at = new Date().toISOString()
  // straight to the file: a thread's console goes through the main thread, which is the one stalled
  require('node:fs').writeSync(2, 'travado ' + Math.round(stalled / 1000) + ' s' + (job ? ' em ' + job.table + ' ' + job.id : '') + ': encerrando o processo\\n')
  if (job)
    await send(job.table + '?' + job.key + '=eq.' + encodeURIComponent(job.id), 'PATCH',
      job.table === 'battles' ? { attempts: 3, attempt_at: at, parked_at: at } : { attempts: 3, attempt_at: at })
  await send('ops_runs', 'POST', {
    service: 'worker',
    kind: 'stalled',
    ref: job ? job.id : null,
    ok: false,
    duration_ms: Math.round(stalled),
    detail: { table: job ? job.table : null },
    version,
  })
  process.kill(process.pid, 'SIGKILL')
}, 5000)
`
