// Extracts a few real messages of each decoded type from a capture into an anonymized fixture used
// by @ang/albion's decoder tests. Names/guilds are replaced, GUID bytes zeroed, and only the
// parameters the decoders read are kept.
// Usage: pnpm --filter @ang/cli exec tsx scripts/extract-fixtures.ts <captura.pcap>

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type DecodedMessage, recordPcap, toJson } from '@ang/albion'
import { loadGameData } from '@ang/game-data/node'
import type { Parameters, PhotonValue } from '@ang/protocol'
import { GAME_DATA_DIR, REPO_ROOT, userPath } from '../src/paths'

const WANTED: Record<string, number> = {
  'event:CastSpell': 4,
  'event:CastStart': 2,
  'event:CastFinished': 2,
  'event:CastHit': 4,
  'event:CastHits': 2,
  'event:CastSpells': 1,
  'event:NewSpellEffectArea': 1,
  'event:ForcedMovement': 2,
  'event:HealthUpdate': 4,
  'event:HealthUpdates': 2,
  'event:NewCharacter': 2,
  'event:CharacterEquipmentChanged': 1,
  'event:TimeSync': 1,
  'event:ActiveSpellEffectsUpdate': 1,
  'event:Mounted': 1,
  'event:NewMob': 1,
  'event:RegenerationHealthChanged': 1,
  'event:Attack': 1,
  'event:Leave': 1,
  'event:Move': 1,
  'request:Move': 1,
  'request:CastStart': 2,
  'response:ChangeCluster': 1,
  'response:GetGameServerByCluster': 1,
}

/** Parameters kept per message (everything else is dropped). */
const KEEP: Record<string, number[]> = {
  'event:NewCharacter': [0, 1, 7, 8, 40, 43, 51],
  'event:CharacterEquipmentChanged': [0, 1, 2, 7],
  'event:NewMob': [0, 1, 7, 9],
  'request:Move': [0, 1, 3],
}

const [file] = process.argv.slice(2)
if (!file) {
  console.error('Uso: tsx scripts/extract-fixtures.ts <captura.pcap>')
  process.exit(1)
}

const picked: DecodedMessage[] = []
const counts: Record<string, number> = {}
recordPcap(readFileSync(userPath(file)), loadGameData(GAME_DATA_DIR), {
  onMessage: (m) => {
    const key = `${m.direction}:${m.name}`
    const want = WANTED[key] ?? 0
    if (m.events.length === 0 || (counts[key] ?? 0) >= want) return
    counts[key] = (counts[key] ?? 0) + 1
    picked.push(m)
  },
})

const names = new Map<string, string>()
const alias = (value: string, prefix: string) => {
  if (!value) return value
  if (!names.has(value)) names.set(value, `${prefix}${names.size + 1}`)
  return names.get(value) as string
}

const lines = picked.map((m) => {
  const key = `${m.direction}:${m.name}`
  const keep = KEEP[key]
  const params: Parameters = {}
  for (const [k, v] of Object.entries(m.params)) {
    const index = Number(k)
    if (keep && !keep.includes(index) && index < 252) continue
    params[index] = anonymize(key, index, v)
  }
  return toJson({ ts: m.ts, direction: m.direction, name: m.name, code: m.code, params })
})

function anonymize(key: string, index: number, v: PhotonValue): PhotonValue {
  if (key === 'event:NewCharacter') {
    if (index === 1 && typeof v === 'string') return alias(v, 'Player')
    if ((index === 8 || index === 51) && typeof v === 'string') return alias(v, 'Guild')
    if (index === 7 && Buffer.isBuffer(v)) return Buffer.alloc(v.length)
  }
  return v
}

const out = join(REPO_ROOT, 'packages', 'albion', 'test', 'fixtures', 'real-2026-11-27.ndjson')
writeFileSync(out, `${lines.join('\n')}\n`)
console.log(`${lines.length} mensagens -> ${out}`)
console.log(counts)
