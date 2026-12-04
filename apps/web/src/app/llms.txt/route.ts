// llms.txt (llmstxt.org): what an AI finds here and how to read it. Every battle has its report as a
// document for AIs at /batalhas/<id>/ia (Markdown); the latest ones are listed below.

import { listBattles } from '../../lib/battles'
import { i18n, langVary } from '../../lib/i18n'
import { battlePath } from '../../lib/links'
import { siteOrigin } from '../../lib/share'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const origin = await siteOrigin()
  const { t } = await i18n()
  const { battles } = await listBattles({ size: 30 })
  const lines = battles.map((b) => {
    const names =
      b.summary.guilds
        .slice(0, 2)
        .map((g) => g.name)
        .join(' × ') || t('Batalha')
    return `- [${names}, ${b.startAt.slice(0, 16).replace('T', ' ')} UTC, ${t('{n} jogadores', { n: b.summary.players })}](${origin}${battlePath(b.id, b.summary.guilds)}/ia)`
  })
  const text = `# Albion Rage

> ${t('Relatórios de lutas (ZvZ) do Albion Online, feitos a partir das gravações dos próprios jogadores: quem estava, dano, cura, CC, abates e mortes de cada um, cada drop e defesa com o que cada jogador fez, cada morte com o que aconteceu antes.')}

${t('Cada batalha tem o relatório completo em Markdown, feito para IAs, em {url} (o mesmo endereço da batalha no site, com {suffix} no fim). Ele explica como ler cada número. "Nós" é o lado que gravou a luta.', { url: `\`${origin}/batalhas/<id>/ia\``, suffix: '`/ia`' })}

## ${t('Batalhas recentes')}

${lines.join('\n')}
`
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=600', ...langVary(request) },
  })
}
