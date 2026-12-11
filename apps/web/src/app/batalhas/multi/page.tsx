import type { Metadata } from 'next'
import Link from 'next/link'
import { STAT_TIPS, Tip } from '../../../components/tip'
import { BattleHeader, BattleItem, ZoneMap } from '../../../components/visual'
import { fmtDate, fmtDuration, fmtNumber } from '../../../lib/battles'
import { i18n } from '../../../lib/i18n'
import { MULTI_MAX, multiPath, multiPrefer, multiTotals } from '../../../lib/multi'
import { multiBattles, multiSide } from '../../../lib/multi-report'
import { multiMetadata } from '../../../lib/share'
import { OpenReport } from '../[id]/open-report'

export const dynamic = 'force-dynamic'

type Search = Promise<{ ids?: string | string[]; lado?: string | string[]; guilda?: string | string[] }>

/** The link's preview (lib/share.ts): the battles that count, as the page shows them. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { ids, lado, guilda } = await searchParams
  const battles = await multiBattles(ids)
  return multiMetadata(
    battles.map((b) => b.row),
    multiSide(battles, multiPrefer(lado ?? guilda)),
  )
}

/**
 * Several battles read as one report: the fights it adds up, then the report itself (opened like a
 * battle's: this screen shows while it is put together).
 */
export default async function Multi({ searchParams }: { searchParams: Search }) {
  const { ids, lado, guilda } = await searchParams
  const { lang, t } = await i18n()
  const battles = await multiBattles(ids)
  // the side asked for (?lado= or ?guilda=), as these battles know it, carried to the report
  const prefer = multiSide(battles, multiPrefer(lado ?? guilda))

  if (!battles.length)
    return (
      <main className="wrap page">
        <header className="list-head">
          <h1>{t('Relatório de várias lutas')}</h1>
        </header>
        <div className="window">
          <div className="empty">
            <b>{t('Nenhuma batalha nesta seleção')}</b>
            <p>{t('Na lista de batalhas, toque em "Juntar lutas" e escolha de 2 a {n} lutas.', { n: MULTI_MAX })}</p>
            <Link className="btn btn-dark btn-s" href="/batalhas">
              {t('Ir para as batalhas')}
            </Link>
          </div>
        </div>
      </main>
    )

  const href = multiPath(
    battles.map((b) => b.row.id),
    '/relatorio',
    prefer,
  )
  const first = battles[0]?.row
  const last = battles.at(-1)?.row
  // the fights' deaths and fighting spans added (multiTotals: their link's preview shows the same)
  const { kills, seconds } = multiTotals(battles.map((b) => b.row))
  const ready = battles.some((b) => b.ready)
  return (
    <main className="wrap page">
      <nav className="crumbs" aria-label={t('Caminho')}>
        <Link href="/batalhas">{t('Batalhas')}</Link>
        <span>/</span>
        <span>{t('Relatório de {n} lutas', { n: battles.length })}</span>
      </nav>
      <section className="window opening">
        <ZoneMap cluster={first?.cluster ?? null} size={132} />
        <div className="opening-info">
          <p className="muted small">
            {first ? fmtDate(first.startAt, lang) : ''}
            {last && first && last.id !== first.id ? ` → ${fmtDate(last.startAt, lang)}` : ''}
          </p>
          <h1 className="versus">{t('{n} lutas juntas', { n: battles.length })}</h1>
          <dl className="opening-stats">
            <div>
              <dt>{t('Lutas')}</dt>
              <dd>{battles.length}</dd>
            </div>
            <div>
              <dt>
                {t('Mortes na luta')}
                <Tip text={t(STAT_TIPS.deaths)} />
              </dt>
              <dd className="hot">{fmtNumber(kills, lang)}</dd>
            </div>
            <div>
              <dt>{t('Duração')}</dt>
              <dd>{fmtDuration(seconds)}</dd>
            </div>
          </dl>
        </div>
        <div className="opening-status">
          {ready ? (
            <OpenReport href={href} ready lang={lang} />
          ) : (
            <>
              <b>{t('Relatório em preparo')}</b>
              <p className="muted small">{t('O servidor ainda está juntando as gravações destas lutas. Esta tela se atualiza sozinha.')}</p>
              <div className="progress indeterminate" />
              <OpenReport href={href} ready={false} lang={lang} />
            </>
          )}
        </div>
      </section>
      <section className="multi-fights">
        <h2>{t('As lutas')}</h2>
        <div className="window">
          <BattleHeader lang={lang} />
          <ol className="blist">
            {battles.map((b, i) => (
              <BattleItem key={b.row.id} b={b.row} index={i} when={fmtDate(b.row.startAt, lang)} lang={lang} />
            ))}
          </ol>
        </div>
      </section>
    </main>
  )
}
