#!/usr/bin/env node
// Usage: npm run analyze -- captures/luta.pcap [--config config/kite-comp.json] [--out out]

import { parseArgs } from 'node:util'
import { analyzeFile, printSummary } from '../analyze.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { config: { type: 'string', default: 'config/kite-comp.json' }, out: { type: 'string', default: 'out' } },
})

if (!positionals.length) {
  console.error('Uso: npm run analyze -- <captura.pcap|pcapng> [--config arquivo.json] [--out pasta]')
  process.exit(1)
}

for (const file of positionals) printSummary(analyzeFile(file, { configFile: values.config, outDir: values.out }))
