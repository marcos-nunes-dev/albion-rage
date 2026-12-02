# Soundtrack candidates — Albion Rage promo film (~35 s, 16:9)

**Nobody has listened to any of these tracks.** Everything below comes from measurements: the skill's
`detect-beats.py` (grid, reliability, backbeat split, first audible second) plus a per-second loudness
curve, per-band energy (kick < 150 Hz, top > 4 kHz) and the strongest onsets (librosa, hop 256).
Mood comes from Mixkit's own tags, not from listening. Listen to the pick and the runner-up before cutting.

Brief: steady 4/4 with clear kick and snare; 108–124 BPM (±2, so 106–126); energy from the first bars
(level at 0–2 s close to the median); a lift or drop between ~8 and 22 s; ≥ 40 s long; a license that
allows commercial use without attribution; modern electronic / tech / minimal, confident, not
cinematic-epic, not cheesy corporate.

Source: Mixkit, about 60 tracks screened from the listing pages (technology, corporate, electronic,
electronica, house, EDM, synthpop, synthwave, rhythmic underscore, moods driving/confident/futuristic/propulsive).
The 13 below were kept in `video/public/music-candidates/`, each with its `<file>.beats.json`.

## License (all candidates)

> **Mixkit Stock Music Free License** — https://mixkit.co/license/#musicFree
> "Items under the Mixkit Stock Music Free License can be used in your commercial and non-commercial
> projects for free. You're permitted to download, copy, modify, distribute and publicly perform the Music
> Items on any web or social media platform, including internet-based video on demand services, podcasts
> and advertisements." No attribution is required (Mixkit: "can be used in commercial and personal projects
> without attribution").
> Not allowed: CDs/DVDs, TV and radio broadcast, video games, remixing it into a music-only track, claiming
> it as your own, or registering it with a rights-management service (Content ID). A web/YouTube/social
> promo film for the tool is allowed. If YouTube raises a claim, Mixkit asks you to forward it to
> team@mixkit.co.

## Candidates

Page URL = the Mixkit listing page the track was found on (Mixkit's per-track pages are JavaScript-only).
MP3 URL pattern: `https://assets.mixkit.co/music/<id>/<id>.mp3`. "0–2 s vs median" = level of the first
two seconds against the median of the first 60 s. Drop = where the music steps up inside 8–22 s.

| # | File | Title | Artist | Page URL | MP3 URL | Dur | BPM (2nd opinion) | Reliability | Backbeat conf. | First audible | 0–2 s vs median | Drop (8–22 s) | Swells after | Loudness shape | Mood (Mixkit tags) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `179-solitude.mp3` | Solitude | Alejandro Magaña (A. M.) | https://mixkit.co/free-stock-music/synthpop/ | https://assets.mixkit.co/music/179/179.mp3 | 2:42 | 112.9 (112.4) | **good** (as tracked) | 0.96 | 0.00 s | −1.3 dB | thinned bass break 12.2–14.3 s, full hit on beat 28 (14.90 s), new top layer from beat 32 (17.00 s) | ~23.4 s (beat 44), mids up ~31.9 s (beat 60) | kick + snare from bar 1, steady −14 to −16 dB; brighter from 17 s, fuller mids from 32 s | Synthpop, powerful, confident |
| 2 | `153-electron-01.mp3` | Electron 01 | Alejandro Magaña (A. M.) | https://mixkit.co/free-stock-music/tag/technology/?page=3 | https://assets.mixkit.co/music/153/153.mp3 | 1:52 | 126.0 (126.1) | **good** (as tracked) | 0.98 | 0.00 s | +0.1 dB | riser into a hit on beat 32 (15.23 s) | 22.9 s (beat 48), 29.9 s, 37.5 s (+2.5 dB every 16 beats) | loud from bar 1, kick constant, 8-bar steps | Electronica, propulsive, "disturbing", technology/industry |
| 3 | `473-talent-in-the-air.mp3` | Talent in the Air | Diego Nava | https://mixkit.co/free-stock-music/house/ | https://assets.mixkit.co/music/473/473.mp3 | 1:54 | 122.5 (123.1) | **good** (as tracked) | 0.72 | 0.00 s | −0.3 dB | break at ~14 s, hats in at 15.7 s (beat 33) | ~30 s (mids +2 dB) | flat −14/−15 dB from bar 1, small lift | House, driving, positive, melodic (fashion) |
| 4 | `159-lonerism.mp3` | Lonerism | Alejandro Magaña (A. M.) | https://mixkit.co/free-stock-music/synthwave/ | https://assets.mixkit.co/music/159/159.mp3 | 1:45 | 114.0 (114.8) | **good** (even) | 0.71 | 0.00 s | −5.5 dB | **kick enters 16.9 s** (+3.7 dB) | 39.8 s (+2.5 dB) | no kick for the first 16 s (low end −8 dB), then full | Synthwave, atmospheric, positive |
| 5 | `123-slow-trance-morning.mp3` | Slow Trance Morning | Alejandro Magaña (A. M.) | https://mixkit.co/free-stock-music/mood/driving/ | https://assets.mixkit.co/music/123/123.mp3 | 1:56 | 124.0 (123.1) | **good** (even) | 0.98 | 0.00 s | −0.4 dB | none (strong onset 9.7 s only) | none in 0–40 s | dead flat −8 dB, loud from bar 1 | Tech house, driving, glamorous |
| 6 | `727-pop-track-01.mp3` | Pop Track 01 | Lily J | https://mixkit.co/free-stock-music/rhythmic-underscore/ | https://assets.mixkit.co/music/727/727.mp3 | 2:02 | 121.0 (120.2) | **good** (even) | 0.73 | 0.01 s | −2.5 dB | gentle steps 7.4 s, 10.9 s | 15, 19, 23, 27 s (+2–2.5 dB, every 2 bars) | kick drops out every 4 s; mids build slowly to 27 s | Underscore, neutral, positive |
| 7 | `1170-crumpled-letters.mp3` | Crumpled Letters | Michael Ramir C. | https://mixkit.co/free-stock-music/rhythmic-underscore/ | https://assets.mixkit.co/music/1170/1170.mp3 | 1:56 | 110.0 (110.0) | **good** (even) | 0.96 | 0.16 s | −0.2 dB | weak (+2.2 dB at 19 s) | 24.4 s (+1.8 dB) | flat −16 dB from bar 1 | Chillout, insistent, futuristic |
| 8 | `134-deep-techno-ambience.mp3` | Deep Techno Ambience | Alejandro Magaña (A. M.) | https://mixkit.co/free-stock-music/tag/corporate/ | https://assets.mixkit.co/music/134/134.mp3 | 2:03 | 125.0 (126.1) | **good** (as tracked) | 0.86 | 0.08 s | −0.3 dB | none | none (no lift found at all) | dead flat −7/−8 dB | Techno, relaxed, hypnotic |
| 9 | `69-ramp-it-up.mp3` | Ramp It Up | Ahjay Stelino | https://mixkit.co/free-stock-music/corporate-music/ | https://assets.mixkit.co/music/69/69.mp3 | 1:42 | 120.1 (120.2) | **good** (as tracked) | 0.82 | 0.24 s | **−13.1 dB** | big drop 15.7 s (+8.8 dB) | 32.0 s (+3.1 dB) | 15 s quiet intro at −27 dB, then full | Rhythmic underscore, corporate, positive |
| 10 | `729-pop-track-03.mp3` | Pop Track 03 | Lily J | https://mixkit.co/free-stock-music/electronic/ | https://assets.mixkit.co/music/729/729.mp3 | 1:37 | 109.0 (110.0) | **good** (even) | 1.00 | 0.20 s | −9.1 dB | full band at 4.2 s; only +1.5 dB at 13.6 s | onsets 21.5, 30.4, 34.8 s | 4 s soft intro, then flat −11 dB | Corporate, **playful**, positive |
| 11 | `942-be-happy.mp3` | Be Happy | Michael Ramir C. | https://mixkit.co/free-stock-music/synthpop/ | https://assets.mixkit.co/music/942/942.mp3 | 1:37 | 120.0 (120.2) | **good** (even) | 0.90 | 0.00 s | −0.6 dB | none | none | dead flat −17 dB | Synthpop, positive, motivational |
| 12 | `623-deep-urban.mp3` | Deep Urban | Eugenio Mininni | https://mixkit.co/free-stock-music/tag/technology/ | https://assets.mixkit.co/music/623/623.mp3 | 4:49 | 124.0 (123.1) | check (as tracked) | **0.30** | 0.00 s | −7.7 dB | **drop 15.3 s** (kick + top enter, +5.2 dB) | steady after | no kick for 15 s (low end −22 dB), then full | Tech house, hypnotic, driving, corporate |
| 13 | `1098-golem-dance.mp3` | Golem Dance | Michael Ramir C. | https://mixkit.co/free-stock-music/house/?page=2 | https://assets.mixkit.co/music/1098/1098.mp3 | 2:17 | 125.0 (126.1) | check (as tracked; beats not lined up with hits) | 0.99 | 0.00 s | +0.3 dB | small (+1.6 dB at 21.4 s) | 28.0, 37.3 s | flat −17 dB, choppy | House, mechanical, futuristic |

Screened and dropped (not kept): out of the tempo band or a `check`/`poor` grid with a low backbeat split —
e.g. Minimal Techno 01 (128 BPM), Cat Walk (130, 0.13), Techno Fights (0.13), House 02 (0.06),
Dub Techno Groove (check, 0.46), Your Breath (check, 0.26), New Bass 01 (good but 7 s at −38 dB),
Pop Track 06 (−11.8 dB intro), Razor Edge (check, −12.9 dB intro), Swish Swed (check), It's Now or Never (poor).

## Recommendation

1. **Solitude — Alejandro Magaña (A. M.)** (`179-solitude.mp3`, now `video/public/soundtrack.mp3`). Meets every term:
   112.9 BPM, inside 108–124 (15.94 frames per beat; a backbeat every 1.06 s, a comfortable shot floor);
   grid `good` with backbeat confidence 0.96 (snare/clap clearly on the odd beats); kick and snare from the first bar,
   0–2 s only 1.3 dB under the median; a real lift inside 8–22 s; 2:42 long so the outro hold can run on; tagged
   synthpop / powerful / confident, which reads closer to "confident B2B with drive" than the house and trance options.
   Risk: it is not a "drop" track. The lift is a texture change (a two-bar bass break, then a hit, then a brighter top
   layer), about +5 to +6 dB in the top band, not a big level jump. If the owner wants a harder slam, see #2.
2. **Runner-up: Electron 01 — Alejandro Magaña (A. M.)** (`153-electron-01.mp3`). Grid `good`, confidence 0.98,
   loud from bar 1, a riser into a hit on beat 32 (15.23 s, frame 457) and a lift every 16 beats after (22.9 s, 29.9 s).
   Ranked second because 126 BPM sits on the top edge of the band (shots a little shorter) and Mixkit tags it
   "disturbing / industry", so it may feel darker than "calm, confident".
3. **Talent in the Air — Diego Nava** (`473-talent-in-the-air.mp3`). Good grid (0.72), loud from bar 1, break at ~14 s
   and hats in at 15.7 s; tagged positive house/fashion, so it may read more lifestyle than tech, and its lift is small.

Not recommended despite good grids: Lonerism and Deep Urban (no kick for the first 15–16 s, so the hook has nothing
under it; Deep Urban's grid is also `check` at 0.30); Ramp It Up (15 s intro 13 dB under the body); Slow Trance Morning,
Deep Techno Ambience, Be Happy, Crumpled Letters (flat, no lift for the reveal); Pop Track 03 (soft first 4 s, "playful").

### Moments in the pick (from `video/beats.json`; frames at 30 fps, beat numbers count from 0)

Grid: `good`, `as tracked` (gaps vary by a frame; cut on the measured frames only). Backbeats = odd beats
(frames 16, 48, 80, …). `biggest_lift_beat` in the file is 157 (83.4 s), outside the film, so use the times below.

| Time | Beat | Frame | Half | What the measurement shows | Suggested job |
|---|---|---|---|---|---|
| 0.00 s | 0 | 0 | downbeat | kick and snare from the first bar | the hook starts on the music |
| 12.2–14.3 s | 23–27 | 367–430 | — | bass thins out for two bars (break) | tension before the reveal |
| 14.90 s | 28 | 447 | downbeat | full hit after the break, loudest beat so far | cut into the scene that leads to the reveal |
| 17.00 s | 32 | 510 | downbeat | new top layer in (top band +5–6 dB and stays): **the lift** | the main reveal (a cut on `beatFrame(32)`, since the lift sits on a downbeat) |
| 23.4 s | 44 | 701 | downbeat | level step (RMS crossing in 22–36 s) | a proof line / second reveal |
| 29.2–31.3 s | 55–59 | 877–940 | — | bass dips on the backbeats again (small break) | hold |
| 31.87 s | 60 | 956 | downbeat | swell: mids up ~2 dB and stay, loud hit | the number that counts up / the final act |

A swell built over a second is accurate to about half a second. Again: nobody has listened. Before building, play
`soundtrack.mp3` against these times (and the first backbeats 0.53 s, 1.60 s, 2.67 s, 3.73 s) and confirm the clap
sits on them.

## Measurement notes

- `detect-beats.py` crashed (Windows access violation inside librosa's numba-compiled `__beat_track_dp`) on most tracks
  when run with the numba cache in `video/.venv/Lib/site-packages/librosa/__pycache__/`. Running with a fresh cache
  folder (`NUMBA_CACHE_DIR=<some empty dir>`) fixed it; every number above was produced that way. If the script
  segfaults on the next run, set `NUMBA_CACHE_DIR` first.
- The README's level numbers are dBFS of the decoded MP3 (mono, 22.05 kHz); only differences between them matter.
