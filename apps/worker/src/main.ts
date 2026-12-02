// Server-side analyzer. Runs next to the server (service role key; never on players' PCs):
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm worker        (loop)
//   … pnpm --filter @ang/worker run once                               (one pass)

import { fileURLToPath } from 'node:url'
import { hasGameData, loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { runOnce } from './analyze'
import { rebuildBattles } from './battle-report'
import { refreshAfterDeletes, unlistOrphans } from './battles'
import { loadComps } from './comps'
import { verifyBattles } from './killboard'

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
  do {
    try {
      for (const r of await runOnce(db, gd, comps)) {
        console.log(
          r.error
            ? `sessão ${r.sessionId}: ERRO ${r.error}`
            : `sessão ${r.sessionId}: ${r.recordings} gravações, ${r.battles} lutas, ${r.publicBattles} na listagem pública${r.rejected ? `, ${r.rejected} eventos rejeitados` : ''}`,
        )
      }
      for (const b of await rebuildBattles(db, gd, comps)) {
        console.log(
          b.error
            ? `batalha ${b.battleId}: ERRO ${b.error}`
            : `batalha ${b.battleId}: relatório único com ${b.sessions} sessão(ões), ${b.recordings} gravações · lado ${b.side.join(', ') || '?'}`,
        )
      }
      for (const k of await verifyBattles(db)) {
        const v = k.v
        console.log(
          `batalha ${k.battleId}: killboard ${v.confirmed}/${v.checked} mortes confirmadas, ${v.battles.length} batalha(s) oficial(is)${v.byGuild ? ` (${v.byGuild} pelas guildas)` : ''}, fama ${v.fame}` +
            (v.verified
              ? v.relevant
                ? ' · confirmada'
                : ` · fora da lista (${v.reason})`
              : ` · ${v.reason}${k.final ? ' · desistindo, fora da lista' : ', nova tentativa depois'}`),
        )
      }
      const orphans = await unlistOrphans(db)
      if (orphans) console.log(`${orphans} batalha(s) sem sessão fora da lista`)
      const refreshed = await refreshAfterDeletes(db)
      if (refreshed) console.log(`${refreshed} batalha(s) atualizada(s) após exclusões`)
      // sessions left open (caller crashed or forgot) close after 12 h quiet
      const { data: closed } = await db.rpc('close_stale_sessions')
      if (closed) console.log(`${closed} sessão(ões) esquecida(s) encerrada(s)`)
    } catch (error) {
      console.error(`falha: ${(error as Error).message}`)
    }
    if (!once) await new Promise((r) => setTimeout(r, POLL_MS))
  } while (!once)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main()
