import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { analyzeBattles, parseComp } from '@ang/analysis'
import { loadGameData } from '@ang/game-data/node'
import { loadInput } from './src/inputs'
import { DEFAULT_COMP, GAME_DATA_DIR } from './src/paths'
const gd = loadGameData(GAME_DATA_DIR)
const comp = parseComp(JSON.parse(readFileSync(DEFAULT_COMP, 'utf8')))
const labels = createRequire(import.meta.url)('../../.claude/auditoria/rotulos/labels.cjs') as Record<string, string[]>
const mark = process.env.MARK as 'brawl' | 'count' | undefined
for (const dir of process.argv.slice(2)) {
  if (!existsSync(dir)) continue
  const id = dir.replace(/[\/]+$/, '').split(/[\/]/).at(-1)?.slice(0, 8) as string
  const files = readdirSync(dir).filter((f) => f.endsWith('.ndjson.gz')).map((f) => join(dir, f))
  if (!files.length) continue
  const a = analyzeBattles(files.flatMap((f) => loadInput(f, gd).segments), gd, comp, mark ? { declared: [{ style: mark, guild: null }] } : {})
  for (const b of a.report.battles) {
    const e = b.style.evidence
    const label = labels[id]?.[0] ?? '?'
    const ok = label.startsWith('?') ? ' ' : label.replace('?', '') === b.style.detected ? 'ok' : 'XX'
    console.log(ok, id, label.padEnd(6), b.style.detected.padEnd(6), b.style.weak ? 'weak' : '    ', `odds=${e?.odds}`, `R=${e?.rhythm} n=${e?.eCasts}`, `share=${e?.dropShare} time=${e?.timeShare} syn=${e?.synced} key=${e?.keyCalls}`, JSON.stringify(b.style.guilds))
  }
}
