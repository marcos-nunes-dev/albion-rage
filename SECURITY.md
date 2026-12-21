# Security Policy

## Reporting a vulnerability

Found a security issue (access to protected sessions or reports, other people's recordings, accounts, the desktop app…)? **Do not open a public issue.** Report it privately to the maintainer, either:

- through GitHub's [private vulnerability reporting](https://github.com/marcos-nunes-dev/albion-rage/security/advisories/new), or
- on Discord: **marcosnunes_**

Tell us what you found, how to reproduce it and its impact. You will get an answer as soon as possible, and the fix is published before any disclosure.

## Supported versions

Only the latest release of the desktop app and the live website ([albionrage.com](https://albionrage.com)) receive security fixes. The app updates itself; older versions may be required to update.

## Scope

- The website and the API (Supabase: access policies, `rpc` functions, recording storage)
- The analyzer (`apps/worker`)
- The desktop app (`apps/recorder`): updates, `albion-rage://` links, capture

Out of scope: the game itself, and reports that need a compromised PC or physical access.

## How the project protects itself

- No key lives in the code: everything comes from environment variables (`.env*` never enters the repository).
- The `service_role` key exists only on the analyzer's server; the app and the website use the public (`anon`) key, limited by the database's access policies (RLS).
- Session passwords are stored only as hashes, and wrong attempts lock for a few minutes.
- Login tokens on the player's PC are sealed by the operating system (DPAPI on Windows).
- The app only reads the game's network traffic (passive capture): it injects nothing, reads no memory and sends no packets to the game.

## Accepted residual risk

- The "confirmed on the killboard" seal says that the recorded deaths happened in game, at those moments, as Albion's official killboard lists them. It does not authenticate who recorded the fight or prove the rest of the recording (positions, skills, timings) is untouched: anyone can send a recording, and a report reads what it was sent.
