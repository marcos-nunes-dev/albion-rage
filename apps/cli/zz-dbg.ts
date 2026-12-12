import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyzeBattles, parseComp, weaponRole } from '@ang/analysis'
import { inFamily } from '../../packages/analysis/src/util'
import { loadGameData } from '@ang/game-data/node'
import { loadInput } from './src/inputs'
import { DEFAULT_COMP, GAME_DATA_DIR } from './src/paths'
const gd = loadGameData(GAME_DATA_DIR)
const comp = parseComp(JSON.parse(readFileSync(DEFAULT_COMP, 'utf8')))
const dir = process.argv[2] as string
const files = readdirSync(dir).filter((f) => f.endsWith('.ndjson.gz')).map((f) => join(dir, f))
const a = analyzeBattles(files.flatMap((f) => loadInput(f, gd).segments), gd, comp)
const w = a.worlds[0]!
const names = new Map<string, number>()
for (const p of w.players.values()) {
  if (!p.friendly || weaponRole(p.equipment[0]?.base) === 'Tanque / engage') continue
  const e = p.loadout[2] ?? -1
  const roots = e > 0 ? [gd.spell(e).name] : gd.weaponESpells(p.equipment[0]?.base)
  for (const c of w.spellsByPlayer.get(p.name) ?? []) {
    if (c.seq != null && c.seq <= 0) continue
    const n = c.spellInfo?.name ?? ''
    if (!roots.some((r) => inFamily(n, r))) continue
    const exact = roots.some((r) => n.startsWith(r))
    const k = `${roots[0]} <- ${n} ${exact ? '' : '(family only)'}`
    names.set(k, (names.get(k) ?? 0) + 1)
  }
}
console.log([...names].sort().map(([k, v]) => `${v}\t${k}`).join('\n'))
