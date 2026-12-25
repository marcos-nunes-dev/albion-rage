import type { Metadata } from 'next'
import { LegalPage } from '../../components/legal-page'
import { i18n } from '../../lib/i18n'
import { PRIVACY } from '../../lib/legal'
import { legalMetadata } from '../../lib/site-preview'

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ lang?: string }> }): Promise<Metadata> {
  return legalMetadata('privacidade', (await searchParams).lang)
}

export default async function Page() {
  const { lang, t } = await i18n()
  return <LegalPage doc={PRIVACY[lang]} lang={lang} updated={t('Atualizado em')} />
}
