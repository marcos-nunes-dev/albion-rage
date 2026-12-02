// The report as a document for an AI (ChatGPT, Claude, Gemini…, the reader's own): Markdown, with what
// each number means, in a size a chat takes (the report's data is megabytes of JSON; this is a tenth
// of it, the same facts the page shows). Like the page, it never says who called or where a signal
// came from: the session's roles only helped the analysis.

import { type BattleReport, type BattleSummary, type PlayerReport, tally } from '@ang/analysis'
import { type Lang, LOCALE, localize, t } from '@ang/i18n'
import { clock as clockOf, date as dateOf } from './format'
import { englishItem, englishSpells, type ReportNames } from './html'
import { attackStatusOf, defenseStatusOf, ERROR_SEVERITY, KIND } from './labels'

export interface MarkdownOptions {
  /** The battle's address on the site (the source an AI can cite). */
  url?: string
  /** "A × B" */
  title?: string
  /** The document's language (default Portuguese, the source text): @ang/i18n. */
  lang?: Lang
  /** The game's English names, for a document in English. */
  names?: ReportNames
}

/** The language of the document being written (set by renderReportMarkdown). */
let lang: Lang = 'pt'
const L = (text: string, vars?: Record<string, string | number>) => t(lang, text, vars)
const date = (iso: string) => dateOf(iso, lang)

const n = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString(LOCALE[lang]))
const k = (v: number) => (Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}k` : n(v))
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`
const cell = (s: string | null | undefined) => (s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '—'
const table = (head: string[], rows: (string | number)[][]) =>
  [
    `| ${head.join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.map((c) => cell(String(c))).join(' | ')} |`),
  ].join('\n')

export function renderReportMarkdown(original: BattleReport, options: MarkdownOptions = {}): string {
  lang = options.lang ?? 'pt'
  const report = lang === 'pt' ? original : english(original, options.names)
  const spells = report.spellNames ?? {}
  const spell = (id: string | null | undefined) => (id ? (spells[id] ?? id) : '—')
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const out: string[] = []
  out.push(L('# {title} — relatório do Albion Rage', { title: options.title ?? L('Luta') }))
  out.push(
    [
      L('> Relatório de uma luta (ZvZ) do Albion Online, gerado pelo Albion Rage a partir das gravações dos jogadores (o tráfego do jogo,'),
      L(
        '> analisado depois). Use-o para responder perguntas sobre a luta; cite os números daqui. Quando algo não estiver aqui, diga que o',
      ),
      `${L('> relatório não traz essa informação (não invente).')}${report.perspective && report.perspective.sides.length > 1 ? '' : L(' "Nós" é o lado que gravou a luta.')}`,
      perspectiveNote(report),
      options.url ? L('> Fonte: {url}', { url: options.url }) : '',
    ]
      .filter(Boolean)
      .join('\n'),
  )
  out.push(L(GLOSSARY))
  if (!fights.length) out.push(L('Nenhuma luta entre jogadores foi encontrada nas gravações.'))
  fights.forEach((b, i) => {
    out.push(renderFight(b, fights.length > 1 ? i + 1 : null, spell))
  })
  return `${out.join('\n\n')}\n`
}

/** Several sides recorded: whose reading this is, and the other sides' (each has its own). */
function perspectiveNote(report: BattleReport): string {
  const p = report.perspective
  if (!p || p.sides.length < 2) return ''
  const others = p.sides.filter((s) => s.key !== p.key).map((s) => s.label)
  return [
    L('> **Ponto de vista: {side}.** {n} lados gravaram esta luta ({sides}) e cada um tem o seu', {
      side: p.label,
      n: p.sides.length,
      sides: p.sides.map((s) => s.label).join(', '),
    }),
    L('> relatório, feito com as gravações de todos. Neste, "nós" = {side}; "eles" = {others}{more}.', {
      side: p.label,
      others: others.length === 1 ? (others[0] as string) : L('todos os outros'),
      more: others.length === 1 ? L(' e quem mais lutou contra') : '',
    }),
  ].join('\n')
}

const GLOSSARY = `## Como ler
- **Nós / eles**: nós = as guildas do lado que gravou; eles = o resto.
- **Dano / cura**: dano causado em jogadores e cura efetiva (sem o excesso), durante toda a luta.
- **CC**: segundos de controle (stun, root, silêncio, empurrão…) aplicados em inimigos, pela duração nominal das skills.
- **Cobertura**: parte da luta em que algum gravador via o jogador; números de quem foi pouco visto são parciais.
- **Fase**: um drop ou engage, achado por uma rajada de dano de vários jogadores juntos. **Ataque** = drop nosso; **Defesa** = engage deles em nós; **Contra-drop** = nosso drop logo depois do deles; **Troca** = os dois ao mesmo tempo. "Confirmado": um sinal da sessão coincidiu com a rajada; "automático": achado só pelo dano.
- **Situações de um jogador num drop**: Usou, Usou e errou, Não usou, Em recarga, Derrubado, Fora da visão, Fora do alcance. Só "Usou e errou" e "Não usou" contam como erro; as outras não são culpa do jogador.
- **Acerto do drop**: quantos dos que deviam soltar a skill soltaram bem, entre os que puderam (os em recarga, derrubados ou fora de alcance não contam).
- **Estilo da luta**: com contagem (drops sincronizados, julgados um a um) ou sem contagem (brawl: pressão, foco, presença).`

/** Notes per player at most (the page's order: most useful first). */
const NOTES_PER_PLAYER = 8
/** A player's reasons, cut to this much (the first ones say it). */
const ISSUE_CHARS = 160

/**
 * A phase's players grouped by what they did: the ones who did it and the ones it was not up to (cooldown,
 * down, out of reach…) in one line each, by name; the errors one per line, with the reason.
 */
function byStatus<T extends { name: string; roleLabel: string; status: string; issues: string[] }>(
  players: T[],
  label: (p: T) => { label: string; severity: number },
  extra: (p: T) => string,
): string[] {
  const groups = new Map<string, T[]>()
  const errors: string[] = []
  for (const p of players) {
    const raw = label(p)
    const s = { ...raw, label: L(raw.label) }
    if (s.severity >= ERROR_SEVERITY) {
      const why = p.issues.join('; ')
      errors.push(
        `  - ${p.name} (${p.roleLabel}): ${s.label}${why ? ` — ${why.length > ISSUE_CHARS ? `${why.slice(0, ISSUE_CHARS - 1)}…` : why}` : ''}`,
      )
    } else groups.set(s.label, [...(groups.get(s.label) ?? []), p])
  }
  const lines = [...groups].map(
    ([status, list]) =>
      `  - ${status}: ${list.map((p) => `${p.name} (${p.roleLabel}${extra(p) ? `, ${extra(p).replace(/, $/, '')}` : ''})`).join(', ')}`,
  )
  return [...lines, ...errors]
}

function renderFight(b: BattleSummary, index: number | null, spell: (id: string | null | undefined) => string): string {
  const out: string[] = []
  const start = Date.parse(b.start)
  const at = (iso: string) => clock((Date.parse(iso) - start) / 1000)
  const ours = b.players.filter((p) => p.friendly)
  const theirs = b.players.filter((p) => !p.friendly)
  const deaths = (list: PlayerReport[]) => list.reduce((s, p) => s + p.metrics.deaths, 0)
  const kills = (list: PlayerReport[]) => list.reduce((s, p) => s + p.metrics.kills, 0)
  const sum = (list: PlayerReport[], f: (p: PlayerReport) => number) => list.reduce((s, p) => s + f(p), 0)
  const ourGuilds = [...new Set(ours.map((p) => p.guild || L('(sem guilda)')))]

  out.push(
    `## ${index ? L('Luta {n}: ', { n: index }) : ''}${b.clusterName ?? L('mapa {c}', { c: b.cluster ?? '?' })}, ${date(b.start)} ${clockOf(b.start, lang).slice(0, 5)} ${L('(horário de Brasília)')}`,
  )
  out.push(
    [
      L('- Duração: {t} (min:s)', { t: clock(b.durationSeconds) }),
      L('- Nós: {guilds} — {players} jogadores, {kills} abates, {deaths} mortes, {damage} de dano, {healing} de cura', {
        guilds: ourGuilds.join(', '),
        players: ours.length,
        kills: kills(ours),
        deaths: deaths(ours),
        damage: k(sum(ours, (p) => p.metrics.damageToPlayers)),
        healing: k(sum(ours, (p) => p.metrics.healing)),
      }),
      // their kills and deaths against us only, as on the page: a third party killing them is not our fight
      L('- Eles: {players} jogadores, {kills} abates (em nós), {deaths} mortes (por nós), {damage} de dano, {healing} de cura', {
        players: theirs.length,
        kills: deaths(ours),
        deaths: kills(ours),
        damage: k(sum(theirs, (p) => p.metrics.damageToPlayers)),
        healing: k(sum(theirs, (p) => p.metrics.healing)),
      }),
      b.sides
        ? L('- CC aplicado: nós {a} s, eles {b} s · purges: nós {c}, eles {d} · cleanses: nós {e}, eles {f}', {
            a: n(b.sides.ours.cc),
            b: n(b.sides.theirs.cc),
            c: b.sides.ours.purges,
            d: b.sides.theirs.purges,
            e: b.sides.ours.cleanses,
            f: b.sides.theirs.cleanses,
          })
        : '',
      b.style
        ? L('- Estilo detectado: {style}{weak} — {reasons}', {
            style: L(b.style.detected === 'count' ? 'com contagem' : b.style.detected === 'brawl' ? 'sem contagem (brawl)' : 'misto'),
            weak: b.style.weak ? L(' (dedução fraca)') : b.style.close ? L(' (no limite)') : '',
            reasons: b.style.reasons.join('; '),
          })
        : '',
      L('- Gravadores: {n}', { n: b.recorders.length }),
    ]
      .filter(Boolean)
      .join('\n'),
  )

  // guilds
  const guilds = new Map<string, PlayerReport[]>()
  for (const p of b.players) guilds.set(p.guild || L('(sem guilda)'), [...(guilds.get(p.guild || L('(sem guilda)')) ?? []), p])
  out.push(L('### Guildas'))
  out.push(
    table(
      ['Guilda', 'Aliança', 'Lado', 'Jogadores', 'Dano', 'Cura', 'Abates', 'Mortes', 'Vista'].map((h) => L(h)),
      [...guilds]
        .sort((x, y) => y[1].length - x[1].length)
        .map(([g, list]) => [
          g,
          list[0]?.alliance || '—',
          L(list[0]?.friendly ? 'nós' : 'eles'),
          list.length,
          k(sum(list, (p) => p.metrics.damageToPlayers)),
          k(sum(list, (p) => p.metrics.healing)),
          kills(list),
          deaths(list),
          `${Math.round((sum(list, (p) => p.metrics.coverage) / list.length) * 100)}%`,
        ]),
    ),
  )
  out.push(
    L(
      '"Vista": a cobertura média da guilda (parte da luta em que algum gravador via seus jogadores). Guilda pouco vista tem dano, cura, abates e mortes parciais: compare com cuidado.',
    ),
  )

  // players
  out.push(L('### Jogadores'))
  out.push(
    table(
      [
        'Jogador',
        'Guilda',
        'Lado',
        'Arma',
        'Função da arma',
        'Dano',
        'Cura',
        'Dano recebido',
        'CC (s)',
        'Abates',
        'Mortes',
        'Cobertura',
      ].map((h) => L(h)),
      [...b.players]
        .sort((x, y) => Number(y.friendly) - Number(x.friendly) || y.metrics.damageToPlayers - x.metrics.damageToPlayers)
        .map((p) => [
          p.name,
          p.guild || '—',
          L(p.friendly ? 'nós' : 'eles'),
          p.weapon ?? '—',
          p.weaponRole ? L(p.weaponRole) : '—',
          k(p.metrics.damageToPlayers),
          k(p.metrics.healing),
          k(p.metrics.damageTaken),
          n(p.metrics.ccTotalSeconds),
          p.metrics.kills,
          p.metrics.deaths,
          `${Math.round(p.metrics.coverage * 100)}%`,
        ]),
    ),
  )

  // phases
  const phases = b.engagements.flatMap((e) => e.phases)
  const brawler = (name: string) => b.style?.detected === 'mixed' && b.style.players[name]?.style === 'brawl'
  out.push(L('### Fases ({n}), em ordem', { n: phases.length }))
  if (b.dropGroup)
    out.push(
      L(
        'Os drops e as reações às defesas julgam só quem joga nas nossas calls: {guilds} e o grupo de quem gravou ({n} jogadores). As outras guildas do nosso lado têm outro caller e ficam fora das notas.',
        { guilds: b.dropGroup.guilds.join(', '), n: b.dropGroup.players },
      ),
    )
  phases.forEach((p, i) => {
    const sec = (p.t - b.startT) / 1000
    const lines = [
      L('#### Fase {n} — {kind} aos {t} ({s} s, {how})', {
        n: i + 1,
        kind: L(KIND[p.kind]?.label ?? p.kind),
        t: clock(sec),
        s: (p.durationMs / 1000).toFixed(1),
        how: L(p.confidence === 'confirmed' ? 'confirmado' : 'automático'),
      }),
    ]
    const a = p.attack
    if (a) {
      // a mixed fight reads who brawled by the brawl numbers: out of the drops, as on the page
      const judged = a.players.filter((pl) => !brawler(pl.name))
      const t = judged.length < a.players.length ? tally(judged) : a
      if (a.otherGroup) lines.push(L('- Drop de outro grupo do nosso lado (outra guilda, outro caller): ninguém é julgado nele.'))
      lines.push(
        L(
          '- Nosso drop: acerto {good} de {graded}{excused} · {hit} inimigos atingidos · {damage} de dano · {kills} abates e {downs} derrubadas até 5 s depois{brawl}',
          {
            good: t.good,
            graded: t.graded,
            excused: t.excused ? L(' ({n} sem culpa: recarga, derrubados, fora de alcance)', { n: t.excused }) : '',
            hit: a.enemiesHit,
            damage: k(a.damage),
            kills: a.followUp.kills,
            downs: a.followUp.knockdowns,
            brawl: judged.length < a.players.length ? L(' · {n} do brawl fora da conta', { n: a.players.length - judged.length }) : '',
          },
        ),
      )
      if (a.enemyDefenses.length)
        lines.push(
          L('- Defesas deles: {list}', {
            list: a.enemyDefenses
              .map((d) => `${d.name} (${d.guild}) ${spell(d.spell)} ${L(d.timing === 'burned' ? 'gasta antes' : 'ativa no drop')}`)
              .join('; '),
          }),
        )
      lines.push(
        ...byStatus(
          judged,
          (pl) => attackStatusOf(pl.status),
          (pl) => `${pl.targets ? L('{n} alvos, ', { n: pl.targets }) : ''}${pl.damage ? L('{d} de dano', { d: k(pl.damage) }) : ''}`,
        ),
      )
    }
    const d = p.defense
    if (d) {
      const died = d.survival.filter((s) => s.died).map((s) => s.name)
      lines.push(
        L('- Engage deles: {n} inimigos entraram ({guilds}) · {hit} dos nossos atingidos · {damage} de dano recebido{died}', {
          n: d.enemies.length,
          guilds: [...new Set(d.enemies.map((e) => e.guild))].join(', ') || '?',
          hit: d.ourPlayersHit,
          damage: k(d.damageTaken),
          died: died.length ? L(' · morreram: {names}', { names: died.join(', ') }) : '',
        }),
      )
      lines.push(
        ...byStatus(
          d.players,
          (pl) => defenseStatusOf(pl.status),
          () => '',
        ),
      )
    }
    out.push(lines.join('\n'))
  })

  // deaths and kills
  const singles = b.singles ?? []
  if (singles.length) {
    out.push(L('### Mortes e abates ({n}), em ordem', { n: singles.length }))
    out.push(
      singles
        .map((s) => {
          const where = s.phase == null ? L('fora de drop') : L('na fase {n}', { n: s.phase + 1 })
          const attackers = s.attackers
            .slice(0, 4)
            .map((x) => `${x.name} (${x.guild || '—'}) ${k(x.damage)}`)
            .join(', ')
          const help = s.help
            .slice(0, 3)
            .map((x) => `${x.name} ${k(x.healing)}`)
            .join(', ')
          return `- ${at(s.at)} — ${L(s.ours ? 'morte nossa' : 'abate nosso')}: ${s.victim} (${s.victimGuild || '—'})${s.type === 'knockdown' ? L(' derrubado') : ''}${s.by ? L(', por {name} ({guild})', { name: s.by, guild: s.byGuild || '—' }) : ''} · ${where}${s.ttkMs != null ? L(' · caiu em {s} s', { s: (s.ttkMs / 1000).toFixed(1) }) : ''} · ${L('{d} de dano recebido', { d: k(s.damage) })}${attackers ? L(' · quem bateu: {list}', { list: attackers }) : ''}${help ? L(' · cura recebida: {list}', { list: help }) : ''}`
        })
        .join('\n'),
    )
  }

  // our players, one by one
  const breakdowns = Object.entries(b.breakdowns ?? {})
  if (breakdowns.length) {
    out.push(L('### Análise de cada jogador nosso ({n})', { n: breakdowns.length }))
    for (const [name, pb] of breakdowns.sort((x, y) => y[1].totals.damage - x[1].totals.damage)) {
      const t = pb.totals
      const lines = [
        `#### ${name} — ${L(pb.role)}${pb.source === 'app' ? L(' (gravou com o app: recargas exatas)') : ''}`,
        L(
          '- Ativo {t} · {damage} de dano · {healing} de cura · {taken} recebido · {cc} s de CC · {casts} skills · {potions} poções · {deaths} mortes',
          {
            t: clock(pb.activeS),
            damage: k(t.damage),
            healing: k(t.healing),
            taken: k(t.taken),
            cc: n(t.ccS),
            casts: t.casts,
            potions: t.potions,
            deaths: t.deaths,
          },
        ),
      ]
      if (pb.rank)
        lines.push(
          L('- {place}º de {of} da mesma função em {metric} por minuto', {
            place: pb.rank.place,
            of: pb.rank.of,
            metric: L(pb.rank.metric === 'damage' ? 'dano' : pb.rank.metric === 'healing' ? 'cura' : 'CC'),
          }),
        )
      if (pb.drops)
        lines.push(
          L('- Drops: {good} bons de {graded} julgados ({notUsed} não usou, {missed} errou)', {
            good: pb.drops.good,
            graded: pb.drops.graded,
            notUsed: pb.drops.notUsed,
            missed: pb.drops.missed,
          }),
        )
      // the most useful first, as the page shows them
      for (const note of pb.notes.slice(0, NOTES_PER_PLAYER))
        lines.push(
          `- ${L(note.tone === 'bad' ? 'Atenção' : note.tone === 'warn' ? 'Cuidado' : note.tone === 'good' ? 'Ponto forte' : 'Contexto')}: ${note.text}${note.at != null ? L(' (aos {t})', { t: clock(note.at) }) : ''}`,
        )
      out.push(lines.join('\n'))
    }
  }
  return out.join('\n\n')
}

/** The report in English: the analysis' sentences translated, spell and weapon names from the game's English names. */
function english(report: BattleReport, names: ReportNames | undefined): BattleReport {
  const out = localize('en', report)
  const items = names?.items
  if (items)
    for (const b of out.battles)
      for (const p of b.players) {
        const name = p.weaponId ? englishItem(p.weaponId, items) : null
        if (name) p.weapon = name
      }
  return { ...out, spellNames: englishSpells(report.spellNames ?? {}, names?.spells) }
}
