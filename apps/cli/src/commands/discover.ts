// Reverse-engineering helper for a REAL capture: which messages were seen and, for cast-like
// messages, which parameter looks like the caster / the spell / a world position, by correlating
// with HealthUpdate (layout known). Used to (re)calibrate packages/albion/src/layouts.ts after patches.

import { readFileSync, writeFileSync } from 'node:fs'
import { type DecodedMessage, type HealthEvent, recordPcap, toJson } from '@ang/albion'
import { loadGameData } from '@ang/game-data/node'
import type { PhotonValue } from '@ang/protocol'
import { GAME_DATA_DIR } from '../paths'

interface Guess {
  caster: number | null
  casterScore: number
  spell: number | null
  spellScore: number
  position: number | null
}

const CAST_LIKE = /Cast|Attack|SpellEffectArea|ForcedMovement|Channeling/

export function runDiscover(file: string, dumpFile?: string): void {
  const gd = loadGameData(GAME_DATA_DIR)
  const messages: DecodedMessage[] = []
  const recording = recordPcap(readFileSync(file), gd, { onMessage: (m) => messages.push(m) })

  const counts = new Map<string, number>()
  for (const m of messages) counts.set(`${m.direction}:${m.name}`, (counts.get(`${m.direction}:${m.name}`) ?? 0) + 1)
  console.log(`\n${recording.datagrams} datagramas · ${messages.length} mensagens · ${recording.photon.decodeErrors} erros de decode\n`)
  console.log('Mensagens mais frequentes:')
  for (const [key, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${String(n).padStart(7)}  ${key}`)

  const knownObjects = new Set<number>()
  const hitsByCauser = new Map<number, HealthEvent[]>()
  for (const m of messages) {
    for (const e of m.events) {
      if (e.type === 'character' || e.type === 'join') knownObjects.add(e.objectId)
      if (e.type === 'health' && e.spell > 0) hitsByCauser.set(e.causer, [...(hitsByCauser.get(e.causer) ?? []), e])
    }
  }

  const groups = new Map<string, DecodedMessage[]>()
  for (const m of messages) {
    if (!CAST_LIKE.test(m.name)) continue
    const key = `${m.direction}:${m.name}`
    groups.set(key, [...(groups.get(key) ?? []), m])
  }

  for (const [name, list] of groups) {
    console.log(`\n== ${name} (${list.length}) ==`)
    const keys = [...new Set(list.flatMap((m) => Object.keys(m.params).map(Number)))].filter((k) => k < 252).sort((a, b) => a - b)
    let best: Guess = { caster: null, casterScore: 0, spell: null, spellScore: 0, position: null }
    for (const k of keys) {
      const vals = list.map((m) => m.params[k]).filter((v): v is PhotonValue => v !== undefined)
      const shape = describe(vals)
      const objectShare = vals.filter((v) => typeof v === 'number' && knownObjects.has(v)).length / vals.length
      console.log(`  p${String(k).padEnd(3)} ${shape.padEnd(22)} objId:${pct(objectShare)}  ex: ${sample(vals)}`)
      if (objectShare > best.casterScore) best = { ...best, caster: k, casterScore: objectShare }
      if (shape === 'float[2]' && best.position == null) best = { ...best, position: k }
    }
    if (best.caster != null) best = guessSpell(list, keys, best, hitsByCauser)
    console.log(
      `  -> sugestão: caster=p${best.caster} (${pct(best.casterScore)})` +
        `${best.spell != null ? `, spell=p${best.spell} (${pct(best.spellScore)} batem com o dano seguinte)` : ''}` +
        `${best.position != null ? `, posição=p${best.position}` : ''}`,
    )
  }
  console.log('\nCompare com packages/albion/src/layouts.ts (a sugestão é heurística: confirme manualmente).')

  if (dumpFile) {
    writeFileSync(dumpFile, messages.map((m) => toJson({ ts: m.ts, direction: m.direction, name: m.name, params: m.params })).join('\n'))
    console.log(`Dump bruto: ${dumpFile}`)
  }
}

/** For each int param: how often does it equal the spell of the caster's next hit (≤3s)? */
function guessSpell(list: DecodedMessage[], keys: number[], best: Guess, hitsByCauser: Map<number, HealthEvent[]>): Guess {
  let result = best
  for (const k of keys) {
    if (k === best.caster) continue
    let tried = 0
    let matched = 0
    for (const m of list) {
      const v = m.params[k]
      const caster = m.params[best.caster as number]
      const hits = typeof caster === 'number' ? hitsByCauser.get(caster) : undefined
      if (typeof v !== 'number' || !Number.isInteger(v) || !hits) continue
      tried++
      if (hits.some((h) => h.ts >= m.ts && h.ts - m.ts <= 3000 && h.spell === v)) matched++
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
    .map((v) => toJson(v))
    .join(' | ')
    .slice(0, 80)
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}
