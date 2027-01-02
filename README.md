# Rune Dash

A mobile-first neon swipe-dash arcade game with endless **procedurally generated, BFS-verified random stages**, powered by a **single-engine TypeScript core** (`src/engine/`) bundled directly into a self-contained HTML5 web app.

> Legacy Blood (`v0.0.26`) → WebAssembly implementation is archived on branch `legacy/blood-wasm` (tag `v2.2.0-blood-legacy`).

## Features

- **Mobile-First Controls:** Swipe anywhere on the board (with mid-dash input buffering), tap the compact thumb D-pad, or play on desktop with Arrow keys / `WASD`.
- **Guaranteed-Solvable Random Stages (`src/engine/stage.ts`):** Generates 8 distinct procedural layouts across 5 color biomes. Every stage is verified by an exact `(cell, collected_cores_mask)` state-space BFS (`solveFullStagePar`) to guarantee a softlock-free path from Start → all Energy Cores → Exit Portal and compute exact `PAR` moves.
- **Progressive Mechanics:** Static spikes, timed pulse traps, patrolling/charging/orbiting/hunting sentinels, shield pickups, twin warp pads, breakable walls with dizzy stun, and Boss stages every 5 levels.
- **Single-Engine TypeScript Core (`src/engine/`):** Zero WASM or mirror duplication; packs a flat `Int32Array` render snapshot (`v7`).
- **Automated Verification (`src/engine/game.test.ts`):** 10 `node --test` suites covering procedural stage validity, 100% star collectability, difficulty scaling, scoring/penalties, tip engine, snapshot v7, input buffering/death scene, breakable walls/reverse dash, and portal-exit spike i-frame regression.

## Play on GitHub Pages

[https://marcoslaredo.github.io/rune-dash/](https://marcoslaredo.github.io/rune-dash/)

## Build & Test

Requires Node.js 22+.

```sh
git clone https://github.com/marcoslaredo/rune-dash.git
cd rune-dash
npm install

npm run typecheck
npm test
npm run build
```

## Project Structure

| File | Purpose |
|---|---|
| `src/engine/rng.ts` | Deterministic SplitMix64 PRNG, `mixSeed`, and daily challenge seed (`getDailySeed64`) |
| `src/engine/stage.ts` | Procedural multi-style stage generator & exact BFS/SCC/PAR solvers |
| `src/engine/engine.ts` | 60fps simulation, input buffering, sentinels, pulse traps, warps, FX, and snapshot v7 packer |
| `src/engine/index.ts` | Barrel export for the engine |
| `src/engine/game.test.ts` | 10 unit & property tests (`node --test`) |
| `web/template.html` | Mobile-first HTML5 Canvas renderer, touch swipe & D-pad controls, procedural Web Audio SFX |
| `build_web.mjs` | Bundles `src/engine/index.ts` via esbuild into `index.html` and `web/index.html` |
| `docs/ARCHITECTURE.md` | Dependency map, data model, enums, timers, and invariants |
| `api/server.mjs` | Cloud Run leaderboard API (`blood-dash-api`) backed by Firestore (`blood-dash-db`) |
