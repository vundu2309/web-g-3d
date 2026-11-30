---
title: Lighting quality upgrade (dynamic rim light, soft toon ramp, scoped boat shadows)
state: published
opened: 2026-11-30
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Lighting quality upgrade (dynamic rim light, soft toon ramp, scoped boat shadows)

## Feedback and goal

User asked to improve the core lighting quality in the 3D sea before adding new individual light sources.
Current gaps identified in `src/ocean/art/lighting.ts`, `materials.ts`, and `toon.ts`:

1. `emissiveFresnelParameters` rim light was baked once with midday sky-blue `#d9f2ff`, causing unnatural bright midday edges at sunset and night.
2. `ToonPlugin` used a hard `floor()` staircase and linear brightness scaling, producing harsh banding on curved hulls/fish and muddy grey shadows.
3. No real-time directional sun shadows on the player's boat deck/cabin/rod.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                                                  | Check (test file: name)                                                                          | Before                           | After                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------- |
| 1   | `rimColorAt` adapts dynamically to atmosphere: warm golden-coral at sunset, dim cool moonlight at night, attenuated in gloom/rain.                                            | `tests/lighting-quality.test.mjs`: `dynamic rim light adapts to midday, sunset, night and gloom` | FAIL (`rimColorAt` not exported) | PASS (745/745 unit tests)     |
| 2   | `softToonStep` is smooth, strictly monotonic and has no hard jump discontinuity like `floor()`.                                                                               | `tests/lighting-quality.test.mjs`: `soft toon ramp is smooth and monotonic across brightness`    | FAIL (`rimColorAt` not exported) | PASS (745/745 unit tests)     |
| 3   | `PROBES` includes the `shadows` switch (`?shadows=0`) so scoped shadows can be turned off per `docs/performance.md`.                                                          | `tests/lighting-quality.test.mjs`: `shadows probe switch is registered`                          | FAIL (`rimColorAt` not exported) | PASS (745/745 unit tests)     |
| 4   | Guard: Existing palette, material factory, single light rig and boat triangle budget tests stay green.                                                                        | `tests/art-palette.test.mjs`, `tests/atmosphere.test.mjs`, `tests/probe.test.mjs`                | PASS                             | PASS (745/745 unit tests)     |
| 5   | Visual polish: Real Babylon.js screenshots at midday, sunset and night show smooth soft-banded shading, atmosphere-matched rim light and soft deck shadows with no artifacts. | Software-rendered browser screenshots inspected by lead and submitted to user                    | Pending                          | Approved by user (2026-11-30) |

### What to build

1. `src/ocean/art/lighting.ts` + `src/ocean/art/materials.ts`:
   - Export pure `rimColorAt(daylight, sunColour, skyColour, gloom, out?)` and `updateSolidRim(scene, r, g, b, strength)` (zero per-frame allocations, cached per scene so late-created materials initialize with current rim).
   - Export `createBoatShadowRig(scene, sun)` using a tight 512×512 PCF-low `ShadowGenerator` following the player's boat, automatically disabled at night (`sun.shadowEnabled = sunlit`, `refreshRate = 0`), and disabled when `probe("shadows") === "0"`.
2. `src/ocean/art/toon.ts`:
   - Export `softToonStep(lum, steps)` and upgrade `ToonPlugin` GLSL to use a `smoothstep` soft cel ramp + subtle warm-lit / cool-shadow color tinting.
3. `src/ocean/probe.ts` & `src/ocean/babylon-scene.ts`:
   - Register `shadows` in `PROBES`; wire `createBoatShadowRig` to the player's boat meshes and rod on spawn, dress, refit and `newRod`, and follow the boat each frame.
4. `docs/ocean.md`:
   - Document the new shadow-map cost under "Performance pass" (512×512 depth target ≈ 1 MB, player boat + rod only, off at night, switchable via `?shadows=0`, unmeasured on phone).

### Not to touch, and limits that must hold

- Do not add any new `Light` outside `src/ocean/art/lighting.ts` (and existing `cat-lantern.ts`), keeping `tests/art-palette.test.mjs` green.
- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or water/wave physics.

### Owners

- Lead: `docs/work/2026-11-30-lighting-quality.md`, `src/ocean/art/lighting.ts`, `src/ocean/art/materials.ts`, `src/ocean/art/toon.ts`, `src/ocean/probe.ts`, `src/ocean/babylon-scene.ts`, `docs/ocean.md`, `tests/lighting-quality.test.mjs`, `package.json`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Babylon.js screenshots at midday (`daytime=12`), sunset (`daytime=18.2`), and night (`daytime=22.5`) at 844×390 showing improved shading, rim lighting and deck shadows.

## Plan and owners

| Step                                  | Agent                     | Files owned                                                                             | State |
| ------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- | ----- |
| 1. Work record & failing tests        | Lead                      | `docs/work/2026-11-30-lighting-quality.md`, `tests/lighting-quality.test.mjs`           | done  |
| 2. Dynamic rim light & soft toon ramp | Lead                      | `src/ocean/art/lighting.ts`, `src/ocean/art/materials.ts`, `src/ocean/art/toon.ts`      | done  |
| 3. Scoped boat shadows & probe switch | Lead                      | `src/ocean/probe.ts`, `src/ocean/babylon-scene.ts`, `docs/ocean.md`, `package.json`     | done  |
| 4. Checks & real screenshots          | Lead                      | none                                                                                    | done  |
| 5. Independent review & fixes         | Read-only reviewer + Lead | `src/ocean/art/lighting.ts`, `src/ocean/art/materials.ts`, `src/ocean/babylon-scene.ts` | done  |

## Evidence

- **Checks (lead's own run in `wt/lighting-quality`)**:
  - Before change (`tests/lighting-quality.test.mjs`): FAIL (`rimColorAt` not exported).
  - After review fixes: `npm run format:check` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS, `npm run test:unit` PASS (**745/745 tests**, 0 failures).
- **Images (software-rendered real Babylon.js, not committed)**:
  - `lighting-midday-844.png`, `lighting-sunset-844.png`, `lighting-night-844.png`.
- **Not verified**: real phone GPU cost / FPS with the 512×512 PCF shadow map.

## Review

Read-only review by `research` subagent:

1. **Blocker** — `setRodTier` and `setBoatPaint` called `newRod()` without calling `syncSelfShadows()`, leaving disposed rod meshes in `renderList`. **Fixed** (`syncSelfShadows()` called at end of `newRod` for player's craft).
2. **Blocker** — Solid materials created after `updateSolidRim` initialized from static midday `LIGHT.rim`. **Fixed** (`rimState` WeakMap cached per scene and read in `solidMaterial()`).
3. **Minor** — Per-frame array/object allocations in `createSeaLights` when `SEA.version` increments. **Fixed** (reused scratch arrays and `RimResult` `out` object).
4. **Minor** — Stale shadow map during low-sun twilight (`refreshRate = 0` without `sun.shadowEnabled = false`) and missing `isDisposed()` guard in `setTarget()`. **Fixed**.

## Approval and publication

- User approval: task approved 2026-11-30 ("oke làm 3 bước đó đi"); deployment to `main` approved 2026-11-30 ("A").
- Commits: `2f39360` (pushed to `main`, GitHub Actions `Work record` & `Deploy game to GitHub Pages` checks green)
- Deploys checked: Vercel production `success` (`7PEjPG5HHmzDWQYG4YfYbBHVZvK6`); verified `https://web-g-3d.vercel.app` serves `assets/index-CTGtUnik.js` -> `assets/ocean-Dw2ZYR8l.js` containing the new `shadows` probe (`Bóng đổ mặt trời`).

## Follow-ups

- Next phase after lighting quality is approved: player boat lantern light, market/shipyard night lanterns, and channel buoy blinking beacons.
