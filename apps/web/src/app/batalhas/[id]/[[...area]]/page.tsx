import { guildLabel, type Lang, translator } from '@ang/i18n'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { CSSProperties } from 'react'
import { STAT_TIPS, Tip } from '../../../../components/tip'
import { hue } from '../../../../components/ui'
import { ZoneMap, zoneLabel } from '../../../../components/visual'
import { type BattleCheck, battle, fmtDate, fmtDuration, fmtNumber, resolveBattleId } from '../../../../lib/battles'
import { i18n } from '../../../../lib/i18n'
import { AREAS, type Area, battlePath, parseArea } from '../../../../lib/links'
import { battleMetadata } from '../../../../lib/share'
import { type BattleSide, pickSide, sideOfPlayer, sideQuery } from '../../../../lib/sides'
import { OpenReport } from '../open-report'

export const dynamic = 'force-dynamic'

type Params = Promise<{ id: string; area?: string[] }>
type Search = Promise<{ lado?: string | string[] }>

/**
 * The battle an address points at, where in it, and whose reading (several sides recorded): the side
 * ?lado names, else the player's own side for a player's link, else the default side.
 */
async function load(params: Params, searchParams: Search) {
  const { id: ref, area: segments } = await params
  const { lado } = await searchParams
  const id = await resolveBattleId(ref)
  const found = id ? await battle(id) : null
  if (!found) return null
  const area = parseArea(segments)
  const sides = found.battle.sides ?? []
  const asked = typeof lado === 'string' ? lado : null
  const side = (!asked && area?.player ? sideOfPlayer(sides, area.player) : null) ?? pickSide(sides, asked)
  return { found, area, side }
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  // decided here, before the page streams: a real 404 / redirect (and no empty preview for a bad link)
  const loaded = await load(params, searchParams)
  if (!loaded) notFound()
  const b = loaded.found.battle
  if (!loaded.area) redirect(battlePath(b.id, b.summary.guilds))
  return battleMetadata(b, loaded.area, loaded.side)
}

/** The report's address for an area: the tab and the player it opens on, and the side's reading. */
function reportHref(id: string, area: Area, sides: BattleSide[], side: BattleSide | null): string {
  const q = new URLSearchParams(sideQuery(sides, side))
  if (area.tab) q.set('aba', area.tab)
  if (area.player) q.set('jogador', area.player)
  const rest = q.toString()
  return `/batalhas/${id}/relatorio${rest ? `?${rest}` : ''}`
}

/**
 * The battle (/batalhas/f0a2fef7-a-x-b, a tab under it: /jogadores, /eventos…, or a player:
 * /jogadores/Nome): a loading screen with its numbers while the report opens on that spot (or while it
 * is prepared). Its link previews show that spot too (share.ts, imagem/route.tsx).
 */
export default async function Batalha({ params, searchParams }: { params: Params; searchParams: Search }) {
  const loaded = await load(params, searchParams)
  if (!loaded) notFound()
  const { found, area, side } = loaded
  const { battle: b, check, report } = found
  const { lang, t } = await i18n()
  // an address inside the battle that the report does not have: the battle itself
  if (!area) redirect(battlePath(b.id, b.summary.guilds))
  const id = b.id
  const [first, second] = b.summary.guilds
  const failed = !report.ready && report.error

  const label = zoneLabel(b.cluster, lang)
  const where = area.player ?? (area.tab ? t(AREAS[area.tab].label) : null)
  return (
    <main className="wrap page">
      <nav className="crumbs" aria-label={t('Caminho')}>
        <Link href="/batalhas">{t('Batalhas')}</Link>
        <span>/</span>
        {where ? (
          <>
            <Link href={battlePath(id, b.summary.guilds)}>{label}</Link>
            <span>/</span>
            <span>{where}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </nav>
      <section className="window opening">
        <ZoneMap cluster={b.cluster} size={132} />
        <div className="opening-info">
          <p className="muted small">
            {fmtDate(b.startAt, lang)} · {label}
            {side ? t(' · visão de {side}', { side: side.label }) : ''}
          </p>
          {first ? (
            <h1 className="versus">
              <span style={{ ['--h' as string]: hue(first.name) } as CSSProperties}>{guildLabel(first.name, lang)}</span>
              {second ? (
                <>
                  <i>{t('vs')}</i>
                  <span style={{ ['--h' as string]: hue(second.name) } as CSSProperties}>{guildLabel(second.name, lang)}</span>
                </>
              ) : null}
              {b.summary.guilds.length > 2 ? <small>+{b.summary.guilds.length - 2}</small> : null}
            </h1>
          ) : (
            <h1>{t('Batalha protegida')}</h1>
          )}
          <dl className="opening-stats">
            <div>
              <dt>
                {t('Jogadores')}
                <Tip text={t(STAT_TIPS.players)} />
              </dt>
              <dd>{fmtNumber(b.summary.players, lang)}</dd>
            </div>
            <div>
              <dt>
                {t('Abates')}
                <Tip text={t(STAT_TIPS.kills)} />
              </dt>
              <dd className="hot">{fmtNumber(b.summary.kills, lang)}</dd>
            </div>
            <div>
              <dt>
                {t('Duração')}
                <Tip text={t(STAT_TIPS.duration)} />
              </dt>
              <dd>{fmtDuration(b.summary.durationSeconds)}</dd>
            </div>
            <div>
              <dt>
                {t('Fases')}
                <Tip text={t(STAT_TIPS.phases)} />
              </dt>
              <dd>{b.summary.phases}</dd>
            </div>
          </dl>
          <KillboardCheck check={check} lang={lang} />
        </div>
        <div className="opening-status">
          {report.ready ? (
            <OpenReport href={reportHref(id, area, b.sides ?? [], side)} ready lang={lang} />
          ) : (
            <>
              <b>{failed ? t('Não foi possível montar o relatório') : t('Relatório em preparo')}</b>
              <p className="muted small">
                {failed ?? t('O servidor está juntando as gravações de todas as sessões desta luta. Esta tela se atualiza sozinha.')}
              </p>
              {failed ? null : <div className="progress indeterminate" />}
              <OpenReport href={reportHref(id, area, b.sides ?? [], side)} ready={false} lang={lang} />
            </>
          )}
        </div>
      </section>
    </main>
  )
}

const CHECK_TEXT: Record<BattleCheck['state'], [string, string]> = {
  confirmed: ['Confirmada no killboard oficial', 'A luta aparece no killboard do Albion com os mesmos jogadores, na mesma hora.'],
  small: ['Confirmada, mas fora da lista', 'O killboard confirma a luta, mas ela foi pequena demais para a lista de batalhas.'],
  pending: [
    'Ainda não confirmada',
    'O killboard oficial do Albion costuma levar horas para mostrar uma luta. Conferimos de tempos em tempos até ele confirmar.',
  ],
  unconfirmed: [
    'Não confirmada no killboard oficial',
    'A luta não apareceu no killboard do Albion em um dia: ela saiu da lista de batalhas.',
  ],
}

/** The seal: whether the game's own killboard confirmed this fight (made-up recordings never are). */
function KillboardCheck({ check, lang }: { check: BattleCheck; lang: Lang }) {
  const t = translator(lang)
  const [title, text] = CHECK_TEXT[check.state].map((x) => t(x))
  const ok = check.state === 'confirmed' || check.state === 'small'
  return (
    <p className={`kb-check ${ok ? 'ok' : check.state}`}>
      {ok ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
          <path d="m5 12 5 5L20 7" />
        </svg>
      ) : (
        <i aria-hidden="true" />
      )}
      <b>{title}</b>
      <span>
        {text}
        {ok && check.fame
          ? t(' Fama oficial {fame} · {kills} abates.', { fame: fmtNumber(check.fame, lang), kills: fmtNumber(check.kills, lang) })
          : ''}
      </span>
    </p>
  )
}
