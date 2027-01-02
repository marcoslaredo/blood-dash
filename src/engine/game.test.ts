import test from "node:test";
import assert from "node:assert/strict";
import { Rng, getDailySeed64 } from "./rng.ts";
import {
  DIFF_BABY,
  DIFF_EASY,
  DIFF_HARD,
  DIFF_HELL,
  DIR_DOWN,
  DIR_LEFT,
  DIR_RIGHT,
  ENEMY_CHARGER,
  ENEMY_ORBITER,
  ENEMY_PATROL,
  ITEM_COIN_GOLD,
  ITEM_COIN_SILVER,
  ITEM_GEM,
  ITEM_SHIELD,
  TILE_EMPTY,
  TILE_PORTAL,
  TILE_PULSE_SPIKE,
  TILE_SPIKE,
  TILE_WALL,
  TILE_WALL_BREAK,
  TILE_WALL_CRACK1,
  TILE_WARP_A,
  TILE_WARP_B,
  cellIdx,
  dirDx,
  dirDy,
  generateStageWithDifficulty,
  gridDimsForDifficulty,
  hasDeadEndTrap,
  hasFullArenaCoverage,
  idxX,
  idxY,
  inBounds,
  isBossStage,
  isCoreItem,
  solveFullStagePar,
  solveNextHint,
  solvePortalFreeScc,
  solveReachability,
  traceSolutionFootprint,
  type StageData,
} from "./stage.ts";
import {
  DEATH_SCENE_MS,
  Game,
  INPUT_BUFFER_MS,
  MAX_HEARTS,
  RETRY_COST_MIN,
  REVERSE_COST_MIN,
  SFX_COIN_GOLD,
  SFX_COIN_SILVER,
  STATUS_DYING,
  STATUS_GAME_OVER,
  STATUS_PLAYING,
  STATUS_STAGE_CLEAR,
  TIP_COST_MIN,
  createEngine,
} from "./engine.ts";
import { SKINS, equipSkin, normalizeWallet, purchaseSkin } from "./shop.ts";

function assertStageValid(st: StageData): void {
  const gw = st.width;
  const gh = st.height;
  const cells = gw * gh;
  const [ew, eh] = gridDimsForDifficulty(st.difficulty);
  assert.equal(gw, ew);
  assert.equal(gh, eh);
  assert.equal(st.tiles.length, cells);
  assert.equal(st.items.length, cells);

  for (let x = 0; x < gw; x++) {
    assert.equal(st.tiles[cellIdx(gw, x, 0)], TILE_WALL);
    assert.equal(st.tiles[cellIdx(gw, x, gh - 1)], TILE_WALL);
  }
  for (let y = 0; y < gh; y++) {
    assert.equal(st.tiles[cellIdx(gw, 0, y)], TILE_WALL);
    assert.equal(st.tiles[cellIdx(gw, gw - 1, y)], TILE_WALL);
  }

  assert.ok(st.start_x >= 1 && st.start_x < gw - 1);
  assert.ok(st.start_y >= 1 && st.start_y < gh - 1);
  assert.equal(st.tiles[cellIdx(gw, st.start_x, st.start_y)], TILE_EMPTY);

  assert.equal(st.tiles[cellIdx(gw, st.portal_x, st.portal_y)], TILE_PORTAL);
  let portal_count = 0;
  for (let i = 0; i < cells; i++) if (st.tiles[i] === TILE_PORTAL) portal_count += 1;
  assert.equal(portal_count, 1);

  const reach = solveReachability(st.tiles, gw, gh, st.start_x, st.start_y);
  assert.ok(hasFullArenaCoverage(st.tiles, reach, gw, gh, st.difficulty));
  assert.equal(hasDeadEndTrap(st.tiles, gw, gh, st.start_x, st.start_y), false);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      if (st.tiles[cellIdx(gw, x, y)] === TILE_SPIKE) {
        let near_reach = false;
        for (let d = 0; d < 4; d++) {
          const nx = x + dirDx(d);
          const ny = y + dirDy(d);
          if (inBounds(gw, gh, nx, ny) && reach.touch_dist[cellIdx(gw, nx, ny)] >= 0) {
            near_reach = true;
            break;
          }
        }
        assert.ok(near_reach);
      }
    }
  }

  const par = solveFullStagePar(st.tiles, st.items, gw, gh, st.start_x, st.start_y, st.portal_x, st.portal_y);
  assert.ok(par >= 3 && par <= 28);
  assert.equal(par, st.par_moves);

  const fp = traceSolutionFootprint(st.tiles, st.items, gw, gh, st.start_x, st.start_y, st.portal_x, st.portal_y);
  assert.ok(fp.solved);
  for (const s of st.sentinels) {
    if (s.kind === ENEMY_PATROL || s.kind === ENEMY_CHARGER) {
      if (s.axis === 0) {
        assert.equal(fp.horiz_rows[s.fixed], false);
        const lo = Math.trunc(s.min_pos / 1000);
        const hi = Math.trunc(s.max_pos / 1000);
        assert.ok(lo >= 2 && hi <= gw - 3);
        for (let x = lo; x <= hi; x++) {
          const idx = cellIdx(gw, x, s.fixed);
          assert.equal(fp.stops[idx], false);
          assert.equal(isCoreItem(st.items[idx]), false);
        }
      } else {
        assert.equal(fp.vert_cols[s.fixed], false);
        const lo = Math.trunc(s.min_pos / 1000);
        const hi = Math.trunc(s.max_pos / 1000);
        assert.ok(lo >= 2 && hi <= gh - 3);
        for (let y = lo; y <= hi; y++) {
          const idx = cellIdx(gw, s.fixed, y);
          assert.equal(fp.stops[idx], false);
          assert.equal(isCoreItem(st.items[idx]), false);
        }
      }
    } else if (s.kind === ENEMY_ORBITER) {
      assert.equal(fp.horiz_rows[s.min_pos], false);
      assert.equal(fp.horiz_rows[s.min_pos + s.aux], false);
      assert.equal(fp.vert_cols[s.fixed], false);
      assert.equal(fp.vert_cols[s.fixed + s.max_pos], false);
    }
  }

  let core_count = 0;
  let gem_count = 0;
  const scc = solvePortalFreeScc(st.tiles, gw, gh, st.start_x, st.start_y, st.portal_x, st.portal_y);
  for (let i = 0; i < cells; i++) {
    if (isCoreItem(st.items[i])) {
      core_count += 1;
      assert.ok(scc.touch[i]);
    } else if (st.items[i] === ITEM_GEM) {
      gem_count += 1;
      assert.ok(scc.touch[i]);
    } else if (st.items[i] === ITEM_SHIELD) {
      assert.ok(scc.touch[i]);
    }
  }
  assert.equal(core_count, st.cores_total);
  const expected_cores = st.difficulty === 0 ? 2 : st.difficulty === 1 ? 3 : st.difficulty === 2 ? 5 : 8;
  assert.equal(core_count, expected_cores);
  const min_gems = st.difficulty === 0 ? 8 : st.difficulty === 1 ? 12 : st.difficulty === 2 ? 18 : 24;
  assert.ok(gem_count >= min_gems);
}

function findNextStarMove(
  tiles: number[],
  items: number[],
  gw: number,
  gh: number,
  cx_start: number,
  cy_start: number,
  px: number,
  py: number,
  scc_stop: boolean[]
): number {
  const cells = gw * gh;
  const start_i = cellIdx(gw, cx_start, cy_start);
  const portal_i = cellIdx(gw, px, py);
  let warp_a = -1;
  let warp_b = -1;
  for (let i = 0; i < cells; i++) {
    if (tiles[i] === TILE_WARP_A) warp_a = i;
    if (tiles[i] === TILE_WARP_B) warp_b = i;
  }
  const dist = new Array<number>(cells).fill(-1);
  const first_dir = new Array<number>(cells).fill(-1);
  const q: number[] = [start_i];
  dist[start_i] = 0;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const d_cur = dist[cur];
    const cx = idxX(gw, cur);
    const cy = idxY(gw, cur);
    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let forbidden = false;
      let hit_gem = false;
      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        if (t === TILE_SPIKE || ni === portal_i) {
          forbidden = true;
          break;
        }
        x = nx;
        y = ny;
        moved = true;
        if (items[ni] === ITEM_GEM) hit_gem = true;
        if (t === TILE_WARP_A && warp_b >= 0) {
          if (warp_b === portal_i) { forbidden = true; break; }
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          if (items[warp_b] === ITEM_GEM) hit_gem = true;
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          if (warp_a === portal_i) { forbidden = true; break; }
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          if (items[warp_a] === ITEM_GEM) hit_gem = true;
          break;
        }
      }
      if (!forbidden && moved) {
        const end_i = cellIdx(gw, x, y);
        if (!scc_stop[end_i]) continue;
        const f_dir = d_cur === 0 ? dir : first_dir[cur];
        if (hit_gem) return f_dir;
        if (dist[end_i] < 0) {
          dist[end_i] = d_cur + 1;
          first_dir[end_i] = f_dir;
          q.push(end_i);
        }
      }
    }
  }
  return -1;
}

test("1. property: every random stage is full-arena, enemy-fair, and solved by the Tip Engine", () => {
  const rng = Rng.fromSeed(0x20260101n);
  for (let sample = 0; sample < 24; sample++) {
    const run_seed = BigInt(rng.nextBelow(1_000_000)) + BigInt(sample) * 7919n + 1n;
    const depth = rng.nextBelow(8) + 1;
    const diff = sample < 4 ? sample : rng.nextBelow(4);
    const st = generateStageWithDifficulty(run_seed, depth, diff);
    assertStageValid(st);

    if (diff === DIFF_BABY && !isBossStage(depth)) {
      assert.equal(st.sentinels.length, 0);
      for (const t of st.tiles) {
        assert.notEqual(t, TILE_SPIKE);
        assert.notEqual(t, TILE_PULSE_SPIKE);
      }
    }

    const g = new Game(run_seed);
    g.difficulty = diff;
    g.stage_num = depth;
    g.stage = st;
    g.stage.sentinels = [];
    g.cell_x = g.stage.start_x;
    g.cell_y = g.stage.start_y;
    g.player_x_milli = g.cell_x * 1000;
    g.player_y_milli = g.cell_y * 1000;
    g.cores_collected = 0;
    g.portal_open = false;
    g.status = STATUS_PLAYING;

    const max_steps = g.stage.par_moves + 6;
    for (let s = 0; s < max_steps; s++) {
      if (g.status === STATUS_STAGE_CLEAR) break;
      g.time_ms = 100;
      const h = solveNextHint(
        g.stage.tiles, g.stage.items, g.stage.width, g.stage.height,
        g.cell_x, g.cell_y, g.stage.portal_x, g.stage.portal_y, g.portal_open
      );
      assert.ok(h.dir >= 0);
      g.swipe(h.dir);
      for (let k = 0; k < 55; k++) {
        g.time_ms = 100;
        g.step(20);
        if (!g.is_moving || g.status === STATUS_STAGE_CLEAR) break;
      }
    }
    assert.equal(g.status, STATUS_STAGE_CLEAR);
  }
});

test("2. property: player can collect 100% of stars and still clear every random stage", () => {
  const rng = Rng.fromSeed(0x20260202n);
  for (let sample = 0; sample < 16; sample++) {
    const run_seed = BigInt(rng.nextBelow(1_000_000)) + BigInt(sample) * 6151n + 7n;
    const depth = rng.nextBelow(8) + 1;
    const diff = sample < 4 ? sample : rng.nextBelow(4);
    const g = new Game(run_seed);
    g.difficulty = diff;
    g.stage_num = depth;
    g.stage = generateStageWithDifficulty(run_seed, depth, diff);
    g.stage.sentinels = [];
    g.cell_x = g.stage.start_x;
    g.cell_y = g.stage.start_y;
    g.player_x_milli = g.cell_x * 1000;
    g.player_y_milli = g.cell_y * 1000;
    g.cores_collected = 0;
    g.portal_open = false;
    g.status = STATUS_PLAYING;

    const gw = g.stage.width;
    const gh = g.stage.height;
    const cells = gw * gh;
    const scc = solvePortalFreeScc(
      g.stage.tiles, gw, gh, g.stage.start_x, g.stage.start_y, g.stage.portal_x, g.stage.portal_y
    );

    for (let iter = 0; iter < 320; iter++) {
      let rem_gems = 0;
      for (let i = 0; i < cells; i++) if (g.stage.items[i] === ITEM_GEM) rem_gems += 1;
      if (rem_gems === 0) break;
      const dir = findNextStarMove(
        g.stage.tiles, g.stage.items, gw, gh, g.cell_x, g.cell_y, g.stage.portal_x, g.stage.portal_y, scc.stop
      );
      assert.ok(dir >= 0);
      g.time_ms = 100;
      g.swipe(dir);
      for (let k = 0; k < 55; k++) {
        g.time_ms = 100;
        g.step(20);
        if (!g.is_moving || g.status !== STATUS_PLAYING) break;
      }
      assert.equal(g.status, STATUS_PLAYING);
      assert.equal(g.hearts, MAX_HEARTS);
    }

    let final_gems = 0;
    for (let i = 0; i < cells; i++) if (g.stage.items[i] === ITEM_GEM) final_gems += 1;
    assert.equal(final_gems, 0);

    for (let iter = 0; iter < 50; iter++) {
      if (g.status === STATUS_STAGE_CLEAR) break;
      g.time_ms = 100;
      const h = solveNextHint(
        g.stage.tiles, g.stage.items, gw, gh, g.cell_x, g.cell_y, g.stage.portal_x, g.stage.portal_y, g.portal_open
      );
      assert.ok(h.dir >= 0);
      g.swipe(h.dir);
      for (let k = 0; k < 55; k++) {
        g.time_ms = 100;
        g.step(20);
        if (!g.is_moving || g.status === STATUS_STAGE_CLEAR) break;
      }
    }
    assert.equal(g.status, STATUS_STAGE_CLEAR);
    assert.equal(g.hearts, MAX_HEARTS);
  }
});

test("3. grid size, blocks, stars, and Hell enemy variety scale with difficulty", () => {
  const s_baby = generateStageWithDifficulty(1001n, 3, DIFF_BABY);
  const s_easy = generateStageWithDifficulty(1001n, 3, DIFF_EASY);
  const s_hard = generateStageWithDifficulty(1001n, 3, DIFF_HARD);
  const s_hell = generateStageWithDifficulty(1001n, 3, DIFF_HELL);

  assert.ok(s_baby.width === 9 && s_baby.height === 13 && s_baby.cores_total === 2);
  assert.ok(s_easy.width === 11 && s_easy.height === 15 && s_easy.cores_total === 3);
  assert.ok(s_hard.width === 13 && s_hard.height === 19 && s_hard.cores_total === 5);
  assert.ok(s_hell.width === 15 && s_hell.height === 21 && s_hell.cores_total === 8);
  assert.equal(s_baby.sentinels.length, 0);
  assert.ok(s_hell.sentinels.length >= 4);

  const g = new Game(1001n);
  g.setDifficulty(DIFF_HELL, 1001n);
  g.status = STATUS_STAGE_CLEAR;
  g.advanceNextStage();
  g.status = STATUS_STAGE_CLEAR;
  g.advanceNextStage();
  for (let i = 0; i < 100; i++) g.step(20);
});

test("4. speed clear bonus rewards fast clears and zero for slow clears", () => {
  const g = new Game(42n);
  g.time_ms = 2500;
  assert.equal(g.calcSpeedBonus(), 120);
  g.time_ms = 9000;
  const mid = g.calcSpeedBonus();
  assert.ok(mid > 0 && mid < 120);
  g.time_ms = 60000;
  assert.equal(g.calcSpeedBonus(), 0);
});

test("5. proportional penalties scale with score for retry, revive, and tips", () => {
  const g = new Game(777n);
  g.status = STATUS_STAGE_CLEAR;
  g.advanceNextStage();
  g.status = STATUS_STAGE_CLEAR;
  g.advanceNextStage();
  assert.equal(g.stage_num, 3);
  const stage3_seed = g.stage.seed;
  const stage3_portal_x = g.stage.portal_x;
  const stage3_portal_y = g.stage.portal_y;

  g.score = 5000;
  assert.equal(g.currentRetryCost(), 1000);
  assert.equal(g.currentTipCost(), 600);

  g.hearts = 0;
  g.status = STATUS_GAME_OVER;
  assert.equal(g.currentRetryCost(), 1750);
  assert.equal(g.retrySameStage(), true);
  assert.equal(g.status, STATUS_PLAYING);
  assert.equal(g.stage_num, 3);
  assert.equal(g.stage.seed, stage3_seed);
  assert.equal(g.stage.portal_x, stage3_portal_x);
  assert.equal(g.stage.portal_y, stage3_portal_y);
  assert.equal(g.hearts, 5);
  assert.equal(g.score, 5000 - 1750);

  g.score = 100;
  assert.equal(g.retrySameStage(), false);
  assert.equal(g.score, 100);
});

test("6. tip engine consumes a tip and refills with proportional cost", () => {
  const g = new Game(42n);
  assert.equal(g.hearts, 5);
  assert.equal(g.tips, 3);
  assert.equal(g.useTip(), true);
  assert.equal(g.tips, 2);
  assert.ok(g.hint_dir >= 0);
  assert.equal(g.hint_steps_left, g.stage.par_moves);

  assert.equal(g.useTip(), true);
  assert.equal(g.tips, 2);
  assert.equal(g.buyTip(), false);

  g.score = 400;
  const cost = g.currentTipCost();
  assert.equal(cost, TIP_COST_MIN);
  assert.equal(g.buyTip(), true);
  assert.equal(g.tips, 3);
  assert.equal(g.score, 400 - cost);
});

test("7. engine handle exposes dynamic grids, proportional costs, speed bonus, and snapshot v7", () => {
  const eng = createEngine(2026n);
  const buf = eng.snapshot();
  assert.ok(buf !== null && buf.length >= 49 + 165 * 2);
  assert.equal(buf[0], 7);
  assert.equal(buf[1], 11);
  assert.equal(buf[2], 15);
  assert.equal(buf[8], 5);
  assert.equal(buf[9], 5);
  assert.equal(buf[33], 3);
  assert.equal(buf[34], TIP_COST_MIN);
  assert.equal(buf[35], RETRY_COST_MIN);
  assert.equal(buf[40], DIFF_EASY);
  assert.equal(buf[43], 0);
  assert.equal(buf[46], 1);
  assert.equal(buf[47], REVERSE_COST_MIN);
  assert.equal(buf[48], 0);

  assert.equal(eng.setDifficulty(DIFF_HELL, 9999n), 1);
  const hellSnap = eng.snapshot();
  assert.ok(hellSnap !== null && hellSnap.length >= 49 + 315 * 2);
  assert.equal(hellSnap[1], 15);
  assert.equal(hellSnap[2], 21);
  assert.equal(hellSnap[40], DIFF_HELL);

  assert.equal(eng.useTip(), 1);
  const tipSnap = eng.snapshot();
  assert.ok(tipSnap !== null);
  assert.equal(tipSnap[33], 2);
  assert.ok(tipSnap[36] >= 0);

  // Daily seed determinism
  assert.equal(getDailySeed64("2026-04-19"), getDailySeed64("2026-04-19"));
  assert.notEqual(getDailySeed64("2026-04-19"), getDailySeed64("2026-04-20"));
});

test("8. input buffer expires after TTL and death scene transitions cleanly", () => {
  const g = new Game(77n);
  g.invuln_ms = 0;
  g.is_moving = true;
  g.swipe(1);
  assert.equal(g.queued_dir, 1);
  assert.equal(g.queued_ttl_ms, INPUT_BUFFER_MS);

  g.is_moving = false;
  for (let i = 0; i < 4; i++) g.step(40);
  assert.equal(g.queued_dir, -1);
  assert.equal(g.queued_ttl_ms, 0);

  g.hearts = 2;
  g.dying_ms = DEATH_SCENE_MS;
  g.dying_fatal = false;
  g.status = STATUS_DYING;
  for (let i = 0; i < 16; i++) g.step(45);
  assert.equal(g.status, STATUS_PLAYING);
  assert.equal(g.dying_ms, 0);

  g.hearts = 0;
  g.dying_ms = DEATH_SCENE_MS;
  g.dying_fatal = true;
  g.status = STATUS_DYING;
  for (let i = 0; i < 16; i++) g.step(45);
  assert.equal(g.status, STATUS_GAME_OVER);
  assert.equal(g.dying_ms, 0);
});

test("9. breakable walls crack and break on consecutive hits, reverse dash works once, and boss triggers every 5 stages", () => {
  assert.equal(isBossStage(4), false);
  assert.equal(isBossStage(5), true);
  assert.equal(isBossStage(10), true);

  const g = new Game(555n);
  const gw = g.stage.width;
  const tx = g.cell_x + 1;
  const ty = g.cell_y;
  if (tx < gw - 1) {
    const wi = cellIdx(gw, tx, ty);
    g.stage.tiles[wi] = TILE_WALL_BREAK;
    g.swipe(DIR_RIGHT);
    assert.equal(g.stage.tiles[wi], TILE_WALL_BREAK);
    g.swipe(DIR_RIGHT);
    assert.equal(g.stage.tiles[wi], TILE_WALL_CRACK1);
    g.swipe(DIR_RIGHT);
    assert.equal(g.stage.tiles[wi], TILE_WALL_CRACK1);
    g.swipe(DIR_RIGHT);
    assert.equal(g.stage.tiles[wi], TILE_EMPTY);
  }

  g.score = 200;
  g.is_moving = true;
  g.move_dir = DIR_RIGHT;
  assert.equal(g.reverse_left, 1);
  assert.equal(g.reverseDash(), true);
  assert.equal(g.move_dir, DIR_LEFT);
  assert.equal(g.reverse_left, 0);
  assert.equal(g.score, 200 - REVERSE_COST_MIN);
  assert.equal(g.reverseDash(), false);
});

test("10. portal exit sliding into spike with active i-frames never tunnels past spike", () => {
  const g = new Game(777n);
  const gw = g.stage.width;
  g.stage.sentinels = [];
  g.stage.tiles.fill(TILE_EMPTY);
  for (let x = 0; x < gw; x++) {
    g.stage.tiles[cellIdx(gw, x, 0)] = TILE_WALL;
    g.stage.tiles[cellIdx(gw, x, g.stage.height - 1)] = TILE_WALL;
  }
  for (let y = 0; y < g.stage.height; y++) {
    g.stage.tiles[cellIdx(gw, 0, y)] = TILE_WALL;
    g.stage.tiles[cellIdx(gw, gw - 1, y)] = TILE_WALL;
  }
  const wa = cellIdx(gw, 2, 1);
  const wb = cellIdx(gw, 4, 1);
  g.stage.tiles[wa] = TILE_WARP_A;
  g.stage.tiles[wb] = TILE_WARP_B;
  g.stage.warp_a_idx = wa;
  g.stage.warp_b_idx = wb;
  g.stage.tiles[cellIdx(gw, 4, 2)] = TILE_SPIKE;
  g.cell_x = 1;
  g.cell_y = 1;
  g.player_x_milli = 1000;
  g.player_y_milli = 1000;
  g.hearts = 4;
  g.invuln_ms = 1100;
  g.has_shield = false;
  g.status = STATUS_PLAYING;

  g.swipe(DIR_RIGHT);
  for (let i = 0; i < 10; i++) g.step(30);
  assert.equal(g.cell_x, 4);
  assert.equal(g.cell_y, 1);
  assert.equal(g.is_moving, false);

  assert.ok(g.invuln_ms > 0);
  g.swipe(DIR_DOWN);
  for (let i = 0; i < 10; i++) g.step(30);
  assert.equal(g.status, STATUS_DYING);
  assert.equal(g.cell_y, 2);
  assert.equal(g.is_moving, false);
  assert.equal(g.hearts, 3);
});

test("11. silver and gold coins spawn deterministically and increment balance + SFX on pickup", () => {
  const st1 = generateStageWithDifficulty(1234n, 5, DIFF_HARD);
  const st2 = generateStageWithDifficulty(1234n, 5, DIFF_HARD);
  assert.deepEqual(st1.items, st2.items);
  const silverCount = st1.items.filter((it) => it === ITEM_COIN_SILVER).length;
  const goldCount = st1.items.filter((it) => it === ITEM_COIN_GOLD).length;
  assert.ok(silverCount >= 1);
  assert.ok(goldCount >= 1);

  const g = new Game(888n);
  const gw = g.stage.width;
  g.stage.sentinels = [];
  g.stage.tiles.fill(TILE_EMPTY);
  g.stage.items.fill(0);
  for (let x = 0; x < gw; x++) {
    g.stage.tiles[cellIdx(gw, x, 0)] = TILE_WALL;
    g.stage.tiles[cellIdx(gw, x, g.stage.height - 1)] = TILE_WALL;
  }
  for (let y = 0; y < g.stage.height; y++) {
    g.stage.tiles[cellIdx(gw, 0, y)] = TILE_WALL;
    g.stage.tiles[cellIdx(gw, gw - 1, y)] = TILE_WALL;
  }
  g.cell_x = 1;
  g.cell_y = 1;
  g.player_x_milli = 1000;
  g.player_y_milli = 1000;
  g.stage.items[cellIdx(gw, 2, 1)] = ITEM_COIN_SILVER;
  g.stage.items[cellIdx(gw, 3, 1)] = ITEM_COIN_GOLD;
  g.status = STATUS_PLAYING;

  g.swipe(DIR_RIGHT);
  for (let i = 0; i < 12; i++) g.step(30);
  assert.equal(g.silver_coins, 1);
  assert.equal(g.gold_coins, 1);
  assert.equal(g.stage.items[cellIdx(gw, 2, 1)], 0);
  assert.equal(g.stage.items[cellIdx(gw, 3, 1)], 0);
  assert.ok((g.sfx_flags & SFX_COIN_SILVER) !== 0);
  assert.ok((g.sfx_flags & SFX_COIN_GOLD) !== 0);
});

test("12. skin shop exposes 125 skins (25 basic + 100 sprite), valid 5x5 bounds & pricing tiers, purchase and equip", () => {
  const initial = normalizeWallet(null);
  assert.deepEqual(initial, { silver: 0, gold: 0, ownedSkins: [0], equippedSkin: 0 });
  assert.equal(SKINS.length, 125);
  const counts = { basic: 0, animals: 0, nature: 0, vikings: 0, rpg: 0 };
  for (const s of SKINS) {
    counts[s.category] += 1;
    if (s.id === 0) {
      assert.equal(s.currency, "free");
      assert.equal(s.price, 0);
      continue;
    }
    assert.ok(s.primary && s.primary.startsWith("#"));
    if (s.category === "basic") {
      assert.equal(s.sprite, undefined);
      if (s.currency === "silver") assert.ok(s.price >= 15 && s.price <= 35 && s.price % 5 === 0);
      else assert.ok(s.currency === "gold" && s.price >= 3 && s.price <= 7);
    } else {
      assert.ok(s.sprite);
      assert.equal(s.sprite.gridSize, 5);
      assert.ok(s.sprite.row >= 0 && s.sprite.row <= 4);
      assert.ok(s.sprite.col >= 0 && s.sprite.col <= 4);
      const cellNum = s.sprite.row * 5 + s.sprite.col + 1;
      assert.equal(s.sprite.path, `./public/skins/${s.category}/${cellNum}.png`);
      const isHigh = s.category === "vikings" || s.category === "rpg";
      if (s.currency === "silver") {
        assert.ok(s.price % 5 === 0);
        assert.ok(isHigh ? (s.price >= 60 && s.price <= 100) : (s.price >= 30 && s.price <= 60));
      } else {
        assert.equal(s.currency, "gold");
        assert.ok(isHigh ? (s.price >= 12 && s.price <= 20) : (s.price >= 6 && s.price <= 12));
      }
    }
  }
  assert.deepEqual(counts, { basic: 25, animals: 25, nature: 25, vikings: 25, rpg: 25 });

  // Insufficient silver
  const failSilver = purchaseSkin(initial, 1);
  assert.equal(failSilver.ok, false);
  assert.equal(failSilver.reason, "insufficient_funds");
  assert.deepEqual(failSilver.wallet.ownedSkins, [0]);

  // Equip unowned skin rejected
  const failEquip = equipSkin(initial, 1);
  assert.equal(failEquip.ok, false);
  assert.equal(failEquip.reason, "not_owned");

  // Purchase silver skin (15S) succeeds and auto-equips
  const funded = normalizeWallet({ silver: 80, gold: 25, ownedSkins: [0], equippedSkin: 0 });
  const buySilver = purchaseSkin(funded, 1);
  assert.equal(buySilver.ok, true);
  assert.equal(buySilver.wallet.silver, 65);
  assert.equal(buySilver.wallet.equippedSkin, 1);

  // Repurchasing already owned skin fails without deducting coins
  const buyAgain = purchaseSkin(buySilver.wallet, 1);
  assert.equal(buyAgain.ok, false);
  assert.equal(buyAgain.reason, "already_owned");

  // Purchase sprite skins: Animal #1 (id 25, 30S) and RPG #25 (id 124, 20G)
  const buyAnimal = purchaseSkin(buySilver.wallet, 25);
  assert.equal(buyAnimal.ok, true);
  assert.equal(buyAnimal.wallet.silver, 35);
  assert.equal(buyAnimal.wallet.equippedSkin, 25);

  const buyRpg = purchaseSkin(buyAnimal.wallet, 124);
  assert.equal(buyRpg.ok, true);
  assert.equal(buyRpg.wallet.gold, 5);
  assert.equal(buyRpg.wallet.equippedSkin, 124);

  // Equip back to starter skin
  const eqClassic = equipSkin(buyRpg.wallet, 0);
  assert.equal(eqClassic.ok, true);
  assert.equal(eqClassic.wallet.equippedSkin, 0);
});
