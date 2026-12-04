// The comp library: templates shipped with the app (read-only) and the caller's own comps, saved as
// JSON files on this PC. Import/export use the same file format, so a caller sends a comp to others
// or reuses it. Every comp is validated with the analysis' schema before it is saved or used.

import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AUTO_COMP, type Comp, checkComp, parseComp } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { CompEntry, WeaponOption } from '../shared/api'
import { message } from '../shared/i18n'

const fileName = (name: string) => `${name.replace(/[^\w\- ]+/g, '').trim() || 'comp'}.json`

export class CompLibrary {
  constructor(
    private readonly templatesDir: string | null,
    private readonly mineDir: string,
  ) {
    mkdirSync(mineDir, { recursive: true })
  }

  /**
   * The library as last read: every state sent to the window lists the comps, and each read went to
   * disk (every comp file parsed, several times every 5 s). Saving, deleting or importing reads again.
   */
  private cached: CompEntry[] | null = null

  list(): CompEntry[] {
    this.cached ??= this.read()
    return this.cached
  }

  private read(): CompEntry[] {
    const read = (dir: string, source: CompEntry['source']) =>
      existsSync(dir)
        ? readdirSync(dir)
            .filter((f) => f.endsWith('.json'))
            .flatMap((f) => {
              try {
                const comp = parseComp(JSON.parse(readFileSync(join(dir, f), 'utf8')))
                return [{ name: comp.name, source, comp }]
              } catch {
                return []
              }
            })
        : []
    const mine = read(this.mineDir, 'mine')
    const names = new Set(mine.map((c) => c.name))
    // A comp of mine with a template's name replaces it.
    const templates = this.templatesDir ? read(this.templatesDir, 'template').filter((c) => !names.has(c.name)) : []
    // the automatic comp first: it is the default, nobody has to pick or make one
    const auto = (c: CompEntry) => (c.name === AUTO_COMP ? 0 : 1)
    return [...mine, ...templates].sort((a, b) => auto(a) - auto(b) || a.name.localeCompare(b.name, 'pt-BR'))
  }

  get(name: string): CompEntry | null {
    return this.list().find((c) => c.name === name) ?? null
  }

  /** Validates and saves (renaming removes the previous file). */
  save(value: unknown, previousName?: string): Comp {
    const { comp, problems } = checkComp(value)
    if (!comp) throw new Error(problems.map(message).join(' '))
    if (previousName && previousName !== comp.name) this.delete(previousName)
    writeFileSync(join(this.mineDir, fileName(comp.name)), JSON.stringify(comp, null, 2))
    this.cached = null
    return comp
  }

  delete(name: string): void {
    const file = join(this.mineDir, fileName(name))
    if (existsSync(file)) unlinkSync(file)
    this.cached = null
  }

  importFile(path: string): Comp {
    return this.save(JSON.parse(readFileSync(path, 'utf8')))
  }

  exportFile(name: string, path: string): void {
    const entry = this.get(name)
    if (!entry) throw new Error('Comp não encontrada.')
    writeFileSync(path, JSON.stringify(entry.comp, null, 2))
  }
}

/** Weapons and items the editor offers (base names, with the English name to search). */
export function itemCatalog(gd: GameData): { weapons: WeaponOption[]; items: WeaponOption[] } {
  const weapons = new Map<string, { name: string; en: string }>()
  const items = new Map<string, { name: string; en: string }>()
  for (let i = 1; i < 20_000; i++) {
    const it = gd.item(i)
    if (!it) continue
    if (!/^T8_/.test(it.uniqueName) || it.uniqueName.includes('@')) continue
    // the Brazilian client's name, as the site and the report show it; the English one to search by
    const en = it.name.replace(/^Elder's /, '')
    const name = gd.itemLabel(it).replace(/ \d\.\d$/, '') || en
    if (/^(MAIN|2H)_/.test(it.base)) weapons.set(it.base, { name, en })
    else if (/^(ARMOR|HEAD|SHOES|OFF)_/.test(it.base)) items.set(it.base, { name, en })
  }
  const list = (m: Map<string, { name: string; en: string }>) =>
    [...m].map(([base, x]) => ({ base, name: x.name, en: x.en })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return { weapons: list(weapons), items: list(items) }
}
