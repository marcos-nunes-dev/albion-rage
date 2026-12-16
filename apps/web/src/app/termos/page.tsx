import type { Metadata } from 'next'
import { LegalPage } from '../../components/legal-page'
import { i18n } from '../../lib/i18n'
import { TERMS } from '../../lib/legal'

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await i18n()
  return { title: TERMS[lang].title, description: TERMS[lang].lead }
}

export default async function Page() {
  const { lang, t } = await i18n()
  return <LegalPage doc={TERMS[lang]} lang={lang} updated={t('Atualizado em')} />
}
