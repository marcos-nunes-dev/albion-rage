// Server-side analyzer. Runs next to the server (service role key; never on players' PCs):
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm worker        (loop)
//   … pnpm --filter @ang/worker run once                               (one pass)

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GAME_DATA_FILES, GENERATED_DIR, hasGameData, loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { runOnce } from './analyze'
import { rebuildBattles } from './battle-report'
import { fillAllBattleLines } from './battles'
import { loadComps } from './comps'
import { housekeeping } from './housekeeping'
import { verifyBattles } from './killboard'
import { heartbeat, record, snapshot, WORKER_VERSION } from './ops'
import { startWatchdog, watchJob } from './watchdog'

const POLL_MS = 15_000

async function main() {
  const url = process.env.ANG_SUPABASE_URL
  const key = process.env.ANG_SUPABASE_SERVICE_KEY
  if (!url || !key) {
    console.error('Defina ANG_SUPABASE_URL e ANG_SUPABASE_SERVICE_KEY (chave service_role do servidor).')
    process.exit(1)
  }
  const db = createClient(url, key, { auth: { persistSession: false } })
  // the files older data dirs lack turn a part of the analysis off without a word (a battle mount's rider read
  // "montado", the CC on players taken from the mobs'): the server never runs on such data
  // (landingSpans: without it every drop skill's effects are linked to its cast within 2.5 s only)
  const lacking = [GAME_DATA_FILES.playerCc, GAME_DATA_FILES.battleMounts, GAME_DATA_FILES.damageDown, GAME_DATA_FILES.landingSpans].filter(
    (f) => !existsSync(join(GENERATED_DIR, f)),
  )
  if (hasGameData() && lacking.length) {
    console.error(`Dados do jogo incompletos em ${GENERATED_DIR}: falta ${lacking.join(', ')}. Rode "pnpm game-data".`)
    process.exit(1)
  }
  const gd = loadGameData(hasGameData() ? undefined : MINI_FIXTURE_DIR)
  const comps = loadComps()
  const once = process.argv.includes('--once')
  console.log(`Analisador: ${url} · dados do jogo ${gd.version} · comps ${[...comps.keys()].join(', ')}`)

  // Four independent queues: a slow one (a big fight's analysis, the killboard's rate limit) never holds
  // the others back. Each takes its jobs from the database (claimed), so more workers can run side by side.
  const queues: [string, number, () => Promise<void>][] = [
    [
      'sessões',
      POLL_MS,
      async () => {
        for (const r of await runOnce(db, gd, comps)) {
          console.log(
            r.error
              ? `sessão ${r.sessionId}: ERRO ${r.error}`
              : `sessão ${r.sessionId}: ${r.recordings} gravações, ${r.battles} lutas, ${r.publicBattles} na listagem pública${r.rejected ? `, ${r.rejected} eventos rejeitados` : ''}`,
          )
        }
      },
    ],
    [
      'batalhas',
      POLL_MS,
      async () => {
        for (const b of await rebuildBattles(db, gd, comps)) {
          console.log(
            b.error
              ? `batalha ${b.battleId}: ERRO ${b.error}`
              : `batalha ${b.battleId}: relatório único com ${b.sessions} sessão(ões), ${b.recordings} gravações · lado ${b.side.join(', ') || '?'}`,
          )
        }
      },
    ],
    [
      'killboard',
      POLL_MS,
      async () => {
        for (const k of await verifyBattles(db)) {
          const v = k.v
          await record(db, {
            kind: 'killboard',
            ref: k.battleId,
            // the game's API down or slow is the failure worth watching (a battle not yet there is normal)
            ok: !/indisponível/.test(v.reason ?? ''),
            detail: {
              verified: v.verified,
              relevant: v.relevant,
              confirmed: v.confirmed,
              checked: v.checked,
              fame: v.fame,
              final: k.final,
              // a confirmed battle checked again after a session joined it (killboard.ts recheckBattles)
              recheck: k.recheck
                ? { result: k.recheck.result ?? 'pending', count: k.recheck.count, newDeaths: k.recheck.newDeaths }
                : undefined,
              error: v.reason ?? undefined,
            },
          })
          console.log(
            `batalha ${k.battleId}: killboard ${v.confirmed}/${v.checked} mortes confirmadas, ${v.battles.length} batalha(s) oficial(is)${v.byGuild ? ` (${v.byGuild} pelas guildas)` : ''}, fama ${v.fame}` +
              (v.verified
                ? v.relevant
                  ? ' · confirmada'
                  : ` · fora da lista (${v.reason})`
                : ` · ${v.reason}${k.final ? ' · desistindo, fora da lista' : ', nova tentativa depois'}`),
          )
        }
      },
    ],
    [
      'manutenção',
      HOUSEKEEPING_MS,
      async () => {
        // every step runs even when another fails; the pass is one ops_runs row (housekeeping.ts)
        const { counts, errors } = await housekeeping(db)
        for (const [step, error] of Object.entries(errors)) console.error(`manutenção (${step}): ${error}`)
        if (Object.keys(counts).length) console.log(`manutenção: ${JSON.stringify(counts)}`)
      },
    ],
    // observability (ops.ts, docs/observability.md): how the process is doing, and the system's picture
    ['saúde', HEARTBEAT_MS, () => heartbeat(db)],
    ['foto', SNAPSHOT_MS, () => snapshot(db)],
  ]
  const pass = async (name: string, run: () => Promise<void>) => {
    try {
      await run()
      watchJob(null)
    } catch (error) {
      watchJob(null)
      console.error(`falha (${name}): ${(error as Error).message}`)
      await record(db, { kind: 'queue_error', ref: name, ok: false, detail: { error: (error as Error).message } })
    }
  }
  // battles built before their own line was kept: filled once, at start (fillAllBattleLines)
  await pass('linhas das batalhas', async () => {
    const filled = await fillAllBattleLines(db)
    if (filled) console.log(`${filled} batalha(s) com a própria linha e as armas preenchidas`)
  })
  if (once) {
    for (const [name, , run] of queues) await pass(name, run)
    return
  }
  // a job that holds the only thread for minutes (a crafted recording) is parked and the process restarted
  startWatchdog(url, key, WORKER_VERSION)
  await Promise.all(
    queues.map(async ([name, every, run]) => {
      for (;;) {
        await pass(name, run)
        await new Promise((r) => setTimeout(r, every))
      }
    }),
  )
}

/** Orphans, deletions and forgotten sessions: checked once a minute. */
const HOUSEKEEPING_MS = 60_000
/** The process's heartbeat (memory, CPU, event-loop lag) and the system's picture (ops_snapshot). */
const HEARTBEAT_MS = 5 * 60_000
const SNAPSHOT_MS = 60 * 60_000

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main()
