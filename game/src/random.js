// The one source of chance in VOIDLIGHT SURVEY: a seeded PRNG (mulberry32), so a seed always
// charts the same belt and a screenshot is a script, not a lucky moment. Nothing in the game
// calls Math.random() or reads a wall clock; every star, every storm gust and every log
// timestamp comes from here or from the simulation's own clock.

/** Turn any integer (or a string, through its characters) into a 32-bit seed. */
export function seedFrom(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value) >>> 0;
  const text = String(value ?? 'voidlight');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A mulberry32 generator: same seed, same sequence, on every machine. */
export function createRandom(seed) {
  let state = seedFrom(seed);
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    seed: state,
    next,
    /** A float in [min, max). */
    between(min, max) {
      return min + (max - min) * next();
    },
    /** An integer in [min, max]. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    /** One element of a non-empty array. */
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
  };
}

/**
 * The fixed star field of the chart, laid out once from the seed: far stars are small and dim,
 * near ones bright and few, so the belt looks like a place rather than noise. Positions are in
 * chart pixels, relative to the map panel's top-left corner.
 */
export function createStarField(random, width, height) {
  const stars = [];
  const far = 190;
  const near = 34;
  for (let index = 0; index < far; index += 1) {
    stars.push({
      x: Math.floor(random.next() * width),
      y: Math.floor(random.next() * height),
      size: random.next() < 0.82 ? 1 : 2,
      bright: 0.18 + random.next() * 0.3,
      warm: random.next() < 0.18,
    });
  }
  for (let index = 0; index < near; index += 1) {
    stars.push({
      x: Math.floor(random.next() * width),
      y: Math.floor(random.next() * height),
      size: random.next() < 0.6 ? 2 : 3,
      bright: 0.55 + random.next() * 0.45,
      warm: random.next() < 0.3,
    });
  }
  return stars;
}

/**
 * The drifting dust of the belt: slow motes that pass under the ship so thrust and drift read
 * as motion against something. Each mote keeps a fixed velocity and wraps inside the map.
 */
export function createDustField(random, width, height, count) {
  const motes = [];
  for (let index = 0; index < count; index += 1) {
    motes.push({
      x: random.next() * width,
      y: random.next() * height,
      vx: (random.next() - 0.5) * 7,
      vy: (random.next() - 0.5) * 7,
      size: random.next() < 0.75 ? 1 : 2,
      bright: 0.1 + random.next() * 0.22,
    });
  }
  return motes;
}
