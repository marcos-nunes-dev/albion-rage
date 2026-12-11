# First real test script (2–3 recorders)

> **History (Nov 2026):** script for the first test, with the recorder in Python and comps calibrated by hand. Today the app always records and each person sends the fight with one click; the comp is the automatic one.


Goal: record a guild practice or fight with **2 or 3 people recording at the same time**. With these recordings we will:
- confirm what is still unconfirmed in the protocol;
- calibrate the comp rules;
- see the consolidated report of the fight.

## 1. Who records

Pick 2 or 3 people **in different positions in the zerg**, to cover as many players as possible:
- the caller (or a healer in the middle of the zerg);
- a frontline DPS;
- someone in the backline (e.g. a healer).

If possible, in different parties. The app joins everything by the server clock; party doesn't matter.

Ideally have 6 to 15 players and, in the fight, at least **one attack drop and one defense** (the enemy dropping on us).

## 2. Setup (each recorder, once)

1. Install [Npcap](https://npcap.com). Keep the default option; WinPcap mode is not needed.
2. Install [Python 3](https://www.python.org/downloads/) and run: `pip install scapy`.
3. Get the `recorder-py/record.py` file from this repository.
4. **Turn off NoPing, WTFast or VPN** during the test. They route traffic through a tunnel and the recorder sees nothing. ExitLag and Cloudflare WARP work: the recorder reads the game inside their tunnel.

## 3. On the day

1. Open Albion and log into your character, **but still outside the fight's map**.
2. Start recording with your nick:
   ```
   python record.py --name SeuNick
   ```
   It looks for the network card on its own for 8 seconds. If it says it found no traffic, see the troubleshooting section below.
3. **Only then enter the fight's map.** It is on entry that the game says who is who (name, guild, weapon, skills).
4. Play normally. **Someone should write down the approximate times** of the drops (attack and defense) and what happened, for example:
   - "21:14 drop at the choke, the frontline was late"
   - "21:16 we got engaged, 2 Demons popped"

   This is the answer key for checking the report.

   **Assassin Hood (Capuz de Assassino) calibration (1 minute, outside the fight):** a recorder with Assassin Hood uses E, waits ~5 s, uses the Hood to the end and notes when E came back. Repeat once with an ally's Royal Jacket (Casaco Real) banner nearby. This shows in `SpellCooldownUpdate` how much the reset really speeds up the cooldown.
5. When done, press **Ctrl+C**. The file is saved to `captures/luta-SeuNick-AAAAMMDD-HHMMSS.pcap`.

> ⚠️ The raw `.pcap` contains **all** of your game's traffic in that session, including chat and your account data.
> Send it only to whoever is going to analyze it. The final app (Phase 3) does not send the raw file: it converts locally and sends only the combat events (`pnpm ang segment` shows exactly what would be sent).

## 4. Analysis (whoever has the repository)

```bash
pnpm install && pnpm run game-data          # once (or after a game patch: pnpm run game-data -- --force)

pnpm ang validate captures/luta-A.pcap captures/luta-B.pcap captures/luta-C.pcap
pnpm ang analyze  captures/luta-A.pcap captures/luta-B.pcap captures/luta-C.pcap --name treino-01
# -> out/treino-01.html (open in the browser) and out/treino-01.report.json
```

### How to read `validate`

| Check | Expected | If it fails |
|---|---|---|
| Decoding errors | 0 | The protocol changed (patch?). Send the output. |
| Events rejected by validation | none or few | The layout of some event changed. Run `pnpm ang discover <file>` and send the output. |
| Segment with recorder identified | the nick shows up | The recording started after entering the map. |
| Clock ±N ms | < 100 ms | Unstable network. The analysis works, but less precisely. |
| Consistent server ticks | ✅ | Some field we treat as "current time" isn't. Let me know. |
| CastHit linked to CastSpell | ≥ 80% | The hit deduplication key needs adjusting. |
| **CastSpell of OTHER players with aim position** | ≥ 80% | Without this there is no aim map for the others (only for those with the app). This is the most important question of the test. |
| Skills used that are in the loadout | ≥ 70% | Loadout slot mapping is wrong. |
| Deaths/kills/knockdowns | > 0 if there were deaths | The layouts of these events need calibration. |
| Across recordings: consolidated | ✅ and several % seen by 2+ | If it didn't consolidate: recordings in different instances, or the object id differs between recorders (let me know). |

### How to check the report

For each drop in the answer key:
1. Does the drop show up? Classified correctly as attack/defense/counter-attack/trade?
2. Do the players flagged as "late", "out of order", "didn't use" or "used and missed" match what the caller saw?
3. Does the aim map make sense? Is whoever aimed off marked?
4. On defense: do the comp's defensive reactions show up at the right time?
5. Players "without coverage": no recorder could see them. More recorders reduce this.
6. Use the search at the top (shortcut `/`) to see only one player across all phases; "Only problems and warnings" hides those who did well. The ↻ badge shows who reset with the Hood before the drop.

## 5. What to send back

- The full output of `pnpm ang validate`.
- `out/treino-01.report.json` (and, if possible, the `.pcap` files).
- The annotated answer key and what looked odd in the report.

With that we calibrate:
- the defense windows and the comp rules in `configs/comps/<your comp>.json`;
- the Runa Guarda and the Paratempo, still pending;
- the layouts not yet confirmed.

After that we move on to the installable app and the site.

## Common problems

| Symptom | What to do |
|---|---|
| "Nenhum tráfego do Albion encontrado" (no Albion traffic found) | Log into the character before starting. Turn off NoPing/WTFast/VPN. Or run `python record.py --list` and then `--iface "Wi-Fi"`. |
| "nenhum pacote do Albion há 30 s" (no Albion packet for 30 s) during recording | The game closed or crashed, or a tunnel (NoPing, WTFast, VPN) was turned on. |
| Report with no drops | Check that the players show up as allies. If the guild isn't detected, fill in `guilds` / `alliances` in the comp file in `configs/comps/`. |
| Wrong roles (e.g. Golem not recognized) | Adjust the role's `match.weapons` / `drop` in the comp config. |
