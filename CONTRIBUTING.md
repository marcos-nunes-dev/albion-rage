# Contributing to Albion Rage

Thanks for wanting to help. Fixes, better analysis, translations, documentation and bug reports are all welcome.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

| You want to… | Do this |
|---|---|
| Report a bug | Open an issue with the **Bug report** template: what happened, what you expected, the app version and, for a report, the link to the fight. |
| Suggest an idea | Open an issue with the **Feature request** template. Say which problem a player or caller has today. |
| Fix or improve the analysis | Read [`docs/README.md`](docs/README.md) first (the design notes explain why things work the way they do), then open a PR with a fight that shows the change. |
| Translate | Texts live in `packages/i18n/src/dict/` (Portuguese is the source, English the translation). A test fails when a text has no translation. |
| Improve the docs | Docs are in English, in `docs/`. Keep them short and concrete. |

Small, focused PRs are reviewed fastest. For anything big (a new metric, a new screen, a change in how drops are judged), open an issue first so we can agree on the approach before you write the code.

## Development setup

You need **Node 22+** and **pnpm 10** (`corepack enable` installs the right version). Recording needs Windows with [Npcap](https://npcap.com).

```bash
git clone https://github.com/marcos-nunes-dev/albion-rage.git
cd albion-rage
pnpm install
pnpm run game-data        # downloads and builds the game data (spells, items)
pnpm ang demo             # a synthetic fight -> out/demo.html, fully offline
```

Running the whole system locally (Supabase, website, analyzer and desktop app) is described in [`docs/app-server-and-site.md`](docs/app-server-and-site.md).

### Where things are

```
packages/   pure TypeScript libraries, no I/O (protocol, game data, events, analysis, report, i18n…)
apps/       the programs: cli, recorder (Electron desktop app), worker (analyzer), web (Next.js site)
configs/    the automatic comp and the weapon catalog
supabase/   database migrations and local config
docs/       design notes and references
```

The [README](README.md#repository-layout) has the full table.

## Before you open a pull request

```bash
pnpm typecheck
pnpm lint
pnpm test
```

All three must pass. `pnpm format` fixes formatting ([Biome](https://biomejs.dev)).

Checklist:

- [ ] The change is focused on one thing, and the PR explains **what** changes and **why**.
- [ ] Analysis changes include an example fight (a `.ndjson.gz` segment or a synthetic fight from `pnpm ang demo`), anonymized.
- [ ] New user-facing texts have both Portuguese and English.
- [ ] Tests cover the new behavior where it is testable.
- [ ] No secrets and no real player data (see the rules below).

## Code style

- Match the code around you: naming, comment density and idioms. Biome enforces formatting and common mistakes.
- Packages under `packages/` stay free of I/O, so they run the same in the CLI, the app and the server.
- Comments explain **why**, not what. Keep them short.
- Prefer clear names over abbreviations.

## Commits

- One logical change per commit, with a message that says what changed and why (`Recorder: …`, `Report: …`, `Worker: …` prefixes help).
- Commits are authored by people. Do not add generated-by or co-author lines for tools.

## Rules

- **Never** put keys, passwords, tokens or `.env` files in code or commits.
- **Never** commit real recordings (`.ndjson`, `.pcap`) with player names: use anonymized data (`Player1`, `Guild1`).
- The app must stay **passive capture**: it only reads the game's network traffic. No packet injection, no memory reading, no automation. PRs that change this will not be accepted.
- Database migrations must never delete data (`DROP TABLE`, `DROP COLUMN`, `DELETE`, `TRUNCATE`) without being discussed in an issue first.

## Review and release

Every change is reviewed by the maintainer ([CODEOWNERS](.github/CODEOWNERS)). Only the maintainer merges and publishes the website, the analyzer, the desktop app and its releases; no PR goes live without review.

## Security

Found a vulnerability? Do not open a public issue: see [`SECURITY.md`](SECURITY.md).

## License

By contributing you agree that your contributions are licensed under the [GPL-3.0](LICENSE), the project's license.
