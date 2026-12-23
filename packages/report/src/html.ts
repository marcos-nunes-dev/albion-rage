// Self-contained HTML debrief of a BattleReport: the package's entry. The page is built in html/ (in the
// order a page reads): localize (the render's context, Ctx), cells (shared pieces: icons, cells, legends),
// payload (the data the page script reads), phase / attack / defense (the drops and defenses tab), singles
// (the events tab), page (the page itself, and one lazy tab of it). Design context: .impeccable.md.

export { englishItem, englishSpells, type ReportNames } from './html/localize'
export {
  isReportPanel,
  type PanelShape,
  panelInShape,
  panelShape,
  type RenderOptions,
  type RenderOptionsBase,
  type ReportPanel,
  type ReportSource,
  renderReport,
  renderReportPanel,
  type SiteFooter,
  type SiteFooterItem,
} from './html/page'
export { attackStatusOf, STATUS, statusOf } from './labels'
export { inline, type MarkdownOptions, renderReportMarkdown } from './markdown'
export { isLazyTab, type LazyTabId, REPORT_TABS, type ReportTab, type ReportTabId, type ReportTabSlug } from './tabs'
