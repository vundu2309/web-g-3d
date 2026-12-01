import test from "node:test";
import assert from "node:assert/strict";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer.js";
import { islands, islandSeed } from "../src/ocean/islands.ts";
import { islandArchetype, islandShape } from "../src/ocean/island-shape.ts";
import { createIsland } from "../src/ocean/island-visual.ts";

test("all four island archetypes are represented across the 8 game islands", () => {
  const seen = new Set(islands.map((_, i) => islandArchetype(islandSeed(i))));
  for (const kind of ["crag", "twin", "mesa", "atoll"]) {
    assert.ok(seen.has(kind), `missing archetype ${kind} across 8 islands`);
  }
  // Deterministic for the same seed.
  assert.equal(islandArchetype(islandSeed(0)), islandArchetype(islandSeed(0)));
});

test("archetypes produce distinct terrain silhouettes within map-detail bounds", () => {
  let mesaCrownShare = 0;
  let cragMaxSlope = 0;
  let atollMaxSlope = 0;
  let twinChecked = false;

  islands.forEach((island, i) => {
    const seed = islandSeed(i);
    const shape = islandShape(seed, island.radius);
    assert.equal(shape.archetype, islandArchetype(seed));

    let inlandCount = 0;
    let highPlateauCount = 0;
    let maxSlope = 0;
    const step = Math.max(2, island.radius / 24);
    for (let x = -island.radius; x <= island.radius; x += step) {
      for (let z = -island.radius; z <= island.radius; z += step) {
        const y = shape.height(x, z);
        if (y > 2) {
          inlandCount++;
          if (y >= shape.peak * 0.85) highPlateauCount++;
          const s = Math.hypot(
            shape.height(x + 0.5, z) - shape.height(x - 0.5, z),
            shape.height(x, z + 0.5) - shape.height(x, z - 0.5),
          );
          if (s > maxSlope) maxSlope = s;
        }
      }
    }
    if (shape.archetype === "mesa")
      mesaCrownShare = Math.max(mesaCrownShare, highPlateauCount / inlandCount);
    if (shape.archetype === "crag")
      cragMaxSlope = Math.max(cragMaxSlope, maxSlope);
    if (shape.archetype === "atoll")
      atollMaxSlope = Math.max(atollMaxSlope, maxSlope);
    if (shape.archetype === "twin") {
      // Twin-peaked island should have a lower saddle near the center relative to its peak.
      const centerH = shape.height(0, 0);
      assert.ok(
        centerH < shape.peak * 0.82,
        `twin island ${i} center ${centerH} too close to peak ${shape.peak}`,
      );
      twinChecked = true;
    }
  });

  assert.ok(twinChecked, "checked at least one twin island");
  assert.ok(
    mesaCrownShare > 0.14,
    `mesa crown share ${mesaCrownShare.toFixed(3)} should form a flat plateau`,
  );
  assert.ok(
    cragMaxSlope > atollMaxSlope,
    `crag slope ${cragMaxSlope.toFixed(3)} should exceed atoll ${atollMaxSlope.toFixed(3)}`,
  );
});

test("terrain exposes cliff rock and varied earth tones on sloped islands", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const cragIndex = islands.findIndex(
      (_, i) => islandArchetype(islandSeed(i)) === "crag",
    );
    assert.ok(cragIndex >= 0);
    const island = islands[cragIndex];
    const visual = createIsland(scene, {
      seed: islandSeed(cragIndex),
      radius: island.radius,
    });
    const colors = visual.mesh.getVerticesData(VertexBuffer.ColorKind);
    const positions = visual.mesh.getVerticesData(VertexBuffer.PositionKind);
    assert.ok(colors && positions);
    // Count upper-slope vertices that are rocky/neutral (low green dominance: g - r < 0.08).
    let upperVerts = 0;
    let rockVerts = 0;
    for (let i = 0; i < positions.length / 3; i++) {
      const y = positions[i * 3 + 1];
      if (y <= 4) continue;
      upperVerts++;
      const r = colors[i * 4];
      const g = colors[i * 4 + 1];
      if (g - r < 0.08) rockVerts++;
    }
    assert.ok(upperVerts > 50);
    const rockShare = rockVerts / upperVerts;
    assert.ok(
      rockShare > 0.15,
      `crag island rock share ${(rockShare * 100).toFixed(1)}% should visibly expose cliffs`,
    );
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
