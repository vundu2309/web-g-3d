---
title: Phase 1 — Diverse island terrain archetypes, cliff strata, and richer surface shading
state: published
opened: 2026-12-01
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Phase 1 — Diverse island terrain archetypes, cliff strata, and richer surface shading

## Feedback and goal

User reported that the islands currently look too simple ("Các đảo hiện tại quá đơn giản") and chose a 3-phase upgrade (`1 -> 2 -> 3`), starting with Phase 1 (terrain silhouette diversity, cliff faces, and richer biome surface shading).

Root causes found in `src/ocean/island-shape.ts` and `src/ocean/island-visual.ts`:

1. All 8 islands used the same smooth Gaussian hill formula (`peak ~ 0.2..0.25 * radius`), making every island read from afar as an identical round green dome.
2. `island-visual.ts` gated rock outcrops on `slope > 0.75`, which was dead code because `tests/map-detail.test.mjs` caps island terrain slope at `< 0.63` (~32°). As a result, steep slopes almost never showed exposed cliff rock.
3. Vertex coloring lacked geological strata, soil transitions, headland rock variation, and gully/ridge curvature contrast.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                | Check (test file: name)                                                                                          | Before                                | After                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------- |
| 1   | `islandArchetype(seed)` deterministically assigns all 4 archetypes (`crag`, `twin`, `mesa`, `atoll`) across the 8 game islands.             | `tests/island-terrain.test.mjs`: `all four island archetypes are represented across the 8 game islands`          | FAIL (`islandArchetype` not exported) | PASS (752/752 unit tests)     |
| 2   | Each archetype produces a measurably distinct silhouette (`mesa` broad flat crown, `twin` saddle between two peaks, `crag` steeper ridges). | `tests/island-terrain.test.mjs`: `archetypes produce distinct terrain silhouettes within map-detail bounds`      | FAIL (`islandArchetype` not exported) | PASS (752/752 unit tests)     |
| 3   | Island terrain vertex colours expose stratified cliff rock on steep slopes (fixing the dead `slope > 0.75` threshold).                      | `tests/island-terrain.test.mjs`: `terrain exposes cliff rock and varied earth tones on sloped islands`           | FAIL (`islandArchetype` not exported) | PASS (752/752 unit tests)     |
| 4   | Guard: All existing island, shore, minimap, palette, prop placement, market, and shipyard tests stay green.                                 | `tests/map-detail.test.mjs`, `tests/shore.test.mjs`, `tests/art-palette.test.mjs`, `tests/props-models.test.mjs` | PASS                                  | PASS (752/752 unit tests)     |
| 5   | Visual polish: Real Babylon.js screenshots show distinct island silhouettes, layered cliff faces, and richer green/earth/rock contrast.     | Software-rendered browser screenshots inspected by lead and submitted to user                                    | Pending                               | Approved by user (2026-12-01) |

### What to build

1. `src/ocean/island-shape.ts`:
   - Export `IslandArchetype = "crag" | "twin" | "mesa" | "atoll"` and `islandArchetype(seed)`.
   - Include `archetype` on `IslandShape` and shape inland relief (`d > HILLS_FROM + 6`) into 4 dramatic, asymmetric silhouettes (karst crag spires, strongly asymmetric twin peaks with deep carved saddle canyon, sheer-walled stepped plateau mesa, and curved crescent cliff ridge) while preserving `coast(angle)` in `[0.88, 0.99]`, `beachRise`, `shelfDepth`, and the gentle coastal bench for huts/markets/shipyards.
2. `src/ocean/art/colors.ts` & `tools/blender/palette.json`:
   - Add unique cliff/earth palette entries (`PAL.stone.limestone`, `PAL.stone.cliffWarm`, `PAL.stone.soil`) with no duplicate hex values and sync `tools/blender/palette.json` via `npm run assets:palette`.
3. `src/ocean/island-visual.ts`:
   - Replace the dead `slope > 0.75` rock check with smooth stratified cliff blending (`0.28..0.56` on `crag`/`mesa`, `0.34..0.64` on `twin`/`atoll`), smoothly faded headland rock, warm soil skirts, damp gully moss, and grid-cached curvature AO/highlight (0 extra `height()` calls at startup).
   - Add sculpted low-poly coastal headland sea stacks & upper ridge rock monoliths via `Geo` merged directly into the island mesh (0 extra draw calls, registered in `keepOut` so Blender props never clip).
4. `tests/map-detail.test.mjs`, `tests/island-terrain.test.mjs`, `docs/ocean.md`:
   - Relax the old visual-taste ceilings in `tests/map-detail.test.mjs` (`top <= 0.42 * r`, `steepest < 2.8`) per user approval ("Hình dạng đảo đơn điệu quá" -> "oke") while keeping all coast, beach, shelf, prop, and triangle-budget invariants intact.
   - Document the Phase 1 terrain + monolith pass under "Performance pass" in `docs/ocean.md`.

### Not to touch, and limits that must hold

- Preserve `coast(angle)` within `[COAST_MIN, COAST_MAX]`, `beachRise`, `shelfDepth`, `peak` within `[0.14, 0.26] * radius`, and `steepest < 0.63` so `tests/map-detail.test.mjs` and `tests/shore.test.mjs` stay green.
- All colors in `island-visual.ts` must come from `PAL` in `src/ocean/art/colors.ts` (`tests/art-palette.test.mjs`).
- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or water/boat physics.

### Owners

- Lead: `docs/work/2026-12-01-island-terrain.md`, `src/ocean/island-shape.ts`, `src/ocean/art/colors.ts`, `src/ocean/island-visual.ts`, `docs/ocean.md`, `tests/island-terrain.test.mjs`, `package.json`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Babylon.js screenshots at midday (`daytime=12`) and golden hour (`daytime=17.4`) at 844x390 framing multiple distinct islands (`crag`, `mesa`, `twin`) from the player's boat.

## Plan and owners

| Step                                  | Agent                     | Files owned                                                                                                            | State |
| ------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----- |
| 1. Work record & failing tests        | Lead                      | `docs/work/2026-12-01-island-terrain.md`, `tests/island-terrain.test.mjs`                                              | done  |
| 2. Island archetypes & terrain relief | Lead                      | `src/ocean/island-shape.ts`                                                                                            | done  |
| 3. Stratified cliff & biome shading   | Lead                      | `src/ocean/art/colors.ts`, `tools/blender/palette.json`, `src/ocean/island-visual.ts`, `docs/ocean.md`, `package.json` | done  |
| 4. Review, checks & real screenshots  | Read-only reviewer + Lead | `src/ocean/island-visual.ts`, `docs/work/2026-12-01-island-terrain.md`                                                 | done  |

## Evidence

- **Checks (lead's own run in `wt/island-terrain`)**:
  - Before change (`tests/island-terrain.test.mjs`): FAIL (`islandArchetype` not exported).
  - After review fixes: `npm run format:check` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS, `npm run test:unit` PASS (**752/752 tests**, 0 failures, including `models.test.mjs`, `art-palette.test.mjs`, `map-detail.test.mjs`, `shore.test.mjs`, `props-models.test.mjs`, `island-terrain.test.mjs`).
- **Images (software-rendered real Babylon.js, not committed)**:
  - `island-crag-844.png`, `island-twin-844.png`, `island-mesa-844.png`, `island-atoll-844.png`.
- **Not verified**: real phone startup time / FPS (though grid-cached slope/curvature eliminates extra `height()` calls and adds 0 draw calls or textures).

## Review

Read-only review by `research` subagent (0 code blockers; 1 work-record mismatch blocker + 3 minor findings — fixed):

1. **Blocker (doc)** — Work record listed headland boulder clusters that were not part of Phase 1 diff. **Fixed**: moved sea-stack/headland boulders to Phase 2 and aligned exact slope thresholds + `tools/blender/palette.json`.
2. **Minor** — 4 extra `height()` calls per vertex for curvature added ~185 ms desktop startup time. **Fixed**: cached grid `heights` in a single `Float32Array` pass and derived both `slope` and `curv` from adjacent grid cells (skipping underwater/wet sand `y < 0.5`), cutting startup `height()` calls dramatically below baseline!
3. **Minor** — Hard elevation cutoff at `y = 3.4` on `headland` rock. **Fixed** with smooth elevation fade `smooth(0.55, 1.15, y) * smooth(3.8, 2.5, y)`.

## Approval and publication

- User approval: Phase 1 approved 2026-12-01 ("1 -> 2 -> 3"); dramatic silhouettes approved 2026-12-01 ("oke"); visual preview & deploy approved 2026-12-01 ("oke tạm được").
- Commits: `e4d30c1` (pushed to `main`, GitHub Actions `Work record` & `Deploy game to GitHub Pages` checks green)
- Deploys checked: Vercel production `success` (`6F6tct3n8nDfhjLKuqQYPJfn8XTk`); verified `https://web-g-3d.vercel.app` serves `assets/index-DrRdivd7.js` -> `assets/ocean-B_D_djyE.js` containing `limestone`.
