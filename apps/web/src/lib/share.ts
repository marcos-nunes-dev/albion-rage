// What a battle's link shows when shared (Discord, WhatsApp, X…): a title, a line, and a picture of the
// part of the fight the link points at (imagem/route.tsx draws it).

import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { zoneLabel } from '../components/visual'
import { type BattleRow, fmtDuration, fmtNumber } from './battles'
import { AREAS, type Area, areaPath, battlePath } from './links'
import { type BattleSide, sideQuery } from './sides'

/** This site's address as the visitor reached it (links in previews must be absolute). */
export async function siteOrigin(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3100'
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
  return `${proto.split(',')[0]}://${host.split(',')[0]}`
}

/** "STEELBOUND × FINAL ASCENT" (the two biggest guilds), or a neutral name. */
export function versus(b: BattleRow): string {
  const names = b.summary.guilds.slice(0, 2).map((g) => g.name)
  return names.length ? names.join(' × ') : 'Batalha'
}

const AREA_LINE: Record<keyof typeof AREAS, string> = {
  brawl: 'Brawl: dano contra a cura deles, foco e presença de cada lado.',
  drops: 'Os drops e as defesas, um a um: quem acertou, quem atrasou, o que caiu.',
  jogadores: 'Cada jogador da luta: dano, cura, abates, mortes e a luta de cada um.',
  comps: 'As comps de cada guilda: tanques, suportes, curas e dano.',
  eventos: 'Cada morte e cada abate da luta, com onde aconteceu.',
  configuracao: 'Como a luta foi lida: o estilo de cada guilda e de cada jogador.',
}

/** `side`: the side whose reading the link opens, when several sides recorded (named in the preview). */
export async function battleMetadata(b: BattleRow, area: Area, side: BattleSide | null = null): Promise<Metadata> {
  const origin = await siteOrigin()
  const s = b.summary
  const sides = b.sides ?? []
  const fight = `${versus(b)}${side ? ` · visão de ${side.label}` : ''}`
  const title = area.player ? `${area.player} · ${fight}` : area.tab ? `${AREAS[area.tab].label} · ${fight}` : fight
  const facts = [
    zoneLabel(b.cluster),
    `${fmtNumber(s.players)} jogadores`,
    `${fmtNumber(s.kills)} abates`,
    s.durationSeconds ? fmtDuration(s.durationSeconds) : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const description = area.player
    ? `A luta de ${area.player} em ${fight}: dano, cura, abates e mortes. ${facts}.`
    : area.tab
      ? `${AREA_LINE[area.tab]} ${facts}.`
      : `${s.guilds
          .slice(0, 4)
          .map((g) => g.name)
          .join(', ')}. ${facts}.`
  const path = `${battlePath(b.id, s.guilds)}${areaPath(area)}${sideQuery(sides, side)}`
  const image = new URL(`${origin}${battlePath(b.id, s.guilds)}/imagem`)
  if (area.tab) image.searchParams.set('aba', area.tab)
  if (area.player) image.searchParams.set('jogador', area.player)
  if (side && side.key !== sides[0]?.key) image.searchParams.set('lado', side.key)
  if (b.version) image.searchParams.set('v', b.version)
  const images = [{ url: image.toString(), width: 1200, height: 630, alt: title }]
  return {
    title,
    description,
    alternates: { canonical: `${origin}${path}` },
    openGraph: { type: 'website', siteName: 'Albion Rage', url: `${origin}${path}`, title, description, images, locale: 'pt_BR' },
    twitter: { card: 'summary_large_image', title, description, images: images.map((i) => i.url) },
  }
}
