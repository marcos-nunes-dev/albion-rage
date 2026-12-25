// A worker whose main thread stalls inside a job (watchdog.test.ts): the database is the test's server.
import { startWatchdog, watchJob } from '../../src/watchdog'

startWatchdog(process.env.STALL_DB as string, 'key', 'test')
watchJob(
  process.env.STALL_TABLE === 'battles'
    ? { table: 'battles', key: 'id', id: 'battle-1' }
    : { table: 'reports', key: 'session_id', id: 'session-1' },
)
// a bounded stall (2 min): the test's own timeout ends it if the watchdog never does
setTimeout(() => {
  const until = Date.now() + 120_000
  while (Date.now() < until) {}
}, 100)
