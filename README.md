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

> Unofficial fan tool. Not affiliated with PUBG, KRAFTON, or IVE.
