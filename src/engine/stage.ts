import { Rng, mixSeed } from "./rng.ts";

export const TILE_EMPTY = 0;
export const TILE_WALL = 1;
export const TILE_SPIKE = 2;
export const TILE_PORTAL = 3;
export const TILE_PULSE_SPIKE = 4;
export const TILE_WARP_A = 5;
export const TILE_WARP_B = 6;
export const TILE_WALL_BREAK = 7;
export const TILE_WALL_CRACK1 = 8;
export const TILE_WALL_REINF = 9;
export const TILE_WALL_REINF_CRACK = 10;

export const ITEM_NONE = 0;
export const ITEM_GEM = 1;
export const ITEM_CORE = 2;
export const ITEM_SHIELD = 3;
export const ITEM_RISK_CORE = 4;
export const ITEM_COIN_SILVER = 5;
export const ITEM_COIN_GOLD = 6;

export const DIR_UP = 0;
export const DIR_RIGHT = 1;
export const DIR_DOWN = 2;
export const DIR_LEFT = 3;

export const DIFF_BABY = 0;
export const DIFF_EASY = 1;
export const DIFF_HARD = 2;
export const DIFF_HELL = 3;

export const ENEMY_PATROL = 0;
export const ENEMY_CHARGER = 1;
export const ENEMY_ORBITER = 2;
export const ENEMY_HUNTER = 3;

export interface Sentinel {
  kind: number;
  axis: number;
  fixed: number;
  min_pos: number;
  max_pos: number;
  aux: number;
  x_milli: number;
  y_milli: number;
  vel_dir: number;
  speed_milli: number;
}

export interface StageData {
  width: number;
  height: number;
  tiles: number[];
  items: number[];
  start_x: number;
  start_y: number;
  portal_x: number;
  portal_y: number;
  warp_a_idx: number;
  warp_b_idx: number;
  cores_total: number;
  par_moves: number;
  theme: number;
  stage_num: number;
  difficulty: number;
  seed: bigint;
  sentinels: Sentinel[];
}

export interface ReachInfo {
  stop_dist: number[];
  touch_dist: number[];
  stop_count: number;
  touch_count: number;
  start_safe_dirs: number;
}

export interface HintResult {
  dir: number;
  target_x: number;
  target_y: number;
  steps_left: number;
}

export interface SolutionFootprint {
  horiz_rows: boolean[];
  vert_cols: boolean[];
  stops: boolean[];
  cells: boolean[];
  solved: boolean;
  total_steps: number;
}

export interface PortalFreeScc {
  stop: boolean[];
  touch: boolean[];
}

export function isWallTile(t: number): boolean {
  return t === TILE_WALL || (t >= TILE_WALL_BREAK && t <= TILE_WALL_REINF_CRACK);
}

export function isBreakableWall(t: number): boolean {
  return t >= TILE_WALL_BREAK && t <= TILE_WALL_REINF_CRACK;
}

export function isCoreItem(it: number): boolean {
  return it === ITEM_CORE || it === ITEM_RISK_CORE;
}

export function isBossStage(stageNum: number): boolean {
  return stageNum >= 5 && stageNum % 5 === 0;
}

export function clampDifficulty(d: number): number {
  if (d < DIFF_BABY) return DIFF_BABY;
  if (d > DIFF_HELL) return DIFF_HELL;
  return d;
}

/** Baby: 9x13, Easy: 11x15, Hard: 13x19, Hell: 15x21. */
export function gridDimsForDifficulty(diff: number): [number, number] {
  switch (clampDifficulty(diff)) {
    case 0: return [9, 13];
    case 1: return [11, 15];
    case 2: return [13, 19];
    default: return [15, 21];
  }
}

export function dirDx(d: number): number {
  return d === 1 ? 1 : d === 3 ? -1 : 0;
}

export function dirDy(d: number): number {
  return d === 0 ? -1 : d === 2 ? 1 : 0;
}

export function cellIdx(gw: number, x: number, y: number): number {
  return y * gw + x;
}

export function idxX(gw: number, idx: number): number {
  return idx % gw;
}

export function idxY(gw: number, idx: number): number {
  return Math.trunc(idx / gw);
}

export function inBounds(gw: number, gh: number, x: number, y: number): boolean {
  return x >= 0 && x < gw && y >= 0 && y < gh;
}

export function absI32(v: number): number {
  return v < 0 ? -v : v;
}

export function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return absI32(ax - bx) + absI32(ay - by);
}

function findTile(tiles: number[], target: number): number {
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === target) return i;
  }
  return -1;
}

/** Exact slide-graph BFS solver from (sx, sy) on a gw x gh board. */
export function solveReachability(tiles: number[], gw: number, gh: number, sx: number, sy: number): ReachInfo {
  const cells = gw * gh;
  const stop_dist = new Array<number>(cells).fill(-1);
  const touch_dist = new Array<number>(cells).fill(-1);
  const queue: number[] = [];
  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);

  const start_i = cellIdx(gw, sx, sy);
  if (isWallTile(tiles[start_i]) || tiles[start_i] === TILE_SPIKE) {
    return { stop_dist, touch_dist, stop_count: 0, touch_count: 0, start_safe_dirs: 0 };
  }

  stop_dist[start_i] = 0;
  touch_dist[start_i] = 0;
  queue.push(start_i);

  let head = 0;
  let start_safe_dirs = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const cx = idxX(gw, cur);
    const cy = idxY(gw, cur);
    const dist = stop_dist[cur];

    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let deadly = false;
      const path: number[] = [];

      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        if (t === TILE_SPIKE) {
          deadly = true;
          break;
        }
        x = nx;
        y = ny;
        moved = true;
        path.push(ni);
        if (t === TILE_WARP_A && warp_b >= 0) {
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          path.push(warp_b);
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          path.push(warp_a);
          break;
        }
      }

      if (!deadly && moved) {
        if (cur === start_i) start_safe_dirs += 1;
        const next_d = dist + 1;
        for (let k = 0; k < path.length; k++) {
          const pi = path[k];
          if (touch_dist[pi] < 0 || next_d < touch_dist[pi]) {
            touch_dist[pi] = next_d;
          }
        }
        const end_i = cellIdx(gw, x, y);
        if (stop_dist[end_i] < 0) {
          stop_dist[end_i] = next_d;
          queue.push(end_i);
        }
      }
    }
  }

  let stop_count = 0;
  let touch_count = 0;
  for (let i = 0; i < cells; i++) {
    if (stop_dist[i] >= 0) stop_count += 1;
    if (touch_dist[i] >= 0) touch_count += 1;
  }

  return { stop_dist, touch_dist, stop_count, touch_count, start_safe_dirs };
}

/** Ensures overall open-floor reachability and >=42% reachability in every quadrant. */
export function hasFullArenaCoverage(tiles: number[], reach: ReachInfo, gw: number, gh: number, diff: number): boolean {
  let open_floor = 0;
  let o_tl = 0, o_tr = 0, o_bl = 0, o_br = 0;
  let q_tl = 0, q_tr = 0, q_bl = 0, q_br = 0;
  const mid_x = Math.trunc(gw / 2);
  const mid_y = Math.trunc(gh / 2);

  for (let yi = 1; yi < gh - 1; yi++) {
    for (let xi = 1; xi < gw - 1; xi++) {
      const idx = cellIdx(gw, xi, yi);
      const tc = tiles[idx];
      const is_open = tc !== TILE_WALL && tc < TILE_WALL_BREAK;
      const is_reach = reach.touch_dist[idx] >= 0;
      if (is_open) open_floor += 1;
      if (xi < mid_x) {
        if (yi < mid_y) {
          if (is_open) o_tl += 1;
          if (is_reach) q_tl += 1;
        } else {
          if (is_open) o_bl += 1;
          if (is_reach) q_bl += 1;
        }
      } else {
        if (yi < mid_y) {
          if (is_open) o_tr += 1;
          if (is_reach) q_tr += 1;
        } else {
          if (is_open) o_br += 1;
          if (is_reach) q_br += 1;
        }
      }
    }
  }
  if (open_floor <= 0) return false;
  const cd = clampDifficulty(diff);
  const min_pct = cd === 0 ? 64 : cd === 1 ? 62 : cd === 2 ? 58 : 56;
  if (reach.touch_count * 100 < open_floor * min_pct) return false;

  const min_quad = cd === 0 ? 5 : cd === 1 ? 8 : cd === 2 ? 13 : 18;
  if (q_tl < min_quad || q_tr < min_quad || q_bl < min_quad || q_br < min_quad) return false;
  if (o_tl > 0 && q_tl * 100 < o_tl * 42) return false;
  if (o_tr > 0 && q_tr * 100 < o_tr * 42) return false;
  if (o_bl > 0 && q_bl * 100 < o_bl * 42) return false;
  if (o_br > 0 && q_br * 100 < o_br * 42) return false;
  return true;
}

/** Reverse-graph BFS verifying no reachable stopping tile is a one-way dead-end trap. */
export function hasDeadEndTrap(tiles: number[], gw: number, gh: number, sx: number, sy: number): boolean {
  const cells = gw * gh;
  const reach = solveReachability(tiles, gw, gh, sx, sy);
  const start_i = cellIdx(gw, sx, sy);
  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);

  const rev_head = new Array<number>(cells).fill(-1);
  const rev_src: number[] = [];
  const rev_next: number[] = [];
  const out_deg = new Array<number>(cells).fill(0);

  for (let i = 0; i < cells; i++) {
    if (reach.stop_dist[i] < 0) continue;
    const cx = idxX(gw, i);
    const cy = idxY(gw, i);
    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let deadly = false;
      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        if (t === TILE_SPIKE) {
          deadly = true;
          break;
        }
        x = nx;
        y = ny;
        moved = true;
        if (t === TILE_WARP_A && warp_b >= 0) {
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          break;
        }
      }
      if (!deadly && moved) {
        out_deg[i] += 1;
        const dst = cellIdx(gw, x, y);
        const ei = rev_src.length;
        rev_src.push(i);
        rev_next.push(rev_head[dst]);
        rev_head[dst] = ei;
      }
    }
    if (out_deg[i] === 0) return true;
  }

  const can_return = new Array<boolean>(cells).fill(false);
  const q: number[] = [start_i];
  can_return[start_i] = true;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    let e = rev_head[cur];
    while (e >= 0) {
      const pred = rev_src[e];
      if (!can_return[pred]) {
        can_return[pred] = true;
        q.push(pred);
      }
      e = rev_next[e];
    }
  }

  for (let i = 0; i < cells; i++) {
    if (reach.stop_dist[i] >= 0 && !can_return[i]) return true;
  }
  return false;
}

/** Portal-free strongly connected component of (sx, sy) when (px, py) is forbidden. */
export function solvePortalFreeScc(
  tiles: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number
): PortalFreeScc {
  const cells = gw * gh;
  const scc_touch = new Array<boolean>(cells).fill(false);
  const can_ret = new Array<boolean>(cells).fill(false);
  const start_i = cellIdx(gw, sx, sy);
  const portal_i = cellIdx(gw, px, py);
  if (start_i === portal_i || isWallTile(tiles[start_i]) || tiles[start_i] === TILE_SPIKE) {
    return { stop: can_ret, touch: scc_touch };
  }

  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);

  const fwd = new Array<boolean>(cells).fill(false);
  const q: number[] = [start_i];
  const rev_head = new Array<number>(cells).fill(-1);
  const rev_next: number[] = [];
  const edge_src: number[] = [];
  const edge_dst: number[] = [];
  const edge_dir: number[] = [];

  fwd[start_i] = true;

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cx = idxX(gw, cur);
    const cy = idxY(gw, cur);

    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let forbidden = false;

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
        if (t === TILE_WARP_A && warp_b >= 0) {
          if (warp_b === portal_i) {
            forbidden = true;
            break;
          }
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          if (warp_a === portal_i) {
            forbidden = true;
            break;
          }
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          break;
        }
      }

      if (!forbidden && moved) {
        const end_i = cellIdx(gw, x, y);
        const ei = edge_src.length;
        edge_src.push(cur);
        edge_dst.push(end_i);
        edge_dir.push(dir);
        rev_next.push(rev_head[end_i]);
        rev_head[end_i] = ei;
        if (!fwd[end_i]) {
          fwd[end_i] = true;
          q.push(end_i);
        }
      }
    }
  }

  const rq: number[] = [start_i];
  can_ret[start_i] = true;
  let rhead = 0;
  while (rhead < rq.length) {
    const cur = rq[rhead++];
    let e = rev_head[cur];
    while (e >= 0) {
      const pred = edge_src[e];
      if (!can_ret[pred]) {
        can_ret[pred] = true;
        rq.push(pred);
      }
      e = rev_next[e];
    }
  }

  scc_touch[start_i] = true;
  for (let e = 0; e < edge_src.length; e++) {
    const u = edge_src[e];
    const v = edge_dst[e];
    if (can_ret[u] && can_ret[v]) {
      const dir = edge_dir[e];
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = idxX(gw, u);
      let y = idxY(gw, u);
      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        x = nx;
        y = ny;
        scc_touch[ni] = true;
        if (t === TILE_WARP_A && warp_b >= 0) {
          scc_touch[warp_b] = true;
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          scc_touch[warp_a] = true;
          break;
        }
      }
    }
  }

  return { stop: can_ret, touch: scc_touch };
}

function solveNearestCoreHint(
  tiles: number[],
  items: number[],
  gw: number,
  gh: number,
  cx_start: number,
  cy_start: number,
  core_count: number
): HintResult {
  const cells = gw * gh;
  const no_hint: HintResult = { dir: -1, target_x: cx_start, target_y: cy_start, steps_left: -1 };
  const start_i = cellIdx(gw, cx_start, cy_start);
  if (isWallTile(tiles[start_i]) || tiles[start_i] === TILE_SPIKE) return no_hint;

  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);
  const dist = new Array<number>(cells).fill(-1);
  const first_dir = new Array<number>(cells).fill(-1);
  const first_target = new Array<number>(cells).fill(-1);
  dist[start_i] = 0;
  const queue: number[] = [start_i];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const d_cur = dist[cur];
    const cx = idxX(gw, cur);
    const cy = idxY(gw, cur);
    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let deadly = false;
      let hit_core = false;
      let stop_visual_x = cx;
      let stop_visual_y = cy;

      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        if (t === TILE_SPIKE) {
          deadly = true;
          break;
        }
        x = nx;
        y = ny;
        stop_visual_x = nx;
        stop_visual_y = ny;
        moved = true;
        if (isCoreItem(items[ni])) hit_core = true;
        if (t === TILE_WARP_A && warp_b >= 0) {
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          if (isCoreItem(items[warp_b])) hit_core = true;
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          if (isCoreItem(items[warp_a])) hit_core = true;
          break;
        }
      }

      if (!deadly && moved) {
        const f_dir = d_cur === 0 ? dir : first_dir[cur];
        const f_tgt = d_cur === 0 ? cellIdx(gw, stop_visual_x, stop_visual_y) : first_target[cur];
        if (hit_core) {
          return {
            dir: f_dir,
            target_x: idxX(gw, f_tgt),
            target_y: idxY(gw, f_tgt),
            steps_left: d_cur + core_count,
          };
        }
        const end_cell = cellIdx(gw, x, y);
        if (dist[end_cell] < 0) {
          dist[end_cell] = d_cur + 1;
          first_dir[end_cell] = f_dir;
          first_target[end_cell] = f_tgt;
          queue.push(end_cell);
        }
      }
    }
  }
  return no_hint;
}

/** Live BFS Tip Engine: exact state-space BFS (<=5 cores) or nearest-core BFS (>5 cores). */
export function solveNextHint(
  tiles: number[],
  items: number[],
  gw: number,
  gh: number,
  cx_start: number,
  cy_start: number,
  px: number,
  py: number,
  portal_open: boolean
): HintResult {
  const cells = gw * gh;
  const no_hint: HintResult = { dir: -1, target_x: cx_start, target_y: cy_start, steps_left: -1 };
  let total_cores = 0;
  if (!portal_open) {
    for (let i = 0; i < cells; i++) {
      if (isCoreItem(items[i])) total_cores += 1;
    }
  }
  if (total_cores > 5) {
    return solveNearestCoreHint(tiles, items, gw, gh, cx_start, cy_start, total_cores);
  }

  const core_bit = new Array<number>(cells).fill(0);
  let core_count = 0;
  if (!portal_open) {
    for (let i = 0; i < cells; i++) {
      if (isCoreItem(items[i]) && core_count < 5) {
        core_bit[i] = 1 << core_count;
        core_count += 1;
      }
    }
  }

  const full_mask = core_count > 0 ? (1 << core_count) - 1 : 0;
  const mask_states = core_count > 0 ? 1 << core_count : 1;
  const total_states = cells * mask_states;
  const dist = new Int32Array(total_states).fill(-1);
  const first_dir = new Int8Array(total_states).fill(-1);
  const first_target = new Int32Array(total_states).fill(-1);
  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);
  const portal_i = cellIdx(gw, px, py);

  const start_i = cellIdx(gw, cx_start, cy_start);
  if (isWallTile(tiles[start_i]) || tiles[start_i] === TILE_SPIKE) return no_hint;
  const start_mask = core_bit[start_i];
  if (start_i === portal_i && start_mask === full_mask) {
    return { dir: -1, target_x: px, target_y: py, steps_left: 0 };
  }

  const start_state = start_i * mask_states + start_mask;
  dist[start_state] = 0;
  const queue: number[] = [start_state];

  let head = 0;
  while (head < queue.length) {
    const state = queue[head++];
    const d_cur = dist[state];
    const cell = Math.trunc(state / mask_states);
    const mask = state % mask_states;
    const cx = idxX(gw, cell);
    const cy = idxY(gw, cell);

    for (let dir = 0; dir < 4; dir++) {
      const dx = dirDx(dir);
      const dy = dirDy(dir);
      let x = cx;
      let y = cy;
      let moved = false;
      let deadly = false;
      let nmask = mask;
      let won = false;
      let stop_visual_x = cx;
      let stop_visual_y = cy;

      while (true) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(gw, gh, nx, ny)) break;
        const ni = cellIdx(gw, nx, ny);
        const t = tiles[ni];
        if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
        if (t === TILE_SPIKE) {
          deadly = true;
          break;
        }
        x = nx;
        y = ny;
        stop_visual_x = nx;
        stop_visual_y = ny;
        moved = true;
        nmask |= core_bit[ni];
        if (ni === portal_i && nmask === full_mask) {
          won = true;
          break;
        }
        if (t === TILE_WARP_A && warp_b >= 0) {
          x = idxX(gw, warp_b);
          y = idxY(gw, warp_b);
          nmask |= core_bit[warp_b];
          if (warp_b === portal_i && nmask === full_mask) won = true;
          break;
        }
        if (t === TILE_WARP_B && warp_a >= 0) {
          x = idxX(gw, warp_a);
          y = idxY(gw, warp_a);
          nmask |= core_bit[warp_a];
          if (warp_a === portal_i && nmask === full_mask) won = true;
          break;
        }
      }

      if (!deadly && moved) {
        const f_dir = d_cur === 0 ? dir : first_dir[state];
        const f_tgt = d_cur === 0 ? cellIdx(gw, stop_visual_x, stop_visual_y) : first_target[state];
        if (won) {
          return {
            dir: f_dir,
            target_x: idxX(gw, f_tgt),
            target_y: idxY(gw, f_tgt),
            steps_left: d_cur + 1,
          };
        }
        const end_cell = cellIdx(gw, x, y);
        const next_state = end_cell * mask_states + nmask;
        if (dist[next_state] < 0) {
          dist[next_state] = d_cur + 1;
          first_dir[next_state] = f_dir;
          first_target[next_state] = f_tgt;
          queue.push(next_state);
        }
      }
    }
  }
  return no_hint;
}

export function solveFullStagePar(
  tiles: number[],
  items: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number
): number {
  const cells = gw * gh;
  let total_cores = 0;
  for (let i = 0; i < cells; i++) {
    if (isCoreItem(items[i])) total_cores += 1;
  }
  if (total_cores <= 5) {
    return solveNextHint(tiles, items, gw, gh, sx, sy, px, py, false).steps_left;
  }
  const fp = traceSolutionFootprint(tiles, items, gw, gh, sx, sy, px, py);
  return fp.solved ? fp.total_steps : -1;
}

export function traceSolutionFootprint(
  tiles: number[],
  items: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number
): SolutionFootprint {
  const cells_u = gw * gh;
  const horiz_rows = new Array<boolean>(gh).fill(false);
  const vert_cols = new Array<boolean>(gw).fill(false);
  const stops = new Array<boolean>(cells_u).fill(false);
  const cells = new Array<boolean>(cells_u).fill(false);
  const sim_items = items.slice();
  let cores_rem = 0;
  for (let i = 0; i < cells_u; i++) {
    if (isCoreItem(sim_items[i])) cores_rem += 1;
  }
  const warp_a = findTile(tiles, TILE_WARP_A);
  const warp_b = findTile(tiles, TILE_WARP_B);
  const portal_i = cellIdx(gw, px, py);

  let cx = sx;
  let cy = sy;
  let solved = false;
  let total_steps = 0;
  stops[cellIdx(gw, cx, cy)] = true;
  cells[cellIdx(gw, cx, cy)] = true;

  for (let iter = 0; iter < 48; iter++) {
    const h = solveNextHint(tiles, sim_items, gw, gh, cx, cy, px, py, cores_rem <= 0);
    if (h.dir < 0) break;
    total_steps += 1;
    const dx = dirDx(h.dir);
    const dy = dirDy(h.dir);
    if (dx !== 0) horiz_rows[cy] = true;
    else vert_cols[cx] = true;

    while (true) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(gw, gh, nx, ny)) break;
      const ni = cellIdx(gw, nx, ny);
      const t = tiles[ni];
      if (t === TILE_WALL || t >= TILE_WALL_BREAK) break;
      cx = nx;
      cy = ny;
      cells[ni] = true;
      if (isCoreItem(sim_items[ni])) {
        sim_items[ni] = ITEM_NONE;
        cores_rem -= 1;
      }
      if (ni === portal_i && cores_rem <= 0) {
        stops[ni] = true;
        solved = true;
        break;
      }
      if (t === TILE_WARP_A && warp_b >= 0) {
        cx = idxX(gw, warp_b);
        cy = idxY(gw, warp_b);
        cells[warp_b] = true;
        if (isCoreItem(sim_items[warp_b])) {
          sim_items[warp_b] = ITEM_NONE;
          cores_rem -= 1;
        }
        if (warp_b === portal_i && cores_rem <= 0) solved = true;
        break;
      }
      if (t === TILE_WARP_B && warp_a >= 0) {
        cx = idxX(gw, warp_a);
        cy = idxY(gw, warp_a);
        cells[warp_a] = true;
        if (isCoreItem(sim_items[warp_a])) {
          sim_items[warp_a] = ITEM_NONE;
          cores_rem -= 1;
        }
        if (warp_a === portal_i && cores_rem <= 0) solved = true;
        break;
      }
    }
    stops[cellIdx(gw, cx, cy)] = true;
    if (solved) break;
  }

  return { horiz_rows, vert_cols, stops, cells, solved, total_steps };
}

function makeEmptyBordered(gw: number, gh: number): number[] {
  const tiles = new Array<number>(gw * gh).fill(TILE_EMPTY);
  for (let x = 0; x < gw; x++) {
    tiles[cellIdx(gw, x, 0)] = TILE_WALL;
    tiles[cellIdx(gw, x, gh - 1)] = TILE_WALL;
  }
  for (let y = 0; y < gh; y++) {
    tiles[cellIdx(gw, 0, y)] = TILE_WALL;
    tiles[cellIdx(gw, gw - 1, y)] = TILE_WALL;
  }
  return tiles;
}

function scaleCount(base: number, gw: number, gh: number): number {
  const int_area = (gw - 2) * (gh - 2);
  const scaled = Math.trunc((base * int_area) / 77);
  return scaled < base ? base : scaled;
}

function buildStylePillars(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const lo = scaleCount(13, gw, gh);
  const hi = scaleCount(20, gw, gh);
  const count = rng.nextRangeI32(lo, hi + 1);
  for (let i = 0; i < count; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
    if (rng.chance(30)) {
      const d = rng.nextRangeI32(0, 4);
      const nx = x + dirDx(d);
      const ny = y + dirDy(d);
      if (nx >= 1 && nx < gw - 1 && ny >= 1 && ny < gh - 1) {
        tiles[cellIdx(gw, nx, ny)] = TILE_WALL;
      }
    }
  }
}

function buildStyleChambers(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const num_walls = gh >= 20 ? 4 : gh >= 17 ? 3 : 2;
  const band = Math.trunc((gh - 3) / (num_walls + 1));
  const mid = Math.trunc(gw / 2);
  for (let w = 0; w < num_walls; w++) {
    const base_y = 2 + (w + 1) * band;
    const y = base_y + rng.nextRangeI32(-1, 2);
    if (y >= 2 && y < gh - 2) {
      for (let x = 1; x < gw - 1; x++) tiles[cellIdx(gw, x, y)] = TILE_WALL;
      tiles[cellIdx(gw, rng.nextRangeI32(1, mid), y)] = TILE_EMPTY;
      tiles[cellIdx(gw, rng.nextRangeI32(mid, gw - 1), y)] = TILE_EMPTY;
      tiles[cellIdx(gw, rng.nextRangeI32(1, gw - 1), y)] = TILE_EMPTY;
      if (gw >= 13) tiles[cellIdx(gw, rng.nextRangeI32(1, gw - 1), y)] = TILE_EMPTY;
    }
  }
  const extras = rng.nextRangeI32(scaleCount(7, gw, gh), scaleCount(12, gw, gh) + 1);
  for (let i = 0; i < extras; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
}

function buildStyleRing(tiles: number[], gw: number, gh: number, rng: Rng): void {
  for (let xi = 2; xi < gw - 2; xi++) {
    if (rng.chance(60)) tiles[cellIdx(gw, xi, 3)] = TILE_WALL;
    if (rng.chance(60)) tiles[cellIdx(gw, xi, gh - 4)] = TILE_WALL;
  }
  for (let yi = 4; yi < gh - 4; yi++) {
    if (rng.chance(52)) tiles[cellIdx(gw, 2, yi)] = TILE_WALL;
    if (rng.chance(52)) tiles[cellIdx(gw, gw - 3, yi)] = TILE_WALL;
  }
  if (gw >= 13 && gh >= 17) {
    for (let xi = 4; xi < gw - 4; xi++) {
      if (rng.chance(55)) tiles[cellIdx(gw, xi, 6)] = TILE_WALL;
      if (rng.chance(55)) tiles[cellIdx(gw, xi, gh - 7)] = TILE_WALL;
    }
    for (let yi = 7; yi < gh - 7; yi++) {
      if (rng.chance(50)) tiles[cellIdx(gw, 4, yi)] = TILE_WALL;
      if (rng.chance(50)) tiles[cellIdx(gw, gw - 5, yi)] = TILE_WALL;
    }
  }
  const extras = rng.nextRangeI32(scaleCount(6, gw, gh), scaleCount(11, gw, gh) + 1);
  for (let i = 0; i < extras; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
}

function buildStyleCavern(tiles: number[], gw: number, gh: number, rng: Rng): void {
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
  let cx = Math.trunc(gw / 2);
  let cy = Math.trunc(gh / 2);
  tiles[cellIdx(gw, cx, cy)] = TILE_EMPTY;
  const walks = scaleCount(42, gw, gh);
  const max_run = gw >= 13 ? 9 : 6;
  for (let i = 0; i < walks; i++) {
    const d = rng.nextRangeI32(0, 4);
    const dx = dirDx(d);
    const dy = dirDy(d);
    const len = rng.nextRangeI32(2, max_run);
    for (let k = 0; k < len; k++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 1 && nx < gw - 1 && ny >= 1 && ny < gh - 1) {
        cx = nx;
        cy = ny;
        tiles[cellIdx(gw, cx, cy)] = TILE_EMPTY;
      } else {
        break;
      }
    }
  }
  const clear_dots = scaleCount(12, gw, gh);
  for (let i = 0; i < clear_dots; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_EMPTY;
  }
}

function buildStyleStaircase(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const flip = rng.chance(50);
  const offset = rng.nextRangeI32(0, 4);
  const steps = Math.trunc((gh - 3) / 2);
  const span = gw - 3;
  for (let s = 0; s < steps; s++) {
    const x = flip ? gw - 2 - ((s + offset) % span) : 1 + ((s + offset) % span);
    const y = 2 + s * 2;
    if (x >= 1 && x < gw - 1 && y >= 1 && y < gh - 1) {
      tiles[cellIdx(gw, x, y)] = TILE_WALL;
      if (rng.chance(55)) {
        const x2 = x + 1 < gw - 1 ? x + 1 : x - 1;
        tiles[cellIdx(gw, x2, y)] = TILE_WALL;
      }
    }
  }
  const extras = rng.nextRangeI32(scaleCount(6, gw, gh), scaleCount(12, gw, gh) + 1);
  for (let i = 0; i < extras; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
}

function buildStyleQuadrants(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const mx = rng.nextRangeI32(Math.trunc(gw / 3), Math.trunc((gw * 2) / 3) + 1);
  const my = rng.nextRangeI32(Math.trunc(gh / 3), Math.trunc((gh * 2) / 3) + 1);
  for (let x = 1; x < gw - 1; x++) tiles[cellIdx(gw, x, my)] = TILE_WALL;
  for (let y = 1; y < gh - 1; y++) tiles[cellIdx(gw, mx, y)] = TILE_WALL;
  const gates = gw >= 13 ? 2 : 1;
  for (let g = 0; g < gates; g++) {
    if (mx > 1) tiles[cellIdx(gw, rng.nextRangeI32(1, mx), my)] = TILE_EMPTY;
    if (mx + 1 < gw - 1) tiles[cellIdx(gw, rng.nextRangeI32(mx + 1, gw - 1), my)] = TILE_EMPTY;
    if (my > 1) tiles[cellIdx(gw, mx, rng.nextRangeI32(1, my))] = TILE_EMPTY;
    if (my + 1 < gh - 1) tiles[cellIdx(gw, mx, rng.nextRangeI32(my + 1, gh - 1))] = TILE_EMPTY;
  }
  if (rng.chance(50)) tiles[cellIdx(gw, mx, my)] = TILE_EMPTY;
  const extras = rng.nextRangeI32(scaleCount(5, gw, gh), scaleCount(10, gw, gh) + 1);
  for (let i = 0; i < extras; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
}

function buildStyleSlalom(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const start_left = rng.chance(50);
  let y = 3;
  let r = 0;
  while (y < gh - 2) {
    const from_left = r % 2 === 0 ? start_left : !start_left;
    const min_len = Math.trunc((gw - 2) / 2);
    const max_len = gw - 3;
    const len = rng.nextRangeI32(min_len, max_len + 1);
    for (let k = 0; k < len; k++) {
      const x = from_left ? 1 + k : gw - 2 - k;
      if (x >= 1 && x < gw - 1) tiles[cellIdx(gw, x, y)] = TILE_WALL;
    }
    if (rng.chance(55)) {
      const gx = rng.nextRangeI32(2, gw - 2);
      tiles[cellIdx(gw, gx, y)] = TILE_EMPTY;
    }
    y += 3;
    r += 1;
  }
  const extras = rng.nextRangeI32(scaleCount(5, gw, gh), scaleCount(10, gw, gh) + 1);
  for (let i = 0; i < extras; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y2 = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y2)] = TILE_WALL;
  }
}

function buildStyleIslands(tiles: number[], gw: number, gh: number, rng: Rng): void {
  const sym = rng.chance(60);
  const lo = scaleCount(5, gw, gh);
  const hi = scaleCount(9, gw, gh);
  const islands = rng.nextRangeI32(lo, hi + 1);
  for (let i = 0; i < islands; i++) {
    const x = rng.nextRangeI32(2, gw - 2);
    const y = rng.nextRangeI32(2, gh - 2);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
    const horiz = rng.chance(50);
    if (horiz && x + 1 < gw - 1) {
      tiles[cellIdx(gw, x + 1, y)] = TILE_WALL;
    } else if (!horiz && y + 1 < gh - 1) {
      tiles[cellIdx(gw, x, y + 1)] = TILE_WALL;
    }
    if (sym) {
      const mx = gw - 1 - x;
      if (mx >= 1 && mx < gw - 1) tiles[cellIdx(gw, mx, y)] = TILE_WALL;
    }
  }
  const asym = scaleCount(3, gw, gh);
  for (let i = 0; i < asym; i++) {
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    tiles[cellIdx(gw, x, y)] = TILE_WALL;
  }
}

function pickStart(tiles: number[], gw: number, gh: number, rng: Rng): [number, number] {
  const y_lo = Math.trunc((gh * 60) / 100);
  const candidates: number[] = [];
  for (let y = y_lo; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const idx = cellIdx(gw, x, y);
      if (tiles[idx] === TILE_EMPTY) candidates.push(idx);
    }
  }
  if (candidates.length > 0) {
    const chosen = candidates[rng.nextBelow(candidates.length)];
    return [idxX(gw, chosen), idxY(gw, chosen)];
  }
  const cells = gw * gh;
  for (let i = 0; i < cells; i++) {
    if (tiles[i] === TILE_EMPTY) return [idxX(gw, i), idxY(gw, i)];
  }
  return [Math.trunc(gw / 2), gh - 2];
}

function minTouchForDiff(diff: number): number {
  return diff === 0 ? 28 : diff === 1 ? 46 : diff === 2 ? 78 : 112;
}

function minStopForDiff(diff: number): number {
  return diff === 0 ? 9 : diff === 1 ? 13 : diff === 2 ? 18 : 22;
}

function allSpikesBorderReachable(tiles: number[], reach: ReachInfo, gw: number, gh: number): boolean {
  for (let yi = 1; yi < gh - 1; yi++) {
    for (let xi = 1; xi < gw - 1; xi++) {
      if (tiles[cellIdx(gw, xi, yi)] === TILE_SPIKE) {
        let adj = false;
        for (let d = 0; d < 4; d++) {
          const nx = xi + dirDx(d);
          const ny = yi + dirDy(d);
          if (inBounds(gw, gh, nx, ny) && reach.touch_dist[cellIdx(gw, nx, ny)] >= 0) {
            adj = true;
            break;
          }
        }
        if (!adj) return false;
      }
    }
  }
  return true;
}

function placeSpikes(
  tiles: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  stage_num: number,
  difficulty: number,
  rng: Rng
): void {
  const target_spikes =
    difficulty === 0
      ? 0
      : difficulty === 1
        ? stage_num <= 2 ? 1 : stage_num <= 5 ? 2 : 3
        : difficulty === 2
          ? stage_num <= 2 ? 3 : stage_num <= 5 ? 4 : 5
          : stage_num <= 1 ? 5 : stage_num <= 3 ? 6 : 8;
  if (target_spikes <= 0) return;

  const init_reach = solveReachability(tiles, gw, gh, sx, sy);
  const min_t = minTouchForDiff(difficulty);
  const min_s = minStopForDiff(difficulty);
  let placed = 0;
  for (let attempt = 0; attempt < 72; attempt++) {
    if (placed >= target_spikes) break;
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    if (manhattan(x, y, sx, sy) <= 2) continue;
    const idx = cellIdx(gw, x, y);
    if (tiles[idx] !== TILE_EMPTY || init_reach.touch_dist[idx] < 1) continue;

    tiles[idx] = TILE_SPIKE;
    const reach = solveReachability(tiles, gw, gh, sx, sy);
    if (
      reach.start_safe_dirs >= 2 &&
      reach.touch_count >= min_t &&
      reach.stop_count >= min_s &&
      hasFullArenaCoverage(tiles, reach, gw, gh, difficulty) &&
      allSpikesBorderReachable(tiles, reach, gw, gh) &&
      !hasDeadEndTrap(tiles, gw, gh, sx, sy)
    ) {
      placed += 1;
    } else {
      tiles[idx] = TILE_EMPTY;
    }
  }
}

function placeWarps(
  tiles: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  stage_num: number,
  difficulty: number,
  rng: Rng
): [number, number] {
  const min_stage = difficulty === 0 ? 999 : difficulty === 1 ? 3 : difficulty === 2 ? 2 : 1;
  const warp_pct = difficulty === 0 ? 0 : difficulty === 1 ? 50 : difficulty === 2 ? 70 : 80;
  if (stage_num < min_stage || !rng.chance(warp_pct)) return [-1, -1];

  const cells = gw * gh;
  const min_t = minTouchForDiff(difficulty);
  const min_s = minStopForDiff(difficulty);
  const reach = solveReachability(tiles, gw, gh, sx, sy);
  const candidates: number[] = [];
  const start_i = cellIdx(gw, sx, sy);
  for (let i = 0; i < cells; i++) {
    if (i !== start_i && tiles[i] === TILE_EMPTY && reach.stop_dist[i] >= 1) candidates.push(i);
  }
  if (candidates.length < 4) return [-1, -1];

  const min_sep = 5 + difficulty;
  for (let attempt = 0; attempt < 16; attempt++) {
    const a = candidates[rng.nextBelow(candidates.length)];
    const b = candidates[rng.nextBelow(candidates.length)];
    if (a === b) continue;
    if (manhattan(idxX(gw, a), idxY(gw, a), idxX(gw, b), idxY(gw, b)) < min_sep) continue;

    tiles[a] = TILE_WARP_A;
    tiles[b] = TILE_WARP_B;
    const check = solveReachability(tiles, gw, gh, sx, sy);
    if (
      check.start_safe_dirs >= 2 &&
      check.touch_count >= min_t &&
      check.stop_count >= min_s &&
      hasFullArenaCoverage(tiles, check, gw, gh, difficulty) &&
      allSpikesBorderReachable(tiles, check, gw, gh) &&
      !hasDeadEndTrap(tiles, gw, gh, sx, sy)
    ) {
      return [a, b];
    }
    tiles[a] = TILE_EMPTY;
    tiles[b] = TILE_EMPTY;
  }
  return [-1, -1];
}

function placePulseSpikes(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  stage_num: number,
  difficulty: number,
  rng: Rng
): void {
  const target =
    difficulty === 0
      ? 0
      : difficulty === 1
        ? stage_num < 3 ? 0 : 1
        : difficulty === 2
          ? stage_num <= 2 ? 2 : 3
          : stage_num <= 2 ? 3 : 5;
  if (target <= 0) return;

  const reach = solveReachability(tiles, gw, gh, sx, sy);
  let placed = 0;
  for (let attempt = 0; attempt < 56; attempt++) {
    if (placed >= target) break;
    const x = rng.nextRangeI32(1, gw - 1);
    const y = rng.nextRangeI32(1, gh - 1);
    if ((x === sx && y === sy) || (x === px && y === py)) continue;
    if (manhattan(x, y, sx, sy) <= 2 || manhattan(x, y, px, py) <= 1) continue;
    const idx = cellIdx(gw, x, y);
    if (fp.stops[idx] || items[idx] === ITEM_CORE) continue;
    if (tiles[idx] === TILE_EMPTY && reach.touch_dist[idx] >= 1) {
      tiles[idx] = TILE_PULSE_SPIKE;
      placed += 1;
    }
  }
}

function isSentinelClear(t: number): boolean {
  return t === TILE_EMPTY || t === TILE_PULSE_SPIKE;
}

function sentinelLaneTaken(sentinels: Sentinel[], axis: number, fixed: number): boolean {
  for (let i = 0; i < sentinels.length; i++) {
    const s = sentinels[i];
    if ((s.kind === ENEMY_PATROL || s.kind === ENEMY_CHARGER) && s.axis === axis && s.fixed === fixed) {
      return true;
    }
  }
  return false;
}

function trySpawnLaneEnemy(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  kind: number,
  speed: number,
  existing: Sentinel[],
  rng: Rng
): Sentinel | null {
  for (let attempt = 0; attempt < 56; attempt++) {
    const axis = rng.nextRangeI32(0, 2);
    if (axis === 0) {
      const y = rng.nextRangeI32(1, gh - 1);
      if (fp.horiz_rows[y] || absI32(y - sy) <= 1 || absI32(y - py) <= 1) continue;
      const start_x = rng.nextRangeI32(2, gw - 2);
      let left = start_x;
      let right = start_x;
      if (!isSentinelClear(tiles[cellIdx(gw, start_x, y)])) continue;
      while (left > 1 && isSentinelClear(tiles[cellIdx(gw, left - 1, y)])) left -= 1;
      while (right < gw - 2 && isSentinelClear(tiles[cellIdx(gw, right + 1, y)])) right += 1;
      if (right - left < 4) continue;
      const safe_l = left + 1;
      const safe_r = right - 1;
      if (sentinelLaneTaken(existing, 0, y)) continue;

      let blocked = false;
      for (let xi = safe_l; xi <= safe_r; xi++) {
        const idx = cellIdx(gw, xi, y);
        if (fp.stops[idx] || items[idx] === ITEM_CORE || manhattan(xi, y, sx, sy) <= 2 || manhattan(xi, y, px, py) <= 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const init_x = rng.chance(50) ? safe_l * 1000 : safe_r * 1000;
      const vel = init_x === safe_l * 1000 ? 1 : -1;
      return {
        kind,
        axis: 0,
        fixed: y,
        min_pos: safe_l * 1000,
        max_pos: safe_r * 1000,
        aux: kind === ENEMY_CHARGER ? rng.nextRangeI32(200, 650) : 0,
        x_milli: init_x,
        y_milli: y * 1000,
        vel_dir: vel,
        speed_milli: speed,
      };
    } else {
      const x = rng.nextRangeI32(1, gw - 1);
      if (fp.vert_cols[x] || absI32(x - sx) <= 1 || absI32(x - px) <= 1) continue;
      const start_y = rng.nextRangeI32(2, gh - 2);
      let top = start_y;
      let bot = start_y;
      if (!isSentinelClear(tiles[cellIdx(gw, x, start_y)])) continue;
      while (top > 1 && isSentinelClear(tiles[cellIdx(gw, x, top - 1)])) top -= 1;
      while (bot < gh - 2 && isSentinelClear(tiles[cellIdx(gw, x, bot + 1)])) bot += 1;
      if (bot - top < 4) continue;
      const safe_t = top + 1;
      const safe_b = bot - 1;
      if (sentinelLaneTaken(existing, 1, x)) continue;

      let blocked = false;
      for (let yi = safe_t; yi <= safe_b; yi++) {
        const idx = cellIdx(gw, x, yi);
        if (fp.stops[idx] || items[idx] === ITEM_CORE || manhattan(x, yi, sx, sy) <= 2 || manhattan(x, yi, px, py) <= 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const init_y = rng.chance(50) ? safe_t * 1000 : safe_b * 1000;
      const vel = init_y === safe_t * 1000 ? 1 : -1;
      return {
        kind,
        axis: 1,
        fixed: x,
        min_pos: safe_t * 1000,
        max_pos: safe_b * 1000,
        aux: kind === ENEMY_CHARGER ? rng.nextRangeI32(200, 650) : 0,
        x_milli: x * 1000,
        y_milli: init_y,
        vel_dir: vel,
        speed_milli: speed,
      };
    }
  }
  return null;
}

function orbiterLoopSafe(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  sx: number,
  sy: number,
  px: number,
  py: number
): boolean {
  if (fp.horiz_rows[by] || fp.horiz_rows[by + bh]) return false;
  if (fp.vert_cols[bx] || fp.vert_cols[bx + bw]) return false;

  for (let xi = bx; xi <= bx + bw; xi++) {
    const i_top = cellIdx(gw, xi, by);
    const i_bot = cellIdx(gw, xi, by + bh);
    if (!isSentinelClear(tiles[i_top]) || !isSentinelClear(tiles[i_bot])) return false;
    if (fp.stops[i_top] || fp.stops[i_bot] || items[i_top] === ITEM_CORE || items[i_bot] === ITEM_CORE) return false;
    if (manhattan(xi, by, sx, sy) <= 3 || manhattan(xi, by + bh, sx, sy) <= 3) return false;
    if (manhattan(xi, by, px, py) <= 2 || manhattan(xi, by + bh, px, py) <= 2) return false;
  }
  for (let yi = by; yi <= by + bh; yi++) {
    const i_l = cellIdx(gw, bx, yi);
    const i_r = cellIdx(gw, bx + bw, yi);
    if (!isSentinelClear(tiles[i_l]) || !isSentinelClear(tiles[i_r])) return false;
    if (fp.stops[i_l] || fp.stops[i_r] || items[i_l] === ITEM_CORE || items[i_r] === ITEM_CORE) return false;
    if (manhattan(bx, yi, sx, sy) <= 3 || manhattan(bx + bw, yi, sx, sy) <= 3) return false;
    if (manhattan(bx, yi, px, py) <= 2 || manhattan(bx + bw, yi, px, py) <= 2) return false;
  }
  return true;
}

function trySpawnOrbiter(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  speed: number,
  existing: Sentinel[],
  rng: Rng
): Sentinel | null {
  for (let attempt = 0; attempt < 64; attempt++) {
    const bw = rng.nextRangeI32(2, 4);
    const bh = rng.nextRangeI32(2, 4);
    if (gw - 2 - bw < 2 || gh - 2 - bh < 2) continue;
    const bx = rng.nextRangeI32(1, gw - 1 - bw);
    const by = rng.nextRangeI32(1, gh - 1 - bh);
    let overlap = false;
    for (let i = 0; i < existing.length; i++) {
      const e = existing[i];
      if (e.kind === ENEMY_ORBITER && absI32(e.fixed - bx) <= 2 && absI32(e.min_pos - by) <= 2) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;
    if (!orbiterLoopSafe(tiles, items, fp, gw, bx, by, bw, bh, sx, sy, px, py)) continue;
    const cw = rng.chance(50) ? 1 : -1;
    return {
      kind: ENEMY_ORBITER,
      axis: cw,
      fixed: bx,
      min_pos: by,
      max_pos: bw,
      aux: bh,
      x_milli: bx * 1000,
      y_milli: by * 1000,
      vel_dir: cw > 0 ? 0 : 3,
      speed_milli: speed,
    };
  }
  return null;
}

function trySpawnHunter(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  speed: number,
  existing: Sentinel[],
  rng: Rng
): Sentinel | null {
  for (let attempt = 0; attempt < 64; attempt++) {
    const hx = rng.nextRangeI32(1, gw - 1);
    const hy = rng.nextRangeI32(1, gh - 1);
    if (manhattan(hx, hy, sx, sy) < 7 || manhattan(hx, hy, px, py) < 3) continue;
    const idx = cellIdx(gw, hx, hy);
    if (!isSentinelClear(tiles[idx]) || fp.stops[idx] || items[idx] === ITEM_CORE) continue;
    let exits = 0;
    for (let d = 0; d < 4; d++) {
      const nx = hx + dirDx(d);
      const ny = hy + dirDy(d);
      if (inBounds(gw, gh, nx, ny) && isSentinelClear(tiles[cellIdx(gw, nx, ny)])) exits += 1;
    }
    if (exits < 2) continue;
    let too_close = false;
    for (let i = 0; i < existing.length; i++) {
      const e = existing[i];
      if (e.kind === ENEMY_HUNTER && manhattan(e.fixed, e.min_pos, hx, hy) < 5) {
        too_close = true;
        break;
      }
    }
    if (too_close) continue;
    return {
      kind: ENEMY_HUNTER,
      axis: DIR_DOWN,
      fixed: hx,
      min_pos: hy,
      max_pos: hx,
      aux: hy,
      x_milli: hx * 1000,
      y_milli: hy * 1000,
      vel_dir: 0,
      speed_milli: speed,
    };
  }
  return null;
}

function spawnSentinels(
  tiles: number[],
  items: number[],
  fp: SolutionFootprint,
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  stage_num: number,
  difficulty: number,
  rng: Rng
): Sentinel[] {
  const out: Sentinel[] = [];
  const boss = isBossStage(stage_num);
  if (difficulty === DIFF_BABY && !boss) return out;

  const desired_kinds: number[] = [];
  if (difficulty === DIFF_BABY) {
    desired_kinds.push(ENEMY_PATROL);
  } else if (difficulty === DIFF_EASY) {
    if (stage_num >= 3) desired_kinds.push(ENEMY_PATROL);
    if (stage_num >= 5) desired_kinds.push(ENEMY_PATROL);
    if (boss) desired_kinds.push(ENEMY_CHARGER);
  } else if (difficulty === DIFF_HARD) {
    desired_kinds.push(ENEMY_PATROL, ENEMY_CHARGER);
    if (stage_num >= 3) desired_kinds.push(ENEMY_ORBITER);
    if (stage_num >= 5) desired_kinds.push(ENEMY_PATROL);
    if (boss) desired_kinds.push(ENEMY_CHARGER);
  } else {
    desired_kinds.push(ENEMY_PATROL, ENEMY_CHARGER, ENEMY_ORBITER, ENEMY_HUNTER, ENEMY_CHARGER);
    if (stage_num >= 2) desired_kinds.push(ENEMY_ORBITER);
    if (stage_num >= 3) desired_kinds.push(ENEMY_HUNTER);
    if (boss) desired_kinds.push(ENEMY_CHARGER);
  }

  const patrol_speed =
    difficulty === 0
      ? 1650
      : difficulty === 1
        ? Math.min(2500, 1850 + stage_num * 110)
        : difficulty === 2
          ? Math.min(3700, 2500 + stage_num * 170)
          : Math.min(4500, 3200 + stage_num * 210);
  const orbiter_speed = Math.trunc((patrol_speed * 80) / 100);
  const hunter_speed = Math.min(2450, 1800 + stage_num * 95);

  for (let i = 0; i < desired_kinds.length; i++) {
    const k = desired_kinds[i];
    const spawned =
      k === ENEMY_ORBITER
        ? trySpawnOrbiter(tiles, items, fp, gw, gh, sx, sy, px, py, orbiter_speed, out, rng)
        : k === ENEMY_HUNTER
          ? trySpawnHunter(tiles, items, fp, gw, gh, sx, sy, px, py, hunter_speed, out, rng)
          : trySpawnLaneEnemy(tiles, items, fp, gw, gh, sx, sy, px, py, k, patrol_speed, out, rng);
    if (spawned) {
      out.push(spawned);
    } else {
      const fb1 = trySpawnLaneEnemy(
        tiles,
        items,
        fp,
        gw,
        gh,
        sx,
        sy,
        px,
        py,
        difficulty === DIFF_HELL && rng.chance(50) ? ENEMY_CHARGER : ENEMY_PATROL,
        patrol_speed,
        out,
        rng
      );
      if (fb1) {
        out.push(fb1);
      } else if (difficulty === DIFF_HELL) {
        const fb2 = trySpawnHunter(tiles, items, fp, gw, gh, sx, sy, px, py, hunter_speed, out, rng);
        if (fb2) out.push(fb2);
      }
    }
  }
  return out;
}

function populateObjectives(
  tiles: number[],
  gw: number,
  gh: number,
  sx: number,
  sy: number,
  stage_num: number,
  difficulty: number,
  theme: number,
  seed: bigint,
  warp_a: number,
  warp_b: number,
  rng: Rng
): StageData {
  const cells = gw * gh;
  const reach = solveReachability(tiles, gw, gh, sx, sy);
  const start_i = cellIdx(gw, sx, sy);
  const max_portal_td = 5 + difficulty;
  const ideal_portal_td = 3 + difficulty;

  const cand_cells: number[] = [];
  const cand_base: number[] = [];
  for (let i = 0; i < cells; i++) {
    if (i === start_i || tiles[i] !== TILE_EMPTY) continue;
    const td = reach.touch_dist[i];
    if (td < 1 || td > max_portal_td) continue;
    const dist_bonus = manhattan(idxX(gw, i), idxY(gw, i), sx, sy);
    const sc = (8 - absI32(td - ideal_portal_td)) * 8 + dist_bonus * 2 + rng.nextRangeI32(0, 5);
    cand_cells.push(i);
    cand_base.push(sc);
  }
  if (cand_cells.length === 0) {
    for (let i = 0; i < cells; i++) {
      if (i !== start_i && tiles[i] === TILE_EMPTY && reach.touch_dist[i] >= 1) {
        cand_cells.push(i);
        cand_base.push(1);
      }
    }
  }

  let best_portal = 0;
  let best_total_score = -1;
  const used = new Array<boolean>(cand_cells.length).fill(false);
  const checks = Math.min(cand_cells.length, 10);
  const scc_goal = minTouchForDiff(difficulty);
  for (let c = 0; c < checks; c++) {
    let pick_idx = 0;
    let pick_base = -1;
    for (let k = 0; k < cand_cells.length; k++) {
      if (!used[k] && cand_base[k] > pick_base) {
        pick_base = cand_base[k];
        pick_idx = k;
      }
    }
    if (pick_base < 0) break;
    used[pick_idx] = true;
    const ci = cand_cells[pick_idx];
    const scc = solvePortalFreeScc(tiles, gw, gh, sx, sy, idxX(gw, ci), idxY(gw, ci));
    let scc_empty = 0;
    for (let j = 0; j < cells; j++) {
      if (j !== start_i && j !== ci && tiles[j] === TILE_EMPTY && scc.touch[j]) scc_empty += 1;
    }
    const scc_bonus = scc_empty >= scc_goal ? 80 : Math.trunc((scc_empty * 80) / scc_goal);
    const total_sc = pick_base + scc_bonus;
    if (total_sc > best_total_score) {
      best_total_score = total_sc;
      best_portal = ci;
    }
  }

  const portal_x = idxX(gw, best_portal);
  const portal_y = idxY(gw, best_portal);
  tiles[best_portal] = TILE_PORTAL;

  const scc_touch = solvePortalFreeScc(tiles, gw, gh, sx, sy, portal_x, portal_y).touch;
  const items = new Array<number>(cells).fill(ITEM_NONE);

  const core_target = difficulty === 0 ? 2 : difficulty === 1 ? 3 : difficulty === 2 ? 5 : 8;
  const max_core_td = 6 + difficulty * 2;
  const chosen_cores: number[] = [];

  for (let c = 0; c < core_target; c++) {
    let best_c = 0;
    let best_c_score = -1;
    for (let i = 0; i < cells; i++) {
      if (i === start_i || i === best_portal) continue;
      if (tiles[i] !== TILE_EMPTY || items[i] !== ITEM_NONE || !scc_touch[i]) continue;
      const td = reach.touch_dist[i];
      if (td < 1 || td > max_core_td) continue;
      const cx = idxX(gw, i);
      const cy = idxY(gw, i);
      let min_d = manhattan(cx, cy, sx, sy);
      const pd = manhattan(cx, cy, portal_x, portal_y);
      if (pd < min_d) min_d = pd;
      for (let k = 0; k < chosen_cores.length; k++) {
        const ci = chosen_cores[k];
        const d = manhattan(cx, cy, idxX(gw, ci), idxY(gw, ci));
        if (d < min_d) min_d = d;
      }
      const sc = min_d * 8 + (max_core_td + 1 - td) * 4 + rng.nextRangeI32(0, 6);
      if (sc > best_c_score) {
        best_c_score = sc;
        best_c = i;
      }
    }
    if (best_c_score < 0) {
      for (let i = 0; i < cells; i++) {
        if (i === start_i || i === best_portal) continue;
        if (tiles[i] !== TILE_EMPTY || items[i] !== ITEM_NONE || !scc_touch[i]) continue;
        const cx = idxX(gw, i);
        const cy = idxY(gw, i);
        let min_d = manhattan(cx, cy, sx, sy);
        for (let k = 0; k < chosen_cores.length; k++) {
          const ci = chosen_cores[k];
          const d = manhattan(cx, cy, idxX(gw, ci), idxY(gw, ci));
          if (d < min_d) min_d = d;
        }
        if (min_d > best_c_score) {
          best_c_score = min_d;
          best_c = i;
        }
      }
    }
    if (best_c_score >= 0) {
      items[best_c] = ITEM_CORE;
      chosen_cores.push(best_c);
    }
  }

  const fp = traceSolutionFootprint(tiles, items, gw, gh, sx, sy, portal_x, portal_y);
  placePulseSpikes(tiles, items, fp, gw, gh, sx, sy, portal_x, portal_y, stage_num, difficulty, rng);

  const allow_shield = (difficulty >= DIFF_EASY && stage_num >= 2) || difficulty === DIFF_HELL;
  if (allow_shield && rng.chance(55)) {
    const shield_cands: number[] = [];
    for (let i = 0; i < cells; i++) {
      if (i !== start_i && i !== best_portal && tiles[i] === TILE_EMPTY && items[i] === ITEM_NONE && scc_touch[i]) {
        shield_cands.push(i);
      }
    }
    if (shield_cands.length > 0) {
      items[shield_cands[rng.nextBelow(shield_cands.length)]] = ITEM_SHIELD;
    }
  }

  const gem_lo = difficulty === 0 ? 10 : difficulty === 1 ? 15 : difficulty === 2 ? 22 : 30;
  const gem_hi = difficulty === 0 ? 17 : difficulty === 1 ? 24 : difficulty === 2 ? 33 : 45;
  const gem_target = rng.nextRangeI32(gem_lo, gem_hi);
  const gem_cands: number[] = [];
  for (let i = 0; i < cells; i++) {
    if (i !== start_i && i !== best_portal && tiles[i] === TILE_EMPTY && items[i] === ITEM_NONE && scc_touch[i]) {
      gem_cands.push(i);
    }
  }
  let gems_placed = 0;
  while (gems_placed < gem_target && gem_cands.length > 0) {
    const pick = rng.nextBelow(gem_cands.length);
    items[gem_cands[pick]] = ITEM_GEM;
    gems_placed += 1;
    const last = gem_cands.length - 1;
    gem_cands[pick] = gem_cands[last];
    gem_cands.length = last;
  }

  const sentinels = spawnSentinels(tiles, items, fp, gw, gh, sx, sy, portal_x, portal_y, stage_num, difficulty, rng);

  return {
    width: gw,
    height: gh,
    tiles,
    items,
    start_x: sx,
    start_y: sy,
    portal_x,
    portal_y,
    warp_a_idx: warp_a,
    warp_b_idx: warp_b,
    cores_total: chosen_cores.length,
    par_moves: 0,
    theme,
    stage_num,
    difficulty,
    seed,
    sentinels,
  };
}

function buildFallbackStage(seed: bigint, stage_num: number, difficulty: number, theme: number): StageData {
  const [gw, gh] = gridDimsForDifficulty(difficulty);
  const cells = gw * gh;
  const tiles = makeEmptyBordered(gw, gh);
  const mid_x = Math.trunc(gw / 2);
  const mid_y = Math.trunc(gh / 2);
  tiles[cellIdx(gw, mid_x - 1, 4)] = TILE_WALL;
  tiles[cellIdx(gw, mid_x + 1, 4)] = TILE_WALL;
  tiles[cellIdx(gw, mid_x, mid_y)] = TILE_WALL;
  tiles[cellIdx(gw, mid_x - 1, gh - 2)] = TILE_WALL;
  tiles[cellIdx(gw, mid_x, gh - 2)] = TILE_PORTAL;

  const items = new Array<number>(cells).fill(ITEM_NONE);
  items[cellIdx(gw, 1, mid_y - 1)] = ITEM_CORE;
  items[cellIdx(gw, mid_x + 1, 1)] = ITEM_CORE;
  for (let gx = 1; gx < gw - 1; gx++) {
    const i_top = cellIdx(gw, gx, 1);
    if (tiles[i_top] === TILE_EMPTY && items[i_top] === ITEM_NONE) items[i_top] = ITEM_GEM;
  }
  for (let gy = 2; gy < gh - 2; gy++) {
    const i_l = cellIdx(gw, 1, gy);
    const i_r = cellIdx(gw, gw - 2, gy);
    if (tiles[i_l] === TILE_EMPTY && items[i_l] === ITEM_NONE) items[i_l] = ITEM_GEM;
    if (tiles[i_r] === TILE_EMPTY && items[i_r] === ITEM_NONE) items[i_r] = ITEM_GEM;
  }

  const par = solveFullStagePar(tiles, items, gw, gh, 1, gh - 2, mid_x, gh - 2);
  return {
    width: gw,
    height: gh,
    tiles,
    items,
    start_x: 1,
    start_y: gh - 2,
    portal_x: mid_x,
    portal_y: gh - 2,
    warp_a_idx: -1,
    warp_b_idx: -1,
    cores_total: 2,
    par_moves: par,
    theme,
    stage_num,
    difficulty,
    seed,
    sentinels: [],
  };
}

function decorateStageBlocoB(st: StageData): void {
  const gw = st.width;
  const gh = st.height;
  const cells = gw * gh;
  const rng = Rng.fromSeed(st.seed ^ 0xb10cb055n);

  for (let wy = 1; wy < gh - 1; wy++) {
    for (let wx = 1; wx < gw - 1; wx++) {
      const wi = cellIdx(gw, wx, wy);
      if (st.tiles[wi] === TILE_WALL) {
        const roll = rng.nextRangeI32(0, 100);
        if (roll < 55) st.tiles[wi] = TILE_WALL_BREAK;
        else if (roll < 80) st.tiles[wi] = TILE_WALL_REINF;
      }
    }
  }

  const hazards: number[] = [];
  const cores: number[] = [];
  for (let i = 0; i < cells; i++) {
    const tt = st.tiles[i];
    if (tt === TILE_SPIKE || tt === TILE_PULSE_SPIKE) hazards.push(i);
    if (st.items[i] === ITEM_CORE) cores.push(i);
  }
  const boss = isBossStage(st.stage_num);
  const risk_target = boss || st.difficulty >= DIFF_HARD ? 2 : 1;
  const max_risk_dist = boss ? 5 : 3;

  for (let r = 0; r < risk_target; r++) {
    let best_r = 0;
    let best_d = 999;
    for (let ci = 0; ci < cores.length; ci++) {
      const idx = cores[ci];
      if (st.items[idx] !== ITEM_CORE) continue;
      const cx = idxX(gw, idx);
      const cy = idxY(gw, idx);
      let min_h = 999;
      for (let hi = 0; hi < hazards.length; hi++) {
        const ti = hazards[hi];
        const d = manhattan(cx, cy, idxX(gw, ti), idxY(gw, ti));
        if (d < min_h) min_h = d;
      }
      for (let si = 0; si < st.sentinels.length; si++) {
        const s = st.sentinels[si];
        const d = manhattan(cx, cy, Math.trunc(s.x_milli / 1000), Math.trunc(s.y_milli / 1000));
        if (d < min_h) min_h = d;
      }
      if (min_h < best_d) {
        best_d = min_h;
        best_r = idx;
      }
    }
    if (best_d <= max_risk_dist) {
      st.items[best_r] = ITEM_RISK_CORE;
    } else {
      break;
    }
  }

  // Spawn Silver & Gold coins on reachable empty cells (never alters tiles or BFS solvability)
  const reach = solveReachability(st.tiles, gw, gh, st.start_x, st.start_y);
  const start_i = cellIdx(gw, st.start_x, st.start_y);
  const portal_i = cellIdx(gw, st.portal_x, st.portal_y);
  const coin_cands: number[] = [];
  for (let i = 0; i < cells; i++) {
    if (i !== start_i && i !== portal_i && st.tiles[i] === TILE_EMPTY && st.items[i] === ITEM_NONE && reach.touch_dist[i] >= 1) {
      coin_cands.push(i);
    }
  }
  const silver_target = 2 + st.difficulty;
  const gold_target = boss ? 2 : (st.stage_num >= 2 || st.difficulty >= DIFF_HARD ? 1 : 0);
  const pickCoinCell = (): number => {
    if (coin_cands.length === 0) return -1;
    const p = rng.nextBelow(coin_cands.length);
    const cell = coin_cands[p];
    const last = coin_cands.length - 1;
    coin_cands[p] = coin_cands[last];
    coin_cands.length = last;
    return cell;
  };
  for (let g = 0; g < gold_target; g++) {
    const ci = pickCoinCell();
    if (ci < 0) break;
    st.items[ci] = ITEM_COIN_GOLD;
  }
  for (let s = 0; s < silver_target; s++) {
    const ci = pickCoinCell();
    if (ci < 0) break;
    st.items[ci] = ITEM_COIN_SILVER;
  }
}

/** Generates a guaranteed-solvable, full-arena, enemy-fair stage at 0=Baby..3=Hell. */
export function generateStageWithDifficulty(run_seed: bigint, stage_num: number, difficulty: number): StageData {
  const safe_stage = stage_num < 1 ? 1 : stage_num;
  const diff = clampDifficulty(difficulty);
  const [gw, gh] = gridDimsForDifficulty(diff);
  const cells = gw * gh;
  const stage_seed = mixSeed(run_seed ^ (BigInt(diff) * 0x517cc1b7n), BigInt(safe_stage), 0n);
  const theme = (safe_stage - 1 + Number(stage_seed % 5n)) % 5;

  const min_par =
    diff === 0 ? 3 : diff === 1 ? (safe_stage <= 2 ? 4 : 5) : diff === 2 ? (safe_stage <= 2 ? 6 : 7) : safe_stage <= 2 ? 8 : 9;
  const max_par =
    diff === 0 ? 6 : diff === 1 ? (safe_stage <= 2 ? 8 : 9) : diff === 2 ? (safe_stage <= 2 ? 12 : 13) : 22;
  const req_cores = diff === 0 ? 2 : diff === 1 ? 3 : diff === 2 ? 5 : 8;
  const min_gems_req = diff === 0 ? 8 : diff === 1 ? 12 : diff === 2 ? 18 : 24;
  const min_t = minTouchForDiff(diff);
  const min_s = minStopForDiff(diff);

  let best_near: StageData | null = null;
  let best_err = 999;

  const max_attempts = diff === DIFF_HELL ? 116 : 140;
  for (let attempt = 0; attempt < max_attempts; attempt++) {
    const s = mixSeed(stage_seed, BigInt(safe_stage), BigInt(attempt + 1));
    const rng = Rng.fromSeed(s);
    const tiles = makeEmptyBordered(gw, gh);
    const style =
      attempt < 8 ? (safe_stage - 1 + attempt + Number(stage_seed % 8n)) % 8 : rng.nextRangeI32(0, 8);
    switch (style) {
      case 0: buildStylePillars(tiles, gw, gh, rng); break;
      case 1: buildStyleChambers(tiles, gw, gh, rng); break;
      case 2: buildStyleRing(tiles, gw, gh, rng); break;
      case 3: buildStyleCavern(tiles, gw, gh, rng); break;
      case 4: buildStyleStaircase(tiles, gw, gh, rng); break;
      case 5: buildStyleQuadrants(tiles, gw, gh, rng); break;
      case 6: buildStyleSlalom(tiles, gw, gh, rng); break;
      default: buildStyleIslands(tiles, gw, gh, rng); break;
    }

    const [sx, sy] = pickStart(tiles, gw, gh, rng);
    const reach = solveReachability(tiles, gw, gh, sx, sy);
    if (reach.start_safe_dirs < 2 || reach.touch_count < min_t + 4 || reach.stop_count < min_s + 1) continue;
    if (!hasFullArenaCoverage(tiles, reach, gw, gh, diff)) continue;
    if (hasDeadEndTrap(tiles, gw, gh, sx, sy)) continue;

    placeSpikes(tiles, gw, gh, sx, sy, safe_stage, diff, rng);
    const [wa, wb] = placeWarps(tiles, gw, gh, sx, sy, safe_stage, diff, rng);
    const final_reach = solveReachability(tiles, gw, gh, sx, sy);
    if (
      final_reach.touch_count >= min_t &&
      final_reach.stop_count >= min_s &&
      final_reach.start_safe_dirs >= 2 &&
      hasFullArenaCoverage(tiles, final_reach, gw, gh, diff) &&
      !hasDeadEndTrap(tiles, gw, gh, sx, sy)
    ) {
      const st = populateObjectives(tiles, gw, gh, sx, sy, safe_stage, diff, theme, stage_seed, wa, wb, rng);
      let gem_count = 0;
      for (let i = 0; i < cells; i++) {
        if (st.items[i] === ITEM_GEM) gem_count += 1;
      }
      if (st.cores_total >= req_cores && gem_count >= min_gems_req) {
        const par = solveFullStagePar(st.tiles, st.items, gw, gh, st.start_x, st.start_y, st.portal_x, st.portal_y);
        if (par >= min_par && par <= max_par) {
          st.par_moves = par;
          decorateStageBlocoB(st);
          return st;
        }
        if (par >= 3 && par <= 28) {
          const err = par < min_par ? min_par - par : par - max_par;
          if (err < best_err) {
            best_err = err;
            st.par_moves = par;
            best_near = st;
          }
        }
      }
    }
  }

  if (best_near) {
    decorateStageBlocoB(best_near);
    return best_near;
  }

  const fb = buildFallbackStage(stage_seed, safe_stage, diff, theme);
  decorateStageBlocoB(fb);
  return fb;
}

export function generateStage(run_seed: bigint, stage_num: number): StageData {
  return generateStageWithDifficulty(run_seed, stage_num, DIFF_EASY);
}
