# Big fights: keeping the site fast

On 2026-12-23 a 326-player fight recorded by 9 accounts over 8 minutes was rebuilt 6 times (44 s and
2.4 GB each), and the site's report tabs took 7–21 s while it happened. This page says what is in place
since, and the next step for each symptom, already designed, so it can be built when the numbers ask for it
(`/saude`, `docs/observability.md`).

## In place

| Piece | Where | What it does |
|---|---|---|
| Quiet window | `claim_battle_rebuild`, `battles.dirty_since` / `changed_at`, `mark_battles_changed`; `BATTLE_QUIET_MS` / `BATTLE_MAX_WAIT_MS` in `apps/worker/src/battles.ts` | A battle already built is rebuilt once its sessions are quiet for `BATTLE_QUIET_MS` (no join, upload or analysis pending), never later than `BATTLE_MAX_WAIT_MS` after the first change it has not read. The first version, a single session and a deletion are built at once. Tries start over only when a session joins or leaves, and never for a battle the watchdog parked (`battles.parked_at`, its own mark since 2026-12-25: three failures in passing also reach 3 tries, and that battle used to stay unbuilt for good). |
| Rebuild budget | `claim_battle_rebuild` (`p_gaps`), `battles.rebuilds` / `rebuilds_since` / `rebuilt_at`, `battle_entries` / `battles.entered_at`; `REBUILD_GAPS_MS` and `rebuildWaitMs` in `apps/worker/src/battles.ts` | Since 2026-12-25 the builds of a battle are counted over its 24 h at the claim (the build that crashed or was parked counts too, the save never zeroes them). A rebuild with no new session waits 5 min since the last counted build (`rebuilt_at`), then 15, then an hour each. A session entering the battle for the first time waits only the quiet window (Marcos's decision, 2026-12-23). Never waiting and never counted: a rebuild for a new analysis version alone and the retry of a build that did not save (its 3 tries bound it). The first version and a session deleted after the report never wait. |
| Only changed lines mark | `linkBattles` (`battles.ts`), `battle_link_hashes` | A session's analysis marks a battle changed only when the session joined or left it, or its line of the fight (the md5 of the stored line) is not the one it had. A re-analysis that left the fight as it was marks nothing. At most `MAX_LINKED_FIGHTS` (10) fights of a session are linked, the biggest first. A battle takes its first 30 sessions (`link_fight`, `battle_entries`; real fights reach about 9 recorders): forged sessions cannot buy a quick rebuild each without end. |
| Sides bounded | `settleSides`, `MAX_SIDES` (`apps/worker/src/battle-report.ts`) | Each side's report is a whole analysis (30–60 s on a big fight). Only the 4 sides recorded by the most accounts are read; merging two allied sides reads again only while 4 readings have been spent, so a rebuild reads at most 8. A side past the 4 has no report of its own (its links open the default side, `sides_left` in `battle_rebuild`); its recordings still count, and its players are the enemy, or friends where a read side has them so. |
| Stable report version | `battles.report_at` | Only the save sets it, and it is never null again: the site's caches key on it, and a join no longer drops them. |
| Save always lands | `markSaved` (`battle-report.ts`) | A build is saved even if a session changed the battle meanwhile; the change mark stays and the battle is built again once quiet. |
| One heavy job at a time | `apps/worker/src/heavy.ts` | A session analysis and a battle rebuild never run together in one worker process (memory; the watchdog watches one job). |
| Two renders at once | `RENDER_SLOTS` in `apps/web/src/lib/report-response.ts` | The site renders at most 2 report pages at a time, the rest in line; compression off its main thread. |
| One cache per process | `globalThis` in `report-response.ts`, `stored-reports.ts` | Next bundles each route apart; the caches are shared by the page and its tabs. |
| Unknown panels refused | `panelShape` / `panelInShape` (`@ang/report`), `knownShape` (web) | A card or a player a report version does not have is refused without downloading and parsing the report again. |
| Partial reading labeled | `partialNotice` / `staleNotice` (`apps/web/src/lib/stale.ts`) | While the battle changed since its report, the line above the report (and atop its AI document) says the numbers may change; not once its rebuild gave up (3 tries) or the watchdog parked it (`parked_at`, `gaveUp`), and a report of an older analysis version then says its update failed instead of "in a few minutes". |
| Measures | web heartbeat `loop_lag_*`, `render_queue`; `report_render.queued_ms` | The "site is slow" is visible in `/saude`. |

## Next steps, by symptom

Each is independent. Build the one the symptom points to.

**Tabs of an open page show another version's cards** (a rebuild happened while someone read it), or
**readers wait for a fresh render right after a rebuild** (`report_render.queued_ms` high after `battle_rebuild`):
1. Versioned report files: `battles/<id>/r<version>/<side>`, written before the battle row points to them; keep
   writing the legacy path; housekeeping drops versions older than 1 h except the current one.
2. The page's tab address carries its version (`&v=`); the tab route serves that version, or answers "report
   updated, reload".
3. Serve the previous version while the new one renders (stale-while-revalidate), one helper for every route,
   keyed by kind, language, battle and side.
4. The killboard seal and the notices injected when the page is served, out of its cache key.

**`loop_lag_max_ms` of the site in seconds** although `render_queue` is low (one render alone is too heavy):
render in a pool of worker threads (`apps/web/src/lib/render-pool.ts`): the thread downloads, parses,
renders and returns the gzip; the main thread only serves. Read `node_modules/next/dist/docs/` first.

**Link previews (Discord) slow after a rebuild**: the worker writes the small preview summary on the battle's
row; the image route stops reading the whole report.

**Many `battle_rebuild` rows for one battle in a day** even with the rebuild budget and the 30-session cap
(`ops_health` warning `battles_rebuilt_often`: 6+ counted builds in 24 h): a lower cap, a longer last gap, or new
sessions after the first few waiting for the gap too.
A session re-analyzed with the same fight line still has its link read again (`seen_at` behind the new
`analyzed_at`): the budget bounds it; carrying `seen_at` over when the line did not change would end it, but
only if nothing else of the session's recordings inside the fight can change without its line.

**`session_analysis` / `battle_rebuild` time or `max_rss_mb` near 3 GB, or sessions waiting long**
(`sessions_stale`):
1. Each side's reading kept within one rebuild: merging two sides today reads every side again.
2. Each heavy job in a child process with its own memory cap; the watchdog kills the child, not the worker.
3. A second worker at peak (the claims already allow several).
4. Parsed recordings cached on disk; the report split in a head and its engagements (70% of the JSON), so a
   page parses a few MB instead of tens.

**Renders queue up for long** (`render_queue` high for minutes, `queued_ms` in tens of seconds), or one slow
storage download holds the site: a bounded line (refuse with 503 + `Retry-After` past ~50, 2–3 per IP), skip a
render whose reader left (`request.signal.aborted`), and download the report outside the render slot with a
timeout (`AbortSignal.timeout`). The same timeout on the worker's Supabase client: a hung request now also
holds the other heavy queue (`heavy()`).

**The big page re-rendered on every change mark** (the notice is part of its cache key: clean → marked →
rebuilt is one extra render per language and side): inject the notice when the page is served.

**A session's report tabs abused like the battle's were** (a made-up player over and over, across several
sessions): the same `knownShape` check, keyed by session and version.

**A session deleted while its battle is being built stays in the report**: `deleted_at` (database clock) can be
older than `report_at` (worker clock); have `delete_session` call `mark_battles_changed` instead.

**`claim_battle_rebuild` slow** (it scans every battle for late deletions each poll): `EXPLAIN ANALYZE` on the
remote; restrict that clause to recent deletions or add a partial index.

**Egress near the plan's limit**: report files cached on the site's disk (a versioned file never changes), and
versioned tabs sent as `immutable` so the browser keeps them.

Not to do: merging the sessions' own reports into the battle's. One reading of every recording together
is what dedupes the recorders and judges on what any of them saw; summing readings counts deaths twice.
