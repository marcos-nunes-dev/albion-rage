// A death the game told with no Died. One rule for the analysis (world.ts) and the app's fight list (the
// recorder's digest): pure, no game data, kept small enough to run as a recording streams in.

/**
 * Deaths, kills and knockdowns carry no server tick: theirs comes from the recorder's clock, off by its
 * latency at that moment (a lag spike in a ZvZ is well over 250 ms). A player cannot fall twice this
 * close together, so the same fall seen twice (two recorders, a Died and a told death) is one within it.
 */
export const FALL_TOLERANCE_MS = 4000

/** A lethal hit and the victim's zeroed gear are one death within this (63-69 ms on real deaths). */
export const LETHAL_GEAR_MS = 1000

/**
 * An equipment update of gear worn: one with a weapon. A dead player's update comes zeroed (real session, 2026-11-29),
 * sometimes all but the mount (2026-12-18 audit: an enemy's gauntlets read "Manoplas → nada" and the weapon was lost):
 * never a swap, never their gear.
 */
export function wornGear(equipment: readonly number[]): boolean {
  return (equipment[0] ?? 0) > 0
}

/** Damage that left no health (newHealth null): 919 of 955 such hits on players came with their Died. */
export const isLethalHit = (e: { change: number; newHealth: number | null }): boolean => e.change < 0 && e.newHealth == null

/**
 * Deaths no Died told. A recorder that died gets no Died for anyone after its own death, though the fight still
 * streams in (2026-12-28 audit: a coup de grâce, the victim's gear zeroed, no Died; 18 such deaths in a week's
 * recordings, every one after the recorder's death). A death is then a lethal hit (isLethalHit) with the victim's
 * gear zeroed (wornGear false) within LETHAL_GEAR_MS of it. Of `hits` (lethal hits, in time order, `victim` the
 * caller's key for a player), the ones that are such deaths: never one `told` already has (a Died or kill of that
 * victim within FALL_TOLERANCE_MS), nor a second one of the same victim within it.
 */
export function untoldDeaths<K, H extends { t: number; victim: K }>(
  hits: readonly H[],
  zeroedAt: ReadonlyMap<K, readonly number[]>,
  told: (hit: H) => boolean,
): H[] {
  const out: H[] = []
  for (const h of hits) {
    if (!zeroedAt.get(h.victim)?.some((t) => Math.abs(t - h.t) <= LETHAL_GEAR_MS)) continue
    if (out.some((o) => o.victim === h.victim && Math.abs(o.t - h.t) <= FALL_TOLERANCE_MS) || told(h)) continue
    out.push(h)
  }
  return out
}
