import { i18n } from '../../../../lib/i18n'

/** While the battle's data is read (the instant state of a click on a battle). */
export default async function Loading() {
  const { t } = await i18n()
  return (
    <main className="wrap page">
      <nav className="crumbs" aria-label={t('Caminho')}>
        <span>{t('Batalhas')}</span>
        <span>/</span>
        <span className="skeleton skeleton-line" />
      </nav>
      <section className="window opening">
        <span className="zmap skeleton" style={{ ['--s' as string]: '132px' }} />
        <div className="opening-info">
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-title" />
          <div className="opening-stats">
            {['a', 'b', 'c', 'd'].map((k) => (
              <div key={k} className="skeleton skeleton-stat" />
            ))}
          </div>
        </div>
        <div className="opening-status">
          <b>{t('Abrindo a batalha')}</b>
          <div className="progress indeterminate" />
        </div>
      </section>
    </main>
  )
}
