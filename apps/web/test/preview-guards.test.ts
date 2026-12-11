import { describe, expect, it, vi } from 'vitest'

// what an address can put in a link's preview: only a tab the report has, only a player who fought
vi.mock('server-only', () => ({}))
const queries: string[] = []
vi.mock('../src/lib/supabase', () => ({
  publicClient: () => ({
    from: () => ({
      select: (columns: string) => {
        queries.push(columns)
        return { eq: () => ({ maybeSingle: async () => ({ data: { hit: columns.endsWith('>>fulano') ? 'MAIN_SWORD' : null } }) }) }
      },
    }),
  }),
}))

const { isAreaSlug, isProtected, parseArea } = await import('../src/lib/links')
const { knownPlayer } = await import('../src/lib/battles')

describe("an address's tab", () => {
  it("only the report's own tabs: an object's built-in names are none", () => {
    expect(isAreaSlug('jogadores')).toBe(true)
    for (const slug of ['toString', 'constructor', '__proto__', 'hasOwnProperty', '', null]) expect(isAreaSlug(slug)).toBe(false)
    expect(parseArea(['toString'])).toBeNull()
  })

  it('a battle without a guild in its line is a protected one', () => {
    expect(isProtected([])).toBe(true)
    expect(isProtected([{ name: 'OURS' }])).toBe(false)
  })
})

describe("a player's name in a preview", () => {
  it('looked up by its own key only; a name no game allows never reaches the database', async () => {
    expect(await knownPlayer('b1', 'Fulano')).toBe(true)
    expect(await knownPlayer('b1', 'Ciclano')).toBe(false)
    expect(queries).toEqual(['hit:weapons->>fulano', 'hit:weapons->>ciclano'])
    expect(await knownPlayer('b1', 'Guilda X usa bot')).toBe(false)
    expect(await knownPlayer('b1', 'x,weapons')).toBe(false)
    expect(queries).toHaveLength(2)
  })
})
