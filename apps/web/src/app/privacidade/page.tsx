import type { Metadata } from 'next'
import { LegalPage } from '../../components/legal-page'
import { i18n } from '../../lib/i18n'
import { PRIVACY } from '../../lib/legal'

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await i18n()
  return { title: PRIVACY[lang].title, description: PRIVACY[lang].lead }
}

export default async function Page() {
  const { lang, t } = await i18n()
  return <LegalPage doc={PRIVACY[lang]} lang={lang} updated={t('Atualizado em')} />
}
