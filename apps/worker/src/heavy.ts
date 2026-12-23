// One heavy job at a time per worker process: a session's analysis and a battle's rebuild run in separate
// queues (main.ts), and a big fight's two together (1.1 GB + 2.4 GB, 2026-12-23) pass the heap the process
// has. The watchdog also watches one job at a time (watchJob). The light queues (killboard, housekeeping,
// health) never wait for it. Taken before the claim, so a job waiting here holds no lease.

let tail: Promise<unknown> = Promise.resolve()

/** Runs `job` after every heavy job queued before it (in order), never two at once. */
export function heavy<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job)
  tail = run.catch(() => undefined)
  return run
}
