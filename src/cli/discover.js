#!/usr/bin/env node
// Reverse-engineering helper for a REAL capture. Prints which events were seen and, for the
// cast events (CastStart, CastSpell, CastHit, ...), guesses which parameter is the caster,
// the spell index and the target position by correlating them with HealthUpdate events
// (whose layout is known). Paste the suggestion into config/protocol-layouts.json.
//
// Usage: npm run discover -- captures/luta.pcap [--dump out/raw.jsonl]

import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readCapture } from '../pipeline.js'
import { jsonReplacer } from '../analyze.js'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { dump: { type: 'string' } } })
if (!positionals.length) {
  console.error('Uso: npm run discover -- <captura.pcap> [--dump out/raw.jsonl]')
  process.exit(1)
}

const raw = []
const { events, stats, gd } = readCapture(positionals[0], {
  layouts: {},
  onRaw: values.dump ? (direction, message, meta) => raw.push({ ts: meta.ts, direction, ...message }) : undefined,
})

const counts = new Map()
for (const e of events) {
  const key = e.type === 'cast' || e.type === 'event' || e.type === 'request' || e.type === 'response' ? `${e.type}:${e.name}` : e.type
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

console.log(`\n${stats.datagrams} datagramas · ${stats.messages} mensagens · ${stats.decodeErrors} erros de decode\n`)
console.log('Eventos mais frequentes:')
for (const [key, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${String(n).padStart(7)}  ${key}`)

// --- correlation -----------------------------------------------------------------------
const knownObjects = new Set(events.filter((e) => e.type === 'character' || e.type === 'join').map((e) => e.objectId))
const hitsByCauser = new Map()
for (const h of events.filter((e) => e.type === 'health' && e.spell > 0)) {
  if (!hitsByCauser.has(h.causer)) hitsByCauser.set(h.causer, [])
  hitsByCauser.get(h.causer).push(h)
}

const castLike = events.filter((e) => e.type === 'cast' || (e.type === 'request' && /Cast|Attack/.test(e.name)))
// Requests (client -> server) share names with events; CastHits is fanned out as CastHit.
const byName = Map.groupBy(castLike, (e) => (e.type === 'request' ? `request:${e.name}` : gd.eventName(e.code)))
const suggestion = {}

for (const [name, list] of byName) {
  console.log(`\n== ${name} (${list.length}) ==`)
  const paramKeys = new Set(list.flatMap((e) => Object.keys(e.params).map(Number)))
  const report = []
  let best = { caster: null, casterScore: 0, spell: null, spellScore: 0, position: null }

  for (const k of [...paramKeys].sort((a, b) => a - b)) {
    if (k >= 252) continue
    const vals = list.map((e) => e.params[k]).filter((v) => v !== undefined)
    const shape = describe(vals)
    const isObject = vals.filter((v) => typeof v === 'number' && knownObjects.has(v)).length / vals.length
    report.push(`  p${String(k).padEnd(3)} ${shape.padEnd(22)} objId:${pct(isObject)}  ex: ${sample(vals)}`)
    if (isObject > best.casterScore) best = { ...best, caster: k, casterScore: isObject }
    if (shape === 'float[2]' && best.position == null) best.position = k
  }

  if (best.caster != null) {
    // For each int param: how often does it equal the spell of the caster's next hit (≤3s)?
    for (const k of paramKeys) {
      if (k >= 252 || k === best.caster) continue
      let tried = 0
      let matched = 0
      for (const e of list) {
        const v = e.params[k]
        const hits = hitsByCauser.get(e.params[best.caster])
        if (typeof v !== 'number' || !Number.isInteger(v) || !hits) continue
        tried++
        if (hits.some((h) => h.ts >= e.ts && h.ts - e.ts <= 3000 && h.spell === v)) matched++
      }
      const score = tried ? matched / tried : 0
      if (score > best.spellScore) best = { ...best, spell: k, spellScore: score }
    }
  }

  console.log(report.join('\n'))
  console.log(
    `  -> sugestão: caster=p${best.caster} (${pct(best.casterScore)})` +
      `${best.spell != null ? `, spell=p${best.spell} (${pct(best.spellScore)} batem com o dano seguinte)` : ''}` +
      `${best.position != null ? `, posição=p${best.position}` : ''}`,
  )
  if (best.caster != null && !name.startsWith('request:')) {
    suggestion[name] = {
      caster: best.caster,
      ...(best.spellScore >= 0.3 ? { spell: best.spell } : {}),
      ...(best.position != null ? { targetPosition: best.position } : {}),
    }
  }
}

console.log('\nSugestão para config/protocol-layouts.json (revise antes de usar):')
console.log(JSON.stringify(suggestion, null, 2))

if (values.dump) {
  writeFileSync(values.dump, raw.map((r) => JSON.stringify(r, jsonReplacer)).join('\n'))
  console.log(`\nDump bruto: ${values.dump}`)
}

function describe(vals) {
  const v = vals.find((x) => x != null)
  if (v == null) return 'null'
  if (Buffer.isBuffer(v)) return `bytes[${v.length}]`
  if (Array.isArray(v)) {
    const inner = typeof v[0] === 'number' ? (Number.isInteger(v[0]) ? 'int' : 'float') : typeof v[0]
    return `${inner}[${v.length}]`
  }
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float'
  return typeof v
}

function sample(vals) {
  return vals
    .slice(0, 3)
    .map((v) => JSON.stringify(v, jsonReplacer))
    .join(' | ')
    .slice(0, 80)
}

function pct(v) {
  return `${Math.round(v * 100)}%`
}
