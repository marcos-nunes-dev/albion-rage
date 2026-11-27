// Reverse-engineering helper for a REAL capture. Prints which events were seen and, for the
// cast events (CastStart, CastSpell, CastHit, ...), guesses which parameter is the caster,
// the spell index and the target position by correlating them with HealthUpdate events
// (whose layout is known). Review the suggestion before updating @ang/albion's layouts.

import { readFileSync, writeFileSync } from 'node:fs'
import type { AlbionEvent, CastEvent, CastLayout, CastLayouts, HealthEvent, RawOperation } from '@ang/albion'
import { readCapture } from '@ang/analysis'
import { loadGameData } from '@ang/game-data/node'
import type { Parameters, PhotonValue } from '@ang/protocol'
import { GAME_DATA_DIR } from '../paths'
import { jsonReplacer } from './analyze'

type CastLike = CastEvent | RawOperation

interface Guess {
  caster: number | null
  casterScore: number
  spell: number | null
  spellScore: number
  position: number | null
}

export function runDiscover(file: string, dumpFile?: string): void {
  const gd = loadGameData(GAME_DATA_DIR)
  const raw: unknown[] = []
  const { events, stats } = readCapture(readFileSync(file), gd, {
    layouts: {},
    onRaw: dumpFile ? (direction, message, meta) => raw.push({ ts: meta.ts, direction, ...message }) : undefined,
  })

  const counts = new Map<string, number>()
  for (const e of events) {
    const key = 'name' in e && e.type !== 'join' && e.type !== 'character' ? `${e.type}:${e.name}` : e.type
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  console.log(`\n${stats.datagrams} datagramas · ${stats.messages} mensagens · ${stats.decodeErrors} erros de decode\n`)
  console.log('Eventos mais frequentes:')
  for (const [key, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${String(n).padStart(7)}  ${key}`)

  // --- correlation -----------------------------------------------------------------------
  const knownObjects = new Set(
    events.flatMap((e) => ((e.type === 'character' || e.type === 'join') && e.objectId != null ? [e.objectId] : [])),
  )
  const hitsByCauser = new Map<number, HealthEvent[]>()
  for (const h of events) {
    if (h.type !== 'health' || h.spell == null || h.spell <= 0 || h.causer == null) continue
    const list = hitsByCauser.get(h.causer) ?? []
    list.push(h)
    hitsByCauser.set(h.causer, list)
  }

  const castLike = events.filter(
    (e: AlbionEvent): e is CastLike => e.type === 'cast' || (e.type === 'request' && /Cast|Attack/.test(e.name)),
  )
  // Requests (client -> server) share names with events; CastHits is fanned out as CastHit.
  const byName = new Map<string, CastLike[]>()
  for (const e of castLike) {
    const key = e.type === 'request' ? `request:${e.name}` : gd.eventName(e.code)
    byName.set(key, [...(byName.get(key) ?? []), e])
  }
  const suggestion: CastLayouts = {}

  for (const [name, list] of byName) {
    console.log(`\n== ${name} (${list.length}) ==`)
    const paramKeys = new Set(list.flatMap((e) => Object.keys(e.params).map(Number)))
    let best: Guess = { caster: null, casterScore: 0, spell: null, spellScore: 0, position: null }

    for (const k of [...paramKeys].sort((a, b) => a - b)) {
      if (k >= 252) continue
      const vals = list.map((e) => e.params[k]).filter((v): v is PhotonValue => v !== undefined)
      const shape = describe(vals)
      const isObject = vals.filter((v) => typeof v === 'number' && knownObjects.has(v)).length / vals.length
      console.log(`  p${String(k).padEnd(3)} ${shape.padEnd(22)} objId:${pct(isObject)}  ex: ${sample(vals)}`)
      if (isObject > best.casterScore) best = { ...best, caster: k, casterScore: isObject }
      if (shape === 'float[2]' && best.position == null) best = { ...best, position: k }
    }

    if (best.caster != null) best = guessSpell(list, paramKeys, best, hitsByCauser)

    console.log(
      `  -> sugestão: caster=p${best.caster} (${pct(best.casterScore)})` +
        `${best.spell != null ? `, spell=p${best.spell} (${pct(best.spellScore)} batem com o dano seguinte)` : ''}` +
        `${best.position != null ? `, posição=p${best.position}` : ''}`,
    )
    if (best.caster != null && !name.startsWith('request:')) {
      const layout: CastLayout = { caster: best.caster }
      if (best.spellScore >= 0.3 && best.spell != null) layout.spell = best.spell
      if (best.position != null) layout.targetPosition = best.position
      suggestion[name] = layout
    }
  }

  console.log('\nSugestão de layouts (revise antes de atualizar packages/albion/src/layouts.ts):')
  console.log(JSON.stringify(suggestion, null, 2))

  if (dumpFile) {
    writeFileSync(dumpFile, raw.map((r) => JSON.stringify(r, jsonReplacer)).join('\n'))
    console.log(`\nDump bruto: ${dumpFile}`)
  }
}

/** For each int param: how often does it equal the spell of the caster's next hit (≤3s)? */
function guessSpell(list: CastLike[], paramKeys: Set<number>, best: Guess, hitsByCauser: Map<number, HealthEvent[]>): Guess {
  let result = best
  for (const k of paramKeys) {
    if (k >= 252 || k === best.caster) continue
    let tried = 0
    let matched = 0
    for (const e of list) {
      const v = e.params[k]
      const caster = (e.params as Parameters)[best.caster as number]
      const hits = typeof caster === 'number' ? hitsByCauser.get(caster) : undefined
      if (typeof v !== 'number' || !Number.isInteger(v) || !hits) continue
      tried++
      if (hits.some((h) => h.ts >= e.ts && h.ts - e.ts <= 3000 && h.spell === v)) matched++
    }
    const score = tried ? matched / tried : 0
    if (score > result.spellScore) result = { ...result, spell: k, spellScore: score }
  }
  return result
}

function describe(vals: PhotonValue[]): string {
  const v = vals.find((x) => x != null)
  if (v == null) return 'null'
  if (Buffer.isBuffer(v)) return `bytes[${v.length}]`
  if (Array.isArray(v)) {
    const first = v[0]
    const inner = typeof first === 'number' ? (Number.isInteger(first) ? 'int' : 'float') : typeof first
    return `${inner}[${v.length}]`
  }
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float'
  return typeof v
}

function sample(vals: PhotonValue[]): string {
  return vals
    .slice(0, 3)
    .map((v) => JSON.stringify(v, jsonReplacer))
    .join(' | ')
    .slice(0, 80)
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}
