// Whether a battle's report has the current analysis (the notice above it on the battle's page).

/**
 * The first uploads kept 7 days (was 24 h; 2026-12-04): the files uploaded before it went after a day, so
 * a newer analysis can no longer rebuild a battle created before it. The last purge under the old rule ran
 * at 2026-12-04 03:16Z (files up to 2026-12-03 03:16Z): everything of 2026-12-04 is kept.
 */
const RETAIN_FROM = Date.parse('2026-12-04T00:00:00Z')
const DAY = 24 * 3600_000

/**
 * The line above a battle's report when it does not have the current analysis: being rebuilt (its files
 * are still there: 7 days, see apps/worker RETAIN_MS) or for good (they are gone); or its last rebuild
 * failed. Null when it is current.
 */
export function staleNotice(
  battle: { report_version: string | null; report_error: string | null; created_at: string },
  current: string,
  t: (s: string) => string,
  now = Date.now(),
): string | null {
  if (battle.report_version && battle.report_version !== current) {
    const created = Date.parse(battle.created_at)
    const rebuildable = created > now - 7 * DAY && (created > now - DAY || created >= RETAIN_FROM)
    return rebuildable
      ? t('Esta batalha está sendo refeita com a versão mais nova da análise: atualize a página em alguns minutos.')
      : t(
          'Esta batalha foi analisada por uma versão anterior do Albion Rage. As gravações dela já foram apagadas, então ela não recebe as correções mais novas da análise.',
        )
  }
  if (battle.report_error) return t('A última atualização desta batalha falhou: o relatório pode estar desatualizado.')
  return null
}
