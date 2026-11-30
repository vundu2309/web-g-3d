import { test } from "node:test";
import assert from "node:assert/strict";
import { rimColorAt } from "../src/ocean/art/lighting.ts";
import { softToonStep, TOON } from "../src/ocean/art/toon.ts";
import { PROBES } from "../src/ocean/probe.ts";

test("dynamic rim light adapts to midday, sunset, night and gloom", () => {
  const midday = rimColorAt(1, [1, 0.93, 0.78], [0.92, 0.96, 1], 0);
  const sunset = rimColorAt(0.35, [1, 0.52, 0.25], [0.85, 0.65, 0.6], 0);
  const night = rimColorAt(0, [0, 0, 0], [0.22, 0.3, 0.48], 0);
  const storm = rimColorAt(1, [1, 0.93, 0.78], [0.7, 0.75, 0.8], 0.9);

  // Midday is cool-bright sky tint.
  assert.ok(midday.strength > 0.18 && midday.strength <= 0.3);
  assert.ok(midday.color[2] >= midday.color[0], "midday rim leans cool sky");

  // Sunset turns noticeably warmer (red > blue).
  assert.ok(
    sunset.color[0] > sunset.color[2] + 0.15,
    `sunset rim should be warm (${sunset.color})`,
  );

  // Night dims strongly so objects do not glow midday white in the dark.
  assert.ok(
    night.strength < midday.strength * 0.55,
    `night rim (${night.strength}) should be much dimmer than midday (${midday.strength})`,
  );

  // Heavy gloom/rain softens the rim light.
  assert.ok(
    storm.strength < midday.strength * 0.65,
    `storm rim (${storm.strength}) should be softer than clear midday (${midday.strength})`,
  );
});

test("soft toon ramp is smooth and monotonic across brightness", () => {
  let prev = -1;
  let maxJump = 0;
  for (let i = 0; i <= 200; i++) {
    const lum = i / 200;
    const v = softToonStep(lum, TOON.steps);
    assert.ok(v >= prev - 1e-9, `monotonic at ${lum}: ${v} < ${prev}`);
    if (prev >= 0) maxJump = Math.max(maxJump, v - prev);
    prev = v;
  }
  // A hard floor() step jumps by 1/steps (0.2); smoothstep keeps per-sample jumps tiny.
  assert.ok(
    maxJump < 0.04,
    `ramp should have no hard cliff (maxJump=${maxJump})`,
  );
});

test("shadows probe switch is registered", () => {
  const entry = PROBES.find((p) => p.name === "shadows");
  assert.ok(entry, "PROBES includes shadows");
  assert.equal(entry.off, "0");
  assert.equal(entry.feature, true);
});
