// The site's footer, one content for every page: the layout draws it, and the report pages (a page of
// their own, outside the layout) pass it to the report's renderer.

import { type Lang, translator } from '@ang/i18n'
import type { SiteFooter } from '@ang/report'
import { REPO_URL } from '../components/open-source'

/** The author's Discord, to copy. */
export const DISCORD = 'marcosnunes_'

export function siteFooter(lang: Lang, version: string | null): SiteFooter {
  const t = translator(lang)
  return {
    version,
    note: t('Não é afiliado à Sandbox Interactive.'),
    columns: [
      {
        title: t('Produto'),
        items: [
          { kind: 'link', href: '/batalhas', label: t('Batalhas') },
          { kind: 'link', href: '/#como-funciona', label: t('Como funciona') },
          { kind: 'link', href: '/baixar', label: t('Download') },
          { kind: 'link', href: REPO_URL, label: t('Código aberto (GitHub)'), external: true },
          { kind: 'link', href: '/privacidade', label: t('Privacidade') },
          { kind: 'link', href: '/termos', label: t('Termos de uso') },
        ],
      },
      {
        title: t('Captura passiva'),
        items: [
          {
            kind: 'text',
            parts: [t('O app só lê o tráfego de rede do jogo, como os damage meters. Nada é enviado ao Albion nem alterado nele.')],
          },
        ],
      },
      {
        title: t('Contato'),
        items: [
          { kind: 'text', parts: [`${t('Feito por')} `, { b: 'Marcos "Sabio" Nunes' }, '.'] },
          { kind: 'text', parts: [t('Bugs, ideias e dúvidas no Discord:')] },
          { kind: 'copy', text: DISCORD, title: t('Copiar {text}', { text: DISCORD }), hint: t('copiar'), done: t('copiado ✓') },
        ],
      },
    ],
  }
}
