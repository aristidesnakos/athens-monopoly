/**
 * Seedable PRNG carried in game state: sfc32 (four 32-bit words), seeded through a
 * string hash so numeric and string seeds both work. Pure functions over a mutable
 * 4-tuple; the engine only ever mutates the copy inside a freshly cloned state.
 */

export type RngState = [number, number, number, number];

function hash32(str: string): () => number {
  // xmur3
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export function seedRng(seed: number | string): RngState {
  const h = hash32(`peripatos:${String(seed)}`);
  const s: RngState = [h(), h(), h(), h()];
  // warm up
  for (let i = 0; i < 12; i++) nextU32(s);
  return s;
}

/** Advance the state in place and return a uint32. */
export function nextU32(s: RngState): number {
  let [a, b, c, d] = s;
  a >>>= 0;
  b >>>= 0;
  c >>>= 0;
  d >>>= 0;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  s[0] = a >>> 0;
  s[1] = b >>> 0;
  s[2] = c >>> 0;
  s[3] = d >>> 0;
  return t >>> 0;
}

/** Uniform integer in [0, n) by rejection sampling (no modulo bias). */
export function nextInt(s: RngState, n: number): number {
  if (n <= 1) return 0;
  const limit = Math.floor(0x100000000 / n) * n;
  for (;;) {
    const x = nextU32(s);
    if (x < limit) return x % n;
  }
}

export function rollDie(s: RngState): number {
  return 1 + nextInt(s, 6);
}

/** Fisher–Yates, in place, i from n−1 down to 1. */
export function shuffleInPlace<T>(s: RngState, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextInt(s, i + 1);
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

/** A tiny standalone PRNG for bots (they must never consume the game's PRNG). */
export class Random {
  private s: RngState;
  constructor(seed: number | string) {
    this.s = seedRng(`bot:${seed}`);
  }
  next(): number {
    return nextU32(this.s) / 0x100000000;
  }
  int(n: number): number {
    return nextInt(this.s, n);
  }
  pick<T>(xs: readonly T[]): T {
    return xs[this.int(xs.length)];
  }
}
