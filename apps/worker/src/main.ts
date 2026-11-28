// Server-side analyzer. Runs next to the server (service role key; never on players' PCs):
//   ANG_SUPABASE_URL=… ANG_SUPABASE_SERVICE_KEY=… pnpm worker        (loop)
//   … pnpm --filter @ang/worker run once                               (one pass)

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Comp, parseComp } from '@ang/analysis'
import { hasGameData, loadGameData, MINI_FIXTURE_DIR } from '@ang/game-data/node'
import { createClient } from '@supabase/supabase-js'
import { runOnce } from './analyze'
import { rebuildBattles } from './battle-report'
import { refreshAfterDeletes } from './battles'

const POLL_MS = 15_000
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export function loadComps(dir = join(root, 'configs', 'comps')): Map<string, Comp> {
  const comps = new Map<string, Comp>()
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const comp = parseComp(JSON.parse(readFileSync(join(dir, f), 'utf8')))
    comps.set(comp.name, comp)
  }
  return comps
}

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
      const refreshed = await refreshAfterDeletes(db)
      if (refreshed) console.log(`${refreshed} batalha(s) atualizada(s) após exclusões`)
    } catch (error) {
      console.error(`falha: ${(error as Error).message}`)
    }
    if (!once) await new Promise((r) => setTimeout(r, POLL_MS))
  } while (!once)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main()
