# App, server and site

How the system works end to end, for any guild and any composition, and how to run everything locally.

## Player flow

1. **Install the app:** download the installer from the site (`/baixar`). The only prerequisite is **Npcap** (npcap.com), which cannot be bundled because of its license; without it the app shows "Capture stopped".
2. **Sign in with Discord** once: the browser opens, comes back to the app and the account is saved.
3. **Open the game.** The app reads the character, guild and alliance from the traffic, and **records all the time** (since 0.9.0 there is no live session: nobody opens, joins, sets a password or marks roles).
4. **One screen:** at the top, who is being recorded, the map and whether the game traffic is arriving; below, **Recorded fights** from the last 7 days on this PC (4+ players on each side and 2+ deaths), which updates by itself when a fight ends.
5. **Send the fight**: say how the call went ("Como foi o call?": with a count, no count (brawl), or don't know; nothing preselected, Send stays off until picked) and, optionally and apart, who called ("Quem callou"; with a count, then the call skill, voice only by default). The style answer is a clue for the fight's style; naming the caller never marks a count (since 0.14.0: before, the only way to name the caller was "Com contagem: quem contava"). Who called is a hint to find the drops; the report never says who marked. The app opens a session on the server for that fight's window with who called and the mark in one call (`send_past_fight`) and uploads only its segments; the row shows **Sending…**, **Sent** (with **View report**) or **Rejected** (**Send again**).
   - Closing the window does not stop recording: the app stays in the tray.
   - The send queue is kept on disk: a send that failed for lack of internet is retried later.
6. **Settings** (gear above Diagnostics): recordings folder, how long to keep them, clear everything, start with Windows, and "Playing Albion Rage" on Discord (Rich Presence, on by default: the app talks only to the Discord client on the PC through its local pipe, nothing goes to our server; `apps/recorder/src/main/discord-presence.ts`).
7. **Updates:** when the app opens and every 30 min, it checks the published version.
   - **Optional new version:** a notice appears with "Update now". The app downloads it, saves and sends whatever was uploading, and installs.
   - **Required version** (the game changed the protocol): lock screen. Sending stops until the update; the raw capture keeps being saved.

**Comp:** there is no choice. Every fight is read with the automatic comp (`configs/comps/zvz-generica.json`, the server's current version): every weapon has a drop role, except healing and support.

**Report:** the server's analyzer builds the report for each send **using only the recordings of that fight**; each battle's page merges the sends of everyone who recorded the same fight.

Live sessions (link `/s/CÓDIGO`, roles, passwords, presence) existed up to 0.8.x: the server still accepts those apps, and the old link leads to `/baixar`.

## Site (public, no login)

| Page | What it has |
|---|---|
| `/` | Recent battles, with search by guild, alliance or player |
| `/batalhas/<id>` | The battle's guilds and **a single report**: the sends of everyone who submitted the fight, analyzed together |
| `/sessoes/<id>` | The app's "View report": leads to the battle of the sent fight; while the server is analyzing, it shows "Analyzing" and refreshes itself. With `?gerenciar=1`: the report of this send only (and, for old password-protected sends, the password form) |
| `/s/<código>` | Live session invite (up to 0.8.x): leads to `/baixar` |
| `/baixar` | Current version, release notes, installer and the Npcap walkthrough |

- Only **real battles** show up: 4+ players fighting on each side (ganks, mists and PvE are left out), 2+ deaths, and checked against the official Albion **killboard**. Since the killboard takes hours to show a fight, the battle enters the list right away with the **"unconfirmed"** badge; the server checks it periodically for ~24 h (each recorded death must be on it: its kill event, or the victim dying at that moment in one of the official battles of the fight's guilds; 75% of a sample of 8 that changes every try; the matched official battles must account for 80% of ALL the recorded deaths, each victim counted up to the deaths the battle lists for them; victim and killer guilds must match; and no more recorded deaths than official kills. A killboard outage does not use up tries: the checks back off (10 min to 2 h) for up to 48 h after they began, then give up like an unconfirmed fight. An official battle of the same guilds minutes before or after, without these deaths, confirms nothing: the check waits and tries again). Once confirmed with official fame of 300k+, it gets the badge; too small or never confirmed, it leaves the list (the link still opens).
- The same fight sent by several people (allies, or both sides) is **one battle**: same server, same map and overlapping times (±2 min).
- **Battle report:** a battle is a single one, no matter how many people sent it. The server merges the recordings from all sends of the fight (each recorder counts once per time slice), keeping the fight that the most distinct accounts recorded. Every side with a recorder gets its own reading of all the recordings (`?lado=<key>`; the default is the side recorded by the most accounts); the other sides' recordings add coverage and mark the engages each side had to defend. Who called or who recorded is never shown.
- **A sent fight stays on the site forever:** there is no delete.
- **Old password-protected sends** (apps up to 0.8.x): they stay out of the battle's public report. They have their own report, opened with the password; it is kept in a cookie for that browser only.

## Server (Supabase, one for all guilds)

The app and the site ship with the address and the **public key**. The server is what protects the data: access policies (RLS), password functions, private channels and storage.

| Table | What it is for |
|---|---|
| `profiles` | Discord account (name, avatar) |
| `sessions` | one send (a fight's window, `past`): comp, who called, the sender's mark (`declared_style`: brawl / count / null); in old live sessions also sub-callers, defense callers, password?, deleted? |
| `session_codes`, `session_members`, `session_presence` | live sessions only (up to 0.8.x): invite code, who joined, presence |
| `session_secrets` | hashes (bcrypt) of old session passwords; never readable by the app or the site |
| `recordings` + bucket `recordings` | uploaded segments, at `<sessão>/<usuário>/<arquivo>` |
| `reports` + bucket `reports` | report built by the analyzer (public if the session has no password); the report itself is a file at `sessions/<id>.json.gz` / `battles/<id>.json.gz`, read only by the worker and the site's server (`packages/server/src/reports.ts`) |
| `battles`, `battle_sessions` | public battles and the sessions of each one |
| `app_versions` + public bucket `releases` | published version, minimum required, installer and `latest.yml` |

- **Sending a fight:** `send_past_fight` opens the session for the fight's window (`open_past_session`'s checks: max. 6 h, up to 7 days back, never in the future, the daily quota), sets who counted and the sender's mark in one transaction, and the app uploads the segments of that window. Apps up to 0.11 still call `open_past_session` + `update_session_roles`.
- **Security:**
  - only the sender uploads recordings to the send, and only to their own folder; the upload time is the server's (trigger);
  - a send's comp and callers are not public; the public sees only the summary;
  - the report on the site runs in an isolated iframe with CSP.
- **Live sessions (up to 0.8.x):** the join, roles, presence (private channel `ang:session:<id>`) and password functions remain on the server for old apps; 8 wrong passwords lock the session for 10 min.
- **Report files (bucket `reports`):** kept for good, so they count most against the free plan's 1 GB (shared by every bucket). Since 2026-12-26 they are written brotli (quality 9, window 24) instead of gzip-6: measured on 41 real reports, 13.76 MB → 10.05 MB (73%, ~27% smaller) with the same inflate time. The older files stay gzip (never migrated or deleted); the reader tells the two by the first bytes (`1f 8b` = gzip) and caps the inflated size at 256 MB for both. The name stays `.json.gz` and the upload is `application/octet-stream` with no Content-Encoding: nothing serves these files straight from storage, the readers inflate them. Deploy order when the format changes: the reader first on web and worker, the writer after.
- **What gets uploaded:** only the window of the sent fight; the full recording stays on the PC. A segment that has not changed is not re-sent.
- **Re-analysis:** when the analysis changes, `ANALYSIS_VERSION` (`packages/analysis/src/report.ts`) is incremented and the server rebuilds all reports.
- **Analyzer** (`apps/worker`): runs next to the server with the `service_role` key (never on players' PCs). Every 15 s it rebuilds outdated reports, links fights to public battles and updates battles that had sessions deleted (only old sessions could be deleted).
- **Migrations:** live in `supabase/migrations/`. The guild tables from the first design (`guilds`, `guild_members`, `characters`) are no longer used.

## Run everything locally

Prerequisites: Docker Desktop running, Node 22+ and pnpm.

```bash
pnpm install
pnpm exec supabase start            # local server (API 54321, Studio 54323); applies the migrations
pnpm exec supabase status           # shows the local keys (anon and service_role)

# server analyzer
ANG_SUPABASE_URL=http://127.0.0.1:54321 ANG_SUPABASE_SERVICE_KEY=<service_role> pnpm worker

# site at http://127.0.0.1:3100 (apps/web/.env.local: see .env.local.example)
pnpm web

# development app connected to the local server
ANG_SUPABASE_URL=http://127.0.0.1:54321 ANG_SUPABASE_ANON_KEY=<anon> pnpm app
```

Discord login uses the project's Discord app. The secret lives in `supabase/.env`, outside git, and that app needs these redirects registered (Discord Developer Portal → OAuth2 → Redirects):

- `http://127.0.0.1:54321/auth/v1/callback` (local server);
- `https://<projeto>.supabase.co/auth/v1/callback` (cloud server, when it exists).

### Testing without the game and without Discord (development only)

- `ANG_CAPTURE_CMD="node scripts/replay.mjs ../../captures/demo-caller.pcap"`: the app replays a capture instead of capturing the network (packet times are shifted to now + 15 s, as in a live capture).
- `ANG_PROFILE=<nome>` + `ANG_RECORDINGS_DIR=<pasta>`: several apps side by side, one per test player.
- `ANG_DEV_LOGIN=email:senha`: signs in with a local test account.
- `ANG_SMOKE_MS=<ms>`: prints the state and exits.
- None of these shortcuts exist in the installer.

## Publishing an app version

```bash
powershell recorder-py/build-helper.ps1            # capture helper (bin/ang-capture/), once per change to record.py and per app version (its version resource)
# bump the "version" in apps/recorder/package.json
ANG_SUPABASE_URL=<url> ANG_SUPABASE_ANON_KEY=<anon> pnpm --filter @ang/recorder run dist
ANG_SUPABASE_URL=<url> ANG_SUPABASE_SERVICE_KEY=<service_role> pnpm --filter @ang/recorder run publish-release -- --notes "what changed" [--required]
```

Open apps show the notice within 30 min, or the next time they open. Use `--required` when a game patch changes the protocol.

## In the cloud

- **Server:** Supabase project (migrations applied through MCP/CLI, `supabase/migrations/`), Discord login in Auth → Providers and `http://127.0.0.1:*/**` in Auth → URL Configuration (the app's login uses a free port picked on the spot).
- **Site and analyzer:** `web` and `worker` services on Railway (`railway up --service <web|worker> --detach`); the site with `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY`, the analyzer with `ANG_SUPABASE_URL`/`ANG_SUPABASE_SERVICE_KEY`.
- **Installer:** built with the project's URL and public key and the site address (`ANG_SITE_URL`, used in "View report"), and published on GitHub releases (see above).
