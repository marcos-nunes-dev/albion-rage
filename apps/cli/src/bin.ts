// ang: command-line tools for the Albion guild analytics.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { type CallerSetup, SLOTS, type SlotName } from '@ang/analysis'
import { analyzeFiles, printSummary } from './commands/analyze'
import { runDemo } from './commands/demo'
import { runDiscover } from './commands/discover'
import { writeSegments } from './commands/segment'
import { runValidate } from './commands/validate'
import { DEFAULT_COMP, userPath } from './paths'

const USAGE = `Uso:
  pnpm ang analyze <gravações...> [--comp arquivo.json] [--out pasta] [--name nome]
                   [--caller Nick[:slot]]... [--corrections correcoes.json]
      Junta as gravações (pcap/pcapng ou segmentos .ndjson.gz) da mesma luta e gera o relatório.
      --caller: quem chamou os drops; slot = skill que ele usa para chamar (Q, W, E, armor, head, shoes).
      --corrections: correções exportadas do relatório (rótulos, ponto do drop).
      Pode passar a pasta do app de gravação inteira: o sessao-*.json salvo pelo app traz os callers.
  pnpm ang validate <gravações...>
      Confere a captura e as premissas da análise (use no primeiro teste real e após patches).
  pnpm ang segment <captura.pcap> [--out pasta]
      Converte a captura no formato que o app vai enviar (.ndjson.gz).
  pnpm ang discover <captura.pcap> [--dump arquivo.jsonl]
      Ajuda a recalibrar o layout dos eventos de cast.
  pnpm ang demo [--out pasta]
      Luta sintética com 2 gravadores, sem precisar do jogo.`

const [command, ...rest] = process.argv.slice(2)
const { values, positionals } = parseArgs({
  args: rest,
  allowPositionals: true,
  options: {
    comp: { type: 'string' },
    out: { type: 'string', default: 'out' },
    name: { type: 'string' },
    dump: { type: 'string' },
    caller: { type: 'string', multiple: true },
    corrections: { type: 'string' },
  },
})

const outDir = userPath(values.out)
const inputs = positionals.map(userPath).flatMap(expandDir)
// The recorder app saves sessao-<id>.json next to the segments: callers and their drop signal.
const sessionFiles = inputs.filter((f) => /sessao-[^/\\]*\.json$/i.test(f))
const files = inputs.filter((f) => !sessionFiles.includes(f) && !/\.json$/i.test(f))

switch (command) {
  case 'analyze':
    if (!files.length) fail()
    printSummary(
      analyzeFiles(files, {
        compFile: values.comp ? userPath(values.comp) : DEFAULT_COMP,
        outDir,
        ...(values.name ? { name: values.name } : {}),
        callers: [...(values.caller ?? []).map(parseCaller), ...sessionFiles.flatMap(sessionCallers)],
        ...(values.corrections ? { correctionsFile: userPath(values.corrections) } : {}),
      }),
    )
    break
  case 'validate':
    if (!files.length) fail()
    process.exitCode = runValidate(files) ? 0 : 1
    break
  case 'segment':
    if (!files.length) fail()
    for (const file of files) writeSegments(file, outDir)
    break
  case 'discover':
    if (!files[0]) fail()
    runDiscover(files[0], values.dump ? userPath(values.dump) : undefined)
    break
  case 'demo':
    printSummary(runDemo(outDir, userPath('captures')))
    break
  default:
    fail()
}

/** Files of a folder (the recorder app writes one folder per day). */
function expandDir(path: string): string[] {
  if (!existsSync(path) || !statSync(path).isDirectory()) return [path]
  return readdirSync(path)
    .filter((f) => /\.(pcap(ng)?|ndjson(\.gz)?|json)$/i.test(f) && !/^captura-/i.test(f))
    .map((f) => join(path, f))
}

function sessionCallers(file: string): CallerSetup[] {
  const session = JSON.parse(readFileSync(file, 'utf8')) as { callers?: CallerSetup[] }
  return session.callers ?? []
}

/** "Nick" or "Nick:W" (slot names as in the comp: Q, W, E, armor, head, shoes, potion, food). */
function parseCaller(value: string): CallerSetup {
  const [name = '', slot] = value.split(':')
  if (slot && !(slot in SLOTS)) {
    console.error(`Slot desconhecido em --caller ${value}. Use: ${Object.keys(SLOTS).join(', ')}`)
    process.exit(1)
  }
  return { name, dropSlot: (slot as SlotName | undefined) ?? null }
}

function fail(): never {
  console.error(USAGE)
  process.exit(1)
}
