// random.js — deterministic randomness for STARWARD CARTOGRAPHER.
// Every world, event roll and star is derived from one 32-bit seed through
// mulberry32, so a seed typed on the title screen rebuilds the exact same
// sector on any machine. No Math.random anywhere in world generation.

/** Hash a string or number seed into a 32-bit unsigned integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Create a mulberry32 generator: next() returns a float in [0, 1). */
export function createRng(seed) {
  let state = hashSeed(seed) || 1;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    /** Float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** Integer in [min, max] inclusive. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    /** True with the given probability. */
    chance(probability) {
      return next() < probability;
    },
    /** One element of a non-empty array. */
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
    /** A shuffled copy of the array (Fisher-Yates). */
    shuffled(items) {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    },
  };
}

/** Derive an independent stream for one subsystem of the world. */
export function forkRng(seed, streamName) {
  return createRng(`${seed}:${streamName}`);
}
