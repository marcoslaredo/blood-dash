import { Rng } from "./rng.ts";
import {
  DIFF_EASY,
  DIR_DOWN,
  DIR_LEFT,
  DIR_RIGHT,
  DIR_UP,
  ENEMY_CHARGER,
  ENEMY_HUNTER,
  ENEMY_ORBITER,
  ENEMY_PATROL,
  ITEM_COIN_GOLD,
  ITEM_COIN_SILVER,
  ITEM_CORE,
  ITEM_GEM,
  ITEM_NONE,
  ITEM_RISK_CORE,
  ITEM_SHIELD,
  TILE_EMPTY,
  TILE_PORTAL,
  TILE_PULSE_SPIKE,
  TILE_SPIKE,
  TILE_WALL_CRACK1,
  TILE_WALL_REINF,
  TILE_WALL_REINF_CRACK,
  TILE_WARP_A,
  TILE_WARP_B,
  absI32,
  cellIdx,
  clampDifficulty,
  dirDx,
  dirDy,
  generateStageWithDifficulty,
  idxX,
  idxY,
  inBounds,
  isBossStage,
  isBreakableWall,
  isWallTile,
  manhattan,
  solveNextHint,
  type StageData,
} from "./stage.ts";

export const STATUS_PLAYING = 0;
export const STATUS_STAGE_CLEAR = 1;
export const STATUS_GAME_OVER = 2;
export const STATUS_DYING = 3;

export const SFX_DASH = 1;
export const SFX_WALL = 2;
export const SFX_GEM = 4;
export const SFX_CORE = 8;
export const SFX_PORTAL_OPEN = 16;
export const SFX_STAGE_CLEAR = 32;
export const SFX_HURT = 64;
export const SFX_SHIELD = 128;
export const SFX_WARP = 256;
export const SFX_GAME_OVER = 512;
export const SFX_TIP = 1024;
export const SFX_BUY = 2048;
export const SFX_WALL_CRACK = 4096;
export const SFX_WALL_BREAK = 8192;
export const SFX_REVERSE = 16384;
export const SFX_RISK_CORE = 32768;
export const SFX_COIN_SILVER = 65536;
export const SFX_COIN_GOLD = 131072;

export const COLOR_PLAYER = 0;
export const COLOR_GEM = 1;
export const COLOR_CORE = 2;
export const COLOR_PORTAL = 3;
export const COLOR_HAZARD = 4;
export const COLOR_SHIELD = 5;
export const COLOR_WARP = 6;

export const MAX_HEARTS = 5;
export const START_TIPS = 3;
export const MAX_TIPS = 5;
export const TIP_COST_MIN = 250;
export const RETRY_COST_MIN = 250;
export const REVIVE_COST_MIN = 400;
export const REVERSE_COST_MIN = 50;
export const INPUT_BUFFER_MS = 140;
export const DEATH_SCENE_MS = 650;

const PULSE_PERIOD_MS = 3200;
const COMBO_WINDOW_MS = 2600;
const MAX_COMBO = 8;
const CLEAR_WAIT_MS = 1550;
const HINT_DURATION_MS = 5500;
const CHARGER_PAUSE_MS = 740;
const MAX_PARTICLES = 48;
const MAX_TRAIL = 14;
const MASK64 = 0xffffffffffffffffn;

export interface Particle {
  x_milli: number;
  y_milli: number;
  vx_milli: number;
  vy_milli: number;
  life_ms: number;
  max_life_ms: number;
  color_kind: number;
  size_milli: number;
}

export interface TrailDot {
  x_milli: number;
  y_milli: number;
  life_ms: number;
}

export interface EngineHandle {
  swipe(dir: number): number;
  step(dtMs: number): number;
  retryPaid(): number;
  newRun(seed: bigint | number): number;
  setDifficulty(diff: number, seed: bigint | number): number;
  useTip(): number;
  buyTip(): number;
  setTips(n: number): number;
  reverse(): number;
  nextStage(): number;
  bossHit(bxMilli: number, byMilli: number): number;
  getCoins(): { silver: number; gold: number };
  setSkin(skinId: number): number;
  snapshot(): Int32Array | null;
}

function toSeed64(seed: bigint | number): bigint {
  return (typeof seed === "bigint" ? seed : BigInt(Math.trunc(seed))) & MASK64;
}

function hunterTilePassable(t: number): boolean {
  return t === TILE_EMPTY || t === TILE_PULSE_SPIKE;
}

export class Game {
  run_seed: bigint;
  stage_num = 1;
  difficulty = DIFF_EASY;
  status = STATUS_PLAYING;
  stage: StageData;
  score = 0;
  best_score = 0;
  hearts = MAX_HEARTS;
  has_shield = false;
  tips = START_TIPS;
  hint_dir = -1;
  hint_tx: number;
  hint_ty: number;
  hint_steps_left = 0;
  hint_timer_ms = 0;
  cores_collected = 0;
  portal_open = false;
  combo = 1;
  combo_timer_ms = 0;
  moves = 0;
  player_x_milli: number;
  player_y_milli: number;
  cell_x: number;
  cell_y: number;
  move_dir = -1;
  queued_dir = -1;
  queued_ttl_ms = 0;
  is_moving = false;
  squash_ms = 0;
  squash_dir = 0;
  invuln_ms = 400;
  shake_ms = 0;
  hit_stop_ms = 0;
  dying_ms = 0;
  dying_fatal = false;
  killer_x_milli: number;
  killer_y_milli: number;
  last_wall_idx = -1;
  wall_consec_hits = 0;
  reverse_left = 1;
  wall_break_power = 1;
  skin_id = 0;
  trail_id = 0;
  silver_coins = 0;
  gold_coins = 0;
  warp_cooldown_ms = 0;
  time_ms = 0;
  clear_timer_ms = 0;
  last_speed_bonus = 0;
  last_clear_ms = 0;
  trail_accum_ms = 0;
  sfx_flags = 0;
  fx_rng: Rng;
  particles: Particle[] = [];
  trail: TrailDot[] = [];

  constructor(seed: bigint) {
    const s64 = seed & MASK64;
    const actual_seed = s64 === 0n ? 0x517cc1b727220a95n : s64;
    const st = generateStageWithDifficulty(actual_seed, 1, DIFF_EASY);
    this.run_seed = actual_seed;
    this.stage = st;
    this.hint_tx = st.start_x;
    this.hint_ty = st.start_y;
    this.player_x_milli = st.start_x * 1000;
    this.player_y_milli = st.start_y * 1000;
    this.cell_x = st.start_x;
    this.cell_y = st.start_y;
    this.killer_x_milli = st.start_x * 1000;
    this.killer_y_milli = st.start_y * 1000;
    this.fx_rng = Rng.fromSeed(actual_seed ^ 0xa5a55a5an);
  }

  private clearHint(): void {
    this.hint_dir = -1;
    this.hint_steps_left = 0;
    this.hint_timer_ms = 0;
  }

  private dashSpeedMilli(): number {
    switch (this.difficulty) {
      case 0: return 25000;
      case 1: return 28500;
      case 2: return 32500;
      default: return 36500;
    }
  }

  currentTipCost(): number {
    const pct = Math.trunc((this.score * 12) / 1000) * 10;
    return pct > TIP_COST_MIN ? pct : TIP_COST_MIN;
  }

  currentRetryCost(): number {
    if (this.status === STATUS_GAME_OVER) {
      const pct = Math.trunc((this.score * 35) / 1000) * 10;
      return pct > REVIVE_COST_MIN ? pct : REVIVE_COST_MIN;
    }
    const pct = Math.trunc((this.score * 20) / 1000) * 10;
    return pct > RETRY_COST_MIN ? pct : RETRY_COST_MIN;
  }

  currentReverseCost(): number {
    const pct = Math.trunc((this.score * 5) / 1000) * 10;
    return pct > REVERSE_COST_MIN ? pct : REVERSE_COST_MIN;
  }

  calcSpeedBonus(): number {
    const target_ms = 5500 + this.stage.par_moves * 1500;
    const t = this.time_ms;
    if (t >= target_ms) return 0;
    const fast_cut = Math.trunc((target_ms * 40) / 100);
    if (t <= fast_cut) return 120;
    const rem = target_ms - t;
    const span = target_ms - fast_cut;
    const raw = 10 + Math.trunc((rem * 100) / span);
    return Math.trunc(raw / 5) * 5;
  }

  private loadStage(stage_num: number): void {
    const st = generateStageWithDifficulty(this.run_seed, stage_num, this.difficulty);
    const sx = st.start_x;
    const sy = st.start_y;
    this.stage_num = stage_num;
    this.stage = st;
    this.status = STATUS_PLAYING;
    this.cores_collected = 0;
    this.portal_open = false;
    this.combo = 1;
    this.combo_timer_ms = 0;
    this.moves = 0;
    this.player_x_milli = sx * 1000;
    this.player_y_milli = sy * 1000;
    this.cell_x = sx;
    this.cell_y = sy;
    this.move_dir = -1;
    this.queued_dir = -1;
    this.queued_ttl_ms = 0;
    this.is_moving = false;
    this.squash_ms = 0;
    this.invuln_ms = 550;
    this.hit_stop_ms = 0;
    this.dying_ms = 0;
    this.dying_fatal = false;
    this.killer_x_milli = sx * 1000;
    this.killer_y_milli = sy * 1000;
    this.last_wall_idx = -1;
    this.wall_consec_hits = 0;
    this.reverse_left = 1;
    this.warp_cooldown_ms = 0;
    this.time_ms = 0;
    this.clear_timer_ms = 0;
    this.last_speed_bonus = 0;
    this.last_clear_ms = 0;
    this.trail_accum_ms = 0;
    this.clearHint();
    this.particles = [];
    this.trail = [];
    this.spawnBurst(sx * 1000, sy * 1000, 12, COLOR_PLAYER);
  }

  setDifficulty(diff: number, new_seed: bigint): void {
    this.difficulty = clampDifficulty(diff);
    this.newRun(new_seed);
  }

  retrySameStage(): boolean {
    if (this.status === STATUS_STAGE_CLEAR || this.status === STATUS_DYING) return false;
    const cost = this.currentRetryCost();
    if (this.score < cost) return false;
    this.score -= cost;
    if (this.status === STATUS_GAME_OVER) {
      this.hearts = MAX_HEARTS;
      this.has_shield = false;
    }
    this.sfx_flags |= SFX_BUY;
    this.loadStage(this.stage_num);
    return true;
  }

  newRun(new_seed: bigint): void {
    const s64 = new_seed & MASK64;
    const s = s64 === 0n ? this.fx_rng.nextU64() : s64;
    this.run_seed = s === 0n ? 0x123456789abcdef0n : s;
    this.score = 0;
    this.hearts = MAX_HEARTS;
    this.has_shield = false;
    this.tips = START_TIPS;
    this.loadStage(1);
  }

  newRandomStage(new_seed: bigint): void {
    const s64 = new_seed & MASK64;
    const s = s64 === 0n ? this.fx_rng.nextU64() : s64;
    this.run_seed = s === 0n ? 0x123456789abcdef0n : s;
    if (this.status === STATUS_GAME_OVER) {
      this.score = 0;
      this.hearts = MAX_HEARTS;
      this.has_shield = false;
      this.tips = START_TIPS;
      this.loadStage(1);
    } else {
      this.loadStage(this.stage_num);
    }
  }

  useTip(): boolean {
    if (this.status !== STATUS_PLAYING || this.is_moving) return false;
    if (this.hint_dir >= 0 && this.hint_timer_ms > 0) {
      this.hint_timer_ms = HINT_DURATION_MS;
      this.sfx_flags |= SFX_TIP;
      return true;
    }
    if (this.tips <= 0) return false;
    const h = solveNextHint(
      this.stage.tiles,
      this.stage.items,
      this.stage.width,
      this.stage.height,
      this.cell_x,
      this.cell_y,
      this.stage.portal_x,
      this.stage.portal_y,
      this.portal_open
    );
    if (h.dir < 0) return false;
    this.tips -= 1;
    this.hint_dir = h.dir;
    this.hint_tx = h.target_x;
    this.hint_ty = h.target_y;
    this.hint_steps_left = h.steps_left;
    this.hint_timer_ms = HINT_DURATION_MS;
    this.sfx_flags |= SFX_TIP;
    this.spawnBurst(h.target_x * 1000, h.target_y * 1000, 10, COLOR_PORTAL);
    return true;
  }

  buyTip(): boolean {
    const cost = this.currentTipCost();
    if (this.tips >= MAX_TIPS || this.score < cost) return false;
    this.score -= cost;
    this.tips += 1;
    this.sfx_flags |= SFX_BUY;
    return true;
  }

  setTips(n: number): void {
    this.tips = n < 0 ? 0 : n > MAX_TIPS ? MAX_TIPS : n;
  }

  bossHit(bx_milli: number, by_milli: number): void {
    if (this.status === STATUS_PLAYING) {
      this.damagePlayer(bx_milli, by_milli);
    }
  }

  advanceNextStage(): void {
    if (this.status === STATUS_STAGE_CLEAR) {
      const next = this.stage_num + 1;
      if (next % 3 === 1 && this.hearts < MAX_HEARTS) this.hearts += 1;
      this.loadStage(next);
    }
  }

  private spawnBurst(x_milli: number, y_milli: number, count: number, color_kind: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const vx = this.fx_rng.nextRangeI32(-3600, 3601);
      const vy = this.fx_rng.nextRangeI32(-3600, 3601);
      const life = this.fx_rng.nextRangeI32(220, 480);
      const sz = this.fx_rng.nextRangeI32(90, 210);
      this.particles.push({
        x_milli,
        y_milli,
        vx_milli: vx,
        vy_milli: vy,
        life_ms: life,
        max_life_ms: life,
        color_kind,
        size_milli: sz,
      });
    }
  }

  private pulsePeriodMs(): number {
    const base = this.difficulty === 2 ? 2600 : this.difficulty === 3 ? 2100 : PULSE_PERIOD_MS;
    return isBossStage(this.stage_num) ? Math.trunc((base * 88) / 100) : base;
  }

  private pulsePhase(): number {
    const period = this.pulsePeriodMs();
    const warn_s = Math.trunc((period * 53) / 100);
    const dead_s = Math.trunc((period * 72) / 100);
    const t = this.time_ms % period;
    return t < warn_s ? 0 : t < dead_s ? 1 : 2;
  }

  private pulseProgressMilli(): number {
    const period = this.pulsePeriodMs();
    const warn_s = Math.trunc((period * 53) / 100);
    const dead_s = Math.trunc((period * 72) / 100);
    const t = this.time_ms % period;
    if (t < warn_s) return Math.trunc((t * 1000) / warn_s);
    if (t < dead_s) return Math.trunc(((t - warn_s) * 1000) / (dead_s - warn_s));
    return Math.trunc(((t - dead_s) * 1000) / (period - dead_s));
  }

  private feverMult(): number {
    return this.combo >= 6 ? 3 : this.combo >= 4 ? 2 : 1;
  }

  private addScoreDirect(pts: number): number {
    const delta = pts < 0 ? 0 : pts;
    this.score += delta;
    if (this.score > this.best_score) this.best_score = this.score;
    return delta;
  }

  private addScore(pts: number): number {
    const mult_pct = this.difficulty === 0 ? 75 : this.difficulty === 1 ? 100 : this.difficulty === 2 ? 135 : 175;
    const scaled = Math.trunc((pts * mult_pct) / 100);
    const delta = scaled < 1 && pts > 0 ? 1 : scaled;
    this.score += delta;
    if (this.score > this.best_score) this.best_score = this.score;
    return delta;
  }

  private hitWall(wx: number, wy: number): void {
    const gw = this.stage.width;
    const gh = this.stage.height;
    if (!inBounds(gw, gh, wx, wy)) {
      this.last_wall_idx = -1;
      this.wall_consec_hits = 0;
      return;
    }
    const idx = cellIdx(gw, wx, wy);
    const t = this.stage.tiles[idx];
    if (!isBreakableWall(t)) {
      this.last_wall_idx = -1;
      this.wall_consec_hits = 0;
      return;
    }
    if (idx === this.last_wall_idx) {
      this.wall_consec_hits += this.wall_break_power;
    } else {
      this.last_wall_idx = idx;
      this.wall_consec_hits = 1;
    }
    const is_reinf = t === TILE_WALL_REINF || t === TILE_WALL_REINF_CRACK;
    const break_at = is_reinf ? 6 : 4;
    const crack_at = is_reinf ? 3 : 2;
    if (this.wall_consec_hits >= break_at) {
      this.stage.tiles[idx] = TILE_EMPTY;
      this.last_wall_idx = -1;
      this.wall_consec_hits = 0;
      this.hit_stop_ms = 36;
      if (this.shake_ms < 230) this.shake_ms = 230;
      this.sfx_flags |= SFX_WALL_BREAK;
      this.spawnBurst(wx * 1000, wy * 1000, 16, COLOR_PLAYER);
      this.spawnBurst(wx * 1000, wy * 1000, 8, COLOR_GEM);
    } else if (this.wall_consec_hits >= crack_at) {
      this.stage.tiles[idx] = is_reinf ? TILE_WALL_REINF_CRACK : TILE_WALL_CRACK1;
      if (this.shake_ms < 135) this.shake_ms = 135;
      this.sfx_flags |= SFX_WALL_CRACK;
      this.spawnBurst(wx * 1000, wy * 1000, 8, COLOR_GEM);
    }
  }

  reverseDash(): boolean {
    if (this.status !== STATUS_PLAYING || !this.is_moving || this.reverse_left <= 0) return false;
    const cost = this.currentReverseCost();
    if (this.score < cost) return false;
    this.score -= cost;
    this.reverse_left = 0;
    this.move_dir = (this.move_dir + 2) % 4;
    this.queued_dir = -1;
    this.queued_ttl_ms = 0;
    this.last_wall_idx = -1;
    this.wall_consec_hits = 0;
    this.squash_ms = 120;
    this.squash_dir = this.move_dir + 4;
    this.hit_stop_ms = 28;
    if (this.shake_ms < 130) this.shake_ms = 130;
    this.sfx_flags |= SFX_REVERSE;
    this.spawnBurst(this.player_x_milli, this.player_y_milli, 14, COLOR_SHIELD);
    return true;
  }

  private tryStartMove(dir: number): boolean {
    if (dir < 0 || dir > 3) return false;
    const gw = this.stage.width;
    const gh = this.stage.height;
    const nx = this.cell_x + dirDx(dir);
    const ny = this.cell_y + dirDy(dir);
    if (!inBounds(gw, gh, nx, ny)) return false;
    if (isWallTile(this.stage.tiles[cellIdx(gw, nx, ny)])) {
      this.squash_ms = 110;
      this.squash_dir = dir;
      this.sfx_flags |= SFX_WALL;
      this.hitWall(nx, ny);
      return false;
    }
    this.move_dir = dir;
    this.is_moving = true;
    this.squash_ms = 90;
    this.squash_dir = dir + 4;
    this.moves += 1;
    this.clearHint();
    this.sfx_flags |= SFX_DASH;
    return true;
  }

  swipe(dir: number): void {
    if (dir < 0 || dir > 3) return;
    if (this.status === STATUS_STAGE_CLEAR) {
      this.advanceNextStage();
      return;
    }
    if (this.status !== STATUS_PLAYING) return;
    if (this.is_moving) {
      this.queued_dir = dir;
      this.queued_ttl_ms = INPUT_BUFFER_MS;
    } else {
      this.tryStartMove(dir);
    }
  }

  private finishDeathScene(): void {
    this.dying_ms = 0;
    if (this.dying_fatal) {
      this.hearts = 0;
      this.status = STATUS_GAME_OVER;
      return;
    }
    this.status = STATUS_PLAYING;
    this.invuln_ms = 1100;
    this.cell_x = this.stage.start_x;
    this.cell_y = this.stage.start_y;
    this.player_x_milli = this.cell_x * 1000;
    this.player_y_milli = this.cell_y * 1000;
    this.trail = [];
    for (let i = 0; i < this.stage.sentinels.length; i++) {
      const s = this.stage.sentinels[i];
      if (s.kind === ENEMY_HUNTER) {
        const hx = Math.trunc(s.x_milli / 1000);
        const hy = Math.trunc(s.y_milli / 1000);
        if (manhattan(hx, hy, this.cell_x, this.cell_y) <= 4) {
          s.x_milli = s.fixed * 1000;
          s.y_milli = s.min_pos * 1000;
          s.max_pos = s.fixed;
          s.aux = s.min_pos;
        }
      }
    }
    this.spawnBurst(this.player_x_milli, this.player_y_milli, 10, COLOR_PLAYER);
  }

  private damagePlayer(kx_milli: number, ky_milli: number): void {
    if (this.invuln_ms > 0 || this.status !== STATUS_PLAYING) return;
    if (this.has_shield) {
      this.has_shield = false;
      this.invuln_ms = 950;
      this.shake_ms = 220;
      this.hit_stop_ms = 40;
      this.sfx_flags |= SFX_SHIELD;
      this.spawnBurst(this.player_x_milli, this.player_y_milli, 18, COLOR_SHIELD);
      return;
    }

    this.hearts -= 1;
    this.combo = 1;
    this.combo_timer_ms = 0;
    this.shake_ms = 360;
    this.is_moving = false;
    this.queued_dir = -1;
    this.queued_ttl_ms = 0;
    this.clearHint();
    this.killer_x_milli = kx_milli;
    this.killer_y_milli = ky_milli;
    this.dying_ms = DEATH_SCENE_MS;
    this.dying_fatal = this.hearts <= 0;
    this.status = STATUS_DYING;
    this.spawnBurst(this.player_x_milli, this.player_y_milli, 24, COLOR_HAZARD);
    this.spawnBurst(kx_milli, ky_milli, 10, COLOR_HAZARD);

    if (this.dying_fatal) {
      this.hearts = 0;
      this.sfx_flags |= SFX_GAME_OVER;
    } else {
      this.sfx_flags |= SFX_HURT;
    }
  }

  private enterCell(cx: number, cy: number): boolean {
    const gw = this.stage.width;
    this.cell_x = cx;
    this.cell_y = cy;
    const idx = cellIdx(gw, cx, cy);

    const item = this.stage.items[idx];
    if (item === ITEM_GEM) {
      this.stage.items[idx] = ITEM_NONE;
      const fever = this.feverMult();
      this.addScore((4 + (this.combo - 1)) * fever);
      if (this.combo < MAX_COMBO) this.combo += 1;
      this.combo_timer_ms = COMBO_WINDOW_MS;
      this.sfx_flags |= SFX_GEM;
      this.spawnBurst(cx * 1000, cy * 1000, 6, COLOR_GEM);
    } else if (item === ITEM_CORE || item === ITEM_RISK_CORE) {
      const is_risk = item === ITEM_RISK_CORE;
      this.stage.items[idx] = ITEM_NONE;
      this.cores_collected += 1;
      const base_core = this.difficulty === 0 ? 10 : this.difficulty === 1 ? 15 : 20;
      const core_pts = base_core + (this.stage_num - 1) * 2;
      const fever = this.feverMult();
      const boosted_core = fever === 3 ? core_pts * 2 : fever === 2 ? Math.trunc((core_pts * 3) / 2) : core_pts;
      const final_core = is_risk ? Math.trunc((boosted_core * 18) / 10) : boosted_core;
      this.addScoreDirect(final_core);
      const combo_gain = is_risk ? 2 : 1;
      this.combo = Math.min(MAX_COMBO, this.combo + combo_gain);
      this.combo_timer_ms = is_risk ? COMBO_WINDOW_MS + 600 : COMBO_WINDOW_MS;
      this.hit_stop_ms = is_risk ? 38 : 32;
      const sh = is_risk ? 135 : 105;
      if (this.shake_ms < sh) this.shake_ms = sh;
      this.sfx_flags |= is_risk ? SFX_RISK_CORE : SFX_CORE;
      this.spawnBurst(cx * 1000, cy * 1000, is_risk ? 16 : 14, COLOR_CORE);
      if (is_risk) this.spawnBurst(cx * 1000, cy * 1000, 8, COLOR_HAZARD);
      if (this.cores_collected >= this.stage.cores_total && !this.portal_open) {
        this.portal_open = true;
        this.sfx_flags |= SFX_PORTAL_OPEN;
        this.spawnBurst(this.stage.portal_x * 1000, this.stage.portal_y * 1000, 20, COLOR_PORTAL);
      }
    } else if (item === ITEM_SHIELD) {
      this.stage.items[idx] = ITEM_NONE;
      this.has_shield = true;
      this.addScore(20);
      this.sfx_flags |= SFX_SHIELD;
      this.spawnBurst(cx * 1000, cy * 1000, 12, COLOR_SHIELD);
    } else if (item === ITEM_COIN_SILVER) {
      this.stage.items[idx] = ITEM_NONE;
      this.silver_coins += 1;
      this.sfx_flags |= SFX_COIN_SILVER;
      this.spawnBurst(cx * 1000, cy * 1000, 8, COLOR_GEM);
    } else if (item === ITEM_COIN_GOLD) {
      this.stage.items[idx] = ITEM_NONE;
      this.gold_coins += 1;
      this.sfx_flags |= SFX_COIN_GOLD;
      this.spawnBurst(cx * 1000, cy * 1000, 12, COLOR_PORTAL);
    }

    const tile = this.stage.tiles[idx];
    // 87daf9b: static spikes bypass i-frames so portal-exit / respawn dashes never tunnel past them
    if (tile === TILE_SPIKE) {
      const had_shield = this.has_shield;
      this.player_x_milli = cx * 1000;
      this.player_y_milli = cy * 1000;
      this.invuln_ms = 0;
      this.is_moving = false;
      this.queued_dir = -1;
      this.queued_ttl_ms = 0;
      this.damagePlayer(cx * 1000, cy * 1000);
      if (had_shield && this.status === STATUS_PLAYING) {
        const px_back = cx - dirDx(this.move_dir);
        const py_back = cy - dirDy(this.move_dir);
        if (inBounds(gw, this.stage.height, px_back, py_back) && !isWallTile(this.stage.tiles[cellIdx(gw, px_back, py_back)])) {
          this.cell_x = px_back;
          this.cell_y = py_back;
          this.player_x_milli = px_back * 1000;
          this.player_y_milli = py_back * 1000;
        }
      }
      return true;
    }
    if (tile === TILE_PULSE_SPIKE && this.pulsePhase() === 2) {
      this.player_x_milli = cx * 1000;
      this.player_y_milli = cy * 1000;
      this.is_moving = false;
      this.queued_dir = -1;
      this.queued_ttl_ms = 0;
      this.damagePlayer(cx * 1000, cy * 1000);
      return true;
    }
    if (tile === TILE_PORTAL && this.portal_open) {
      this.player_x_milli = cx * 1000;
      this.player_y_milli = cy * 1000;
      this.is_moving = false;
      this.queued_dir = -1;
      this.queued_ttl_ms = 0;
      this.clearHint();
      const par_cap = this.stage.par_moves + 6;
      const eff_bonus =
        this.moves <= this.stage.par_moves ? 55 : this.moves < par_cap ? (par_cap - this.moves) * 7 : 0;
      const boss_bonus = isBossStage(this.stage_num) ? 250 * Math.trunc(this.stage_num / 5) : 0;
      const raw_speed = this.calcSpeedBonus();
      this.addScore(65 + this.stage_num * 12 + eff_bonus + boss_bonus);
      this.last_speed_bonus = raw_speed > 0 ? this.addScore(raw_speed) : 0;
      this.last_clear_ms = this.time_ms;
      this.status = STATUS_STAGE_CLEAR;
      this.clear_timer_ms = CLEAR_WAIT_MS;
      this.sfx_flags |= SFX_STAGE_CLEAR;
      this.spawnBurst(cx * 1000, cy * 1000, 28, COLOR_PORTAL);
      return true;
    }
    if (tile === TILE_WARP_A && this.stage.warp_b_idx >= 0) {
      const dest = this.stage.warp_b_idx;
      this.spawnBurst(cx * 1000, cy * 1000, 12, COLOR_WARP);
      this.cell_x = idxX(gw, dest);
      this.cell_y = idxY(gw, dest);
      this.player_x_milli = this.cell_x * 1000;
      this.player_y_milli = this.cell_y * 1000;
      this.is_moving = false;
      this.sfx_flags |= SFX_WARP;
      this.spawnBurst(this.player_x_milli, this.player_y_milli, 14, COLOR_WARP);
      return true;
    }
    if (tile === TILE_WARP_B && this.stage.warp_a_idx >= 0) {
      const dest = this.stage.warp_a_idx;
      this.spawnBurst(cx * 1000, cy * 1000, 12, COLOR_WARP);
      this.cell_x = idxX(gw, dest);
      this.cell_y = idxY(gw, dest);
      this.player_x_milli = this.cell_x * 1000;
      this.player_y_milli = this.cell_y * 1000;
      this.is_moving = false;
      this.sfx_flags |= SFX_WARP;
      this.spawnBurst(this.player_x_milli, this.player_y_milli, 14, COLOR_WARP);
      return true;
    }
    return false;
  }

  private stepMovement(dt_ms: number): void {
    if (!this.is_moving || this.status !== STATUS_PLAYING) return;
    const gw = this.stage.width;
    const gh = this.stage.height;
    let rem = Math.trunc((this.dashSpeedMilli() * dt_ms) / 1000);

    while (rem > 0 && this.is_moving && this.status === STATUS_PLAYING) {
      const dx = dirDx(this.move_dir);
      const dy = dirDy(this.move_dir);
      const nx = this.cell_x + dx;
      const ny = this.cell_y + dy;

      const can_step = inBounds(gw, gh, nx, ny) && !isWallTile(this.stage.tiles[cellIdx(gw, nx, ny)]);
      const target_x = can_step ? nx * 1000 : this.cell_x * 1000;
      const target_y = can_step ? ny * 1000 : this.cell_y * 1000;

      if (target_x === this.cell_x * 1000 && target_y === this.cell_y * 1000) {
        this.player_x_milli = this.cell_x * 1000;
        this.player_y_milli = this.cell_y * 1000;
        this.is_moving = false;
        this.squash_ms = 175;
        this.squash_dir = this.move_dir;
        if (this.shake_ms < 90) this.shake_ms = 90;
        this.sfx_flags |= SFX_WALL;
        this.spawnBurst(this.player_x_milli + dx * 350, this.player_y_milli + dy * 350, 6, COLOR_PLAYER);
        this.hitWall(nx, ny);
        if (this.queued_dir >= 0) {
          const q = this.queued_dir;
          this.queued_dir = -1;
          this.queued_ttl_ms = 0;
          this.tryStartMove(q);
        }
        break;
      }

      const dist = dx !== 0 ? absI32(target_x - this.player_x_milli) : absI32(target_y - this.player_y_milli);
      if (rem >= dist) {
        this.player_x_milli = target_x;
        this.player_y_milli = target_y;
        rem -= dist;
        if (this.enterCell(nx, ny)) break;
      } else {
        this.player_x_milli += dx * rem;
        this.player_y_milli += dy * rem;
        rem = 0;
      }
    }
  }

  private stepSentinels(dt_ms: number): void {
    const gw = this.stage.width;
    const gh = this.stage.height;

    for (let i = 0; i < this.stage.sentinels.length; i++) {
      const s = this.stage.sentinels[i];
      let nx = s.x_milli;
      let ny = s.y_milli;
      let naxis = s.axis;
      let nmax = s.max_pos;
      let naux = s.aux;
      let nvel = s.vel_dir;

      if (s.kind === ENEMY_PATROL) {
        const delta = Math.trunc((s.speed_milli * dt_ms) / 1000);
        const cur_p = s.axis === 0 ? s.x_milli : s.y_milli;
        let np = cur_p + s.vel_dir * delta;
        if (np >= s.max_pos) {
          np = s.max_pos;
          nvel = -1;
        } else if (np <= s.min_pos) {
          np = s.min_pos;
          nvel = 1;
        }
        if (s.axis === 0) nx = np;
        else ny = np;
      } else if (s.kind === ENEMY_CHARGER) {
        if (naux > 0) {
          naux = naux > dt_ms ? naux - dt_ms : 0;
        } else {
          const burst_spd = Math.trunc((s.speed_milli * 175) / 100);
          const delta = Math.trunc((burst_spd * dt_ms) / 1000);
          const cur_p = s.axis === 0 ? s.x_milli : s.y_milli;
          let np = cur_p + s.vel_dir * delta;
          if (np >= s.max_pos) {
            np = s.max_pos;
            nvel = -1;
            naux = CHARGER_PAUSE_MS;
          } else if (np <= s.min_pos) {
            np = s.min_pos;
            nvel = 1;
            naux = CHARGER_PAUSE_MS;
          }
          if (s.axis === 0) nx = np;
          else ny = np;
        }
      } else if (s.kind === ENEMY_ORBITER) {
        const delta = Math.trunc((s.speed_milli * dt_ms) / 1000);
        const x0 = s.fixed * 1000;
        const y0 = s.min_pos * 1000;
        const x1 = (s.fixed + s.max_pos) * 1000;
        const y1 = (s.min_pos + s.aux) * 1000;
        const cw = s.axis > 0;
        if (nvel === 0) {
          nx = cw ? nx + delta : nx - delta;
          if (cw && nx >= x1) { nx = x1; nvel = 1; }
          else if (!cw && nx <= x0) { nx = x0; nvel = 3; }
        } else if (nvel === 1) {
          ny = cw ? ny + delta : ny - delta;
          if (cw && ny >= y1) { ny = y1; nvel = 2; }
          else if (!cw && ny <= y0) { ny = y0; nvel = 0; }
        } else if (nvel === 2) {
          nx = cw ? nx - delta : nx + delta;
          if (cw && nx <= x0) { nx = x0; nvel = 3; }
          else if (!cw && nx >= x1) { nx = x1; nvel = 1; }
        } else {
          ny = cw ? ny - delta : ny + delta;
          if (cw && ny <= y0) { ny = y0; nvel = 0; }
          else if (!cw && ny >= y1) { ny = y1; nvel = 2; }
        }
      } else {
        const tx_m = nmax * 1000;
        const ty_m = naux * 1000;
        const delta = Math.trunc((s.speed_milli * dt_ms) / 1000);
        const dx_m = tx_m - nx;
        const dy_m = ty_m - ny;
        const dist_m = absI32(dx_m) + absI32(dy_m);
        if (dist_m <= delta) {
          nx = tx_m;
          ny = ty_m;
          const cx = nmax;
          const cy = naux;
          const rev_dir = (naxis + 2) % 4;
          let best_d = -1;
          let best_score = 999999;
          for (let dir = 0; dir < 4; dir++) {
            const cand_x = cx + dirDx(dir);
            const cand_y = cy + dirDy(dir);
            if (!inBounds(gw, gh, cand_x, cand_y)) continue;
            if (
              (cand_x === this.stage.start_x && cand_y === this.stage.start_y) ||
              (cand_x === this.stage.portal_x && cand_y === this.stage.portal_y)
            ) {
              continue;
            }
            if (!hunterTilePassable(this.stage.tiles[cellIdx(gw, cand_x, cand_y)])) continue;
            const sc = manhattan(cand_x, cand_y, this.cell_x, this.cell_y) * 10 + (dir === rev_dir ? 14 : 0);
            if (sc < best_score) {
              best_score = sc;
              best_d = dir;
            }
          }
          if (best_d >= 0) {
            naxis = best_d;
            nmax = cx + dirDx(best_d);
            naux = cy + dirDy(best_d);
            nvel = 1;
          } else {
            nvel = 0;
          }
        } else {
          if (dx_m > 0) nx += delta;
          else if (dx_m < 0) nx -= delta;
          else if (dy_m > 0) ny += delta;
          else if (dy_m < 0) ny -= delta;
          nvel = 1;
        }
      }

      s.axis = naxis;
      s.max_pos = nmax;
      s.aux = naux;
      s.x_milli = nx;
      s.y_milli = ny;
      s.vel_dir = nvel;

      if (this.status === STATUS_PLAYING && this.invuln_ms === 0) {
        const dx = this.player_x_milli - nx;
        const dy = this.player_y_milli - ny;
        if (dx * dx + dy * dy < 510 * 510) {
          this.damagePlayer(nx, ny);
        }
      }
    }
  }

  private stepFx(dt_ms: number): void {
    if (this.is_moving) {
      this.trail_accum_ms += dt_ms;
      if (this.trail_accum_ms >= 14) {
        this.trail_accum_ms = 0;
        if (this.trail.length >= MAX_TRAIL) this.trail.shift();
        this.trail.push({
          x_milli: this.player_x_milli,
          y_milli: this.player_y_milli,
          life_ms: 210,
        });
      }
    }

    const next_trail: TrailDot[] = [];
    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      const nl = t.life_ms - dt_ms;
      if (nl > 0) {
        t.life_ms = nl;
        next_trail.push(t);
      }
    }
    this.trail = next_trail;

    const next_parts: Particle[] = [];
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const nl = p.life_ms - dt_ms;
      if (nl > 0) {
        p.x_milli += Math.trunc((p.vx_milli * dt_ms) / 1000);
        p.y_milli += Math.trunc((p.vy_milli * dt_ms) / 1000);
        p.vx_milli = Math.trunc((p.vx_milli * 94) / 100);
        p.vy_milli = Math.trunc((p.vy_milli * 94) / 100);
        p.life_ms = nl;
        next_parts.push(p);
      }
    }
    this.particles = next_parts;
  }

  step(raw_dt_ms: number): void {
    const dt = raw_dt_ms < 0 ? 0 : raw_dt_ms > 50 ? 50 : Math.trunc(raw_dt_ms);
    if (dt === 0) return;

    if (this.shake_ms > 0) this.shake_ms = this.shake_ms > dt ? this.shake_ms - dt : 0;
    if (this.squash_ms > 0) this.squash_ms = this.squash_ms > dt ? this.squash_ms - dt : 0;

    if (this.status === STATUS_DYING) {
      if (this.dying_ms > dt) {
        this.dying_ms -= dt;
        if (this.dying_ms <= DEATH_SCENE_MS - 150) {
          const slow_dt = dt >= 4 ? Math.trunc(dt / 4) : 1;
          this.stepSentinels(slow_dt);
          this.stepFx(slow_dt);
        }
      } else {
        this.finishDeathScene();
      }
      return;
    }

    if (this.hit_stop_ms > 0) {
      this.hit_stop_ms = this.hit_stop_ms > dt ? this.hit_stop_ms - dt : 0;
      return;
    }

    this.time_ms += dt;
    if (this.invuln_ms > 0) this.invuln_ms = this.invuln_ms > dt ? this.invuln_ms - dt : 0;
    if (this.warp_cooldown_ms > 0) this.warp_cooldown_ms = this.warp_cooldown_ms > dt ? this.warp_cooldown_ms - dt : 0;
    if (this.queued_ttl_ms > 0) {
      this.queued_ttl_ms = this.queued_ttl_ms > dt ? this.queued_ttl_ms - dt : 0;
      if (this.queued_ttl_ms === 0) this.queued_dir = -1;
    }
    if (this.hint_timer_ms > 0) {
      this.hint_timer_ms = this.hint_timer_ms > dt ? this.hint_timer_ms - dt : 0;
      if (this.hint_timer_ms === 0) this.hint_dir = -1;
    }
    if (this.combo_timer_ms > 0) {
      this.combo_timer_ms = this.combo_timer_ms > dt ? this.combo_timer_ms - dt : 0;
      if (this.combo_timer_ms === 0) {
        if (this.combo >= 4) {
          this.hit_stop_ms = 24;
          if (this.shake_ms < 80) this.shake_ms = 80;
        }
        this.combo = 1;
      }
    }

    if (this.status === STATUS_STAGE_CLEAR) {
      this.stepFx(dt);
      if (this.clear_timer_ms > dt) {
        this.clear_timer_ms -= dt;
      } else {
        this.clear_timer_ms = 0;
        this.advanceNextStage();
      }
      return;
    }

    if (this.status === STATUS_GAME_OVER) {
      this.stepFx(dt);
      return;
    }

    this.stepMovement(dt);

    if (this.status === STATUS_PLAYING && !this.is_moving) {
      const cur_tile = this.stage.tiles[cellIdx(this.stage.width, this.cell_x, this.cell_y)];
      if (cur_tile === TILE_PULSE_SPIKE && this.pulsePhase() === 2) {
        this.damagePlayer(this.cell_x * 1000, this.cell_y * 1000);
      }
    }

    this.stepSentinels(dt);
    this.stepFx(dt);
  }

  /** Packs Snapshot v7 into `out` and returns the number of Int32s written. */
  writeSnapshot(out: Int32Array): number {
    const gw = this.stage.width;
    const gh = this.stage.height;
    const cells = gw * gh;
    const min_cap = 49 + cells + cells + 16;
    if (out.length < min_cap) return 0;

    out[0] = 7;
    out[1] = gw;
    out[2] = gh;
    out[3] = this.status;
    out[4] = this.stage_num;
    out[5] = this.stage.theme;
    out[6] = this.score;
    out[7] = this.best_score;
    out[8] = this.hearts;
    out[9] = MAX_HEARTS;
    out[10] = this.has_shield ? 1 : 0;
    out[11] = this.cores_collected;
    out[12] = this.stage.cores_total;
    out[13] = this.portal_open ? 1 : 0;
    out[14] = this.combo;
    out[15] = this.combo_timer_ms;
    out[16] = this.moves;
    out[17] = this.player_x_milli;
    out[18] = this.player_y_milli;
    out[19] = this.move_dir;
    out[20] = this.is_moving ? 1 : 0;
    out[21] = this.squash_ms;
    out[22] = this.squash_dir;
    out[23] = this.invuln_ms;
    out[24] = this.shake_ms;
    out[25] = this.pulsePhase();
    out[26] = this.pulseProgressMilli();
    out[27] = this.time_ms;
    out[28] = Number(this.stage.seed & 0xffffffffn) | 0;
    out[29] = Number((this.stage.seed >> 32n) & 0xffffffffn) | 0;
    out[30] = this.sfx_flags;
    out[31] = this.clear_timer_ms;
    out[32] = this.stage.par_moves;
    out[33] = this.tips;
    out[34] = this.currentTipCost();
    out[35] = this.currentRetryCost();
    out[36] = this.hint_timer_ms > 0 ? this.hint_dir : -1;
    out[37] = this.hint_tx;
    out[38] = this.hint_ty;
    out[39] = this.hint_steps_left;
    out[40] = this.difficulty;
    out[41] = this.last_speed_bonus;
    out[42] = this.last_clear_ms;
    out[43] = this.dying_ms;
    out[44] = this.killer_x_milli;
    out[45] = this.killer_y_milli;
    out[46] = this.reverse_left;
    out[47] = this.currentReverseCost();
    out[48] = isBossStage(this.stage_num) ? 1 : 0;
    this.sfx_flags = 0;

    let pos = 49;
    for (let i = 0; i < cells; i++) out[pos++] = this.stage.tiles[i];
    for (let i = 0; i < cells; i++) out[pos++] = this.stage.items[i];

    const n_sent = this.stage.sentinels.length;
    out[pos++] = n_sent;
    for (let i = 0; i < n_sent; i++) {
      if (pos + 5 > out.length) break;
      const s = this.stage.sentinels[i];
      const state_flag = (s.kind === ENEMY_CHARGER && s.aux > 0) || (s.kind === ENEMY_HUNTER && s.vel_dir > 0) ? 1 : 0;
      const dir_code =
        s.kind === ENEMY_PATROL || s.kind === ENEMY_CHARGER
          ? s.axis === 0
            ? s.vel_dir >= 0 ? DIR_RIGHT : DIR_LEFT
            : s.vel_dir >= 0 ? DIR_DOWN : DIR_UP
          : s.axis;
      out[pos++] = s.x_milli;
      out[pos++] = s.y_milli;
      out[pos++] = s.kind;
      out[pos++] = dir_code;
      out[pos++] = state_flag;
    }

    const n_part = this.particles.length;
    if (pos + 1 + n_part * 5 <= out.length) {
      out[pos++] = n_part;
      for (let i = 0; i < n_part; i++) {
        const p = this.particles[i];
        out[pos++] = p.x_milli;
        out[pos++] = p.y_milli;
        out[pos++] = p.max_life_ms > 0 ? Math.trunc((p.life_ms * 1000) / p.max_life_ms) : 0;
        out[pos++] = p.color_kind;
        out[pos++] = p.size_milli;
      }
    } else {
      out[pos++] = 0;
    }

    const n_trail = this.trail.length;
    if (pos + 1 + n_trail * 3 <= out.length) {
      out[pos++] = n_trail;
      for (let i = 0; i < n_trail; i++) {
        const t = this.trail[i];
        out[pos++] = t.x_milli;
        out[pos++] = t.y_milli;
        out[pos++] = Math.trunc((t.life_ms * 1000) / 210);
      }
    } else {
      out[pos++] = 0;
    }

    return pos;
  }
}

export function createEngine(seed: bigint | number, initialDiff = DIFF_EASY): EngineHandle {
  const s64 = toSeed64(seed);
  const g = new Game(s64);
  if (initialDiff !== DIFF_EASY) g.setDifficulty(initialDiff, s64);
  const snapBuf = new Int32Array(2048);

  return {
    swipe: (d) => { g.swipe(d); return 1; },
    step: (dt) => { g.step(dt); return g.status; },
    retryPaid: () => (g.retrySameStage() ? 1 : 0),
    newRun: (s) => { g.newRun(toSeed64(s)); return 1; },
    setDifficulty: (d, s) => { g.setDifficulty(d, toSeed64(s)); return 1; },
    useTip: () => (g.useTip() ? 1 : 0),
    buyTip: () => (g.buyTip() ? 1 : 0),
    setTips: (n) => { g.setTips(n); return g.tips; },
    reverse: () => (g.reverseDash() ? 1 : 0),
    nextStage: () => { g.advanceNextStage(); return 1; },
    bossHit: (bx, by) => { g.bossHit(bx, by); return 1; },
    getCoins: () => ({ silver: g.silver_coins, gold: g.gold_coins }),
    setSkin: (skinId) => { g.skin_id = Math.max(0, Math.floor(skinId)); return g.skin_id; },
    snapshot: () => {
      const n = g.writeSnapshot(snapBuf);
      return n > 0 ? snapBuf.subarray(0, n) : null;
    },
  };
}
