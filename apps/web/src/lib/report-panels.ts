// What a report page fetches as the reader opens it (@ang/report renderReportPanel): a lazy tab, the bodies
// of the drops and events tabs' cards, one of our players' page. The same for a battle's, a session's and several
// battles' report (their relatorio/aba routes): what is asked, and each piece kept rendered on its own.

import { gunzipSync } from 'node:zlib'
import { isReportPanel, type ReportPanel } from '@ang/report'
import { report } from './ops'
import { cachedHtml, renderRef, type Unkept } from './report-response'

/** Cards' bodies in one request at most (the page asks for ten at a time: a search opens many at once). */
export const MAX_CARDS = 10

export interface PanelAsk {
  which: ReportPanel
  /** The fight in the report (several fights read together have several). */
  bi: number
  /** `phase` / `event`: the cards whose bodies are asked (their indexes in the drops or the events tab). */
  cards: number[]
  /** `player`: whose page. */
  player: string | null
}

/** What a panel request asks for (?b=&aba=, &f=1.2.3 for cards or events, &j=Name for a player); null: nothing a report has. */
export function panelAsk(url: URL): PanelAsk | null {
  const which = url.searchParams.get('aba')
  const bi = Number(url.searchParams.get('b') ?? '0')
  if (!isReportPanel(which) || !Number.isInteger(bi) || bi < 0) return null
  if (which === 'phase' || which === 'event') {
    const raw = (url.searchParams.get('f') ?? '').split('.')
    const cards = [...new Set(raw.map(Number))]
    if (raw.length > MAX_CARDS || cards.some((n) => !Number.isInteger(n) || n < 0)) return null
    return { which, bi, cards, player: null }
  }
  if (which === 'player') {
    const player = (url.searchParams.get('j') ?? '').trim()
    // the game's names are short: anything longer names no one
    if (!player || player.length > 40) return null
    return { which, bi, cards: [], player }
  }
  return { which, bi, cards: [], player: null }
}

/** The pieces a panel request asks for, each rendered and kept on its own (and checked against a report's panelShape). */
export function askParts(ask: PanelAsk): { phase?: number; event?: number; player?: string }[] {
  if (ask.which === 'phase') return ask.cards.map((phase) => ({ phase }))
  if (ask.which === 'event') return ask.cards.map((event) => ({ event }))
  return [ask.player != null ? { player: ask.player } : {}]
}

/**
 * The asked panel's HTML, each piece kept under its own key (`key` names the report's version and side): a
 * card's body is rendered once, whichever request asked for it. Null: something asked is not in the report.
 */
export async function panelHtml(
  ask: PanelAsk,
  key: string,
  render: (part: { phase?: number; event?: number; player?: string }) => Promise<string | Unkept | null>,
): Promise<string | null> {
  // one ops row per request, not per card: the pieces rendered now (the cached ones cost nothing)
  const started = performance.now()
  let rendered = 0
  let bytes = 0
  const measured = (part: { phase?: number; event?: number; player?: string }) => async () => {
    const out = await render(part)
    if (out != null) {
      rendered++
      bytes += (typeof out === 'string' ? out : out.html).length
    }
    return out
  }
  const pieces = await Promise.all(
    askParts(ask).map((part) => {
      const which = part.phase ?? part.event ?? part.player
      return cachedHtml(`${key}|${ask.which}${which != null ? `|${which}` : ''}`, measured(part), { log: false })
    }),
  )
  if (rendered) {
    const { type, ref, lang } = renderRef(key)
    void report('report_render', true, ref, { type: `${type}:${ask.which}`, lang, pieces: rendered, bytes }, performance.now() - started)
  }
  if (pieces.some((p) => p == null)) return null
  return pieces.map((p) => gunzipSync(p as Buffer).toString('utf8')).join('\n')
}
