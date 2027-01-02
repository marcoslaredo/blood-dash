const MASK64 = 0xffffffffffffffffn;
const C_GAMMA = 0x9e3779b97f4a7c15n;
const C_MUL1 = 0xbf58476d1ce4e5b9n;
const C_MUL2 = 0x94d049bb133111ebn;
const C_ATTEMPT = 0xd6e8feb86659fd93n;

/** Deterministic 64-bit SplitMix64 PRNG matching legacy rng.blood bit-for-bit. */
export class Rng {
  state: bigint;

  constructor(seed: bigint) {
    const s = seed & MASK64;
    this.state = s === 0n ? C_GAMMA : s;
  }

  static fromSeed(seed: bigint): Rng {
    return new Rng(seed);
  }

  nextU64(): bigint {
    this.state = (this.state + C_GAMMA) & MASK64;
    const z = this.state;
    const z1 = ((z ^ (z >> 30n)) * C_MUL1) & MASK64;
    const z2 = ((z1 ^ (z1 >> 27n)) * C_MUL2) & MASK64;
    return (z2 ^ (z2 >> 31n)) & MASK64;
  }

  nextBelow(bound: number): number {
    if (bound <= 1) return 0;
    return Number(this.nextU64() % BigInt(bound));
  }

  nextRangeI32(lo: number, hiExcl: number): number {
    if (hiExcl <= lo) return lo;
    return lo + this.nextBelow(hiExcl - lo);
  }

  chance(percent: number): boolean {
    return this.nextBelow(100) < percent;
  }
}

export function mixSeed(base: bigint, stage: bigint, attempt: bigint): bigint {
  const a = (base ^ ((stage * C_GAMMA) & MASK64)) & MASK64;
  const b = (a ^ ((attempt * C_ATTEMPT) & MASK64)) & MASK64;
  const z = (b + C_GAMMA) & MASK64;
  const z1 = ((z ^ (z >> 30n)) * C_MUL1) & MASK64;
  const z2 = ((z1 ^ (z1 >> 27n)) * C_MUL2) & MASK64;
  return (z2 ^ (z2 >> 31n)) & MASK64;
}

/** Deterministic 64-bit Daily Challenge seed for a YYYY-MM-DD date key. */
export function getDailySeed64(dateKey: string): bigint {
  let h1 = 0x811c9dc5n;
  let h2 = 0x9e3779b9n;
  const str = `BLOOD_DASH_DAILY_${dateKey}`;
  for (let i = 0; i < str.length; i++) {
    const c = BigInt(str.charCodeAt(i));
    h1 = ((h1 ^ c) * 0x01000193n) & 0xffffffffn;
    h2 = ((h2 ^ (c * 131n)) * 0x85ebca6bn) & 0xffffffffn;
  }
  const res = (h1 << 32n) | (h2 || 1n);
  return res === 0n ? 0x517cc1b7n : res;
}
