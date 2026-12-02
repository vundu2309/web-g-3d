import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Curve3 } from "@babylonjs/core/Maths/math.path";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { Geo, rgbOf } from "./geo.ts";
import {
  addBoulders,
  addBushes,
  addDriftwood,
  addFlowers,
  addGrass,
  addHut,
  addBoardwalk,
  addRowboat,
  addShells,
  addTrees,
  addVillageCluster,
  type PropSummary,
} from "./island-props.ts";
import type { KeepOut } from "./island-layout.ts";
import { hex, meshFrom, mergeParts, paint } from "./mesh-parts.ts";
import { PAL } from "./art/colors.ts";
import { SIDES, cylinderMesh, sphereMesh } from "./art/shapes.ts";
import { glowMaterial, useSolid } from "./art/materials.ts";
import {
  drawnBed,
  islandShape,
  noise,
  random,
  smooth,
} from "./island-shape.ts";

export {
  COAST_MAX,
  COAST_MIN,
  islandArchetype,
  islandShape,
  type IslandArchetype,
  type IslandShape,
} from "./island-shape.ts";

/**
 * Procedural island: low-poly terrain with beach, grass and rock, bushes, grass, flowers, a
 * boardwalk and an optional lighthouse merged into ONE vertex-coloured mesh. The palms, trees,
 * boulders and hut that the Blender models replace (island-models.ts) are a second mesh,
 * `fallback`, parented to the first, so they can be swapped out once the models load. A
 * backdrop island keeps everything in one mesh. Seeded, so every client builds the identical
 * island.
 */
export interface IslandOptions {
  seed: number;
  radius: number;
  lighthouse?: boolean;
  /** A far backdrop island beyond the sea's edge: coarser, with only palms. */
  distant?: boolean;
}

export interface IslandLamp {
  x: number;
  y: number;
  z: number;
  kind: "pier" | "fire" | "tower";
}

export interface IslandVisual {
  mesh: Mesh;
  /**
   * The procedural palms, trees, boulders and hut (a child of `mesh`), drawn until the models
   * replace them (`placeIslandProps` disposes it and clears this). Undefined on a backdrop island.
   */
  fallback?: Mesh;
  /** Emissive interior window & doorway panes for coastal cottages (child of `mesh`, lit at night). */
  windows?: Mesh;
  /** Terrain height at island-local (x, z). */
  height(x: number, z: number): number;
  /** Distance from the centre to the waterline in a direction (radians). */
  coast(angle: number): number;
  seed: number;
  radius: number;
  peak: number;
  /** Island-local places the model props stay off: boardwalk, rowboat, driftwood, lighthouse, watchtower, sea stacks. */
  keepOut: KeepOut[];
  /** Triangles in the island (both meshes), and what was placed on it. */
  triangles: number;
  props: PropSummary;
  /** Island-local centre of the lighthouse lamp, when the island has a lighthouse (it glows at night). */
  lamp?: { x: number; y: number; z: number };
  /** Island-local night lamps (boardwalk pier lantern, beach campfire, summit watchtower lantern). */
  lamps: IslandLamp[];
}

export function createIsland(
  scene: Scene,
  { seed, radius, lighthouse = false, distant = false }: IslandOptions,
): IslandVisual {
  const rng = random(seed);
  const { archetype, peak, height, coast } = islandShape(seed, radius);

  // Terrain grid with colours from height, slope, geological strata and curvature. It reaches out
  // over the shallow shelf (the coast is inside 0.99 of the radius); the sea's surface hides
  // everything deeper than the waves' troughs, so cells wholly deeper than 0.9 m are left out.
  const extent = radius * 1.4;
  // Cells about 3.5 m wide whatever the size, so a big island keeps the beach's detail.
  const segments = distant
    ? 28
    : Math.min(240, Math.max(76, Math.round((extent * 2) / 3.5)));
  const floor = -0.9;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const wet = hex(PAL.sand.wet);
  const sand = hex(PAL.sand.dry);
  const grassLow = hex(PAL.plants.grassLow);
  const grassHigh = hex(PAL.plants.grassHigh);
  const moss = hex(PAL.stone.moss);
  const rock = hex(PAL.stone.rock);
  const rockDark = hex(PAL.stone.dark);
  const limestone = hex(PAL.stone.limestone);
  const cliffWarm = hex(PAL.stone.cliffWarm);
  const soil = hex(PAL.stone.soil);
  const dry = hex(PAL.plants.grassDry);
  const rockFrom =
    archetype === "crag" ? 0.28 : archetype === "mesa" ? 0.28 : 0.34;
  const rockTo =
    archetype === "crag" ? 0.56 : archetype === "mesa" ? 0.56 : 0.64;
  const stride = segments + 1;
  const cell = (extent * 2) / segments;
  const heights = new Float32Array(stride * stride);
  for (let iz = 0; iz <= segments; iz++) {
    const z = -extent + iz * cell;
    for (let ix = 0; ix <= segments; ix++) {
      const x = -extent + ix * cell;
      const y = height(x, z);
      heights[iz * stride + ix] = y;
      positions.push(x, Math.max(drawnBed(y), floor), z);
    }
  }
  const invTwoCell = 1 / (2 * cell);
  for (let iz = 0; iz <= segments; iz++) {
    const z = -extent + iz * cell;
    const izPrev = Math.max(0, iz - 1);
    const izNext = Math.min(segments, iz + 1);
    for (let ix = 0; ix <= segments; ix++) {
      const x = -extent + ix * cell;
      const idx = iz * stride + ix;
      const y = heights[idx]!;
      let c: Color3;
      let shade = 1;
      if (y < 0.15) {
        c = wet;
      } else if (y < 0.5) {
        c = Color3.Lerp(wet, sand, (y - 0.15) / 0.35);
      } else {
        const ixPrev = Math.max(0, ix - 1);
        const ixNext = Math.min(segments, ix + 1);
        const hL = heights[iz * stride + ixPrev]!;
        const hR = heights[iz * stride + ixNext]!;
        const hD = heights[izPrev * stride + ix]!;
        const hU = heights[izNext * stride + ix]!;
        const slope = Math.hypot(
          (hR - hL) * invTwoCell,
          (hU - hD) * invTwoCell,
        );
        // Local curvature from cached grid neighbours (0 extra height() calls): concave gullies darken & pick up moss.
        const curv = y - (hL + hR + hD + hU) * 0.25;
        // Patches of dry grass, ripples in the sand and rocky outcrops, from slow noise.
        const patch = noise(x * 0.09 + 20, z * 0.09, seed + 3);
        const ripple = noise(x * 0.7, z * 0.7, seed + 5) - 0.5;
        const outcrop = noise(x * 0.13 + 40, z * 0.13, seed + 9);
        const beach = Color3.Lerp(
          sand,
          wet,
          0.1 + 0.25 * Math.max(0, ripple + 0.2),
        );
        const hRatio = Math.min(
          1,
          Math.max(0, (y - 1) / Math.max(peak * 0.85, 1)),
        );
        let green = Color3.Lerp(grassLow, grassHigh, hRatio);
        // Damp moss in sheltered concave gullies, sun-warmed dry grass on exposed ridges.
        green = Color3.Lerp(green, moss, smooth(-0.06, -0.32, curv) * 0.55);
        green = Color3.Lerp(
          green,
          dry,
          smooth(0.55, 0.76, patch + hRatio * 0.12) * 0.65,
        );
        // Stratified coastal cliff rock on steep slopes, upper crag peaks, and jutting headlands.
        const headlandBand = smooth(0.55, 1.15, y) * smooth(3.8, 2.5, y);
        const headland =
          headlandBand > 0.005
            ? smooth(radius * 0.945, radius * 0.985, coast(Math.atan2(z, x))) *
              0.55 *
              headlandBand
            : 0;
        const cragPeak =
          archetype === "crag" ? smooth(peak * 0.68, peak * 0.92, y) * 0.45 : 0;
        const rockWeight = Math.min(
          1,
          Math.max(
            y > 1.6
              ? smooth(rockFrom, rockTo, slope + (outcrop - 0.5) * 0.14)
              : 0,
            cragPeak,
            headland,
          ),
        );
        if (rockWeight > 0.01) {
          const strata = 0.5 + 0.5 * Math.sin(y * 1.4 + patch * 3.1);
          const warmBand = smooth(0.35, 0.75, outcrop);
          const bandA = Color3.Lerp(rockDark, rock, strata);
          const bandB = Color3.Lerp(cliffWarm, limestone, strata);
          const cliffCol = Color3.Lerp(bandA, bandB, warmBand * 0.75);
          // Warm coastal soil skirt where grass meets exposed cliff faces.
          const skirt = Math.min(1, rockWeight * (1 - rockWeight) * 2.4);
          green = Color3.Lerp(green, soil, skirt * 0.65);
          green = Color3.Lerp(green, cliffCol, rockWeight);
        }
        // Sand fades into grass/rock behind the beach, unevenly.
        c = Color3.Lerp(beach, green, smooth(0.95, 1.45, y + ripple * 0.5));
        shade = 1 + Math.max(-0.11, Math.min(0.06, curv * 0.22));
      }
      const jitter = (rng() - 0.5) * 0.045;
      colors.push(
        Math.min(1, Math.max(0, c.r * shade + jitter)),
        Math.min(1, Math.max(0, c.g * shade + jitter)),
        Math.min(1, Math.max(0, c.b * shade + jitter)),
        1,
      );
    }
  }
  const deep = (i: number) => positions[i * 3 + 1]! <= floor;
  for (let iz = 0; iz < segments; iz++)
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * (segments + 1) + ix;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      if (deep(a) && deep(b) && deep(c) && deep(d)) continue;
      indices.push(a, b, c, b, d, c);
    }
  const parts: Mesh[] = [
    meshFrom("terrain", scene, positions, indices, colors),
  ];
  // What the models replace goes to its own mesh (on a play island), in the same order and
  // from the same random stream as always, so the rest of the island does not move.
  const swappable: Mesh[] = distant ? parts : [];

  const place = (
    mesh: Mesh,
    color: number,
    x: number,
    y: number,
    z: number,
    scale: [number, number, number] = [1, 1, 1],
    into: Mesh[] = parts,
  ) => {
    mesh.position.set(x, y, z);
    mesh.scaling.set(...scale);
    paint(mesh, hex(color));
    into.push(mesh);
    return mesh;
  };

  function palm(x: number, z: number) {
    const base = height(x, z) - 0.1;
    const lean = (rng() - 0.5) * 1.8;
    const tall = 4.2 + rng() * 2.2;
    const yaw = rng() * Math.PI * 2;
    const spin = (px: number, pz: number) =>
      new Vector3(
        x + px * Math.cos(yaw) - pz * Math.sin(yaw),
        0,
        z + px * Math.sin(yaw) + pz * Math.cos(yaw),
      );
    const path = Curve3.CreateCatmullRomSpline(
      [
        new Vector3(0, 0, 0),
        new Vector3(lean * 0.35, tall * 0.5, 0),
        new Vector3(lean, tall, 0),
      ],
      8,
    )
      .getPoints()
      .map((p) => {
        const w = spin(p.x, p.z);
        return new Vector3(w.x, base + p.y, w.z);
      });
    swappable.push(
      paint(
        MeshBuilder.CreateTube(
          "trunk",
          { path, radius: 0.2, tessellation: 6 },
          scene,
        ),
        hex(PAL.wood.mid),
      ),
    );
    const top = path[path.length - 1]!;
    for (let i = 0; i < 8; i++) {
      const rows = 6;
      const fp: number[] = [];
      const fi: number[] = [];
      for (let r = 0; r <= rows; r++) {
        const along = r / rows;
        const half = 0.42 * (1 - along * 0.75);
        for (const side of [-1, 1])
          fp.push(
            side * half,
            along * 3 - along * along * 1.1 * 1.5,
            along * 3,
          );
      }
      for (let r = 0; r < rows; r++)
        fi.push(r * 2, r * 2 + 1, r * 2 + 2, r * 2 + 1, r * 2 + 3, r * 2 + 2);
      const frond = meshFrom(
        "frond",
        scene,
        fp,
        fi,
        hex(i % 2 ? PAL.plants.frond : PAL.plants.leaves[1]!),
      );
      frond.position.copyFrom(top);
      frond.rotation.y = (i / 8) * Math.PI * 2;
      swappable.push(frond);
    }
    for (let i = 0; i < 3; i++) {
      const nut = sphereMesh(scene, 0.3, SIDES.thin, "nut");
      nut.position.set(
        top.x + Math.cos(i * 2.1) * 0.28,
        top.y - 0.2,
        top.z + Math.sin(i * 2.1) * 0.28,
      );
      paint(nut, hex(PAL.wood.deep));
      swappable.push(nut);
    }
  }

  let palms = 0;
  let attempts = 0;
  while (
    palms < Math.round(Math.min(radius, 24) / (distant ? 9 : 2.3)) &&
    attempts++ < 400
  ) {
    const angle = rng() * Math.PI * 2;
    const distance = radius * (0.35 + rng() * 0.6);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const y = height(x, z);
    if (y > 0.7 && y < peak * 0.55) {
      palm(x, z);
      palms++;
    }
  }
  for (let i = 0; i < (distant ? 0 : 9); i++) {
    const angle = rng() * Math.PI * 2;
    const distance = radius * (0.5 + rng() * 0.6);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (height(x, z) <= 0.2) continue;
    const size = 0.5 + rng() * 1.1;
    const rockMesh = MeshBuilder.CreatePolyhedron(
      "rock",
      { type: 1, size },
      scene,
    );
    place(
      rockMesh,
      PAL.stone.rock,
      x,
      Math.max(height(x, z), 0) + size * 0.25,
      z,
      [0.85 + rng() * 0.3, 0.7 + rng() * 0.3, 0.85 + rng() * 0.3],
      swappable,
    );
    rockMesh.rotation.y = rng() * 6;
  }
  // The small things: grass, flowers, bushes, trees, shells, driftwood, boulders at the
  // shore, a boardwalk, a hut and a rowboat. One buffer, one mesh.
  const geo = new Geo();
  const glowGeo = distant ? undefined : new Geo();
  const taken: { x: number; z: number; r: number }[] = [];
  const ctx = { geo, rng, height, coast, radius, peak, taken };
  const swapGeo = distant ? geo : new Geo();
  const swapCtx = { ...ctx, geo: swapGeo };
  const keepOut: KeepOut[] = [];
  // Bigger islands get more of everything, but only up to a phone-sized budget.
  const f = Math.min(2, Math.max(1.25, radius / 60));
  const props: PropSummary = {
    grass: 0,
    flowers: 0,
    shells: 0,
    driftwood: 0,
    boulders: 0,
    bushes: 0,
    trees: 0,
    boardwalk: false,
    hut: false,
    boat: false,
  };
  const lamps: IslandLamp[] = [];
  if (!distant) {
    props.grass = addGrass(ctx, Math.round(520 * f));
    props.flowers = addFlowers(ctx, Math.round(90 * f));
    props.bushes = addBushes(swapCtx, Math.round(26 * f));
    props.trees = addTrees(swapCtx, Math.round(7 * f));
    props.shells = addShells(ctx, Math.round(50 * f));
    props.driftwood = addDriftwood(ctx, Math.round(5 * f));
    props.boulders = addBoulders(swapCtx, Math.round(6 * f));
    const walk = addBoardwalk(ctx);
    props.boardwalk = !!walk;
    props.hut = !!addHut(swapCtx);
    const boat = addRowboat(ctx, walk);
    props.boat = !!boat;
    const village = addVillageCluster(ctx, walk, boat, glowGeo);
    if (walk) {
      // The boardwalk starts at least half the radius out; keep the whole run clear.
      const from = radius * 0.45;
      keepOut.push({
        ax: Math.cos(walk.angle) * from,
        az: Math.sin(walk.angle) * from,
        bx: walk.x,
        bz: walk.z,
        r: 1.5,
      });
      if (walk.lamp) lamps.push({ ...walk.lamp, kind: "pier" });
    }
    if (boat)
      keepOut.push({ ax: boat.x, az: boat.z, bx: boat.x, bz: boat.z, r: 2 });
    if (village) lamps.push({ ...village.lamp, kind: "fire" });
    for (const { x, z, r } of taken)
      keepOut.push({ ax: x, az: z, bx: x, bz: z, r });
  } else props.bushes = addBushes(ctx, Math.min(12, Math.round(4 * f)));

  let lamp: { x: number; y: number; z: number } | undefined;
  if (lighthouse) {
    // On the highest point of the land (a 0.5 m search over the middle of the island).
    let bestX = 0;
    let bestZ = 0;
    let best = -Infinity;
    const step = Math.max(0.5, (radius * 1.4) / 240);
    for (let x = -radius * 0.7; x <= radius * 0.7; x += step)
      for (let z = -radius * 0.7; z <= radius * 0.7; z += step) {
        const y = height(x, z);
        if (y > best) {
          best = y;
          bestX = x;
          bestZ = z;
        }
      }
    // Sunk to the lowest ground under its foot, so no side floats.
    let foot = best;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      foot = Math.min(
        foot,
        height(bestX + Math.cos(a) * 1.5, bestZ + Math.sin(a) * 1.5),
      );
    }
    const base = foot - 0.1;
    lamp = { x: bestX, y: base + 10.6, z: bestZ };
    keepOut.push({ ax: bestX, az: bestZ, bx: bestX, bz: bestZ, r: 3 });
    for (let i = 0; i < 4; i++) {
      const bottomR = 1.5 - i * 0.14;
      place(
        cylinderMesh(scene, {
          top: (bottomR - 0.14) * 2,
          bottom: bottomR * 2,
          height: 2.3,
          sides: SIDES.round,
        }),
        i % 2 ? PAL.paint.red : PAL.paint.cream,
        bestX,
        base + 1.15 + i * 2.3,
        bestZ,
      );
    }
    place(
      cylinderMesh(scene, {
        top: 3,
        bottom: 3,
        height: 0.22,
        sides: SIDES.round,
      }),
      PAL.metal.steel,
      bestX,
      base + 9.3,
      bestZ,
    );
    place(
      cylinderMesh(scene, {
        top: 1.5,
        bottom: 1.5,
        height: 1.2,
        sides: SIDES.round,
      }),
      PAL.light.lamp,
      bestX,
      base + 10,
      bestZ,
    );
    place(
      cylinderMesh(scene, {
        top: 0,
        bottom: 2,
        height: 1.1,
        sides: SIDES.round,
      }),
      PAL.paint.red,
      bestX,
      base + 11.15,
      bestZ,
    );
    // A door, windows and a railing round the gallery.
    const dark = rgbOf(PAL.stone.night);
    geo.box(
      bestX + 1.46,
      base + 0.8,
      bestZ,
      0.05,
      0.8,
      0.4,
      rgbOf(PAL.wood.deep),
    );
    for (const [h, a] of [
      [3.4, 0.6],
      [5.9, 2.4],
      [7.6, 4.2],
    ] as const)
      geo.box(
        bestX + Math.cos(a) * 1.2,
        base + h,
        bestZ + Math.sin(a) * 1.2,
        0.05,
        0.3,
        0.18,
        dark,
        a,
      );
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      geo.box(
        bestX + Math.cos(a) * 1.4,
        base + 9.75,
        bestZ + Math.sin(a) * 1.4,
        0.04,
        0.3,
        0.04,
        rgbOf(PAL.paint.red),
      );
    }
  } else if (!distant) {
    // Non-lighthouse play island: a grounded wooden coastal watchtower ("chòi canh biển") on the peak.
    let bestX = 0;
    let bestZ = 0;
    let best = -Infinity;
    const step = Math.max(0.5, (radius * 1.4) / 240);
    for (let x = -radius * 0.7; x <= radius * 0.7; x += step)
      for (let z = -radius * 0.7; z <= radius * 0.7; z += step) {
        const y = height(x, z);
        if (y > best) {
          best = y;
          bestX = x;
          bestZ = z;
        }
      }
    let foot = best;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      foot = Math.min(
        foot,
        height(bestX + Math.cos(a) * 1.7, bestZ + Math.sin(a) * 1.7),
      );
    }
    const base = foot - 0.25;
    const deckY = base + 4.4;
    const woodDeep = rgbOf(PAL.wood.deep);
    const woodMid = rgbOf(PAL.wood.mid);
    const woodLight = rgbOf(PAL.wood.light);
    // Four sturdy corner stilts rising from the rock peak to the lookout deck & roof eaves.
    for (const [ox, oz] of [
      [-1.15, -1.15],
      [1.15, -1.15],
      [-1.15, 1.15],
      [1.15, 1.15],
    ] as const) {
      geo.box(bestX + ox, base + 3.4, bestZ + oz, 0.14, 3.55, 0.14, woodDeep);
    }
    // Elevated timber deck and perimeter railing joined directly to the four corner stilts.
    geo.box(bestX, deckY, bestZ, 1.45, 0.14, 1.45, woodLight);
    for (const side of [-1.15, 1.15]) {
      geo.box(bestX, deckY + 0.72, bestZ + side, 1.22, 0.08, 0.08, woodMid);
      geo.box(bestX + side, deckY + 0.72, bestZ, 0.08, 0.08, 1.22, woodMid);
    }
    // Colour-varied pyramidal lookout roof & pennant flag per island seed.
    const towerRoofs = [
      PAL.paint.redDeep,
      PAL.fit.barrel,
      PAL.paint.green,
      PAL.paint.coral,
      PAL.paint.crate,
    ] as const;
    const towerFlags = [
      PAL.market.coin,
      PAL.paint.coral,
      PAL.paint.cream,
      PAL.paint.beacon,
      PAL.paint.red,
    ] as const;
    const roofTint = towerRoofs[Math.abs(seed) % towerRoofs.length]!;
    const flagTint = towerFlags[Math.abs(seed) % towerFlags.length]!;
    geo.cone(
      bestX,
      deckY + 2.35,
      bestZ,
      2.35,
      1.65,
      4,
      rgbOf(roofTint),
      Math.PI / 4,
      0.14,
    );
    geo.box(bestX, deckY + 4.85, bestZ, 0.06, 1.1, 0.06, woodDeep);
    geo.box(
      bestX + 0.65,
      deckY + 5.45,
      bestZ,
      0.65,
      0.28,
      0.04,
      rgbOf(flagTint),
    );
    const lampY = deckY + 1.85;
    geo.box(bestX, deckY + 2.22, bestZ, 0.04, 0.24, 0.04, woodDeep);
    geo.box(bestX, lampY, bestZ, 0.24, 0.28, 0.24, rgbOf(PAL.light.lamp));
    keepOut.push({ ax: bestX, az: bestZ, bx: bestX, bz: bestZ, r: 2.8 });
    lamps.push({ x: bestX, y: lampY, z: bestZ, kind: "tower" });
  }

  // Sculpted coastal headland sea stacks & upper cliff monoliths merged into the island mesh
  // (0 extra draw calls): breaks up the smooth grid silhouette with bold faceted karst rock.
  if (!distant) {
    const stonePalette = [
      rgbOf(PAL.stone.limestone),
      rgbOf(PAL.stone.rock),
      rgbOf(PAL.stone.cliffWarm),
      rgbOf(PAL.stone.dark),
    ] as const;
    const clearOfKeepOut = (x: number, z: number, margin: number) =>
      keepOut.every((k) => {
        const mx = (k.ax + k.bx) * 0.5;
        const mz = (k.az + k.bz) * 0.5;
        return Math.hypot(x - mx, z - mz) > k.r + margin;
      });
    const addRockStack = (
      cx: number,
      cz: number,
      scale: number,
      stackRng: () => number,
    ) => {
      const base = Math.max(-1.2, height(cx, cz)) - 2.4;
      const mainH = (7.5 + stackRng() * 6.5) * scale;
      const mainR = (3.4 + stackRng() * 2.2) * scale;
      const mainYaw = stackRng() * Math.PI * 2;
      geo.cone(
        cx,
        base,
        cz,
        mainR,
        mainH,
        6,
        stonePalette[Math.floor(stackRng() * 2)]!,
        mainYaw,
        mainR * (0.28 + stackRng() * 0.22),
      );
      // 2-3 flanking stepped rock buttresses anchored around the main monolith.
      const flanks = 2 + (stackRng() > 0.45 ? 1 : 0);
      for (let f = 0; f < flanks; f++) {
        const fa = mainYaw + f * ((Math.PI * 2) / flanks) + stackRng() * 0.5;
        const fd = mainR * (0.65 + stackRng() * 0.45);
        const fx = cx + Math.cos(fa) * fd;
        const fz = cz + Math.sin(fa) * fd;
        const fh = mainH * (0.42 + stackRng() * 0.34);
        const fr = mainR * (0.48 + stackRng() * 0.25);
        geo.cone(
          fx,
          Math.max(-1.4, height(fx, fz)) - 2.2,
          fz,
          fr,
          fh,
          5,
          stonePalette[1 + (f % 3)]!,
          stackRng() * Math.PI,
          fr * (0.32 + stackRng() * 0.24),
        );
      }
      keepOut.push({
        ax: cx,
        az: cz,
        bx: cx,
        bz: cz,
        r: mainR * 1.35 + 2.5,
      });
    };

    const stackRng = random(seed ^ 0x4c1f);
    const sizeScale = Math.max(0.85, Math.min(1.55, radius / 120));
    // Pick up to 3 well-separated jutting coastal headlands for dramatic sea stacks.
    const candidates: { angle: number; reach: number }[] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      candidates.push({ angle: a, reach: coast(a) });
    }
    candidates.sort((a, b) => b.reach - a.reach);
    const chosenAngles: number[] = [];
    const stackTarget = archetype === "atoll" ? 2 : 3;
    for (const cand of candidates) {
      if (chosenAngles.length >= stackTarget) break;
      if (
        chosenAngles.some((prev) => {
          const d = Math.abs(cand.angle - prev);
          return Math.min(d, Math.PI * 2 - d) < 1.25;
        })
      )
        continue;
      const dist = cand.reach - 4.5;
      const sx = Math.cos(cand.angle) * dist;
      const sz = Math.sin(cand.angle) * dist;
      if (!clearOfKeepOut(sx, sz, 11)) continue;
      chosenAngles.push(cand.angle);
      addRockStack(sx, sz, sizeScale * (0.9 + stackRng() * 0.3), stackRng);
    }

    // Add 2 jagged limestone ridge outcrops on crag/twin upper shoulders (away from lighthouse).
    if (archetype === "crag" || archetype === "twin") {
      let placed = 0;
      for (let t = 0; t < 24 && placed < 2; t++) {
        const a = stackRng() * Math.PI * 2;
        const r = radius * (0.18 + stackRng() * 0.34);
        const rx = Math.cos(a) * r;
        const rz = Math.sin(a) * r;
        const y = height(rx, rz);
        if (y < peak * 0.45 || y > peak * 0.88) continue;
        if (!clearOfKeepOut(rx, rz, 14)) continue;
        addRockStack(rx, rz, sizeScale * 0.85, stackRng);
        placed++;
      }
    }
  }

  if (geo.triangles > 0) parts.push(geo.toMesh(scene, "props"));
  const mesh = mergeParts("island", parts);
  mesh.convertToFlatShadedMesh();
  useSolid(mesh, "matte");
  mesh.freezeWorldMatrix();
  let fallback: Mesh | undefined;
  if (!distant) {
    if (swapGeo.triangles > 0)
      swappable.push(swapGeo.toMesh(scene, "props-fallback"));
    if (swappable.length > 0) {
      fallback = mergeParts("island-fallback", swappable);
      fallback.convertToFlatShadedMesh();
      useSolid(fallback, "matte");
      fallback.parent = mesh;
    }
  }

  let windows: Mesh | undefined;
  if (glowGeo && glowGeo.triangles > 0) {
    windows = glowGeo.toMesh(scene, "island-windows");
    windows.material = glowMaterial(scene, "island-windows-mat", {
      color: new Color3(1, 0.8, 0.38),
    });
    windows.parent = mesh;
    windows.isVisible = false;
    windows.isPickable = false;
  }

  return {
    mesh,
    fallback,
    windows,
    height,
    coast,
    seed,
    radius,
    peak,
    keepOut,
    triangles:
      (mesh.getTotalIndices() + (fallback?.getTotalIndices() ?? 0)) / 3,
    props,
    lamp,
    lamps,
  };
}
