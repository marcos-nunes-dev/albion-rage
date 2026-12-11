// The sides that recorded a battle (battles.sides, written by the worker): each has its own report,
// "ours" being that side. The first one is the default (the most people recording); a link picks
// another with ?lado=<key>. One side only: the list is empty and nothing here changes anything.

export interface BattleSide {
  key: string
  label: string
  /** People (accounts) who recorded on this side. */
  accounts: number
  /**
   * Its sessions, by the sha256 of their id (older rows: the id): the site never lists session ids. A
   * session's page gets its side from the database (session_battles).
   */
  sessions: string[]
  /** Its players, as its own report has them. */
  players: string[]
}

/** battles.sides as stored, checked (anything odd: no sides). */
export function sidesOf(raw: unknown): BattleSide[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (s): s is BattleSide =>
      !!s && typeof s.key === 'string' && /^[a-z0-9-]{1,40}$/.test(s.key) && typeof s.label === 'string' && Array.isArray(s.sessions),
  )
}

/**
 * The side a link reads: the one it names, else the default. null when the battle has one side only
 * (its single report). An unknown key (an old link, a side renamed) reads the default.
 */
export function pickSide(sides: BattleSide[], lado: string | null | undefined): BattleSide | null {
  if (sides.length < 2) return null
  return sides.find((s) => s.key === lado) ?? (sides[0] as BattleSide)
}

/** Whose reading a link opens: the side ?lado names, else a player's link's own side, else the default side. */
export function sideForLink(sides: BattleSide[], lado: string | null | undefined, player: string | null | undefined): BattleSide | null {
  return (!lado && player ? sideOfPlayer(sides, player) : null) ?? pickSide(sides, lado)
}

/** A player's own side (a player's link without ?lado opens on their side's reading). */
export function sideOfPlayer(sides: BattleSide[], name: string): BattleSide | null {
  if (sides.length < 2) return null
  const lower = name.toLowerCase()
  return sides.find((s) => (s.players ?? []).some((p) => p.toLowerCase() === lower)) ?? null
}

/** The ?lado=… a link to this side carries (nothing for the default side). */
export function sideQuery(sides: BattleSide[], side: BattleSide | null): string {
  return side && side.key !== sides[0]?.key ? `?lado=${side.key}` : ''
}

/** The storage file of a side's report (the default side's is the battle's own). */
export function sideFileId(battleId: string, sides: BattleSide[], side: BattleSide | null): string {
  return side && side.key !== sides[0]?.key ? `${battleId}.side-${side.key}` : battleId
}
