<p align="center">
  <img src="apps/recorder/resources/icon-256.png" alt="Albion Rage" width="96" height="96" />
</p>

<h1 align="center">Albion Rage</h1>

<p align="center">
  ZvZ analysis for Albion Online, built from the game's network traffic.<br />
  <a href="https://albionrage.com">albionrage.com</a> · <a href="CONTRIBUTING.md">Contributing</a> · <a href="docs/README.md">Docs</a> · <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue" /></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-339933" />
  <img alt="pnpm 10" src="https://img.shields.io/badge/pnpm-10-F69220" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6" />
</p>

---

Several players of a guild record the same fight. Their recordings are **merged** on the game server's clock, and the result shows:

- **per-player metrics:** damage, healing, damage taken, CC applied, pierce, pulls, kills/deaths, potions, coverage;
- **fight phases**, classified automatically: attack, defense, counter-attack and trade;
- **every drop, judged:**
  - the order of the roles (pierce, CC, burst, perma…);
  - timing against the anchor: the first CC opens the drop (clap); with no CC, the Perma that closes the drop becomes the anchor (kite);
  - waves (re-drop after a reset), enemy defenses burned or still up, and the 5-second score (downed and killed);
  - who did not use the skill, who used it and missed, who was off everyone's screen;
  - **where each skill was aimed** (distance from the drop point, wrong direction, shared targets);
- **defense review:** whether the defensive reactions (Demon, Judicator, Guardian…) came out in the right window, and together; a player can hold several jobs at once (attack plus defenses, from the weapon, a worn item or a picked skill);
- **fights with no count (brawl):** our damage against their healing, focus, their healers and who sat out; effective purges and cleanses (the ones that removed something) and who did them;
- **each player's own page:** numbers against the same weapon or role, what to work on, every skill on the timeline, gear swaps and the loot they took;
- **several fights read together**, and an **AI-ready Markdown** of every battle to ask ChatGPT or Claude about it.

A verdict is never given where the data cannot back it: a player who was dead, mounted, on a battle mount, off every recorder's screen or whose hit landed out of sight is marked as such, not as "did not use" or "missed".

It works with any composition and needs no setup: every weapon in the game has a drop role (healers and support do not drop), through the automatic comp [`configs/comps/zvz-generica.json`](configs/comps/zvz-generica.json).

## Screenshots

**The desktop app** records all the time; you pick a fight and send it with one click:

<img src="apps/web/public/guia/en/lutas.jpg" alt="Recorded fights in the desktop app" width="100%" />

**The report** — the drop, skill by skill, on the clock of the first skill:

<img src="apps/web/public/shots/drop.jpg" alt="A drop, skill by skill" width="100%" />

**Who was in the fight**, by alliance and guild:

<img src="apps/web/public/shots/guildas.jpg" alt="Guilds in the fight" width="100%" />

## How it works

Capture is passive: the app only reads the traffic, like damage meters do. It does not change the game, does not inject packets and does not use MITM.

```mermaid
flowchart LR
  A[Game traffic<br/>Npcap] --> B[Photon /<br/>Protocol18]
  B --> C[Albion events<br/>validated]
  C --> D[Segments<br/>per map]
  D --> E[Merge of<br/>N recorders]
  E --> F[World: players,<br/>sides, roles]
  F --> G[Engagements<br/>and phases]
  G --> H[Drop, defense<br/>and aim review]
  H --> I[BattleReport<br/>JSON + HTML]
```

The protocol parser (Photon **Protocol18**) was ported from [StatisticsAnalysisTool](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis). The original idea came from [ao-loot-logger](https://github.com/matheussampaio/ao-loot-logger).

In production ([albionrage.com](https://albionrage.com)):

```mermaid
flowchart LR
  P[Player PC<br/>desktop app] -- fight segments --> S[(Supabase<br/>DB + storage)]
  S --> W[Worker<br/>analyzer]
  W -- report --> S
  S --> Web[Website<br/>Next.js]
  Web --> R[Reader]
```

Details: [`docs/app-server-and-site.md`](docs/app-server-and-site.md).

## Getting started

Requirements:

- to analyze: Node 22+ and [pnpm](https://pnpm.io) 10;
- to record: Windows with [Npcap](https://npcap.com) (and Python 3 for the standalone recorder).

```bash
pnpm install
pnpm run game-data                       # game data (after a game patch: pnpm run game-data -- --force)

pnpm ang demo                            # synthetic fight with 2 recorders -> out/demo.html (offline)

python recorder-py/record.py --name YourName                    # records captures/luta-YourName-....pcap (Ctrl+C to stop)
pnpm ang validate captures/luta-A.pcap captures/luta-B.pcap     # checks the capture and its assumptions
pnpm ang analyze  captures/luta-A.pcap captures/luta-B.pcap --name practice-01   # -> out/practice-01.html + .report.json
pnpm ang analyze  captures/luta-*.pcap --caller SomeCaller:E    # the caller's calls (drop skill E)
pnpm ang analyze  "Documents/Albion Rage/2026-11-27"           # the app's folder

pnpm app                                 # desktop app (Electron) in development
pnpm --filter @ang/recorder run dist     # Windows installer (see docs/app-server-and-site.md)
pnpm ang segment  captures/luta-A.pcap   # what the app uploads (.ndjson.gz, combat events only)
pnpm ang discover captures/luta-A.pcap   # recalibrate layouts after a game patch

pnpm test && pnpm typecheck && pnpm lint
```

Wireshark `.pcapng` files and `.ndjson.gz` segments work too.

## Repository layout

A pnpm monorepo in TypeScript. The packages do no I/O, so they run the same in the CLI, the desktop app and the server.

| Path | Package | What it does |
|---|---|---|
| `packages/protocol` | `@ang/protocol` | pcap/pcapng, Photon (commands, fragments, retransmissions), Protocol18, encoder |
| `packages/game-data` | `@ang/game-data` | game data generator (spells, items, CC/pierce/aim per spell, version) + lookups |
| `packages/albion` | `@ang/albion` | typed and validated events, clock, privacy, segments (upload format) |
| `packages/analysis` | `@ang/analysis` | multi-recorder merge, world (players/sides/roles/coverage), engagements and phases, attack/defense/aim review, metrics, `BattleReport` |
| `packages/session` | `@ang/session` | what a fight session is: callers, recorder status, guild slug |
| `packages/server` | `@ang/server` | typed server access (sending a fight, uploads, versions) |
| `packages/report` | `@ang/report` | HTML report (CLI and website) |
| `packages/i18n` | `@ang/i18n` | Portuguese/English dictionaries for the app, site and report |
| `packages/brand` | `@ang/brand` | brand: colors, fonts, logo, animations |
| `apps/cli` | `@ang/cli` | `analyze` · `validate` · `segment` · `discover` · `demo` |
| `apps/recorder` | `@ang/recorder` | desktop app (Electron): continuous capture, login, recorded fights, sending, updates, start with Windows, and "Playing Albion Rage" on Discord while it records (Rich Presence through the Discord client's local pipe on the PC, nothing goes to our server; on by default, off in Configs) |
| `apps/worker` | `@ang/worker` | server-side analyzer: recordings of each sent fight -> report and battles |
| `apps/web` | `@ang/web` | public website (Next.js): recent battles, each fight's report, download |
| `configs/comps` | | the automatic comp and the old ones (old sessions and the CLI's `--comp`) |
| `configs/catalog` | | weapons by role |
| `supabase/` | | server: migrations (tables, RLS, private channels, storage) and local config |
| `recorder-py/` | | capture helper (scapy + Npcap): CLI and, packaged, the app's `ang-capture.exe` |
| `docs/` | | design notes and references — start at [`docs/README.md`](docs/README.md) |

## The automatic comp

Since 2026-12-04 nobody picks or builds a comp: every session is read with [`configs/comps/zvz-generica.json`](configs/comps/zvz-generica.json), always its current version (the server ignores the copy the app sends). The other comps in [`configs/comps/`](configs/comps) remain for the old sessions that used them and for the CLI (`--comp`). The format (validated with zod):

- `attack.roles`: attack roles, with
  - `match.weapons`: the weapon, by the item's base name, e.g. `2H_AXE_AVALON`;
  - `drop`: the drop skill, by loadout slot (`E`, `armor`, `head`…) or by name prefix;
  - `order`: the expected order.
- `attack.anchorRole` / `anchorMode`: the anchor role and whether it opens (`start`, clap) or closes (`end`, kite) the drop; `kiteAnchor`: the role that closes a drop in which the anchor hit nobody (the Perma).
- `defense.roles`: defensive reactions, with
  - `match.items`: the item that defines the role, e.g. `ARMOR_PLATE_HELL`;
  - `windowMs`: the window relative to the enemy engage;
  - `minTogether`: how many must react together.
- `detection` / `spatial`: detection thresholds (bursts, trade, counter-attack, coverage) and aim thresholds (distance, angle).

## What can be extracted

See [`docs/data-catalog.md`](docs/data-catalog.md): every event, parameter, confidence level and what still needs validating.

Positions come only from what the game shows on screen: where each skill lands and where pulls start and end, plus the movement of whoever runs the app. The app does not read other players' movement.

## Terms of use

The tool only **reads** the traffic. It does not modify the game and does not inject packets. We do not implement or recommend MITM or decryption.

## Contributing

The code is open: read it, study it, open issues and pull requests. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). The maintainer reviews every PR and is the only one who merges and publishes (site, analyzer, app).

## Security

Found a vulnerability? Do not open a public issue: report it privately (see [`SECURITY.md`](SECURITY.md)).

## License

[GPL-3.0](LICENSE), except the capture helper in [`recorder-py/`](recorder-py/LICENSE.md), which is GPL-2.0-or-later because it is built with Scapy (GPL-2.0-only).

Third-party software shipped in the installer is listed in [`apps/recorder/resources/THIRD-PARTY-NOTICES.txt`](apps/recorder/resources/THIRD-PARTY-NOTICES.txt). Albion Online is a trademark of Sandbox Interactive GmbH; this project is not affiliated with Sandbox Interactive, and game data and names belong to them.
