// ang: command-line tools for the Albion guild analytics.
//   ang analyze <captura.pcap> [--comp arquivo.json] [--out pasta]
//   ang discover <captura.pcap> [--dump out/raw.jsonl]
//   ang demo [--out pasta]

import { parseArgs } from 'node:util'
import { analyzeFile, printSummary } from './commands/analyze'
import { runDemo } from './commands/demo'
import { runDiscover } from './commands/discover'
import { DEFAULT_COMP, userPath } from './paths'

const USAGE = `Uso:
  pnpm ang analyze <captura.pcap|pcapng> [--comp arquivo.json] [--out pasta]
  pnpm ang discover <captura.pcap> [--dump arquivo.jsonl]
  pnpm ang demo [--out pasta]`

const [command, ...rest] = process.argv.slice(2)
const { values, positionals } = parseArgs({
  args: rest,
  allowPositionals: true,
  options: {
    comp: { type: 'string' },
    out: { type: 'string', default: 'out' },
    dump: { type: 'string' },
  },
})

const outDir = userPath(values.out)

switch (command) {
  case 'analyze': {
    if (!positionals.length) fail()
    const compFile = values.comp ? userPath(values.comp) : DEFAULT_COMP
    for (const file of positionals) printSummary(analyzeFile(userPath(file), { compFile, outDir }))
    break
  }
  case 'discover': {
    const [file] = positionals
    if (!file) fail()
    runDiscover(userPath(file), values.dump ? userPath(values.dump) : undefined)
    break
  }
  case 'demo':
    printSummary(runDemo(outDir, userPath('captures')))
    break
  default:
    fail()
}

function fail(): never {
  console.error(USAGE)
  process.exit(1)
}
