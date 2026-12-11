import { describe, expect, it } from 'vitest'
import { areaPath, battlePath, battleRefId, parseArea, slugify, versusOf, versusSides } from '../src/lib/links'

describe("a battle's title", () => {
  it("names each side as its report does (analysis sideNamesOf, kept on the list's line)", () => {
    const guilds = [{ name: 'BIG' }, { name: 'OTHER' }]
    expect(versusOf(guilds, { ours: ['ALLY', 'X'], theirs: ['FOES'] })).toBe('ALLY × FOES')
    // a line saved before the side names: the two guilds the list puts first
    expect(versusOf(guilds)).toBe('BIG × OTHER')
    expect(versusOf([], null)).toBeNull()
  })

  it("gives the battle page's heading the same two names apart, and how many more there are", () => {
    const guilds = [{ name: 'BIG' }, { name: 'OTHER' }, { name: 'THIRD' }]
    expect(versusSides(guilds, { ours: ['ALLY', 'X'], theirs: ['FOES'] })).toEqual({ names: ['ALLY', 'FOES'], more: 1 })
    expect(versusSides(guilds)).toEqual({ names: ['BIG', 'OTHER'], more: 1 })
  })
})

const ID = 'f0a2fef7-f718-4114-8b1b-f05c2cd05689'

describe('battle addresses', () => {
  it('reads like the fight: short id and the two biggest guilds', () => {
    expect(battlePath(ID, [{ name: 'STEELBOUND' }, { name: 'FINAL ASCENT' }, { name: 'S L I C E D' }])).toBe(
      '/batalhas/f0a2fef7-steelbound-x-final-ascent',
    )
    expect(battlePath(ID, [])).toBe('/batalhas/f0a2fef7')
    expect(slugify('Ação Révolution  ★')).toBe('acao-revolution')
    expect(slugify('S L I C E D')).toBe('sliced')
    expect(slugify('O Quarto Andar')).toBe('o-quarto-andar')
    expect(slugify('A B team')).toBe('ab-team')
  })

  it('finds the battle by its full id or by the 8 hex digits it starts with', () => {
    expect(battleRefId(ID)).toEqual({ full: ID })
    expect(battleRefId('F0A2FEF7-steelbound-x-final-ascent')).toEqual({ short: 'f0a2fef7' })
    expect(battleRefId('f0a2fef7')).toEqual({ short: 'f0a2fef7' })
    for (const bad of ['relatorio', 'f0a2fef', 'zzzzzzzz-x', "f0a2fef7'or'1"]) expect(battleRefId(bad)).toBeNull()
  })

  it('points at a tab or a player, and at nothing the report does not have', () => {
    expect(parseArea(undefined)).toEqual({ tab: null, player: null })
    expect(parseArea(['jogadores'])).toEqual({ tab: 'jogadores', player: null })
    expect(parseArea(['eventos'])).toEqual({ tab: 'eventos', player: null })
    expect(parseArea(['jogadores', 'Mick%20To'])).toEqual({ tab: 'jogadores', player: 'Mick To' })
    // already decoded, with a literal %
    expect(parseArea(['jogadores', '100%'])).toEqual({ tab: 'jogadores', player: '100%' })
    for (const bad of [['nada'], ['eventos', 'x'], ['jogadores', 'a', 'b'], ['jogadores', ' ']]) expect(parseArea(bad)).toBeNull()
  })

  it('goes back and forth between an area and its path', () => {
    expect(areaPath({ tab: null, player: null })).toBe('')
    expect(areaPath({ tab: 'comps', player: null })).toBe('/comps')
    expect(areaPath({ tab: 'jogadores', player: 'Mick To' })).toBe('/jogadores/Mick%20To')
    expect(parseArea(areaPath({ tab: 'jogadores', player: 'Mick To' }).split('/').slice(1))).toEqual({
      tab: 'jogadores',
      player: 'Mick To',
    })
  })
})
