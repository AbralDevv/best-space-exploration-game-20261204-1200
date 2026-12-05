# VOIDLIGHT SURVEY

[![make.fun bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/AbralDevv/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/AbralDevv/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

Built for the [Make the best space exploration game](https://make.fun/bounty/best-space-exploration-game-20261204-1200) bounty on [make.fun](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

**VOIDLIGHT SURVEY** — chart the shattered belt and find the beacon of Kethra. A deterministic, offline HTML5 Canvas space-survey game: steer your survey ship across a 1280×720 star chart, scan and survey **5 sites** (Kethra-3 ice world, Vellum Wreck, Orun Monolith, Thal Front, Ashen Depot), answer **binary dilemmas** where every choice costs something (storm ride vs detour, risk vs safe), and manage **fuel / hull / ore / data** until the beacon opens — or the belt takes you.

## The loop

- **Fly the chart** — thrust and turn with real momentum; every burn costs fuel.
- **Scan to reveal** — hold Space near a contact to sweep it; a scan locks the next site and its ETA.
- **Survey 5 sites** — each survey banks ore and data and ticks the mission checklist (3/5, 5/5).
- **Answer the dilemma** — storm walls, derelict wrecks and monolith readings force a 1/2 fork: RISK pays more and hurts more, SAFE pays less and costs less. Two dilemmas per run.
- **Reach the beacon** — survey all 5 sites to unseal the Kethra Beacon and close the survey with a victory tally.

## Determinism

Seeded runs are byte-identical: the same `?shot=…&seed=…` renders the same frame twice (verified by the capture harness — 4/4 shots stable, 0 console errors), and `main.ts` produces a byte-identical dossier across runs. A full live autopilot playthrough (seed 5) finishes briefing → end, score 0 → 2650, 5/5 sites, 2/2 dilemmas.

## Controls

| Key | Action |
|-----|--------|
| W / S | Thrust fore / aft |
| A / D | Turn hull |
| Space | Scan sweep |
| 1 / 2 | Answer dilemma |
| Enter | Launch survey |
| P | Pause |

## Run it

```sh
node serve.ts        # http://localhost:8080
```

Pure vanilla ES modules under `game/` — no libraries, no network requests, no build step. Screenshots in `screenshots/` (cover first: `01-crisis.jpg`).
