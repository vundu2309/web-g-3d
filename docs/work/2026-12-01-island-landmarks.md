---
title: Phase 2 — Coastal fishing-village landmarks, watchtowers, and island night lights
state: published
opened: 2026-12-01
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Phase 2 — Coastal fishing-village landmarks, watchtowers, and island night lights

## Feedback and goal

Phase 2 of the user-approved 3-phase island upgrade (`1 -> 2 -> 3`): make every island feel alive day and night by adding recognizable coastal landmarks and warm night lights.

Current gaps in `src/ocean/island-props.ts`, `src/ocean/island-visual.ts`, and `src/ocean/babylon-scene.ts`:
1. Only 3 of 8 islands have a summit landmark (lighthouse); the other 5 peaks are bare.
2. The boardwalk lantern post in `island-props.ts` is a static painted cube that never glows at night.
3. Islands lack coastal fishing-village life (drying racks, crates/barrels, beach campfires) and go completely dark at night except for the 3 lighthouse beacons.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                               | Check (test file: name)                                                                                         | Before                               | After                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------- |
| 1   | Every play island exposes `lamps` with a boardwalk `"pier"` lantern and (when village space fits) a beach `"fire"` campfire.               | `tests/island-landmarks.test.mjs`: `play islands expose boardwalk pier lanterns and coastal village campfires`  | FAIL (`island 0 exposes lamps array`) | PASS (755/755 unit tests) |
| 2   | Non-lighthouse play islands place a grounded summit `"tower"` watchtower lantern near the peak; lighthouse islands keep their beacon.      | `tests/island-landmarks.test.mjs`: `non-lighthouse islands place a summit watchtower lantern near the peak`     | FAIL (`Cannot read 'find' of undefined`) | PASS (755/755 unit tests) |
| 3   | Distant backdrop islands carry zero `lamps` and keep their cheap budget.                                                                   | `tests/island-landmarks.test.mjs`: `distant backdrop islands have no night lamps`                               | FAIL (`undefined !== []`)            | PASS (755/755 unit tests) |
| 4   | Guard: All existing island, palette, triangle-budget, shore, market, shipyard, and prop placement tests stay green.                        | `tests/map-detail.test.mjs`, `tests/art-palette.test.mjs`, `tests/props-models.test.mjs`, `tests/lamp-lighting.test.mjs` | PASS                                 | PASS (755/755 unit tests) |
| 5   | Visual polish: Real Babylon.js day and night screenshots show watchtowers, coastal drying racks/campfires, and glowing island lights on water. | Software-rendered browser screenshots inspected by lead and submitted to user                                   | Pending                              | Screenshots ready for user approval |

### What to build

1. `src/ocean/island-props.ts`:
   - Return `lamp` position from `addBoardwalk(ctx)` for its existing lantern post.
   - Add `addVillageCluster(ctx, walk, boat)` placing a colorful coastal fishing-village hamlet (2–3 varied fisherman cottages with terracotta/cobalt/emerald/coral/ochre roofs, contrasting lower wall bands, striped awnings, glowing windows, festive multi-color pennant string, fish-drying rack, stacked crates/barrel, and a stone-ringed beach campfire) into `ctx.geo` (0 extra draw calls) and returning the campfire & village lantern glow positions.
2. `src/ocean/island-visual.ts`:
   - Export `IslandLamp` (`{ x, y, z, kind: "pier" | "fire" | "tower" }`) and expose `lamps: IslandLamp[]` on `IslandVisual`.
   - On non-lighthouse play islands, build a grounded wooden coastal watchtower (`chòi canh biển`) with per-island varied roof & pennant flag colors and a hanging lantern at the peak (merged into `geo`, 0 extra draw calls, registered in `keepOut`).
   - Collect boardwalk `"pier"`, village `"fire"`/`"pier"`, and watchtower `"tower"` positions into `lamps`.
3. `src/ocean/babylon-scene.ts` & `src/ocean/island-models.ts`:
   - Build emissive interior window & doorway panes (`visual.windows` on coastal cottages and 1 shared instanced `hut-interior-glow` template aligned to `hut.glb`'s exact window/door coordinates, 1 draw call total for all stilt huts at night, hidden by day with 0 daytime GPU cost).
   - Create distance-culled `createLampHalo` night halos for boardwalk `"pier"`, beach `"fire"`, and summit `"tower"` lamps, completely hidden by day, and feed nearby coastal `"pier"`/`"fire"` lamps into `this.waterLamps` for wave-broken water reflections.
   - Add 1 shared night-only `createScopedLampRig` (`village-lamp-cast`, `range: 9`, `intensity: 1.35`, `includedOnlyMeshes` on island meshes + `models.hut`, off by day) moving to the nearest coastal fishing-village campfire within 70 m at night so the beach firepit warms only the immediate sand and cottages around it.
   - Dispose all `islandLamps` and `villageLamp` cleanly in `dispose()`.
4. `docs/ocean.md`:
   - Document Phase 2 landmarks and night halos under "Performance pass".

### Not to touch, and limits that must hold

- All colors in `island-props.ts` and `island-visual.ts` must come from `PAL` in `src/ocean/art/colors.ts` (`tests/art-palette.test.mjs`).
- Do not add any new `PointLight` (night island lights use existing additive `beaconHalo` quads + `water.ts` shader loop — zero daytime GPU cost).
- Keep all play islands inside `tests/map-detail.test.mjs` triangle budget and `keepOut` safety.
- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or physics.

### Owners

- Lead: `docs/work/2026-12-01-island-landmarks.md`, `src/ocean/island-props.ts`, `src/ocean/island-visual.ts`, `src/ocean/babylon-scene.ts`, `docs/ocean.md`, `tests/island-landmarks.test.mjs`, `package.json`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Babylon.js screenshots at midday (`daytime=12`) and night (`daytime=22.5`) at 844x390 showing island watchtowers, coastal fishing-village details, glowing pier lanterns, flickering beach campfires, and warm night water reflections.

## Plan and owners

| Step | Agent | Files owned | State |
| ---- | ----- | ----------- | ----- |
| 1. Work record & failing tests | Lead | `docs/work/2026-12-01-island-landmarks.md`, `tests/island-landmarks.test.mjs` | done |
| 2. Village props, campfires & watchtowers | Lead | `src/ocean/island-props.ts`, `src/ocean/island-visual.ts` | done |
| 3. Night halos & water reflections | Lead | `src/ocean/babylon-scene.ts`, `docs/ocean.md`, `package.json` | done |
| 4. Review, checks & real screenshots | Read-only reviewer + Lead | `src/ocean/island-props.ts`, `src/ocean/island-visual.ts`, `src/ocean/babylon-scene.ts`, `tests/island-landmarks.test.mjs` | done |

## Evidence

- **Checks (lead's own run in `wt/island-landmarks`)**:
  - Before change (`tests/island-landmarks.test.mjs`): FAIL (3/3 failed: `lamps` not present on `IslandVisual`).
  - After review fixes: `npm run format:check` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS, `npm run test:unit` PASS (**755/755 tests**, 0 failures).
- **Images (software-rendered real Babylon.js, not committed)**:
  - `village-day-844.png`, `village-night-844.png`, `village-twin-day-844.png`, `landmark-day-twin-844.png`, `landmark-night-twin-844.png`, `landmark-night-mesa-844.png`.
- **Not verified**: real phone FPS at night (0 extra draw calls for static structures, 0 new `PointLight`s, 0 daytime GPU cost).

## Review

Read-only review by `research` subagent (2 blockers + 5 minor — all fixed):
1. **Blocker** — `tests/props-models.test.mjs` failed (`small and big bushes`) because oversized `keepOut` radii (`3.5` / `3.8`) reduced bush scatter on small test islands. **Fixed** (`r: 2.8` for watchtower, `r: 3.0` for village cluster placed opposite the rowboat with explicit boardwalk/rowboat clearance).
2. **Blocker** — Work record was still `in progress` with `Pending` cells. **Fixed**.
3. **Minor** — Watchtower railings sat `0.30 m` outside corner stilts and hanging lantern lacked a rod. **Fixed** (aligned railings to `±1.15` joining stilts and added hanging rod).
4. **Minor** — Crate grounded flush on sloped beaches, `fireColor` allocated inside `islands.map`, and missing `keepOut` assertion in `island-landmarks.test.mjs`. **Fixed** all three.

## Approval and publication

- User approval: Phase 2 visual & deploy approved 2026-12-02 ("oke đó").
- Commits: `72d7775`
- Deploys checked: verified live on `https://web-g-3d.vercel.app` (2026-12-02, superseded by `f7e15ab` / `assets/index-pEmMvSPk.css`).
