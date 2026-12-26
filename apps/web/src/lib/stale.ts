// Whether a battle's report has the current analysis (the notice above it on the battle's page).

/**
 * The first uploads kept 7 days (was 24 h; 2026-12-04): the files uploaded before it went after a day, so
 * a newer analysis can no longer rebuild a battle created before it. The last purge under the old rule ran
 * at 2026-12-04 03:16Z (files up to 2026-12-03 03:16Z): everything of 2026-12-04 is kept.
 */
const RETAIN_FROM = Date.parse('2026-12-04T00:00:00Z')
const DAY = 24 * 3600_000

/**
 * Whether analysis version `a` ('YYYY-MM-DD.N') is older than `b`. Only an older report is stale: the worker
 * and the site deploy apart, and a site behind the worker read every newer report as "being rebuilt"
 * (2026-12-10, all battles for a night).
 */
export function olderVersion(a: string, b: string): boolean {
  const parse = (v: string) => {
    const [day = '', n = '0'] = v.split('.')
    return [day, Number(n) || 0] as const
  }
  const [dayA, nA] = parse(a)
  const [dayB, nB] = parse(b)
  return dayA !== dayB ? dayA < dayB : nA < nB
}

/**
 * The line above a battle's report when it does not have the current analysis: being rebuilt (its files
 * are still there: 7 days, see apps/worker RETAIN_MS) or for good (they are gone); its rebuild stopped
 * (gaveUp: never "in a few minutes" then); or its last rebuild failed; or more recordings came in since it
 * was built (dirty_since: the next build waits for them to stop coming, worker claim_battle_rebuild). Null
 * when it is current. Its text is part of the page's cache key: it never counts the recordings, or every
 * one that came in would render the page again.
 */
export function staleNotice(
  battle: { report_version: string | null; report_error: string | null; created_at: string } & Changing,
  current: string,
  t: (s: string) => string,
  now = Date.now(),
): string | null {
  if (battle.report_version && olderVersion(battle.report_version, current)) {
    const created = Date.parse(battle.created_at)
    const rebuildable = created > now - 7 * DAY && (created > now - DAY || created >= RETAIN_FROM)
    // a rebuild that stopped is not coming (3 failed tries: not until a session joins or leaves; parked by
    // the watchdog: not at all, claim_battle_rebuild), so no promise of minutes
    if (rebuildable && gaveUp(battle)) return t('A última atualização desta batalha falhou: o relatório pode estar desatualizado.')
    return rebuildable
      ? t('Esta batalha está sendo refeita com a versão mais nova da análise: atualize a página em alguns minutos.')
      : t(
          'Esta batalha foi analisada por uma versão anterior do Albion Rage. As gravações dela já foram apagadas, então ela não recebe as correções mais novas da análise.',
        )
  }
  const changing = partialNotice(battle, t)
  if (changing) return changing
  if (battle.report_error) return t('A última atualização desta batalha falhou: o relatório pode estar desatualizado.')
  return null
}

/** A battle's change mark, its tries (claim_battle_rebuild gives up after 3) and the watchdog's park. */
export interface Changing {
  dirty_since?: string | null
  attempts?: number | null
  /** The watchdog stopped a build of it (worker watchdog.ts): never claimed again while set. */
  parked_at?: string | null
}

/** Its rebuild stopped: 3 tries spent, or parked by the watchdog (claim_battle_rebuild claims neither). */
export function gaveUp(battle: Changing): boolean {
  return !!battle.parked_at || (battle.attempts ?? 0) >= 3
}

/**
 * A partial reading is labeled, never hidden (a caller may hold a player to a number that will change): a
 * session joined, left or was analyzed again since the report was built, and the next build waits for them
 * to be quiet. Not said once its rebuild gave up or was parked (it would say "in a few minutes" for good). Shown above the
 * report and atop its AI document; never counts the recordings (the page's text is part of its cache key).
 */
export function partialNotice(battle: Changing, t: (s: string) => string): string | null {
  if (!battle.dirty_since || gaveUp(battle)) return null
  return t(
    'Esta luta mudou depois deste relatório (chegou ou saiu uma gravação): os números podem mudar. Atualize a página em alguns minutos.',
  )
}
