# Albion Rage docs

Design notes and references. Read the ones that touch what you are changing before opening a PR: they explain why things work the way they do.

## The system

| Doc | What is in it |
|---|---|
| [app-server-and-site.md](app-server-and-site.md) | End to end: the desktop app, the server, the analyzer and the website, and how to run everything locally. |
| [observability.md](observability.md) | Production metrics kept in the database (`ops_runs`, `ops_snapshots`, `ops_health`): usage, costs, bottlenecks and bugs. |
| [big-fights.md](big-fights.md) | Keeping the site fast when big fights arrive from many recorders: what is in place, and the next step for each symptom. |

## The game data and protocol

| Doc | What is in it |
|---|---|
| [data-catalog.md](data-catalog.md) | Every event and parameter read from the game's traffic, with its confidence level and what still needs validating. |
| [weapons-by-role.md](weapons-by-role.md) | Weapons and gear by ZvZ role, taken from the game's own files. |

## The analysis

| Doc | What is in it |
|---|---|
| [zvz-comps.md](zvz-comps.md) | ZvZ comps: meta, drop sequence and what to measure. |
| [comp-coverage.md](comp-coverage.md) | For each comp style: what the app detects, with what confidence, and what still slips through. |
| [fight-styles.md](fight-styles.md) | Counted fights, brawls and mixed fights, and how each is judged. |

## History

Kept for context; the screens they describe may no longer exist.

| Doc | What is in it |
|---|---|
| [first-real-test.md](first-real-test.md) | The script of the first real test with 2–3 recorders. |
| [caller-review.md](caller-review.md) | A ZvZ shotcaller's review of an early version of the report. |
| [video/](video/) | Notes for the promo film. |
