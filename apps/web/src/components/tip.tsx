// A small "i" with the rules behind a number, shown in a box on hover or focus (CSS only: .tip in
// globals.css). `below` opens the box under the "i" (near the top of a frame).

export function Tip({ text, below = false, focusable = true }: { text: string; below?: boolean; focusable?: boolean }) {
  return (
    <span className={below ? 'tip tip-below' : 'tip'} data-tip={text} aria-label={text} role="note" tabIndex={focusable ? 0 : undefined}>
      i
    </span>
  )
}

/** What the site lists as a battle: the same words on the home, the listing and a battle's page. */
export const LISTED_TIP =
  'Só lutas de verdade: 4 ou mais jogadores lutando de cada lado e 2 ou mais mortes, então gank, mist, PvE e coleta ficam de fora (um 5x5 entra). A mesma luta gravada por várias sessões vira uma batalha só. Cada uma é conferida no killboard oficial do Albion: as recentes aparecem como "não confirmada" até ele mostrar a luta, o que pode levar horas.'

export const STAT_TIPS = {
  players: 'Jogadores diferentes vistos pelas gravações desta luta, dos dois lados. Quem não passou perto de nenhum gravador não aparece.',
  kills: 'Inimigos mortos pelo lado de quem gravou (só derrubados não contam). Com várias sessões, vale a que viu mais.',
  duration: 'Do primeiro ao último momento da luta nas gravações. Com várias sessões, vale a mais longa.',
  phases: 'Drops e engages achados na luta: nossos drops, contra-drops, trocas e defesas.',
}
