---
title: Realistic night lamps, wave-broken water reflections, and boat/market lighting
state: published
opened: 2026-11-30
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Realistic night lamps, wave-broken water reflections, and boat/market lighting

## Feedback and goal

User reported that lamps and lanterns in the game look too fake ("Các nguồn sáng từ đèn đóm thì sao? tôi thấy giả quá").
Root causes found in the codebase:

1. Player boat mast lantern (`boat-model.ts`) is only a small unlit emissive mesh with no point light, no halo, and no water reflection.
2. Fish market lanterns (`market-visual.ts`) are static painted spheres that do not glow or illuminate piers at night.
3. Cat-boat lantern water pools (`beacon.ts:createLampLight`) are rigid flat horizontal quads parented to the boat hull, so they tilt above/below waves and look like flat circular stickers.
4. `beaconHalo` shader uses a single flat yellow Gaussian color with no hot-core-to-warm-amber temperature falloff, and `beaconBeam` uses two sharp crossed quads with no view-angle edge fade.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                                        | Check (test file: name)                                                                                                 | Before                         | After                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------- |
| 1   | `packLamps` packs up to `LAMP_MAX` active lamps `(x, y, z, intensity)`, pads empty slots with 0, and respects intensity <= 0.                                       | `tests/lamp-lighting.test.mjs`: `packLamps packs active lamps and pads empty slots`                                     | FAIL (`LAMP_MAX` not exported) | PASS (749/749 unit tests)     |
| 2   | `marketLampPositions` transforms both pier lantern posts into world space using `market.facing`.                                                                    | `tests/lamp-lighting.test.mjs`: `marketLampPositions computes world-space lantern posts`                                | FAIL (`LAMP_MAX` not exported) | PASS (749/749 unit tests)     |
| 3   | `boatLampOffset` returns valid mast lantern offsets for every boat tier (`0..3`), rising with taller masts.                                                         | `tests/lamp-lighting.test.mjs`: `boatLampOffset tracks mast height across tiers`                                        | FAIL (`LAMP_MAX` not exported) | PASS (749/749 unit tests)     |
| 4   | `lampWaver` stays within a natural subtle flame-flicker band around `1.0` (`0.88..1.12`).                                                                           | `tests/lamp-lighting.test.mjs`: `lampWaver stays within subtle flame flicker bounds`                                    | FAIL (`LAMP_MAX` not exported) | PASS (749/749 unit tests)     |
| 5   | Guard: Existing palette, single light rig (`art/lighting.ts` + `cat-lantern.ts`), water, sky and boat tests stay green.                                             | `tests/art-palette.test.mjs`, `tests/sky-model.test.mjs`, `tests/boat-tier.test.mjs`, `tests/lighting-quality.test.mjs` | PASS                           | PASS (749/749 unit tests)     |
| 6   | Visual polish: Real Babylon.js night screenshots show warm deck light on player boat, glowing market piers, soft halos and wave-broken golden reflections on water. | Software-rendered browser screenshots inspected by lead and submitted to user                                           | Pending                        | Approved by user (2026-11-30) |

### What to build

1. `src/ocean/beacon.ts`:
   - Upgrade `beaconHaloFragmentShader` to a hot white-gold core -> warm golden corona -> amber-orange outer scatter with a subtle soft glint.
   - Upgrade `beaconBeamVertexShader` / `beaconBeamFragmentShader` with view-angle fade (`cameraPosition` + world normal) so crossed strips never show hard paper edges.
   - Export `lampWaver(time, phase?)` and `createLampHalo(scene, parent, options, name)` for reusable world/boat lantern halos, and retire the rigid flat floating `pool` quad in `createLampLight` (water reflections are now handled by `water.ts`).
2. `src/ocean/water.ts`:
   - Export `LAMP_MAX` (8) and `packLamps(lamps, out?)` (zero-allocation when `out` is reused).
   - Add `uniform vec4 lamps[LAMP_MAX]` and `uniform float lampOn` to the water fragment shader, guarded by `if (lampOn > 0.005)` (zero daytime GPU cost), computing real wave-broken GGX specular glitter trails + soft warm water-surface scatter under nearby lamps.
3. `src/ocean/art/lighting.ts`:
   - Add `createScopedLampRig(scene, name, options)` (warm `PointLight` with `includedOnlyMeshes` scoped to the player's boat + rod, or to `this.markets` positioned at the nearest market's centered lantern pair within 55 m at night; disabled by day).
   - Export `boatLampOffset(tier)` from `src/ocean/boat-tier.ts` and `marketLampPositions(market)` from `src/ocean/market-visual.ts`.
4. `src/ocean/babylon-scene.ts` & `src/ocean/cat-fleet.ts`:
   - Wire player boat mast lantern halo + `BoatLampRig`, market pier lantern halos + `HarborLampRig`, and feed active nearby lamps (player boat, nearest markets, nearest cat boat) into `water.update(..., lamps)` each frame.
5. `docs/ocean.md`:
   - Document the night lamp shaders, scoped point lights, and zero-daytime-cost water reflection loop under "Performance pass".

### Not to touch, and limits that must hold

- Keep all `PointLight` construction strictly inside `src/ocean/art/lighting.ts` (and existing `src/ocean/cat-lantern.ts`) with `includedOnlyMeshes`, so `tests/art-palette.test.mjs` stays green.
- Zero daytime GPU overhead: point lights disabled (`setEnabled(false)`), halos hidden, and water shader lamp loop skipped when `lampOn <= 0.005`.
- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or boat/wave physics.

### Owners

- Lead: all files listed above + `tests/lamp-lighting.test.mjs`, `package.json`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Babylon.js night (`daytime=22.5`) and dusk (`daytime=18.5`) screenshots at 844x390 showing the player's boat lit warmly by its mast lantern, wave-broken golden water reflections, and softly glowing market/lighthouse lanterns.

## Plan and owners

| Step                                      | Agent                     | Files owned                                                                                                                                                                  | State |
| ----------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1. Work record & failing tests            | Lead                      | `docs/work/2026-11-30-lamp-lighting.md`, `tests/lamp-lighting.test.mjs`                                                                                                      | done  |
| 2. Beacon shaders & water lamp reflection | Lead                      | `src/ocean/beacon.ts`, `src/ocean/water.ts`                                                                                                                                  | done  |
| 3. Player boat & market night lamp rigs   | Lead                      | `src/ocean/art/lighting.ts`, `src/ocean/boat-tier.ts`, `src/ocean/market-visual.ts`, `src/ocean/cat-fleet.ts`, `src/ocean/babylon-scene.ts`, `docs/ocean.md`, `package.json` | done  |
| 4. Review, checks & real screenshots      | Read-only reviewer + Lead | `src/ocean/water.ts`, `src/ocean/beacon.ts`, `src/ocean/babylon-scene.ts`, `docs/ocean.md`                                                                                   | done  |

## Evidence

- **Checks (lead's own run in `wt/lamp-lighting`)**:
  - Before change (`tests/lamp-lighting.test.mjs`): FAIL (`LAMP_MAX` not exported).
  - After review fixes: `npm run format:check` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS, `npm run test:unit` PASS (**749/749 tests**, 0 failures).
- **Images (software-rendered real Babylon.js, not committed)**:
  - `lamp-dusk-844.png`, `lamp-night-boat-844.png`, `lamp-night-market-844.png`.
- **Not verified**: real phone GPU cost / FPS at night with the wave-broken water lamp loop and scoped point lights.

## Review

Read-only review by `research` subagent (0 blockers, 5 minor — all fixed):

1. **Minor** — Potential `normalize(vec3(0.0))` NaN edge case in `water.ts` when `view + lampDir == 0`. **Fixed** with `inversesqrt(max(dot(halfSum, halfSum), 1e-6))` and `clamp(dot(view, lampHalf), 0.0, 1.0)`.
2. **Minor** — `harborLamp` could snap laterally 7.4 m between a market's two posts when crossing the pier centerline. **Fixed** by grouping `marketLamps` per market and centering `harborLampPos` between the two posts.
3. **Minor** — `createLampHalo.update` computed `parent.computeWorldMatrix(true)` even when off by day. **Fixed** by returning early when `!on`.
4. **Minor** — Per-frame closure allocation (`pushWaterLamp`) in `babylon-scene.ts`. **Fixed** by moving to private method `addWaterLamp`.
5. **Minor** — Doc naming drift (`createScopedLampRig`, `this.markets`). **Fixed** in `docs/ocean.md` and this record.

## Approval and publication

- User approval: task approved 2026-11-30 ("Oke"); visual preview & deploy approved 2026-11-30 ("tạm oke").
- Commits: `31f240f` (pushed to `main`, GitHub Actions `Work record` & `Deploy game to GitHub Pages` checks green)
- Deploys checked: Vercel production `success` (`BXDs2UtzHebDccY3iSdyyRWpZo3n`); verified `https://web-g-3d.vercel.app` serves `assets/index-E57Rg3au.js` -> `assets/ocean-DyOOC_mw.js` containing `harbor-lamp-cast`.
