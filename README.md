# SUPPLY BAY — PUBG × IVE Pull Planner

A fan-made pull calculator and grind planner for the PUBG PC × IVE collaboration
(**Original IVE** and **THE SQUAD**). Track tickets, BP, G-Coin, tokens, milestone
rewards, Step-Up packs, free December events, the Golden Egg tracker, and both
banner deadlines — with all progress saved locally and optionally synced to a
private GitHub Gist.

## Features

- **Dual banner planning** — Original IVE (ends Dec 16, 2026) and THE SQUAD
  (ends Jan 6, 2027), with a shared BP/G-Coin wallet and automatic reservation of
  Original IVE costs when planning THE SQUAD.
- **85-draw guarantee modeling** — milestone bonuses (15 → +1 ticket,
  55 → +2 tickets), 200-token ticket trades, the 50-ticket Store BP cap, and
  Step-Up packs are simulated together so the projection is realistic.
- **Live deadline countdowns** and an auto-generated "next best moves" list.
- **Action plan** — dated, Philippine-time checklist of every event and cutoff.
- **My inventory** — wallet, per-banner inventory, Step-Up packs, passes, token
  trades, custom bonuses, and direct G-Coin draws.
- **Free events** — Golden Egg exchange, RENEGADE, December check-ins, Weekly
  Supply, and one-time missions with To do / Plan / Done states.
- **Golden Egg tracker** — 28-day calendar, projected eggs, and redemption cost.
- **Progress sync** — copy a summary, export/import a share link or `IVE1:` code,
  or connect a private GitHub Gist for automatic cloud sync.
- **Themes & responsive layout** — dark tactical/K-pop theme (default) with a
  light theme toggle, desktop sidebar, and mobile bottom navigation.
- **PWA** — installable with an offline service worker.

## File structure

| File | Purpose |
| --- | --- |
| `index.html` | Page shell, panels, modals, and static markup |
| `styles.css` | Design system, layout, themes, and responsive rules |
| `app.js` | State, calculation engine, rendering, sync, and UI wiring |
| `sw.js` | Offline cache (bump `CACHE_NAME` and asset `?v=` when shipping) |
| `manifest.webmanifest` | PWA metadata and icons |
| `handoff.md` | Verified event/reward research and timing notes |

State is stored under the existing localStorage keys
`pubg_the_squad_ive_calc_v13` and `pubg_ive_gist_cfg_v1`, so progress from the
previous single-file version carries over. Theme preference uses
`pubg_ive_theme_v1`.

## Run locally

No build step is required. Serve the folder over HTTP so the service worker and
clipboard APIs behave normally:

```powershell
python -m http.server 8765 --bind 127.0.0.1
# open http://localhost:8765/index.html
```

## Modeling assumptions

The calculator is a planner, not a guarantee of in-game RNG. A few deliberate
simplifications:

- **G-Coin is treated as one pool.** Step-Up packs and direct draws are costed
  together, even though rewards arrive on different dates. The G-Coin timing
  notes spell out the intended claim order (mid-December vs late December).
- **Expired limited-time G-Coin is excluded** from projections and flagged in
  the G-Coin panel; permanent G-Coin is always counted.
- **The 50-ticket Store BP cap is applied per banner**, since each Supply Bay
  has its own limit. Purchases made for one banner still consume shared BP.
- **"Plan" counts an unclaimed reward; "Done" means it is already in your
  inventory** and is therefore not added to the projection. Enter owned
  tickets/tokens/BP/G-Coin in My Inventory.
- **A Step-Up pack marked "Bought" is assumed to already be in your inventory**;
  plan packs you still intend to buy.
- **Free event rewards are not auto-expired.** Set finished or missed events
  back to To do so they no longer count.
- **Golden Egg weeks bundle the 400 G-Coin and 5,000 BP exchange items**
  (500 eggs per week). Optional sets cost 300 eggs each; chests/polymers 100 each.
- **Christmas Dinner! is modeled at +500 G-Coin** (200 at 10 spins + 300 at 20).
- **Step-Up packs are independently selectable.** If the in-game store enforces
  sequential unlocks, only the combinations it allows are actually possible.

> Unofficial fan tool. Not affiliated with PUBG, KRAFTON, or IVE.
