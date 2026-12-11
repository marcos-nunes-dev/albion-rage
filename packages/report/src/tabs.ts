// The report's tabs, in the order the page shows them: the one list the page (its tab bar and panels), its
// script (each tab's address, the lazy ones), the site (its addresses, link previews, share image) and the
// routes that send a lazy tab read. No dependencies: the site imports it as '@ang/report/tabs'.

export interface ReportTab {
  /** The report's own id: its panel's (b0-<id>), the page script's, the tour's. */
  id: string
  /** Its part of the site's address (/batalhas/<battle>/<slug>); '' for the first tab, the battle's own address. */
  slug: string
  /** Its name, in Portuguese (the key of its translation, @ang/i18n). */
  label: string
  /** A shorter name for a phone, where every tab shares the screen's width (Portuguese, the key of its translation). */
  short?: string
  /** Its name when the fight is read without a count (brawl): only their engages are left in it. */
  brawlLabel?: string
  /**
   * Heavy (a big fight's megabytes): on the site its content comes empty and is fetched when opened, from the
   * tab route (renderReportPanel). The CLI's file keeps it inline.
   */
  lazy: boolean
  /** The fight readings it exists in (analysis styles.ts: count, brawl, mixed); none: always. */
  modes?: readonly string[]
  /** A number by its name: how many phases, players or events it lists. */
  counted?: boolean
}

export const REPORT_TABS = [
  { id: 'overview', slug: '', label: 'Visão geral', lazy: false },
  { id: 'brawl', slug: 'brawl', label: 'Brawl', lazy: false, modes: ['brawl', 'mixed'] },
  { id: 'phases', slug: 'drops', label: 'Drops e defesas', brawlLabel: 'Defesas', lazy: true, counted: true },
  { id: 'players', slug: 'jogadores', label: 'Jogadores', lazy: false, counted: true },
  { id: 'comps', slug: 'comps', label: 'Comps', lazy: false },
  { id: 'events', slug: 'eventos', label: 'Eventos', lazy: true, counted: true },
  { id: 'config', slug: 'configuracao', label: 'Configuração', short: 'Config.', lazy: false, modes: ['mixed'] },
] as const satisfies readonly ReportTab[]

export type ReportTabId = (typeof REPORT_TABS)[number]['id']
/** A tab with an address of its own (every tab but the first). */
export type ReportTabSlug = Exclude<(typeof REPORT_TABS)[number]['slug'], ''>
/** A tab whose content the site fetches when it opens. */
export type LazyTabId = Extract<(typeof REPORT_TABS)[number], { lazy: true }>['id']

export const isLazyTab = (id: string | null | undefined): id is LazyTabId => REPORT_TABS.some((t) => t.lazy && t.id === id)
