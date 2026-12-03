// Scratch: L('…') phrases of the report page without an English entry.
import { readFileSync } from 'node:fs'
import { EN } from './src'

for (const f of ['../report/src/client.ts', '../report/src/html.ts']) {
  const src = readFileSync(f, 'utf8')
  const keys = new Set([...src.matchAll(/\bL\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] as string).replace(/\\'/g, "'")))
  const missing = [...keys].filter((k) => !(k in EN) && k !== '…')
  console.log(f, keys.size, 'sem ingles:', missing.length)
  for (const k of missing) console.log('   ', JSON.stringify(k))
}
