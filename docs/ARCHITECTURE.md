# Architecture

Single-engine TypeScript core powering the web client, replacing the legacy dual Blood (`0.0.26`) → WASM + JS mirror architecture (archived on branch `legacy/blood-wasm`, tag `v2.2.0-blood-legacy`).

## Dependency Map

```mermaid
flowchart LR
  subgraph Engine["src/engine/ (TypeScript)"]
    RNG["rng.ts\nSplitMix64 + mixSeed + dailySeed"]
    STG["stage.ts\nGenerator, BFS/SCC solvers, PAR"]
    ENG["engine.ts\nGame sim, physics, Snapshot v7"]
    IDX["index.ts\nPublic API + createEngine()"]
    RNG --> STG --> ENG --> IDX
  end

  TST["src/engine/game.test.ts\nnode --test (10 suites)"] --> ENG
  TST --> STG

  BLD["build_web.mjs\nBundles TS engine into HTML"]
  TMPL["web/template.html\nCanvas UI, Boss Chaser, Audio, Auth"]
  OUT["index.html & web/index.html\nSelf-contained publish bundle"]

  IDX --> BLD
  TMPL --> BLD
  BLD --> OUT

  API["api/server.mjs\nblood-dash-api (Cloud Run)"]
  FS[("Firestore\nblood-dash-db")]
  OUT <-->|"HTTPS JSON + Bearer Firebase ID token\n/api/config, /api/scores, /api/daily-scores"| API
  API <-->|"leaderboards/{0..3}/scores\ndaily_leaderboards/{YYYY-MM-DD}/scores"| FS
```

## Core Data Model

- **Coordinate system**: Grid cells `(x, y)` in `[0..width-1] × [0..height-1]`; sub-cell positions and speeds use integer milli-units (`1000 = 1 tile`, `milli/sec`).
- **Grid dimensions by difficulty** (`DIFF_*`):
  - `0` Baby: `9×13`, 2 cores, 0 hazards/sentinels (except 1 Patrol on Boss stages), dash speed `25000`
  - `1` Easy: `11×15`, 3 cores, dash speed `28500`
  - `2` Hard: `13×19`, 5 cores, dash speed `32500`
  - `3` Hell: `15×21`, 8 cores, dash speed `36500`
- **Primary structs**:
  - `StageData`: `width`, `height`, `tiles[]`, `items[]`, `start_x/y`, `portal_x/y`, `warp_a_idx`, `warp_b_idx`, `cores_total`, `par_moves`, `theme` (`0..4`), `stage_num`, `difficulty`, `seed` (`bigint` 64-bit), `sentinels[]`.
  - `Sentinel`: `kind`, `axis`, `fixed`, `min_pos`, `max_pos`, `aux`, `x_milli`, `y_milli`, `vel_dir`, `speed_milli`.
  - `Game`: run state (`run_seed`, `stage_num`, `difficulty`, `status`, `score`, `best_score`, `hearts`, `has_shield`, `tips`, `combo`, `moves`, `reverse_left`, `wall_break_power`), player kinematics (`player_x/y_milli`, `cell_x/y`, `move_dir`, `queued_dir`, `is_moving`), timers, `sfx_flags` bitmask, `fx_rng`, `particles[]` (cap 48), `trail[]` (cap 14).
- **Snapshot v7 (`Int32Array`)**: 49-int header (`version=7`, dims, status, score/best, hearts, shield, cores, portal, combo, moves, player pos/dir/moving, squash, invuln, shake, pulse phase/progress, time, seed lo/hi, `sfx_flags` cleared on read, clear timer, `par_moves`, tips/costs/hint, difficulty, speed bonus/clear ms, dying/killer pos, reverse left/cost, `is_boss`), followed by `tiles[cells]`, `items[cells]`, `sentinels[n×5]`, `particles[n×5]`, `trail[n×3]`.

## Enums

| Group | Values |
|---|---|
| `TILE_*` | `0` EMPTY, `1` WALL, `2` SPIKE, `3` PORTAL, `4` PULSE_SPIKE, `5` WARP_A, `6` WARP_B, `7` WALL_BREAK, `8` WALL_CRACK1, `9` WALL_REINF, `10` WALL_REINF_CRACK |
| `ITEM_*` | `0` NONE, `1` GEM, `2` CORE, `3` SHIELD, `4` RISK_CORE |
| `STATUS_*` | `0` PLAYING, `1` STAGE_CLEAR, `2` GAME_OVER, `3` DYING |
| `DIR_*` | `0` UP, `1` RIGHT, `2` DOWN, `3` LEFT |
| `ENEMY_*` | `0` PATROL, `1` CHARGER, `2` ORBITER, `3` HUNTER |
| `SFX_*` | Bitmask bits `1..32768`: DASH, WALL, GEM, CORE, PORTAL_OPEN, STAGE_CLEAR, HURT, SHIELD, WARP, GAME_OVER, TIP, BUY, WALL_CRACK, WALL_BREAK, REVERSE, RISK_CORE |

## Timers

| Timer | Scope | Value / Behavior |
|---|---|---|
| `invuln_ms` | Engine | `400ms` on new game, `550ms` on stage load, `950ms` on shield absorb, `1100ms` on respawn. Blocks sentinel/pulse-spike/boss hits; **bypassed by `TILE_SPIKE`** (`87daf9b`). |
| `breakStunMs` | Web UI | `1000ms` dizzy stun triggered when `SFX_WALL_BREAK` fires; blocks swipe input and animates squash/sway/X-X eyes; cleared on stage change or death. |
| `hit_stop_ms` | Engine | `24–40ms` freeze frames on wall break, reverse, core pickup, shield break, or fever drop (`>=4x`). |
| `dying_ms` | Engine | `650ms` death scene: first `150ms` impact freeze, remaining `500ms` at 25% slow-motion, then respawn (resetting nearby Hunters within Manhattan `<=4`) or `STATUS_GAME_OVER`. |
| `queued_ttl_ms` | Engine | `140ms` swipe input buffer during a dash; executed immediately upon wall stop. |
| `combo_timer_ms` | Engine | `2600ms` (`+600ms` for Risk Core); fever multipliers `2x` at `combo >= 4`, `3x` at `combo >= 6` (cap `8`). |
| `pulse_period_ms` | Engine | `3200ms` (Baby/Easy), `2600ms` (Hard), `2100ms` (Hell), `×0.88` on Boss stages. Phases: `0` safe (`0–53%`), `1` warn (`53–72%`), `2` deadly (`72–100%`). |
| `hint_timer_ms` / `clear_timer_ms` | Engine | `5500ms` BFS hint highlight / `1550ms` stage-clear auto-advance. |

## Key Edge Cases & Invariants

1. **Dash / Step Loop (`step_movement`)**: Clamps `dt_ms` to `[0, 50]`. Converts `dash_speed_milli * dt_ms / 1000` into remaining milli-distance and iterates cell-by-cell until blocked by a wall (`TILE_WALL` or `7..10`) or interrupted by `enter_cell`. On wall impact: snaps to cell, calls `hit_wall`, then consumes `queued_dir` if buffered.
2. **Portal & Warp Exit**: Entering `TILE_WARP_A`/`TILE_WARP_B` teleports to the paired warp, snaps to grid, sets `is_moving = false`, and interrupts the dash loop. Entering `TILE_PORTAL` when `portal_open` awards efficiency (`PAR`) + boss + speed bonuses and enters `STATUS_STAGE_CLEAR`.
3. **`TILE_SPIKE` + I-Frames (`87daf9b`)**: Static spikes are unconditionally lethal/blocking even while `invuln_ms > 0` (e.g., dashing out of a warp or right after respawn). `enter_cell` snaps to the spike cell, sets `invuln_ms = 0`, stops movement, clears the input buffer, and calls `damage_player`. If a shield absorbed the hit, the player is knocked back one cell along `-move_dir` (if in-bounds and non-wall) so they never tunnel through or stand on the spike.
4. **Breakable Walls & Stun**: Interior walls are promoted in `decorate_stage_bloco_b` (55% `TILE_WALL_BREAK`, 25% `TILE_WALL_REINF`, 20% indestructible; outer border always indestructible). Consecutive hits on the same `last_wall_idx` increment `wall_consec_hits` by `wall_break_power`:
   - Common: cracks at 2 (`TILE_WALL_CRACK1`), breaks to `TILE_EMPTY` at 4.
   - Reinforced: cracks at 3 (`TILE_WALL_REINF_CRACK`), breaks at 6.
   - Breaking emits `SFX_WALL_BREAK`, triggering the `1000ms` `breakStunMs` dizzy state in `web/template.html`.
5. **Boss Stages & Boss AI**: Every 5th stage (`stage_num >= 5 && stage_num % 5 === 0`) sets `is_boss`, speeds up pulse spikes by `12%`, adds a bonus Charger sentinel (or Patrol in Baby), and spawns the UI-driven Boss Chaser on Hard (`stepIntervalMs = 2200`, advances after 2 player moves) and Hell (`stepIntervalMs = 950`). The chaser pathfinds via BFS (Manhattan fallback behind breakable walls), calls `engine.bossHit(bx_milli, by_milli)` on contact (`dist < 0.62`, respects `invuln_ms`), and knocks back to the farthest open cell on survival.
6. **Seed-Based Level Generator**:
   - Deterministic 64-bit SplitMix64 (`Rng`) + `mix_seed(run_seed ^ (diff * 0x517CC1B7), stage_num, attempt)`.
   - Daily Challenge uses deterministic FNV/Murmur-mixed 64-bit seed from `BLOOD_DASH_DAILY_<YYYY-MM-DD>`.
   - Tries up to 140 attempts (116 on Hell) across 8 layout styles (`pillars`, `chambers`, `ring`, `cavern`, `staircase`, `quadrants`, `slalom`, `islands`), enforcing: `>= 2` safe start directions, 4-quadrant `>= 42%` full-arena coverage, zero dead-end traps (reverse-graph BFS), portal-free SCC for all cores/gems/shields, exact state-space BFS `PAR` (`<= 5` cores) or sequential-BFS tour (`> 5` cores), and solution-footprint exclusion so no Patrol/Charger/Orbiter rides a solution lane or camps a solution stop.
   - Fallback deterministic stage guarantees solvability if all attempts miss `PAR` bounds.

## External Contracts (Unchanged)

- **API (`api/server.mjs`, service `blood-dash-api`)**: `GET /healthz`, `GET /api/config`, `GET|POST /api/scores`, `GET|POST /api/daily-scores`. Writes require `Authorization: Bearer <Firebase ID token>`, 3s per-UID rate limit, Top-500 pruning per difficulty/date.
- **Firestore (`blood-dash-db`)**: `leaderboards/{0..3}/scores` and `daily_leaderboards/{YYYY-MM-DD}/scores` (non-PII arcade entries: `name`, `score`, `stage`, `difficulty`/`date`, `createdAt`).
- **Original Blood Pin**: `0.0.26` (legacy archive only; zero `.blood`/`.wasm` files on `main`).
