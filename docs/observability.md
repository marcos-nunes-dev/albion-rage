# Observability: usage, costs, bottlenecks and bugs

Everything lives in Supabase itself (project `tvtckvfvqyabcdwmlxma`). You can read it with SQL from the Supabase dashboard or any SQL client.

## What is recorded

### `ops_runs`: one row per job or event (kept 30 days, pruned by the worker's housekeeping)

| service | kind | when | `detail` |
|---|---|---|---|
| worker | `session_analysis` | each session analysis | `recordings`, `battles`, `linked`, `rejected`, `bad_files`, `purged_rejected` (garbage files removed from storage while reading, when any), `purge_error` (why removing them failed; the analysis goes on), `downloads`, `downloadedBytes`, `cacheHits`, `files`, `lightened`, `events`, `overBudget`, `rss_mb`, `error` |
| worker | `battle_rebuild` | each consolidated report | `sessions`, `recordings`, `copied` (copied the fight from the single session), `excluded`, `sides_left` (sides past the 4 read, `MAX_SIDES`: no report of their own, when any), `purged_rejected`, `purge_error` (as in `session_analysis`), `stale` (a session changed the battle while it was built: saved, built again once its sessions are quiet), read counters, `rss_mb`, `error`. Since 2026-12-23 a battle already built is rebuilt only after its sessions are quiet for 3 min (no join, upload or analysis pending), at most 10 min after the first change it has not read (`battles.dirty_since` / `changed_at`, `claim_battle_rebuild`); the first version, a single session and a deletion are built at once. Since 2026-12-25 a rebuild budget too: a battle's claims are counted over its 24 h (`battles.rebuilds` / `rebuilds_since`) and after the first, the next waits 5 min since the last claim, then 15, then an hour each (`p_gaps`, `REBUILD_GAPS_MS`); only a battle the session joined, left or brought another line of is marked changed |
| worker | `killboard` | each check against the official killboard | `verified`, `relevant`, `confirmed`, `checked`, `fame`, `final`; `ok=false` = game API down (it uses up no try). The stored `verification` also keeps `attributed` (recorded deaths the official battles account for) and `recorderIn` (a recorder among the official battle's players: audit sign only); `deaths` (recorded deaths when confirmed). `recheck` = a confirmed battle checked again after a session joined it: `result` (`ok`, `failed`: the later deaths are not on the killboard, the first seal stays; `skipped`: new deaths ≤ 20% of those accounted for, no API call; `capped`: 3 rechecks done; `unavailable`; `pending`), `count`, `newDeaths`. At most 1 recheck per pass, after the first checks |
| worker | `housekeeping` | a pass of the housekeeping (once a minute) that did something or failed | counts: `unlisted` (battles off the list; `detail.unlisted` lists up to 50 ids), `purged` (files older than 7 days removed), `orphan_files` (files without a recording row removed), `refreshed`, `pruned`, `closed`; `ok=false` + `error` (`step: message`) when a step failed. Rows before 2026-12-10 used `purge` (`files`) |
| worker | `heartbeat` | every 5 min | `rss_mb`, `heap_mb`, `vcpu` (average vCPUs used), `loop_lag_p99_ms`, `loop_lag_max_ms`, `uptime_min` |
| worker | `snapshot` | every hour (took `ops_snapshots`) | `error` |
| worker | `queue_error` | a whole queue failed | `ref` = queue, `error` |
| worker | `stalled` | the main thread held longer than `ANG_STALL_MS` (10 min) by one job (watchdog.ts): the job is parked (`attempts` = 3: a session is taken again when it changes; a battle also gets `parked_at` and stays parked, a join or a leave never undoes it since 2026-12-25) and the process ends (Railway starts it again) | `ref` = session or battle id, `duration_ms` = how long the thread was held, `detail.table` (`reports` = a session, `battles`) |
| web | `error` | error on the site's server | `ref` = path, `message`, `digest`, `route`, `type` |
| web | `report_render` | a page or a panel request rendered without cache (a panel's cards together, one row per request) | `ref` = battle or session id (several battles: their ids, cut at 120 chars); `type` = `battle`, `ia`, `session`, `multi`, `multi-ia`, or `<panel key>:<panel>` (`panel:phases`, `panel:phase`, `session-panel:player`…); `lang`, `bytes`, `gzip_bytes`, `queued_ms` (pages: how long it waited for a render slot, `RENDER_SLOTS` = 2), `pieces` (panels); `duration_ms` (waiting included). Rows before 2026-12-10 had `ref` = the language and one row per card |
| web | `heartbeat` | every 5 min | `rss_mb`, `heap_mb`, `vcpu`, `report_hits`, `report_renders`, `report_cache_mb` (one cache per process since 2026-12-23; before, each route had its own and this was one route's), `loop_lag_p99_ms` / `loop_lag_max_ms` (how long the site's only thread was held: the "site is slow"), `render_queue` (renders waiting for a slot at that moment), `storage_downloads` / `storage_download_bytes` (report files downloaded from storage since the last heartbeat, and their gzipped bytes: the free plan's egress; since 2026-12-25 a file is downloaded once per version while kept), `storage_kept_mb` (gzipped report files kept in memory, at most 256 MB) |
| app | `start` | the app opened | `os`, `os_release`, `arch`, `game_data`; `version` = app version, `user_id` (if logged in) |
| app | `crash` | unhandled exception | `error`, `stack` |
| app | `upload_error` | upload rejected (other than offline) | `error`, `code`, `mode` |
| app | `capture_error` | capture does not start (Npcap etc.) | `error` |

`version` holds the Railway deploy id (worker/site) or the app version.

The app never sends recordings, chat or anything from the game through here: only its own state. Repeated errors are sent at most once every 10 min per PC. The database limits it to 30 rows per minute per account and 300 per minute for clients without login (2000 an hour for all of those together, detail up to 1 KB); rows sent without login are kept 7 days.

### `ops_snapshots`: a picture of the system, every hour

`data` holds:
- `db_bytes` and `tables_bytes` (per table);
- `storage` (the recordings bucket: files and bytes);
- `reports_storage` (the reports bucket: files and bytes; since 2026-12-25);
- `storage_total` (every bucket together: `files`, `bytes`, `by_bucket`; the plan's 1 GB is for all of them; since 2026-12-25);
- `uploads_24h` (files, light ones, bytes, light bytes, accounts, sessions);
- `app_versions_24h` (accounts per version);
- `sessions` (total, opened in 24 h, uploading in the last hour);
- `recorders_live` (apps with presence in the last 2 min; only apps up to 0.8.x send presence, so since 0.9.0 it tends to zero);
- `battles` (total, created in 24 h, listed, highest number of players and of kills in 24 h);
- `queues`:
  - `sessions_stale`: waiting for analysis;
  - `sessions_failing`: 3+ attempts;
  - `battles_pending`: battles from the last week with sessions and no report (since 2026-12-23 a join no longer nulls `report_at`, so this counts first versions only; battles waiting for a rebuild have `battles.dirty_since` set: `select count(*) from battles where dirty_since is not null`);
  - `battles_failing`: 3 tries without a save (parked ones too; a join or a leave starts the others over);
  - `battles_parked`: battles of the last week the watchdog parked (`battles.parked_at`; since 2026-12-25);
  - `battles_rebuilt_often`: battles with 6+ counted builds in their 24 h (the budget then waits an hour each; a version-only rebuild and a retry do not count; since 2026-12-25);
  - `killboard_pending`;
  - `purge_overdue`: files older than 7 days and 2 h still in storage (recordings are kept for 7 days since 2026-12-04).

### Ready-made reads

- `select public.ops_health();`: the summary to read first. It holds:
  - the latest snapshot;
  - the jobs of the last 24 h (count, failures, average and max time, memory peak);
  - errors grouped;
  - the latest worker and site heartbeats;
  - open apps per version;
  - `warnings` (since 2026-12-25), from the latest snapshot: `storage_over_70pct` (`storage_total` past 70% of 1 GB, with `by_bucket`), `db_over_70pct` (`db_bytes` past 70% of 500 MB), `battles_rebuilt_often`. Empty: none.
- `select * from ops_daily order by day desc, service, kind;`: day by day (count, failures, average,
  p95, max, memory peak).

## Useful queries

```sql
-- size trend (database and storage) to predict when the plan gets tight
select at::date, max((data->>'db_bytes')::bigint)/1e6 as db_mb,
       max((data->'storage'->>'bytes')::bigint)/1e6 as recordings_mb,
       max((data->'reports_storage'->>'bytes')::bigint)/1e6 as reports_mb,
       max((data->'storage_total'->>'bytes')::bigint)/1e6 as storage_mb
from ops_snapshots group by 1 order by 1 desc limit 30;

-- the slowest jobs / the ones that used the most memory in the last week
select at, kind, ref, duration_ms, detail->>'rss_mb' rss, detail->>'events' events, detail->>'error' error
from ops_runs where service = 'worker' and at > now() - interval '7 days'
order by duration_ms desc nulls last limit 20;

-- errors by type in the last week
select service, kind, left(coalesce(detail->>'error', detail->>'message'), 120) erro, count(*), max(at)
from ops_runs where not ok and at > now() - interval '7 days' group by 1, 2, 3 order by 4 desc;

-- real usage: accounts with the app open per day, and versions
select at::date, count(distinct user_id) contas, count(*) aberturas, jsonb_object_agg(coalesce(version,'?'), 1)
from ops_runs where service = 'app' and kind = 'start' group by 1 order by 1 desc;

-- average CPU and memory of the worker and the site per day (basis of the Railway cost)
select at::date, service, round(avg((detail->>'vcpu')::numeric), 3) vcpu_medio,
       round(avg((detail->>'rss_mb')::numeric)) rss_medio_mb, max((detail->>'rss_mb')::numeric) rss_pico_mb
from ops_runs where kind = 'heartbeat' group by 1, 2 order by 1 desc, 2;
```

## Costs: how to estimate

Prices checked on 2026-12-02 (check the official pages before deciding).

### Railway (bills actual usage)

- US$ 10 per GB of RAM per month, US$ 20 per vCPU per month and US$ 0.05 per GB of egress.
- The Hobby plan costs US$ 5 and already includes US$ 5 of usage, with up to 6 replicas per service.

```
cost/month ≈ 10 × (rss_medio_mb / 1000) + 20 × vcpu_medio   (per service, from the heartbeats)
           + 0.05 × GB served by the site (≈ report_renders × bytes / 6, compressed ~6×)
```

Note: in the Railway container, the `rss_mb` that Node reports comes out lower than `heap_mb`. Seen on
2026-12-02: RSS 33 MB with a 55 MB heap. So the memory measured here underestimates the billed memory. For
memory, use the larger of `rss_mb` and `heap_mb` as a floor and check the Railway **Usage** panel, which
is the billed value. `vcpu` is reliable.

### Supabase

| | Free | Pro (US$ 25/month) |
|---|---|---|
| Database | 500 MB | 8 GB |
| Storage | 1 GB | 100 GB |
| Egress | 5 GB/month | 250 GB/month |
| File | 50 MB | — |

The snapshot numbers `db_bytes` and `storage_total.bytes` (every bucket; `storage.bytes` is the recordings alone) against these limits tell how much room is left; `ops_health.warnings` says when either passes 70%.

## Warning signs

| sign | where | what to do |
|---|---|---|
| `db_bytes` going over ~70% of the plan | `ops_snapshots`, `ops_health.warnings` (`db_over_70pct`) | upgrade Supabase or move the reports to storage |
| `storage_total.bytes` over ~70% of 1 GB | `ops_health.warnings` (`storage_over_70pct`, `by_bucket` says which) | recordings: the 7-day purge; reports: they are kept for good (brotli since 2026-12-26, ~27% smaller than the older gzip files: docs/app-server-and-site.md), so upgrade Supabase or prune old sides |
| `storage.bytes` growing even with the purge running, or `purge_overdue` > 0 | snapshot / `ops_runs housekeeping` | the 7-day cleanup stopped: look at `housekeeping` rows with `ok=false` (`error` names the step) |
| `sessions_stale` high for hours, or `session_analysis` with `duration_ms` rising | snapshot / `ops_daily` | the worker can't keep up: more replicas on Railway |
| worker `rss_mb` near 3000 | heartbeats / `max_rss_mb` | fight too big for the budget: lower `FULL_EVENTS` or give it more memory (`NODE_OPTIONS`) |
| high `loop_lag_p99_ms` | heartbeats | CPU work blocking the queues |
| web `loop_lag_max_ms` over ~1 s, `render_queue` > 0 in a row, or `report_render.queued_ms` in seconds | web heartbeats / `report_render` | the site renders too much at once: big fights rebuilt together, or many readers on new versions. Next steps are ready in the big-fight plan (serve the previous version while the new one renders, render in worker threads) |
| one battle with many `battle_rebuild` rows in a day (more than ~6) | `ops_runs` grouped by `ref`, `ops_health.warnings` (`battles_rebuilt_often`) | the rebuild budget (5/15/60 min) holds a re-analyzed battle to about one an hour, and new sessions are capped at 30 per battle; more than that: docs/big-fights.md |
| `sessions_failing` / `battles_failing` > 0 | snapshot and `errors_24h` | analysis bug: `ref` says which session or battle |
| `killboard` with `ok=false` in a row | `ops_runs` | Albion API down: the checks are retried on their own |
| `upload_error` with the same `code` across many accounts | `ops_runs app` | problem on the server or in the app version |
| `app_versions_24h` with versions below the minimum | snapshot | who hasn't updated (0.6.2 is required) |
| `uploads_24h.light / files` near 0 in big fights | snapshot | the full/light rule is not kicking in |

## Where the code is

- `apps/worker/src/ops.ts` (`record`, `tracked`, `heartbeat`, `snapshot`);
- `apps/web/src/lib/ops.ts` and `apps/web/src/instrumentation.ts`;
- `apps/recorder/src/main/ops.ts`;
- database: `supabase/migrations/*observability*.sql` and `*ops_snapshot*`.
