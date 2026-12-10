// Server-side analyzer. Runs next to the server (service role key; never on players' PCs):
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm worker        (loop)
//   … pnpm --filter @ang/worker run once                               (one pass)

import { fileURLToPath } from 'node:url'
import { hasGameData, loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { runOnce } from './analyze'
import { rebuildBattles } from './battle-report'
import { fillBattleLines, purgeOrphanFiles, purgeRecordings, refreshAfterDeletes, unlistOrphans } from './battles'
import { loadComps } from './comps'
import { verifyBattles } from './killboard'
import { heartbeat, pruneOpsRuns, record, snapshot } from './ops'

const POLL_MS = 15_000

async function main() {
  const url = process.env.ANG_SUPABASE_URL
  const key = process.env.ANG_SUPABASE_SERVICE_KEY
  if (!url || !key) {
    console.error('Defina ANG_SUPABASE_URL e ANG_SUPABASE_SERVICE_KEY (chave service_role do servidor).')
    process.exit(1)
  }
  const db = createClient(url, key, { auth: { persistSession: false } })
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
        // a failed read unlists nothing and does not hold back the rest of the housekeeping
        const orphans = await unlistOrphans(db).catch((e: Error) => {
          console.error(`órfãs: ${e.message}`)
          return 0
        })
        if (orphans) console.log(`${orphans} batalha(s) sem sessão fora da lista`)
        const purged = await purgeRecordings(db)
        if (purged) {
          console.log(`${purged} gravação(ões) com mais de 7 dias removida(s) do armazenamento`)
          await record(db, { kind: 'purge', ok: true, detail: { files: purged } })
        }
        const orphanFiles = await purgeOrphanFiles(db)
        if (orphanFiles) {
          console.log(`${orphanFiles} arquivo(s) sem gravação removido(s) do armazenamento`)
          await record(db, { kind: 'purge', ok: true, detail: { orphan_files: orphanFiles } })
        }
        const refreshed = await refreshAfterDeletes(db)
        if (refreshed) console.log(`${refreshed} batalha(s) atualizada(s) após exclusões`)
        const filled = await fillBattleLines(db).catch((e: Error) => {
          console.error(`linhas das batalhas: ${e.message}`)
          return 0
        })
        if (filled) console.log(`${filled} batalha(s) com a própria linha e as armas preenchidas`)
        const pruned = await pruneOpsRuns(db).catch((e: Error) => {
          console.error(`ops_runs antigos: ${e.message}`)
          return 0
        })
        if (pruned) console.log(`${pruned} registro(s) de operação com mais de 30 dias apagado(s)`)
        // sessions left open (caller crashed or forgot) close after 12 h quiet
        const { data: closed, error: closeError } = await db.rpc('close_stale_sessions')
        if (closeError) console.error(`sessões esquecidas: ${closeError.message}`)
        if (closed) console.log(`${closed} sessão(ões) esquecida(s) encerrada(s)`)
      },
    ],
    // observability (ops.ts, docs/observability.md): how the process is doing, and the system's picture
    ['saúde', HEARTBEAT_MS, () => heartbeat(db)],
    ['foto', SNAPSHOT_MS, () => snapshot(db)],
  ]
  const pass = async (name: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      console.error(`falha (${name}): ${(error as Error).message}`)
      await record(db, { kind: 'queue_error', ref: name, ok: false, detail: { error: (error as Error).message } })
    }
  }
  if (once) {
    for (const [name, , run] of queues) await pass(name, run)
    return
  }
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
