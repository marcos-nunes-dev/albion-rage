// A small "i" with the rules behind a number, shown in a box on hover or focus (CSS only: .tip in
// globals.css). `below` opens the box under the "i" (near the top of a frame).

import { MIN_FIGHTERS_PER_SIDE, MIN_LISTED_KILLS } from '@ang/analysis'

export function Tip({ text, below = false, focusable = true }: { text: string; below?: boolean; focusable?: boolean }) {
  return (
    <span className={below ? 'tip tip-below' : 'tip'} data-tip={text} aria-label={text} role="note" tabIndex={focusable ? 0 : undefined}>
      i
    </span>
  )
}

/** What the site lists as a battle: the same words on the home, the listing and a battle's page. */
export const LISTED_TIP =
  'Lutas com {f} ou mais jogadores lutando de cada lado e {k} ou mais mortes na luta. A mesma luta gravada por várias sessões vira uma batalha só. Cada uma é conferida no killboard oficial do Albion: as recentes ficam como "não confirmada" até ele mostrar a luta, o que leva horas.'

/** Only what a player would not guess: players, kills and duration need no explaining. */
/** The listing's thresholds (analysis public-battle.ts), filled into LISTED_TIP. */
export const LISTED_VARS = { f: MIN_FIGHTERS_PER_SIDE, k: MIN_LISTED_KILLS }

export const STAT_TIPS = {
  phases: 'Drops e engages achados na luta: nossos drops, contra-drops, trocas e defesas.',
  deaths: 'Todas as mortes da luta, dos dois lados, terceiros incluídos. O placar do relatório conta só as nossas contra as deles.',
}
