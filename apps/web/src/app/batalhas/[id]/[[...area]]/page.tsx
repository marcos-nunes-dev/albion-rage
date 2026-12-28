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
import { AREAS, type Area, battlePath, isProtected, parseArea, versusSides } from '../../../../lib/links'
import { SEAL_CONFIRMED, SEAL_SMALL } from '../../../../lib/seal'
import { battleMetadata, previewArea, previewLang } from '../../../../lib/share'
import { type BattleSide, sideForLink, sideQuery } from '../../../../lib/sides'
import { OpenReport } from '../open-report'

export const dynamic = 'force-dynamic'

type Params = Promise<{ id: string; area?: string[] }>
type Search = Promise<{ lado?: string | string[]; lang?: string | string[] }>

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
  const side = sideForLink(sides, typeof lado === 'string' ? lado : null, area?.player)
  return { found, area, side }
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  // decided here, before the page streams: a real 404 / redirect (and no empty preview for a bad link)
  const loaded = await load(params, searchParams)
  if (!loaded) notFound()
  const b = loaded.found.battle
  if (!loaded.area) redirect(battlePath(b.id, b.summary.guilds))
  // a player's name reaches the preview only when they fought in it (else: the players' tab)
  const area = await previewArea(b.id, loaded.area)
  return battleMetadata(b, area, loaded.side, await previewLang((await searchParams).lang))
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
  // each side's name as its report says it (versusOf, as the title, the picture and the AI document); a
  // protected battle shows no guild
  const versus = isProtected(b.summary.guilds) ? { names: [], more: 0 } : versusSides(b.summary.guilds, b.summary.sideNames)
  const [first, second] = versus.names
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
              <span style={{ ['--h' as string]: hue(first) } as CSSProperties}>{guildLabel(first, lang)}</span>
              {second ? (
                <>
                  <i>{t('vs')}</i>
                  <span style={{ ['--h' as string]: hue(second) } as CSSProperties}>{guildLabel(second, lang)}</span>
                </>
              ) : null}
              {versus.more ? <small>+{versus.more}</small> : null}
            </h1>
          ) : (
            <h1>{t('Batalha protegida')}</h1>
          )}
          <dl className="opening-stats">
            <div>
              <dt>{t('Jogadores')}</dt>
              <dd>{fmtNumber(b.summary.players, lang)}</dd>
            </div>
            <div>
              <dt>
                {t('Mortes na luta')}
                <Tip text={t(STAT_TIPS.deaths)} />
              </dt>
              <dd className="hot">{fmtNumber(b.summary.kills, lang)}</dd>
            </div>
            <div>
              <dt>{t('Duração')}</dt>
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
  confirmed: ['Confirmada no killboard oficial', SEAL_CONFIRMED],
  small: ['Confirmada, mas fora da lista', SEAL_SMALL],
  pending: [
    'Ainda não confirmada',
    'O killboard oficial do Albion costuma levar horas para mostrar uma luta. Conferimos de tempos em tempos até ele confirmar.',
  ],
  unconfirmed: [
    'Não confirmada no killboard oficial',
    'A luta não apareceu no killboard do Albion em um dia: ela saiu da lista de batalhas.',
  ],
}

/**
 * The seal: the game's own killboard has the recorded deaths, at those moments (worker killboard.ts). It confirms
 * the deaths happened in game; it does not tell who recorded them.
 */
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
          ? // the official battle counts its own way: the whole hour on the map, other fights too, only what it logged
            // (2026-12-13/14 audits: "398 abates" beside our 132 deaths read as a wrong number)
            t(' No killboard (conta a hora toda no mapa, outras lutas também): fama {fame} · {kills} abates.', {
              fame: fmtNumber(check.fame, lang),
              kills: fmtNumber(check.kills, lang),
            })
          : ''}
        {ok && check.after
          ? t(' A gravação parou quando uma luta maior começou ({kills} abates no killboard): ela ficou fora do relatório.', {
              kills: fmtNumber(check.after.kills, lang),
            })
          : ''}
        {ok && check.recorderDied
          ? check.ours
            ? t(
                ' A gravação acabou quando quem gravava morreu. No killboard, {guilds}: {kbDeaths} mortes e {kbKills} abates (aqui, {deaths} e {kills}); o resto ficou fora do relatório.',
                {
                  guilds: check.ours.guilds.join(', '),
                  kbDeaths: fmtNumber(check.ours.kbDeaths, lang),
                  kbKills: fmtNumber(check.ours.kbKills, lang),
                  deaths: fmtNumber(check.ours.deaths, lang),
                  kills: fmtNumber(check.ours.kills, lang),
                },
              )
            : t(' A gravação acabou quando quem gravava morreu: o resto da luta ficou fora do relatório.')
          : ''}
        {ok && check.lateStart
          ? t(' A gravação começou {n} min depois do início da luta no killboard.', { n: String(check.lateStart.minutes) })
          : ''}
        {ok && check.laterUnconfirmed
          ? t(' As mortes de uma gravação enviada depois não apareceram no killboard: só as primeiras estão confirmadas.')
          : ''}
        {ok && check.left
          ? t(' A gravação saiu da luta aos {time} de luta: depois disso só o killboard.', { time: fmtDuration(check.left.seconds) })
          : ''}
      </span>
    </p>
  )
}
