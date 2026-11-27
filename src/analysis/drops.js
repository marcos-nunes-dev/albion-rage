// Detects coordinated "drops" (bursts of E skills from our side landing on enemies) and
// grades each player against the kite comp timeline: role order and the deadline before
// the anchor (Permafrost Prism explosion).

const DEFAULTS = {
  dropGapSeconds: 4,
  minDropPlayers: 3,
  deadlineBeforeAnchorMs: 500,
  orderToleranceMs: 150,
  presenceWindowSeconds: 20,
}

export function analyzeDrops(session, gd, config) {
  const cfg = { ...DEFAULTS, ...config }
  const dropSpellCache = new Map()

  const isDropSpell = (player, spellName) => {
    const key = `${player.weapon?.base}|${spellName}`
    if (!dropSpellCache.has(key)) dropSpellCache.set(key, matchesDropSpell(player, spellName, gd))
    return dropSpellCache.get(key)
  }

  const damageToEnemy = (h) =>
    h.change < 0 && h.causerPlayer?.friendly && !h.targetPlayer?.friendly && h.origin !== 'reflect'

  const dropHits = session.hits.filter(
    (h) => damageToEnemy(h) && h.causerPlayer.role && h.spellInfo.index > 0 && isDropSpell(h.causerPlayer, h.spellInfo.name),
  )

  const clusters = []
  for (const hit of dropHits) {
    const last = clusters.at(-1)
    if (last && hit.ts - last.at(-1).ts <= cfg.dropGapSeconds * 1000) last.push(hit)
    else clusters.push([hit])
  }

  const drops = clusters
    .filter((c) => new Set(c.map((h) => h.causerPlayer.name)).size >= cfg.minDropPlayers)
    .map((cluster, i) => buildDrop(i + 1, cluster, session, cfg, damageToEnemy))

  return { drops, summary: summarize(drops), dropHitCount: dropHits.length }
}

function matchesDropSpell(player, spellName, gd) {
  const role = player.role
  if (role.dropSpells === 'any') return true
  const prefixes = Array.isArray(role.dropSpells) && role.dropSpells.length ? role.dropSpells : gd.weaponESpells(player.weapon?.base)
  if (!prefixes.length) return true
  return prefixes.some((prefix) => spellName === prefix || spellName.startsWith(`${prefix}_`))
}

function buildDrop(number, cluster, session, cfg, damageToEnemy) {
  const start = cluster[0].ts
  const end = cluster.at(-1).ts

  const participants = new Map()
  for (const hit of cluster) {
    const p = hit.causerPlayer
    if (!participants.has(p.name)) {
      participants.set(p.name, {
        player: p,
        role: p.role,
        firstHit: hit.ts,
        firstSpell: hit.spellInfo.name,
        dropHits: [],
        targets: new Set(),
        damage: 0,
        reflected: 0,
        status: 'ok',
        issues: [],
      })
    }
    const entry = participants.get(p.name)
    entry.dropHits.push(hit)
    entry.targets.add(hit.target)
  }

  const windowStart = start - 3000
  const windowEnd = end + 1500
  const windowHits = session.hits.filter((h) => h.ts >= windowStart && h.ts <= windowEnd)

  for (const h of windowHits) {
    if (damageToEnemy(h)) {
      const entry = participants.get(h.causerPlayer.name)
      if (entry) entry.damage += -h.change
    }
    if (h.origin === 'reflect' && h.change < 0 && h.targetPlayer?.friendly) {
      const entry = participants.get(h.targetPlayer.name)
      if (entry) entry.reflected += -h.change
    }
  }

  const anchorEntries = [...participants.values()].filter((e) => e.role.id === cfg.anchorRole)
  const anchor = anchorEntries.length ? Math.min(...anchorEntries.map((e) => e.firstHit)) : null

  const entries = [...participants.values()]
  for (const entry of entries) grade(entry, entries, anchor, cfg)

  const presence = cfg.presenceWindowSeconds * 1000
  const missing = [...session.players.values()]
    .filter((p) => p.friendly && p.role && !participants.has(p.name))
    .filter((p) => p.activity.some((t) => t >= start - presence && t <= end + presence))
    .map((p) => ({ player: p, role: p.role, status: 'missing', issues: ['sem dano com a skill de drop neste drop'] }))

  const casts = session.casts.filter(
    (c) => c.ts >= windowStart && c.ts <= windowEnd && c.casterPlayer?.friendly && c.casterPlayer.role,
  )

  const roleOrder = roleSequence(entries)
  const graded = entries.filter((e) => e.role.id !== cfg.anchorRole)
  const okCount = graded.filter((e) => e.status === 'ok').length
  const expected = graded.length + missing.filter((m) => m.role.id !== cfg.anchorRole).length

  return {
    number,
    start,
    end,
    anchor,
    reference: anchor ?? start,
    participants: entries.sort((a, b) => a.firstHit - b.firstHit),
    missing,
    casts,
    roleOrder,
    enemiesHit: new Set(cluster.map((h) => h.target)).size,
    totalDamage: entries.reduce((sum, e) => sum + e.damage, 0),
    score: expected ? okCount / expected : null,
  }
}

function grade(entry, entries, anchor, cfg) {
  if (entry.role.id === cfg.anchorRole) {
    entry.status = 'anchor'
    entry.delta = anchor != null ? entry.firstHit - anchor : null
    return
  }

  entry.delta = anchor != null ? entry.firstHit - anchor : null

  if (anchor != null && entry.firstHit > anchor) {
    entry.status = 'late'
    entry.issues.push(`caiu ${fmtMs(entry.firstHit - anchor)} DEPOIS da explosão do prisma`)
  } else if (anchor != null && entry.firstHit > anchor - cfg.deadlineBeforeAnchorMs) {
    entry.status = 'late'
    entry.issues.push(`caiu a ${fmtMs(anchor - entry.firstHit)} da explosão (meta: ≥ ${cfg.deadlineBeforeAnchorMs}ms antes)`)
  }

  // Must not land before the median of the previous role group (e.g. cravada before the pierces).
  const previousOrder = Math.max(
    -Infinity,
    ...entries.filter((e) => e.role.order < entry.role.order && e.role.id !== cfg.anchorRole).map((e) => e.role.order),
  )
  if (Number.isFinite(previousOrder)) {
    const previous = entries.filter((e) => e.role.order === previousOrder)
    const reference = median(previous.map((e) => e.firstHit))
    if (entry.firstHit < reference - cfg.orderToleranceMs) {
      entry.status = entry.status === 'late' ? 'late' : 'early'
      entry.issues.push(`caiu ${fmtMs(reference - entry.firstHit)} antes do grupo ${previous[0].role.label}`)
    }
  }
}

function roleSequence(entries) {
  const groups = new Map()
  for (const e of entries) {
    if (!groups.has(e.role.id)) groups.set(e.role.id, { role: e.role, times: [] })
    groups.get(e.role.id).times.push(e.firstHit)
  }
  const actual = [...groups.values()]
    .map((g) => ({ role: g.role, median: median(g.times) }))
    .sort((a, b) => a.median - b.median)
  let correct = true
  for (let i = 1; i < actual.length; i++) {
    if (actual[i].role.order < actual[i - 1].role.order) correct = false
  }
  return { actual, correct }
}

function summarize(drops) {
  const byPlayer = new Map()
  const get = (p) => {
    if (!byPlayer.has(p.name)) byPlayer.set(p.name, { player: p, drops: 0, ok: 0, late: 0, early: 0, missing: 0, deltas: [], damage: 0, reflected: 0 })
    return byPlayer.get(p.name)
  }
  for (const drop of drops) {
    for (const e of drop.participants) {
      const s = get(e.player)
      s.drops++
      if (e.status in s) s[e.status]++
      if (e.delta != null) s.deltas.push(e.delta)
      s.damage += e.damage
      s.reflected += e.reflected
    }
    for (const m of drop.missing) get(m.player).missing++
  }
  return [...byPlayer.values()]
    .map((s) => ({ ...s, medianDelta: s.deltas.length ? median(s.deltas) : null }))
    .sort((a, b) => (a.player.role?.order ?? 99) - (b.player.role?.order ?? 99) || a.player.name.localeCompare(b.player.name))
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function fmtMs(ms) {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}
