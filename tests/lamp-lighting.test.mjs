import test from "node:test";
import assert from "node:assert/strict";
import { packLamps, LAMP_MAX } from "../src/ocean/water.ts";
import { marketLampPositions } from "../src/ocean/market-visual.ts";
import { boatLampOffset } from "../src/ocean/boat-tier.ts";
import { lampWaver } from "../src/ocean/beacon.ts";

test("packLamps packs active lamps and pads empty slots", () => {
  assert.ok(LAMP_MAX >= 6, "supports at least 6 simultaneous nearby lamps");
  const out = new Float32Array(LAMP_MAX * 4);
  const count = packLamps(
    [
      { x: 10, y: 3.5, z: -4, level: 0.9 },
      { x: 20, y: 2.0, z: 5, level: 0 }, // inactive, skipped
      { x: -3, y: 4.1, z: 8, level: 0.5 },
    ],
    out,
  );
  assert.equal(count, 2);
  assert.equal(out[0], 10);
  assert.equal(out[1], 3.5);
  assert.equal(out[2], -4);
  assert.ok(Math.abs(out[3] - 0.9) < 1e-5);
  assert.equal(out[4], -3);
  assert.ok(Math.abs(out[7] - 0.5) < 1e-5);
  // Remaining slots must be zeroed.
  for (let i = 8; i < LAMP_MAX * 4; i++) assert.equal(out[i], 0);
});

test("marketLampPositions computes world-space lantern posts", () => {
  const zero = marketLampPositions({
    id: "m0",
    name: "Test",
    island: 0,
    x: 100,
    z: -50,
    facing: 0,
  });
  assert.equal(zero.length, 2);
  assert.ok(Math.abs(zero[0].x - (100 - 3.7)) < 1e-5);
  assert.ok(Math.abs(zero[1].x - (100 + 3.7)) < 1e-5);
  assert.ok(zero[0].y > 2.5, "lantern sits above pier deck");

  const turned = marketLampPositions({
    id: "m1",
    name: "Turned",
    island: 0,
    x: 0,
    z: 0,
    facing: Math.PI / 2,
  });
  // Rotating local (x, z) by -facing around Y should preserve distance from center.
  const d0 = Math.hypot(zero[0].x - 100, zero[0].z + 50);
  const d1 = Math.hypot(turned[0].x, turned[0].z);
  assert.ok(Math.abs(d0 - d1) < 1e-5);
});

test("boatLampOffset tracks mast height across tiers", () => {
  const t0 = boatLampOffset(0);
  const t3 = boatLampOffset(3);
  assert.equal(t0.x, 0);
  assert.ok(t0.y > 3.0 && t0.y < 4.5, "tier 0 mast lantern height");
  assert.ok(t0.z < 0, "mast lantern is forward of midship (-Z)");
  assert.ok(t3.y > t0.y, "flagship mast lantern is taller than starter boat");
});

test("lampWaver stays within subtle flame flicker bounds", () => {
  for (let t = 0; t < 20; t += 0.37) {
    const w = lampWaver(t, 1.3);
    assert.ok(w >= 0.88 && w <= 1.12, `waver ${w} out of subtle range`);
  }
});
