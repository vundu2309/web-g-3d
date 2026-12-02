import test from "node:test";
import assert from "node:assert/strict";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import {
  islands,
  islandSeed,
  lighthouseIslands,
} from "../src/ocean/islands.ts";
import { createIsland } from "../src/ocean/island-visual.ts";

test("play islands expose boardwalk pier lanterns and coastal village campfires", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    let fireCount = 0;
    islands.forEach((island, i) => {
      const visual = createIsland(scene, {
        seed: islandSeed(i),
        radius: island.radius,
        lighthouse: lighthouseIslands.includes(i),
      });
      assert.ok(Array.isArray(visual.lamps), `island ${i} exposes lamps array`);
      const pier = visual.lamps.find((l) => l.kind === "pier");
      assert.ok(pier, `island ${i} has a boardwalk pier lantern`);
      assert.ok(pier.y > 1.5 && pier.y < 12, `pier lamp height ${pier.y}`);
      const fire = visual.lamps.find((l) => l.kind === "fire");
      if (fire) {
        fireCount++;
        assert.ok(fire.y > 0.4 && fire.y < 10, `fire height ${fire.y}`);
        assert.ok(
          visual.windows,
          `island ${i} builds interior window glow mesh`,
        );
        assert.equal(
          visual.windows.isVisible,
          false,
          `island ${i} interior window glow starts hidden for daytime`,
        );
        assert.ok(
          visual.windows.getTotalIndices() > 0,
          `island ${i} interior window glow has triangles`,
        );
      }
    });
    assert.ok(
      fireCount >= 6,
      `expected beach campfires on most islands, got ${fireCount}`,
    );
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test("non-lighthouse islands place a summit watchtower lantern near the peak", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    islands.forEach((island, i) => {
      const hasLighthouse = lighthouseIslands.includes(i);
      const visual = createIsland(scene, {
        seed: islandSeed(i),
        radius: island.radius,
        lighthouse: hasLighthouse,
      });
      const tower = visual.lamps.find((l) => l.kind === "tower");
      if (hasLighthouse) {
        assert.equal(
          tower,
          undefined,
          `lighthouse island ${i} has no watchtower`,
        );
        assert.ok(visual.lamp, `lighthouse island ${i} keeps its beacon lamp`);
      } else {
        assert.ok(tower, `non-lighthouse island ${i} has a watchtower lantern`);
        assert.ok(
          tower.y > visual.peak * 0.75,
          `island ${i} watchtower y=${tower.y} should sit near peak=${visual.peak}`,
        );
        // Watchtower footprint must be registered in keepOut so Blender props stay clear.
        assert.ok(
          visual.keepOut.some(
            (k) =>
              Math.hypot(k.ax - tower.x, k.az - tower.z) < 0.5 && k.r >= 2.5,
          ),
          `island ${i} watchtower registered in keepOut`,
        );
      }
    });
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test("distant backdrop islands have no night lamps", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const visual = createIsland(scene, {
      seed: 99,
      radius: 120,
      distant: true,
    });
    assert.deepEqual(visual.lamps, []);
    assert.equal(visual.windows, undefined);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
