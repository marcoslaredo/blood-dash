# Blood Dash

A mobile-first neon swipe-dash arcade game with endless **procedurally generated, BFS-verified random stages**, written in [Blood](https://github.com/anomalyco/blood) (`v0.0.26`) and compiled to a **47 KB WebAssembly** engine.

## Features

- **Mobile-First Controls:** Swipe anywhere on the board (with mid-dash input buffering), tap the compact thumb D-pad, or play on desktop with Arrow keys / `WASD`.
- **Guaranteed-Solvable Random Stages (`stage.blood`):** Generates 4 distinct procedural layouts (Pillars, Chambers, Ring Vault, Cavern) across 5 color biomes. Every stage is verified by an exact `(cell, collected_cores_mask)` state-space BFS (`solve_full_stage_par`) to guarantee a softlock-free path from Start → all Energy Cores → Exit Portal and compute exact `PAR` moves.
- **Progressive Mechanics:** Static spikes (Stage 1+), timed pulse traps & patrolling sentinels & shield pickups (Stage 2+), and twin warp pads (Stage 3+).
- **Zero-`Unsafe` Blood → WASM Engine (`engine.blood`, `main.blood`):** Compiles cleanly to `wasm32-unknown-unknown --emit cdylib` with zero host imports, using `std.hot` boxed handles and a flat `Int32Array` render snapshot.
- **Property-Based Verification (`game_tests.blood`):** Uses Blood's built-in taped property tests (`blood test --seeds 64`) to prove stage solvability across random seeds and depths.

## Play on GitHub Pages

Enable **Settings → Pages → Deploy from a branch → `main` / `(root)`** to play directly in any mobile or desktop browser via `index.html`.

## Build & Test

Requires [Blood](https://github.com/anomalyco/blood) (`v0.0.26+`), Clang 16+, `wasm-ld` (`lld`), and Node.js.

```sh
# Type-check, lint, and run unit + 64-seed property tests
blood check
blood lint
blood test
blood test --seeds 64

# Run the CLI ASCII stage preview
blood run

# Compile the Blood engine to WebAssembly
mkdir -p build
blood build blood_dash --target wasm32-unknown-unknown --emit cdylib --opt s -o build/blood_dash.wasm

# Bundle into self-contained index.html & web/index.html
node build_web.mjs
```

## Project Structure

| File | Purpose |
|---|---|
| `package.blood` | Blood package manifest & WASM FFI export symbols (`game_*`) |
| `rng.blood` | Deterministic SplitMix64 PRNG |
| `stage.blood` | Procedural multi-style stage generator & exact `(cell, core_mask)` BFS solver |
| `engine.blood` | 60fps simulation, input buffering, sentinels, pulse traps, warps, FX, and snapshot packer |
| `main.blood` | WASM `@export("game_*")` API and CLI ASCII stage preview |
| `game_tests.blood` | Unit tests, simulation tests, and property-based solvability proofs |
| `web/template.html` | Mobile-first HTML5 Canvas renderer, touch swipe & D-pad controls, procedural Web Audio SFX |
| `build_web.mjs` | Embeds compiled `build/blood_dash.wasm` into `index.html` and `web/index.html` |
