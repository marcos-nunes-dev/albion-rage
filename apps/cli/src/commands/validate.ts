// Health checks of real recordings: is the capture complete, do the decoders still match the game
// (after a patch), and do the assumptions the analysis relies on hold? Answers the open questions of
// docs/catalogo-de-dados.md on the first real multi-recorder fight.

import type { AlbionEvent, CastEvent, RecordingSegment } from '@ang/albion'
import { mergeSegments } from '@ang/analysis'
import { loadGameData } from '@ang/game-data/node'
import { type InputSource, loadInput } from '../inputs'
import { GAME_DATA_DIR } from '../paths'

type Level = 'ok' | 'warn' | 'fail' | 'info'
const ICON: Record<Level, string> = { ok: '✅', warn: '⚠️ ', fail: '❌', info: 'ℹ️ ' }

export interface Check {
  level: Level
  text: string
}

export function runValidate(files: string[]): boolean {
  const gd = loadGameData(GAME_DATA_DIR)
  const sources = files.map((f) => loadInput(f, gd))
  let failed = false
  for (const source of sources) {
    console.log(`\n### ${source.file}`)
    for (const check of validateSource(source)) {
      console.log(`${ICON[check.level]} ${check.text}`)
      if (check.level === 'fail') failed = true
    }
  }
  if (sources.length > 1) {
    console.log('\n### Entre gravações')
    for (const check of validateCross(sources.flatMap((s) => s.segments))) console.log(`${ICON[check.level]} ${check.text}`)
  }
  return !failed
}

export function validateSource(source: InputSource): Check[] {
  const checks: Check[] = []
  const events = source.segments.flatMap((s) => s.events)
  const r = source.recording

  if (r) {
    const p = r.photon
    checks.push(
      level(
        p.decodeErrors === 0,
        'fail',
        `${r.datagrams} datagramas, ${p.messages} mensagens Photon, ${p.decodeErrors} erros de decodificação`,
      ),
    )
    checks.push({
      level: 'info',
      text: `${p.retransmissions} retransmissões descartadas, ${p.fragmentsDropped} fragmentos perdidos, ${p.encryptedMessages + p.encryptedPackets} criptografadas`,
    })
    const anomalies = Object.entries(r.anomalies)
    checks.push(
      anomalies.length
        ? {
            level: 'warn',
            text: `Eventos rejeitados pela validação (layout pode ter mudado após patch): ${anomalies.map(([k, v]) => `${k}=${v}`).join(', ')}`,
          }
        : { level: 'ok', text: 'Nenhum evento rejeitado pela validação' },
    )
  } else if (source.rejected) {
    checks.push({ level: 'warn', text: `${source.rejected} eventos do segmento rejeitados pela validação` })
  }

  if (!source.segments.length) return [...checks, { level: 'fail', text: 'Nenhum evento do Albion encontrado' }]

  for (const s of source.segments) {
    const { clock } = s.meta
    const jitter = clock.jitter ?? 0
    checks.push(
      level(
        clock.offset != null && jitter < 100,
        'warn',
        `Segmento mapa ${s.meta.cluster ?? '?'} (${s.meta.server ?? 'servidor ?'}), gravador ${s.meta.recorder?.name ?? '?'}: ${s.events.length} eventos, relógio ±${jitter.toFixed(0)} ms`,
      ),
    )
  }
  if (!source.segments.some((s) => s.meta.recorder)) {
    checks.push({ level: 'warn', text: 'Entrada no mapa (Join) não capturada: comece a gravar antes de entrar no mapa da luta' })
  }

  checks.push(...tickFields(source.segments))
  checks.push(...castInvariants(events))
  checks.push(...loadoutConsistency(events))

  const count = (type: AlbionEvent['type']) => events.filter((e) => e.type === type).length
  checks.push({
    level: 'info',
    text: `Mortes/abates/knockdowns vistos: kill=${count('kill')} death=${count('death')} knockdown=${count('knockdown')} (layouts ainda não confirmados em luta real)`,
  })
  checks.push({
    level: 'info',
    text: `Puxões/knockbacks: ${count('forcedMovement')} · buffs/debuffs: ${count('effects')} · party: ${count('party')}`,
  })
  return checks
}

/** Every field we treat as "current server tick" must agree with the segment clock (a stale tick field broke segmentation once). */
function tickFields(segments: RecordingSegment[]): Check[] {
  const checks: Check[] = []
  const deviations = new Map<string, number[]>()
  for (const s of segments) {
    const offset = s.meta.clock.offset
    if (offset == null) continue
    for (const e of s.events) {
      if (e.tick == null || e.tickEstimated) continue
      const key = e.type === 'cast' ? `cast:${e.kind}` : e.type
      const list = deviations.get(key) ?? []
      list.push(Math.abs(e.ts - e.tick - offset))
      deviations.set(key, list)
    }
  }
  const bad = [...deviations].filter(([, d]) => median(d) > 1000)
  checks.push(
    bad.length
      ? {
          level: 'fail',
          text: `Campo de tick inconsistente (não é o tick atual) em: ${bad.map(([k, d]) => `${k} (~${Math.round(median(d))} ms)`).join(', ')}`,
        }
      : { level: 'ok', text: `Ticks do servidor consistentes em ${deviations.size} tipos de evento` },
  )
  return checks
}

function castInvariants(events: AlbionEvent[]): Check[] {
  const casts = events.filter((e): e is CastEvent => e.type === 'cast')
  const spells = casts.filter((c) => c.kind === 'spell')
  const spellKeys = new Set(spells.map((c) => `${c.caster}|${c.seq}`))
  const hits = casts.filter((c) => c.kind === 'hit' && c.seq != null && c.seq > 0)
  const linked = hits.filter((c) => spellKeys.has(`${c.caster}|${c.seq}`)).length
  const checks: Check[] = []
  if (hits.length) {
    const share = linked / hits.length
    checks.push(level(share >= 0.8, 'warn', `CastHit ligado ao CastSpell pela sequência: ${pct(share)} de ${hits.length}`))
  } else checks.push({ level: 'info', text: 'Nenhum CastHit com sequência para conferir' })

  // Other PLAYERS (characters announced by NewCharacter), not mobs and not the recorder itself.
  const playerIds = new Set(events.flatMap((e) => (e.type === 'character' ? [e.objectId] : [])))
  const others = spells.filter((c) => playerIds.has(c.caster) && c.seq != null && c.seq > 0)
  const withAim = others.filter((c) => c.target != null).length
  checks.push(
    others.length
      ? level(
          withAim / others.length >= 0.8,
          'warn',
          `CastSpell de OUTROS jogadores com posição da mira: ${pct(withAim / others.length)} de ${others.length}`,
        )
      : { level: 'info', text: 'Nenhum CastSpell de outros jogadores (gravar uma luta com mais gente)' },
  )
  return checks
}

/** The spells players cast should be in the loadout their NewCharacter announced. */
function loadoutConsistency(events: AlbionEvent[]): Check[] {
  const loadouts = new Map<number, Set<number>>()
  for (const e of events) if (e.type === 'character' && e.loadout) loadouts.set(e.objectId, new Set(e.loadout.filter((s) => s > 0)))
  let checked = 0
  let inLoadout = 0
  for (const e of events) {
    if (e.type !== 'cast' || e.kind !== 'spell' || e.spell == null || !e.seq) continue
    const loadout = loadouts.get(e.caster)
    if (!loadout?.size) continue
    checked++
    if (loadout.has(e.spell)) inLoadout++
  }
  if (!checked) return [{ level: 'info', text: 'Sem casts de jogadores com loadout conhecido para conferir' }]
  return [
    level(inLoadout / checked >= 0.7, 'warn', `Skills usadas que estão no loadout anunciado: ${pct(inLoadout / checked)} de ${checked}`),
  ]
}

export function validateCross(segments: RecordingSegment[]): Check[] {
  const checks: Check[] = []
  const battles = mergeSegments(segments)
  for (const b of battles) {
    if (b.recorders.length < 2) {
      checks.push({
        level: 'info',
        text: `Mapa ${b.cluster ?? '?'}: só ${b.recorders.map((r) => r.name).join(', ')} (nada para consolidar)`,
      })
      continue
    }
    const share = b.stats.mergedEvents ? b.stats.corroborated / b.stats.mergedEvents : 0
    checks.push(
      level(
        b.stats.corroborated > 0,
        'fail',
        `Mapa ${b.cluster}: ${b.recorders.map((r) => r.name).join(' + ')} consolidados · ${b.stats.inputEvents} eventos -> ${b.stats.mergedEvents} (${pct(share)} vistos por 2+ gravadores)`,
      ),
    )
  }
  const keys = new Set(segments.map((s) => `${s.meta.server}|${s.meta.cluster}`))
  if (battles.length > keys.size) {
    checks.push({
      level: 'warn',
      text: 'Gravações do mesmo mapa não foram consolidadas (ids de objeto divergentes ou instâncias diferentes)',
    })
  }
  return checks
}

function level(ok: boolean, otherwise: Level, text: string): Check {
  return { level: ok ? 'ok' : otherwise, text }
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}
