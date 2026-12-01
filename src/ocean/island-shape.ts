/**
 * The shape of an island, pure maths with no Babylon: the land's height and its coastline.
 * Shared by the island mesh (island-visual.ts), the sea's shore field (shore.ts: surf, depth
 * and colour of the water), the minimap and the fishing zones, so they never disagree.
 */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x: number, y: number, seed: number) {
  let h =
    Math.imul(x | 0, 374761393) +
    Math.imul(y | 0, 668265263) +
    Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number, seed: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export const fbm = (x: number, y: number, seed: number) =>
  noise(x, y, seed) * 0.55 +
  noise(x * 2.1, y * 2.1, seed + 7) * 0.28 +
  noise(x * 4.3, y * 4.3, seed + 13) * 0.17;
export function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * The land itself: a green island (like Lý Sơn or Cô Tô), large and varied. Four to six hills
 * along a ridge, ridged crests and gullies on the slopes and slow undulations make the relief;
 * a sandy apron rises from the water a few metres in; the coast has bays and headlands from six
 * harmonics and a crinkle, and always stays between 0.88 and 0.99 of the radius, inside the
 * ring boats collide with (`islandCollisionRadius`, the radius plus 4 m), so no boat sails
 * through land and the invisible wall never stands far off the beach. Seeded and pure: every client gets the same.
 */
export type IslandArchetype = "crag" | "twin" | "mesa" | "atoll";

const ARCHETYPES: readonly IslandArchetype[] = [
  "crag",
  "twin",
  "mesa",
  "atoll",
];

/**
 * Deterministic visual archetype for an island seed: rotates evenly across the 8 game islands
 * (`islandSeed(i) = 11 + i * 7`) and hashes cleanly for any other seed.
 */
export function islandArchetype(seed: number): IslandArchetype {
  const delta = seed - 11;
  if (delta >= 0 && delta % 7 === 0) {
    return ARCHETYPES[(delta / 7) % ARCHETYPES.length]!;
  }
  return ARCHETYPES[Math.abs(seed | 0) % ARCHETYPES.length]!;
}

export interface IslandShape {
  /** The visual/geological archetype shaping this island's inland silhouette. */
  archetype: IslandArchetype;
  /** The highest point of the land, in metres. */
  peak: number;
  /** Terrain height at island-local (x, z); the sea is at 0. */
  height(x: number, z: number): number;
  /** Distance from the centre to the waterline in the direction `angle` (radians). */
  coast(angle: number): number;
}

export const COAST_MIN = 0.88;
export const COAST_MAX = 0.99;

/**
 * The beach and the shelf off it, one gently shelving profile shared by the terrain and the
 * sea's seabed (shore.ts), so what is drawn under the water is what the land does.
 *
 * Underwater, `e` metres off the waterline, the floor is `shelfDepth(e)` deep: 0.07 of the
 * distance at the sand (4 degrees), steepening slowly (0.75 m at 10 m, 2 m at 25 m and
 * 2.2 m at 28 m out) and levelling off in the end (8 m at most, the open floor is the sea's
 * own, shore.ts). On land, `d` metres inland, the sand rises as `beachRise(d)`: a slope of
 * 0.07 at the waterline (4 degrees) that steepens a little, 1.0 m at about 13 m, easing off
 * to `BEACH_TOP` where the grass takes over.
 */
export const BEACH_TOP = 1.2;
/** The sand's numbers (also in the sea's shader, shore.ts): slope at the waterline, curve. */
export const BEACH = { slope: 0.07, curve: 0.0062 } as const;
/** The shelf's numbers (also written into the sea's shader, shore.ts): slope, curve, depth cap. */
export const SHELF = { slope: 0.07, curve: 0.0008, cap: 8 } as const;
export function shelfDepth(e: number): number {
  const raw = e * (SHELF.slope + SHELF.curve * e);
  return SHELF.cap * (1 - Math.exp(-raw / SHELF.cap));
}
export function beachRise(d: number): number {
  const raw = d * (BEACH.slope + BEACH.curve * d);
  return BEACH_TOP * (1 - Math.exp(-raw / BEACH_TOP));
}
/** About how wide the dry sand is (m): where the beach has risen to a metre and the grass begins. */
export const DRY_SAND = 11;
/**
 * The terrain as it is drawn (island-visual.ts, and the swash sheet laid on it): the same as
 * `height` on land and a further `BED_DIP` m lower just off the sand. On the gentle shelf a
 * wave trough (the sea falls 0.7 m below its mean now) would otherwise bare 10 m of seabed;
 * the dip keeps that to about 2 m. The sea is opaque, so nothing else shows the difference.
 */
export const BED_DIP = 0.65;
export const drawnBed = (y: number) =>
  y >= 0 ? y : y - BED_DIP * (1 - Math.exp(y / 0.06));
/** Where the hills start to rise behind the beach (m inland) and how far they take to arrive. */
export const HILLS_FROM = 9;
export const hillsReach = (radius: number) =>
  Math.max(14, Math.min(radius * 0.5, 22));

export function islandShape(seed: number, radius: number): IslandShape {
  const rng = random(seed ^ 0x51ed);
  // Bays and headlands: six harmonics round the coast and a crinkle, kept within
  // [COAST_MIN, COAST_MAX] and in the original rng order so shore.ts, swash.ts and shipyard.ts stay exact.
  const ks = [2, 3, 5, 7, 11, 17];
  const amps = [0.018, 0.013, 0.009, 0.006, 0.004, 0.003];
  const harmonics = ks.map((k, i) => ({
    k,
    amp: amps[i]!,
    phase: rng() * Math.PI * 2,
  }));
  const coast = (angle: number) => {
    let f = 0.935;
    for (const { k, amp, phase } of harmonics)
      f += amp * Math.sin(k * angle + phase);
    f +=
      0.016 *
      (noise(Math.cos(angle) * 3 + 9, Math.sin(angle) * 3 + 9, seed + 21) -
        0.5);
    return radius * Math.min(COAST_MAX, Math.max(COAST_MIN, f));
  };
  const archetype = islandArchetype(seed);
  const ridge = rng() * Math.PI;
  const cosR = Math.cos(ridge);
  const sinR = Math.sin(ridge);
  const bayAngle = ridge + Math.PI / 2 + (rng() - 0.5) * 0.4;

  const count = 4 + Math.floor(rng() * 3);
  const hills = Array.from({ length: count }, (_, i) => {
    const a = (i / (count - 1) - 0.5) * radius * 0.8;
    const b = (rng() - 0.5) * 0.5 * radius;
    return {
      x: cosR * a - sinR * b,
      z: sinR * a + cosR * b,
      h: 0.45 + rng() * 0.55,
      s2: 2 * (radius * (0.27 + rng() * 0.12)) ** 2,
    };
  });
  // Distinct, dramatic elevation ceilings per archetype (capped at 72 m for huge islands).
  const peakFactor =
    archetype === "crag"
      ? 0.34 + rng() * 0.04
      : archetype === "twin"
        ? 0.29 + rng() * 0.04
        : archetype === "mesa"
          ? 0.26 + rng() * 0.035
          : 0.23 + rng() * 0.035;
  const peak = Math.min(72, radius * peakFactor);
  const base = 0.9;
  const slow = 0.045 / (1 + radius / 150);

  // Pre-computed peak geometry along each island's ridge axis.
  const twinOffset = radius * 0.42;
  const twinS2A = 2 * (radius * 0.21) ** 2;
  const twinS2B = 2 * (radius * 0.18) ** 2;
  const saddleS2 = 2 * (radius * 0.24) ** 2;
  const cragS2A = 2 * (radius * 0.2) ** 2;
  const cragS2B = 2 * (radius * 0.15) ** 2;
  const cragS2C = 2 * (radius * 0.13) ** 2;
  const cragShift = radius * 0.22;

  // Inland relief in relative units: dramatic cliffs, canyons, stepped mesas, and crescent ridges.
  const relief = (x: number, z: number) => {
    const along = x * cosR + z * sinR;
    const across = -x * sinR + z * cosR;
    const undul = fbm(x * slow + 3, z * slow, seed);
    const crest =
      1 - Math.abs(2 * fbm(x * 0.016 + 40, z * 0.016 + 40, seed + 5) - 1);

    if (archetype === "crag") {
      // Dramatic asymmetric karst peaks with jagged ridged spine and stepped cliff ledges.
      const p1 = Math.exp(
        -((along - cragShift) ** 2 + (across * 1.25) ** 2) / cragS2A,
      );
      const p2 =
        0.72 *
        Math.exp(
          -(
            (along + cragShift * 1.15) ** 2 +
            (across - cragShift * 0.45) ** 2
          ) / cragS2B,
        );
      const p3 =
        0.54 *
        Math.exp(
          -(
            (along - cragShift * 0.15) ** 2 +
            (across + cragShift * 0.95) ** 2
          ) / cragS2C,
        );
      let sum = 0.14 * undul + 0.28 * crest * crest + p1 + p2 + p3;
      // Stepped limestone cliff strata.
      sum += 0.045 * Math.sin(sum * 7.8);
      return Math.max(0, sum);
    }

    if (archetype === "twin") {
      // Two strongly asymmetric craggy peaks separated by a deep carved saddle canyon.
      const p1 = Math.exp(
        -((along - twinOffset) ** 2 + (across * 1.2) ** 2) / twinS2A,
      );
      const p2 =
        0.74 *
        Math.exp(
          -((along + twinOffset * 0.95) ** 2 + (across * 1.25) ** 2) / twinS2B,
        );
      const canyon =
        1 - 0.78 * Math.exp(-(along * along + (across * 0.7) ** 2) / saddleS2);
      let sum = (p1 + p2 + 0.14 * undul + 0.14 * crest * crest) * canyon;
      sum += 0.03 * Math.sin(sum * 6.5);
      return Math.max(0, sum);
    }

    if (archetype === "mesa") {
      // Steep-walled stepped volcanic/limestone plateau (Ly Son style) with lower coastal terrace.
      const r2 =
        (along / (radius * 0.56)) ** 2 + (across / (radius * 0.46)) ** 2;
      const u = Math.exp(-r2);
      const plateau = smooth(0.26, 0.46, u);
      const bench = 0.34 * smooth(0.08, 0.22, u);
      // Slight rocky rim lift around the edge of the plateau.
      const rim = 0.08 * Math.exp(-(((u - 0.44) / 0.08) ** 2));
      return plateau + bench + rim + 0.07 * undul + 0.04 * crest * crest;
    }

    // "atoll": protective high curved cliff ridge wrapping behind a low sandy crescent bay.
    const bayX = Math.cos(bayAngle);
    const bayZ = Math.sin(bayAngle);
    const toBay = (x * bayX + z * bayZ) / radius;
    // Ridge sits on the opposite side of the bay (toBay < 0) and curves round the two horns.
    const back = smooth(-0.15, -0.68, toBay);
    const horn =
      0.55 *
      Math.exp(-(((toBay - 0.05) / 0.35) ** 2)) *
      smooth(0.18, 0.55, Math.abs(along) / radius);
    let sum = 0.14 * undul + 0.18 * crest * crest + back * 0.95 + horn;
    for (const hill of hills)
      sum +=
        0.25 *
        hill.h *
        Math.exp(-((x - hill.x) ** 2 + (z - hill.z) ** 2) / hill.s2);
    // Keep the inner bay lowland open and gentle for huts/palms.
    const bayClear = 1 - 0.72 * smooth(0.05, 0.52, toBay);
    return Math.max(0, sum * bayClear);
  };
  // The sand apron rises from the water, the grass takes over a few metres in (the same on every
  // island, so the beach is always as wide), and the hills/cliffs rise behind it.
  const parts = (x: number, z: number) => {
    const d = coast(Math.atan2(z, x)) - Math.hypot(x, z);
    const shore = d >= 0 ? beachRise(d) : -shelfDepth(-d);
    const grass = smooth(HILLS_FROM, HILLS_FROM + hillsReach(radius), d);
    // Keep a gentle grassy coastal bench behind the dry sand for huts/palms, then rise into cliffs.
    const inland = smooth(
      HILLS_FROM + 6,
      HILLS_FROM +
        6 +
        Math.max(18, radius * (archetype === "mesa" ? 0.52 : 0.6)),
      d,
    );
    return { shore, grass, inland, relief: inland > 0 ? relief(x, z) : 0 };
  };
  // Scale the relief so the highest point of the land is exactly `peak`.
  const grid = 160;
  const samples: { a: number; b: number }[] = [];
  for (let i = 0; i <= grid; i++)
    for (let j = 0; j <= grid; j++) {
      const p = parts(
        ((i / grid) * 2 - 1) * radius,
        ((j / grid) * 2 - 1) * radius,
      );
      samples.push({
        a: p.shore + p.grass * base,
        b: p.inland * p.relief,
      });
    }
  let low = 0;
  let high = peak * 4;
  for (let k = 0; k < 30; k++) {
    const mid = (low + high) / 2;
    if (samples.some(({ a, b }) => a + mid * b > peak)) high = mid;
    else low = mid;
  }
  const scale = low;
  const height = (x: number, z: number) => {
    const p = parts(x, z);
    return p.shore + p.grass * base + p.inland * scale * p.relief;
  };
  return { archetype, peak, height, coast };
}
