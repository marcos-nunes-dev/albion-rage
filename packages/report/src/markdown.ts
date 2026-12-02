// The report as a document for an AI (ChatGPT, Claude, Gemini…, the reader's own): Markdown, with what
// each number means, in a size a chat takes (the report's data is megabytes of JSON; this is a tenth
// of it, the same facts the page shows). Like the page, it never says who called or where a signal
// came from: the session's roles only helped the analysis.

import { type BattleReport, type BattleSummary, type PlayerReport, tally } from '@ang/analysis'
import { clock as clockOf, date } from './format'
import { attackStatusOf, defenseStatusOf, ERROR_SEVERITY, KIND } from './labels'

export interface MarkdownOptions {
  /** The battle's address on the site (the source an AI can cite). */
  url?: string
  /** "A × B" */
  title?: string
}

const n = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('pt-BR'))
const k = (v: number) => (Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}k` : n(v))
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`
const cell = (s: string | null | undefined) => (s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '—'
const table = (head: string[], rows: (string | number)[][]) =>
  [
    `| ${head.join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.map((c) => cell(String(c))).join(' | ')} |`),
  ].join('\n')

export function renderReportMarkdown(report: BattleReport, options: MarkdownOptions = {}): string {
  const spells = report.spellNames ?? {}
  const spell = (id: string | null | undefined) => (id ? (spells[id] ?? id) : '—')
  const fights = report.battles.filter((b) => b.engagements.length > 0)
  const out: string[] = []
  out.push(`# ${options.title ?? 'Luta'} — relatório do Albion Rage`)
  out.push(
    [
      '> Relatório de uma luta (ZvZ) do Albion Online, gerado pelo Albion Rage a partir das gravações dos jogadores (o tráfego do jogo,',
      '> analisado depois). Use-o para responder perguntas sobre a luta; cite os números daqui. Quando algo não estiver aqui, diga que o',
      `> relatório não traz essa informação (não invente).${report.perspective && report.perspective.sides.length > 1 ? '' : ' "Nós" é o lado que gravou a luta.'}`,
      perspectiveNote(report),
      options.url ? `> Fonte: ${options.url}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  )
  out.push(GLOSSARY)
  if (!fights.length) out.push('Nenhuma luta entre jogadores foi encontrada nas gravações.')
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
    `> **Ponto de vista: ${p.label}.** ${p.sides.length} lados gravaram esta luta (${p.sides.map((s) => s.label).join(', ')}) e cada um tem o seu`,
    `> relatório, feito com as gravações de todos. Neste, "nós" = ${p.label}; "eles" = ${others.length === 1 ? others[0] : 'todos os outros'}${others.length === 1 ? ' e quem mais lutou contra' : ''}.`,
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
    const s = label(p)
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
  const ourGuilds = [...new Set(ours.map((p) => p.guild || '(sem guilda)'))]

  out.push(
    `## ${index ? `Luta ${index}: ` : ''}${b.clusterName ?? `mapa ${b.cluster ?? '?'}`}, ${date(b.start)} ${clockOf(b.start).slice(0, 5)} (horário de Brasília)`,
  )
  out.push(
    [
      `- Duração: ${clock(b.durationSeconds)} (min:s)`,
      `- Nós: ${ourGuilds.join(', ')} — ${ours.length} jogadores, ${kills(ours)} abates, ${deaths(ours)} mortes, ${k(sum(ours, (p) => p.metrics.damageToPlayers))} de dano, ${k(sum(ours, (p) => p.metrics.healing))} de cura`,
      // their kills and deaths against us only, as on the page: a third party killing them is not our fight
      `- Eles: ${theirs.length} jogadores, ${deaths(ours)} abates (em nós), ${kills(ours)} mortes (por nós), ${k(sum(theirs, (p) => p.metrics.damageToPlayers))} de dano, ${k(sum(theirs, (p) => p.metrics.healing))} de cura`,
      b.sides
        ? `- CC aplicado: nós ${n(b.sides.ours.cc)} s, eles ${n(b.sides.theirs.cc)} s · purges: nós ${b.sides.ours.purges}, eles ${b.sides.theirs.purges} · cleanses: nós ${b.sides.ours.cleanses}, eles ${b.sides.theirs.cleanses}`
        : '',
      b.style
        ? `- Estilo detectado: ${b.style.detected === 'count' ? 'com contagem' : b.style.detected === 'brawl' ? 'sem contagem (brawl)' : 'misto'}${b.style.weak ? ' (dedução fraca)' : b.style.close ? ' (no limite)' : ''} — ${b.style.reasons.join('; ')}`
        : '',
      `- Gravadores: ${b.recorders.length}`,
    ]
      .filter(Boolean)
      .join('\n'),
  )

  // guilds
  const guilds = new Map<string, PlayerReport[]>()
  for (const p of b.players) guilds.set(p.guild || '(sem guilda)', [...(guilds.get(p.guild || '(sem guilda)') ?? []), p])
  out.push('### Guildas')
  out.push(
    table(
      ['Guilda', 'Aliança', 'Lado', 'Jogadores', 'Dano', 'Cura', 'Abates', 'Mortes', 'Vista'],
      [...guilds]
        .sort((x, y) => y[1].length - x[1].length)
        .map(([g, list]) => [
          g,
          list[0]?.alliance || '—',
          list[0]?.friendly ? 'nós' : 'eles',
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
    '"Vista": a cobertura média da guilda (parte da luta em que algum gravador via seus jogadores). Guilda pouco vista tem dano, cura, abates e mortes parciais: compare com cuidado.',
  )

  // players
  out.push('### Jogadores')
  out.push(
    table(
      ['Jogador', 'Guilda', 'Lado', 'Arma', 'Função da arma', 'Dano', 'Cura', 'Dano recebido', 'CC (s)', 'Abates', 'Mortes', 'Cobertura'],
      [...b.players]
        .sort((x, y) => Number(y.friendly) - Number(x.friendly) || y.metrics.damageToPlayers - x.metrics.damageToPlayers)
        .map((p) => [
          p.name,
          p.guild || '—',
          p.friendly ? 'nós' : 'eles',
          p.weapon ?? '—',
          p.weaponRole ?? '—',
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
  out.push(`### Fases (${phases.length}), em ordem`)
  if (b.dropGroup)
    out.push(
      `Os drops e as reações às defesas julgam só quem joga nas nossas calls: ${b.dropGroup.guilds.join(', ')} e o grupo de quem gravou (${b.dropGroup.players} jogadores). As outras guildas do nosso lado têm outro caller e ficam fora das notas.`,
    )
  phases.forEach((p, i) => {
    const sec = (p.t - b.startT) / 1000
    const lines = [
      `#### Fase ${i + 1} — ${KIND[p.kind]?.label ?? p.kind} aos ${clock(sec)} (${(p.durationMs / 1000).toFixed(1)} s, ${p.confidence === 'confirmed' ? 'confirmado' : 'automático'})`,
    ]
    const a = p.attack
    if (a) {
      // a mixed fight reads who brawled by the brawl numbers: out of the drops, as on the page
      const judged = a.players.filter((pl) => !brawler(pl.name))
      const t = judged.length < a.players.length ? tally(judged) : a
      if (a.otherGroup) lines.push('- Drop de outro grupo do nosso lado (outra guilda, outro caller): ninguém é julgado nele.')
      lines.push(
        `- Nosso drop: acerto ${t.good} de ${t.graded}${t.excused ? ` (${t.excused} sem culpa: recarga, derrubados, fora de alcance)` : ''} · ${a.enemiesHit} inimigos atingidos · ${k(a.damage)} de dano · ${a.followUp.kills} abates e ${a.followUp.knockdowns} derrubadas até 5 s depois${judged.length < a.players.length ? ` · ${a.players.length - judged.length} do brawl fora da conta` : ''}`,
      )
      if (a.enemyDefenses.length)
        lines.push(
          `- Defesas deles: ${a.enemyDefenses.map((d) => `${d.name} (${d.guild}) ${spell(d.spell)} ${d.timing === 'burned' ? 'gasta antes' : 'ativa no drop'}`).join('; ')}`,
        )
      lines.push(
        ...byStatus(
          judged,
          (pl) => attackStatusOf(pl.status),
          (pl) => `${pl.targets ? `${pl.targets} alvos, ` : ''}${pl.damage ? `${k(pl.damage)} de dano` : ''}`,
        ),
      )
    }
    const d = p.defense
    if (d) {
      const died = d.survival.filter((s) => s.died).map((s) => s.name)
      lines.push(
        `- Engage deles: ${d.enemies.length} inimigos entraram (${[...new Set(d.enemies.map((e) => e.guild))].join(', ') || '?'}) · ${d.ourPlayersHit} dos nossos atingidos · ${k(d.damageTaken)} de dano recebido${died.length ? ` · morreram: ${died.join(', ')}` : ''}`,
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
    out.push(`### Mortes e abates (${singles.length}), em ordem`)
    out.push(
      singles
        .map((s) => {
          const where = s.phase == null ? 'fora de drop' : `na fase ${s.phase + 1}`
          const attackers = s.attackers
            .slice(0, 4)
            .map((x) => `${x.name} (${x.guild || '—'}) ${k(x.damage)}`)
            .join(', ')
          const help = s.help
            .slice(0, 3)
            .map((x) => `${x.name} ${k(x.healing)}`)
            .join(', ')
          return `- ${at(s.at)} — ${s.ours ? 'morte nossa' : 'abate nosso'}: ${s.victim} (${s.victimGuild || '—'})${s.type === 'knockdown' ? ' derrubado' : ''}${s.by ? `, por ${s.by} (${s.byGuild || '—'})` : ''} · ${where}${s.ttkMs != null ? ` · caiu em ${(s.ttkMs / 1000).toFixed(1)} s` : ''} · ${k(s.damage)} de dano recebido${attackers ? ` · quem bateu: ${attackers}` : ''}${help ? ` · cura recebida: ${help}` : ''}`
        })
        .join('\n'),
    )
  }

  // our players, one by one
  const breakdowns = Object.entries(b.breakdowns ?? {})
  if (breakdowns.length) {
    out.push(`### Análise de cada jogador nosso (${breakdowns.length})`)
    for (const [name, pb] of breakdowns.sort((x, y) => y[1].totals.damage - x[1].totals.damage)) {
      const t = pb.totals
      const lines = [
        `#### ${name} — ${pb.role}${pb.source === 'app' ? ' (gravou com o app: recargas exatas)' : ''}`,
        `- Ativo ${clock(pb.activeS)} · ${k(t.damage)} de dano · ${k(t.healing)} de cura · ${k(t.taken)} recebido · ${n(t.ccS)} s de CC · ${t.casts} skills · ${t.potions} poções · ${t.deaths} mortes`,
      ]
      if (pb.rank)
        lines.push(
          `- ${pb.rank.place}º de ${pb.rank.of} da mesma função em ${pb.rank.metric === 'damage' ? 'dano' : pb.rank.metric === 'healing' ? 'cura' : 'CC'} por minuto`,
        )
      if (pb.drops)
        lines.push(`- Drops: ${pb.drops.good} bons de ${pb.drops.graded} julgados (${pb.drops.notUsed} não usou, ${pb.drops.missed} errou)`)
      // the most useful first, as the page shows them
      for (const note of pb.notes.slice(0, NOTES_PER_PLAYER))
        lines.push(
          `- ${note.tone === 'bad' ? 'Atenção' : note.tone === 'warn' ? 'Cuidado' : note.tone === 'good' ? 'Ponto forte' : 'Contexto'}: ${note.text}${note.at != null ? ` (aos ${clock(note.at)})` : ''}`,
        )
      out.push(lines.join('\n'))
    }
  }
  return out.join('\n\n')
}
