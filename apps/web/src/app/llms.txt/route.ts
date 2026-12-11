// llms.txt (llmstxt.org): what an AI finds here and how to read it. Every battle has its report as a
// document for AIs at /batalhas/<id>/ia (Markdown); the latest ones are listed below.

import { inline } from '@ang/report'
import { listBattles } from '../../lib/battles'
import { i18n, langVary } from '../../lib/i18n'
import { battlePath, versusOf } from '../../lib/links'
import { MULTI_MAX } from '../../lib/multi'
import { siteOrigin } from '../../lib/share'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const origin = await siteOrigin()
  const { t } = await i18n()
  const { battles } = await listBattles({ size: 30 })
  const lines = battles.map((b) => {
    // guild names come from the game: one line, no Markdown of their own (a "]" or a newline would end the link)
    const names = inline(versusOf(b.summary.guilds, b.summary.sideNames)) || t('Batalha')
    return `- [${names}, ${b.startAt.slice(0, 16).replace('T', ' ')} UTC, ${t('{n} jogadores', { n: b.summary.players })}](${origin}${battlePath(b.id, b.summary.guilds)}/ia)`
  })
  const text = `# Albion Rage

> ${t('Relatórios de lutas (ZvZ) do Albion Online, feitos a partir das gravações dos próprios jogadores: quem estava, dano, cura, CC, abates e mortes de cada um, cada drop e defesa com o que cada jogador fez, cada morte com o que aconteceu antes.')}

${t('Cada batalha tem o relatório completo em Markdown, feito para IAs, em {url} (o mesmo endereço da batalha no site, com {suffix} no fim). Ele explica como ler cada número.', { url: `\`${origin}/batalhas/<id>/ia\``, suffix: '`/ia`' })}

${t('"Nós" é o lado cuja leitura o relatório mostra. Quando os dois lados gravaram, cada um tem a sua, escolhida com {lado} no endereço; sem ele, a do lado com mais gente gravando.', { lado: '`?lado=<lado>`' })}

${t('Várias lutas lidas juntas, do mesmo lado, num documento só: {url}, com até {n} ids separados por vírgula; {lado} ou {guilda} escolhe o lado.', { url: `\`${origin}/batalhas/multi/ia?ids=<id>,<id>\``, n: MULTI_MAX, lado: '`&lado=<lado>`', guilda: '`&guilda=<guilda>`' })}

## ${t('Batalhas recentes')}

${lines.join('\n')}
`
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=600', ...langVary(request) },
  })
}
