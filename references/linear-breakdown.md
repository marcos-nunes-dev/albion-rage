---
method: sampled frames (ffmpeg 9; 2 fps overview sheets + 8-frame/0.4 s strips at every detected change; no audio, no continuous motion)
generated: 2026-12-02
films:
  - https://linear.app/changelog/2025-05-20-linear-for-agents
  - https://linear.app/changelog/2026-05-27-linear-diffs
  - https://linear.app/changelog/2026-09-14-loops-for-product-management
frames: references/frames/linear/
---

# Linear launch films: director's breakdown

Three official Linear launch films, downloaded as the MP4 each changelog page embeds from `webassets.linear.app`. They cover Linear's three current registers. **Agents** is flat 2D product UI with titles as bookends. **Diffs** has a 3D tilted camera over the real UI with shallow depth of field. **Loops** is an abstract diagram on a dial, with no product UI at all.

Caveats that apply to all three: there is no audio in this method, so I can't say whether cuts sit on music beats. Easing is read from 8-frame strips, so it is approximate. The sampler script's own cut detector failed under Git Bash (ffmpeg couldn't write to the `/tmp` path), so I re-ran the same scoring (floor 0.03, ratio 8) by hand. The change counts below come from that run.

---

## 1. Linear for Agents

- **Source:** https://linear.app/changelog/2025-05-20-linear-for-agents (file: `webassets.linear.app/files/ornj730p/production/030bddb8…41fa.mp4`, 3840x2160, 30 fps)
- **Length:** 32.6 s
- **What defines it:** the product does the talking. One near-black field (#101012), and the real Linear UI floats on it without window chrome, cropped by the frame edges. The camera only does what a user's scroll would do. Agent replies stream in word by word. Titles bracket the film (open and close) and never caption the UI in between.

### Shot list

| Time | Shot | In | Out |
|---|---|---|---|
| 0.0–1.5 s | Title "Linear for Agents", centered in the upper third over empty charcoal | **blur resolve** from nothing (fully defocused at 0:00, sharp by about 0:00.5) | **vertical push-through**: the whole frame scrolls up with heavy vertical motion blur and the backlog list arrives from below |
| 1.5–5.0 s | "Engineering backlog" list, 6 rows selected (indigo tint). The "Assign to…" menu opens, the cursor goes to *Codegen* and it is checked | scroll-in (motion blur settles in about 0.3 s) | in-place state change: the menu closes and agent icons appear on all 6 rows |
| 5.0–8.0 s | Same list. Status icons flip to yellow "In Progress" row by row (a stagger) | hard state swap (detected change 0:05.03) | **vertical scroll + crossfade**: the list slides up and dims while the issue activity fades in below |
| 8.0–12.0 s | Issue ENG-1293 activity. History lines, then the Codegen comment "Hey! I'm on it." Then a second comment **streams in** (text revealed left to right, as a soft fade along the line) | crossfade-scroll | scroll up |
| 12.0–14.5 s | The comment scrolls up. "added a pull request" and "moved to In Review" lines appear, and the PR row lights up | continuous scroll | fade to black field (about 0.3 s) |
| 14.5–15.4 s | "Agents" settings list (Codegen Enabled, Bucket, Charlie, ChatPRD…) | fade-up | **whip-scroll**: a fast vertical scroll with strong motion blur (strip at 0:15.37) |
| 15.4–17.5 s | Same list scrolled. The cursor clicks *Enable* on Devin, which becomes "✓ Enabled" | lands out of blur | crossfade to the next issue (0:17.47) |
| 17.5–24.1 s | Issue ENG-237. Typing "@devin can you take a look?" (type-on), a scroll, then Devin's "Proposed Solution… Confidence: High" streams, then bullets, then a code block. The cursor hovers "Expand" | crossfade | **hard cut** to the title card (0:24.13) |
| 24.1–26.5 s | "Agents for **Coding**" → DevOps → Triage → Planning | hard cut | the final word drops away |
| 26.5–29.0 s | "Linear for" → "Linear for Agents" | the last word **slot-rolls** in | crossfade to the logo |
| 29.0–31.5 s | Linear logo + wordmark, centered | crossfade | fade to black |
| 31.5–32.6 s | Black | | end |

### Transitions
Vertical push-through scroll with motion blur (the main one, three times). Scroll + crossfade between stacked panels. A whip-scroll once. One hard cut, from UI to the title card. Blur resolve in and blur out for text. There are no wipes, no zooms and no 3D.

### Camera
A strictly 2D virtual "scroll". Vertical travel only, plus a very slight upward creep during reading holds. The camera never scales the UI. The cursor (macOS arrow) moves at human speed and is the only diagonal motion in the film.

### Pacing
7 detected changes in 32.6 s, which is about **13 per minute**. Average 4.1 s, shortest 2.0 s, longest 8.5 s (the typing + streaming hold). Heartbeat: title (slow), assign (fast state changes), agent works (long reading hold), second example (long hold), word roll (fast), logo (slow).

### Typography
- One face: Linear's sans (Inter Display-like), **medium weight (~500)**, sentence case, tight default tracking, white on charcoal. No italic, no colored words, no eyebrows.
- Size: cap height is about **7 % of frame height** (a font size of about 100 px on a 1080 frame). The line spans about 37–42 % of the frame width. Titles are centered.
- **The text move:** a gaussian **blur resolve** (defocused to sharp, opacity rising, no translation) in about 0.4–0.5 s. The exit is the reverse blur-out. When a word must change, only that word **slot-rolls vertically** (the old word exits up, the new one enters from below, both with vertical motion blur, about 0.3 s each). The rest of the line stays put. Words cycle every ~0.5–0.7 s.

### Color and material
Ground #101012, uniform, with no gradient, glow or grain. Product UI dark gray panels sit a step lighter (#18191b-ish), with hairline borders. The single accent is Linear indigo (#5e6ad2-ish). It appears only on the selection tint, on agent glyphs and on the *Enable* buttons. Status yellow and green appear only as small issue-state icons. The film ends on true black.

### How the UI is framed
Single panels at about **75 % of frame width**, centered, cropped by the top and bottom edges so the frame reads as a window onto a longer surface. No browser or app chrome, no device mockup, no drop shadows, no perspective. UI text is real and legible: about 1.3 % of frame height at 4K, readable at 1080. Sample data reads as real (LIN-6845 "Restore real-time syncing between thread and activity log").

### Signature moves
1. **Streaming reply**: the agent's text appears word by word in the real comment component. The product's behavior is the motion.
2. **Scroll-as-camera**: every transition between product moments is a vertical scroll, sometimes motion-blurred, never a cut.
3. **Slot-roll word swap** on the closing title ("Agents for Coding / DevOps / Triage / Planning" → "Linear for Agents").

Frames: `frames/linear/01-agents-title-0m00s.jpg`, `02-agents-list-selection-0m02s.jpg`, `03-agents-reply-stream-0m09s.jpg`, `04-agents-word-roll-0m24s.jpg`.

---

## 2. Linear Diffs

- **Source:** https://linear.app/changelog/2026-05-27-linear-diffs (file: `webassets.linear.app/files/ornj730p/production/2c7351e9…a49c.mp4`, 1920x1080)
- **Length:** 51.9 s
- **What defines it:** the same real UI, but filmed like a physical object. The screen plane is tilted 20–35° in 3D, with a lens with shallow depth of field and a vignetted pure-black void. The camera drifts slowly and constantly. Shots change by hard cuts between drifting angles, and between extreme macro (a tab pill fills the frame) and readable mid shots. The DOF gradient is the material: one band in focus, the rest falls into soft blur.

### Shot list

| Time | Shot | In | Out |
|---|---|---|---|
| 0.0–3.0 s | Macro, tilted: the Linear sidebar (traffic lights, Inbox, Pulse). A "Reviews" row appears and gets selected (1.0–2.5) | open on the image (dark, already in place; a slow push) | **hard cut** (0:03.00) |
| 3.0–6.7 s | Wider, steeper angle (about -30° roll): sidebar + "Reviews" list. Rows **stream in** with status chips (Ready for review / Changes requested / Checks failed / Approved) | hard cut | **lateral drift + hard cut** (0:06.73): the camera trucks right as the PR pane opens |
| 6.7–12.8 s | The PR "DRIVE-882" diff pane. Code lines build in with red and green rows, and the camera pushes slowly along the plane | hard cut | **hard cut** to a low grazing angle (0:12.77) |
| 12.8–15.0 s | **Extreme macro**: Activity / Guide / Diff pills. The selection moves from *Diff* to *Guide*, and the focus pulls with it (rack focus) | hard cut | **hard cut** (0:14.97) to a flatter angle |
| 15.0–25.3 s | Mid shot, nearly frontal (slight tilt): the Guide view. The step titles "01/03 Shared Notification Model" → "02/03 Parser Failure Capture" → "03/03 Analytics Reporting" each **scroll up**, with the matching diff on the right. A slow constant push; the 2-3 s holds read as chapters | hard cut | **hard cut** (0:25.30) |
| 25.3–27.6 s | Macro, tilted: the "Submit review" button (indigo, the film's only saturated element). The cursor approaches | hard cut | **hard cut** (0:27.63) |
| 27.6–32.0 s | Tilted code with green added lines. The cursor drops a comment marker on line 58 | hard cut | **hard cut** (0:31.97) |
| 32.0–40.8 s | Comment composer, close and slightly tilted: "NotificationCenter.swift · R58 Rename" + **type-on** "`reportFailure` to `reportParseFailure` and update its call sites". It sends, the bubble moves up, and the agent reply "Renamed the helper… updated 3 call sites." fades in | hard cut | **hard cut** (0:40.80) |
| 40.8–44.0 s | Soft-focus code bottom with the "✓ Approve / Submit review" bar; a click | hard cut | **defocus + fade to black** (the whole frame blurs out, about 0.6 s) |
| 44.0–47.5 s | "Experience the diff", centered on black | **blur resolve** (gray and soft, to white and sharp, about 1 s) | fade |
| 47.5–51.9 s | Linear logo on black | crossfade | cut to end |

### Transitions
Hard cuts between drifting 3D angles dominate (9 of 10 changes). Rack focus inside a shot. Defocus-to-black as the exit into titles. Blur resolve for type. No wipes or whips. Velocity is not matched across cuts: each shot has its own slow drift direction, which keeps the cuts calm.

### Camera
Continuous, slow (on the order of 1–3 % of the frame per second), never still. Push-ins along the screen plane, lateral trucks and slow roll changes between shots. The angle family goes: steep tilt (establish and macro) → near-frontal (reading holds) → steep tilt (action macro). Shallow DOF with the focal band on the line that matters.

### Pacing
10 changes in 51.9 s, about **11.6 per minute**. Average 4.7 s, shortest about 1.0 s (14.97 → 16.00, a step change inside the Guide), longest 11 s (Guide reading). Heartbeat: establish (medium cuts) → detail (macro bursts of about 2 s) → reading (long frontal hold) → action (macro bursts) → resolve (defocus, title, logo).

### Typography
Only the end card: "Experience the diff", the same medium sans, sentence case, cap height about 7 % of frame height, centered, white on #000. The same **blur resolve** in, held about 2.5 s, then a fade out. All other type is product UI.

### Color and material
Pure black void (#000000) with a heavy vignette. UI panels are dark graphite. The diff's red and green are the only large color fields, and they are desaturated by the DOF. Indigo is kept for one object (*Submit review*). Lighting reads as a soft sheen across the tilted glass-like plane (a subtle top-left highlight on the pills). Low key overall; brightness rises a little in the frontal Guide section and drops to black for the end card. That is a small but real tonal arc.

### How the UI is framed
Never the full app frontally. Crops run from **macro (a single pill or button at about 25–40 % of frame width)** to a mid view (about 2/3 of the app). Perspective tilt plus DOF suppresses everything except one band, so dense UI stays legible at small sizes because only one line is sharp. UI text in macro shots reaches title scale (the "DRIVE-882" crumb at about 7 % of frame height).

### Signature moves
1. **Tilted-plane macro with shallow DOF**: the UI as a physical surface. Focus, not color, does the highlighting.
2. **Rack focus on a state change** (Diff → Guide pill).
3. **Defocus-to-black → blur-resolve title**: the same blur primitive takes the picture out and brings the words in.

Frames: `05-diffs-tilted-dof-0m02s.jpg`, `06-diffs-macro-tabs-0m13s.jpg`, `07-diffs-guide-frontal-0m16s.jpg`, `08-diffs-endcard-0m45s.jpg`.

---

## 3. Loops for product management

- **Source:** https://linear.app/changelog/2026-09-14-loops-for-product-management (file: `webassets.linear.app/files/ornj730p/production/80f59b06…3a35.mp4`, 1920x1080)
- **Length:** 28.5 s
- **What defines it:** an abstract diagram of the feature (a trigger and a chain of actions) drawn as a luminous dial in a dark 3D space. A light pulse travels along the arc from node to node, and each node is named in wide-tracked caps. It is monochrome: white light on #030303. It reads like a premium instrument cluster, with no product UI.

### Shot list

| Time | Shot | In | Out |
|---|---|---|---|
| 0.0–6.8 s | Frontal dial arc with tick marks, a centered node, and "LOOP TRIGGER" curved under the arc. The label above **swaps every ~1–1.5 s**: ISSUE IS ASSIGNED → PROJECT STATUS CHANGES → INITIATIVE UPDATE POSTED → CYCLE STARTS | opens in place, a slow push | the node fires: a white light streak runs clockwise along the arc (6.0–6.8) |
| 6.8–12.3 s | **Hard cut** to a steep 3D angle on the same ring. A comet streak travels toward a node and lands. "FIND RELATED ISSUES" resolves in on the tilted plane, then "READ SLACK CHANNEL" | hard cut (0:06.83), velocity carried by the streak | **hard cut** (0:12.32) |
| 12.3–19.0 s | New angle: the ring seen from inside/below. The streak arrives at the node, and labels swap: SEND SLACK DM → SEND INBOX MESSAGE → UPDATE PRD DOCUMENT → POST UPDATE TO SLACK. Labels in italic perspective lie along the plane | hard cut | the streak exits, the image **blurs out** to black |
| 19.0–21.5 s | "[icon] Loops" centered on black | a **left-to-right mask reveal** with blur ("Loo…" visible at 19.5) | the line rises and blurs out |
| 21.5–25.0 s | "Automate product work with / new triggers and actions" (two lines, centered) | **blur resolve** | blur out |
| 25.0–28.0 s | Linear logo | blur resolve | cut to black |

### Transitions
Hard cuts between angles of one persistent object (the ring). Light-streak continuity carries motion across the cut (a match on action). Blur-out to black. Blur resolve and a mask reveal for titles.

### Camera
A continuous slow orbit or dolly around one 3D object, with three angles only. Shallow DOF: background ticks and labels at the edges go soft.

### Pacing
2 hard cuts in 28.5 s (about **4 per minute**), but the label swaps happen every 1–1.5 s, so the perceived rhythm is about 40 events per minute. Shots are 5.5–6.8 s, and the end titles run about 9 s.

### Typography
- In-world labels: a wide-tracked, squarish **monospace caps** face, white with bloom, sitting on the 3D plane (they foreshorten with it). Size is about 3 % of frame height. The swap is a quick blur crossfade in place.
- End cards: the brand sans, medium weight, sentence case. "Loops" is about 5 % cap height; the subtitle is about 3 %, in two centered lines. Blur resolve in and out.

### Color and material
Pure monochrome: #030303 void, white light, gray ticks. Bloom on the streak and the labels. A vignette. No accent color at all; brightness is the only accent.

### How the UI is framed
There is no UI. The feature's logic (trigger → actions) is drawn as a single instrument, and the film never shows the screen. This one is a risky reference for us (see "What to avoid").

### Signature moves
1. **Light pulse traveling node to node** along one persistent arc. The causality of the feature becomes motion.
2. **One object, three angles**: the cut changes the viewpoint, never the world.

Frames: `09-loops-dial-label-0m03s.jpg`, `10-loops-ring-step-0m08s.jpg`.

---

## Cross-film constants

- **Frame 0:** all three open on the image or the title already in place on a dark ground. None fades in from a separate black slate (Agents' title is blurred at frame 0, not absent).
- **End:** product → blur/defocus out → one sentence-case line (blur resolve) → logo → black. The end block is 4–8 s (Agents ≈ 8 s from the word roll, Diffs ≈ 8 s, Loops ≈ 9 s).
- **During holds:** the camera never fully stops. It creeps up 1–3 % (Agents) or drifts slowly in 3D (Diffs, Loops). Text and UI themselves stop once settled; nothing bobs.
- **Accent:** at most one saturated element per frame (indigo on selection or the primary button), or none.
- **No music read** (no audio). Diffs cuts feel evenly spaced (about every 2–4 s in the detail sections), which suggests a beat grid, but this is unverified.

---

## Synthesis for Albion Rage (16:9, ~35 s, PT-BR, "tech clean, Linear-style")

### Motion vocabulary (7 moves)

1. **Blur resolve / blur out** (all three films). The film's only way for type and for whole scenes to appear or leave: gaussian blur from about 16 px to 0, opacity 0 to 1, no translation, 0.4–0.5 s, ease-out. The exit is the reverse, about 0.35 s. It doubles as the scene exit: the whole frame defocuses to black (Diffs 0:44).
2. **Scroll push-through** (Agents 0:01.5, 0:15.4). Move between two moments of the report by scrolling the surface vertically, with 0.2–0.3 s of vertical motion blur at peak speed. It is the "same document, next section" transition and should be used for every in-report move.
3. **Tilted-plane drift with shallow DOF** (Diffs). The report as a physical surface tilted 15–30°, with the camera drifting 1–3 % per second and one band of the UI in focus. It is used for establishing and "chaos" shots, and gets flatter as the film gets clearer.
4. **Hard cut between drifting angles** (Diffs, 9 of 10 changes; Loops). Use it for chapter changes and macro inserts. Velocity is not matched; each shot has its own slow drift.
5. **Rack focus on the state that matters** (Diffs 0:13). A focus pull from one row or pill to another *is* the emphasis. No color flash, no ring, no scale pop.
6. **Streaming / staggered state change in real UI** (Agents 0:05, 0:09; Diffs 0:03). Rows fill in, status icons flip one by one, and the analysis sentence streams word by word, the way the product's own report renders. The product's behavior is the motion.
7. **Light pulse along one path** (Loops 0:06). Optional and used once. A single white streak travels along a timeline or arc to connect cause and effect (for example, along the fight timeline to the moment of the decisive engage). It must be monochrome.

### The one text move

**Blur resolve, then a hold, then blur out. A changing word slot-rolls in place.** A single line, sentence case, the brand sans at **medium (~500)**, white on near-black, centered or flush on the grid. Cap height is about **7 % of frame height (font ≈ 100–110 px on 1080)**, the size Linear uses. That is smaller than the skill's 100–190 px band, so stay at its lower end and let the empty frame do the work. In: defocused to sharp in 0.45 s. Hold until it can be read (≥ 0.9 s after it settles). Out: blur out in 0.35 s, or the whole frame defocuses with the scene. When a line has a variable word (Agents 0:24, "Agents for Coding/DevOps/Triage/Planning"), only that word changes, by a **vertical slot roll with motion blur** (0.3 s per swap), for example "Quem morreu primeiro / Onde a luta virou / Quem segurou a linha" → "Albion Rage". No other text animation in the film: no type-on titles, no per-letter stagger, no colored or italic word.

### Pacing targets (35 s)

- **8–10 cuts** (≈ 14–17 per minute, slightly above Agents' 13/min and Diffs' 11.6/min, since we are shorter). **Average shot 3.5–4.5 s**, **shortest ≥ 1.0 s** (macro inserts only), longest about 6 s (the report reading hold).
- Heartbeat: **hook / chaos (fast: 3 shots in ~6 s) → resolve (one slow 5–6 s signature shot) → proof (report moments at 2–4 s each, scroll push-throughs) → close (title + logo, 5–6 s, slow)**.
- Open on the image (no fade from black). End on logo → black, with the logo held ≥ 2 s.
- Camera never fully still during holds: a 1–3 % creep or drift. UI and text are still once settled.
- About 1 abrupt event per 3 s at most. Most beats are empty.

### What to avoid (the template look, from creative-direction.md, plus Linear-specific traps)

- A cream or off-white canvas with a serif headline; soft radial glows, drifting blurred blobs, grain or light banding on the dark field. (Linear's ground is flat #101012 or #000 with at most a vignette. Keep it that way.)
- One italic, cursive or colored word in a headline; gradient text; **mono "technical" eyebrow labels**, tag pills everywhere, three equal icon cards, same-size card rows. *Loops' wide-tracked mono HUD caps are exactly this risk. Do not borrow them. Labels stay in the report's own UI type.*
- Hub-and-spoke node diagrams; clip-art glyphs (a generic sword or shield or avatar icon for "player"); gray placeholder bars standing in for text.
- **An invented dashboard when the real report exists.** Rebuild the actual Albion Rage report and site UI (Agents and Diffs only ever show the real Linear app).
- Pop-culture sample names; stock footage; a demo-reel of effects with one trick per scene; something popping on every beat; idle bobbing on held elements; **text that fades in and sits** (our text always leaves by blur and holds against a drifting camera); frames that are empty on the cut and fill over the next beats; antithesis slogans ("Não é X, é Y").
- The clean-slide-deck failure: a headline over a centered slab scene after scene. Instead keep one world (the report surface) seen from changing angles, as Loops keeps one ring.
- Accent overspent: one saturated element per frame (Linear spends indigo only on the selected or primary thing).
- Live gameplay footage as a backdrop (live action and game capture don't translate to this vocabulary). Represent the fight in the report's own visual language.

### Proposed signature move: "A luta entra em foco" (the fight comes into focus)

A three-stage event that carries the film's argument: *a guild's chaotic 150-player fight becomes one clear report.*

1. **Chaos (0–~6 s, tilted, defocused).** A steeply tilted plane (about 30°, Diffs 0:03 angle) holds the raw fight as the report itself sees it. About 150 player rows (sample names logged as sample data, real report row component) or the fight's event timeline stream past fast. Several depths are out of focus, and short hard cuts between 2–3 drifting angles show different parts of the same dense surface. It is dark and monochrome, with no accent. The viewer cannot read anything, and that is the point.
2. **Rack focus (~6–8 s, the turn).** The camera slows and a single **rack focus** lands on one line: the decisive moment (for example the row or timeline mark where the fight turned). It becomes the frame's only sharp band and the film's first accent color. Optionally, a single monochrome light pulse (Loops) runs along the timeline to that mark.
3. **Settle frontal (~8–12 s, clarity).** As the plane rotates from 30° to 0° (frontal, Diffs Guide angle), the depth of field opens fully. The 150 rows **collapse and re-flow** into the report's real summary layout (staggered, row by row, Agents 0:05 style), and the brightness rises one step (dark to mid tone: the tonal arc). The report's first analysis sentence then streams in. From here every move is a scroll push-through inside the now-flat report, until the closing blur-out → title → logo.

Why it fits: it uses Linear's own grammar (tilt + DOF from Diffs, streaming and staggered real UI from Agents, one object seen from changing angles from Loops). "Unclear → clear" maps directly to defocused → focused, and tilted → frontal. And it happens once, as a three-stage event, so it earns being the film's single signature.

### Reference frames

`references/frames/linear/` (960 px JPGs, each < 45 KB):
01 Agents title (blur-resolved) · 02 Agents list with selection tint · 03 Agents streaming reply · 04 Agents slot-roll word mid-blur · 05 Diffs tilted DOF sidebar · 06 Diffs macro tabs / rack focus · 07 Diffs near-frontal Guide reading hold · 08 Diffs end card · 09 Loops dial label · 10 Loops tilted ring step.
