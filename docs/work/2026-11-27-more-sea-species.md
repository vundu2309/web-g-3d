---
title: Add five sea creature species with procedural Blender models
state: published
opened: 2026-11-27
owner: lead
agents: image-generator, lead (Blender MCP + implementation), research (read-only code & visual reviewer)
decision: none
---

# Add five sea creature species with procedural Blender models

## Feedback and goal

User request: "cần thêm loài động vật biển để câu đa dạng hơn" (need more sea creature species for more diverse fishing).
User approved the generated 3D concept sheets (`concept_sea_creatures.md`) and then individually reviewed and approved all five high-detail Blender Subdivision Surface models:
1. **Cá nóc** (`ca-noc`) — approved (`review_ca_noc.md`)
2. **Mực ống** (`muc-ong`) — approved (`review_muc_ong.md`)
3. **Cá đuối** (`ca-duoi`) — approved (`review_ca_duoi.md`)
4. **Cá ngừ** (`ca-ngu`) — approved (`review_ca_ngu.md`)
5. **Cá kiếm** (`ca-kiem`) — approved after resculpting (`review_ca_kiem.md`)

All five IDs already exist in `economy_private.fish_prices` (`supabase/migrations/20261113032223_economy.sql`), so matching their seeded `rarity` and `[min_kg, max_kg]` ranges requires no new Supabase migration and remains immediately compatible with the live economy RPCs.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                  | Check (test file: name)                                                        | Before | After |
| --- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ | ----- |
| 1   | `SPECIES` contains 15 species including `ca-ngu`, `muc-ong`, `ca-noc`, `ca-duoi`, `ca-kiem`                   | `tests/fishing.test.mjs`, `tests/ocean-book-browser.mjs`                       | failed (expected 10, got 15) | pass |
| 2   | Each of the 5 new species has a valid `public/models/fish-<id>.glb` (`fish`, `body`, `hook`, `COLOR_0`, size 1, centred, nose +X, thumbnails project cleanly) | `tests/fish-models.test.mjs` & `tests/assets-manifest.test.mjs`                | failed (missing files) | pass |
| 3   | Every species price row matches `supabase/migrations/20261113032223_economy.sql` + `20261118120000_sea_species.sql` | `tests/economy.test.mjs` (guard)                                               | pass | pass |
| 4   | Time-of-day/weather conditions, collection book, hot spots, and giant event (`GIANT_SPECIES`) stay valid and synced with server | `tests/fishing-conditions.test.mjs`, `tests/collection.test.mjs`, `tests/hot-spots.test.mjs`, `tests/world-event.test.mjs`, `tests/quests.test.mjs` | failed (`giantWeights` drifted before fix) | pass |
| 5   | 3D silhouettes and colours match the user-approved concept sheets                                             | Per-species Blender EEVEE close-up renders + user approval of all 5/5          | approved concept | user approved (5/5) |

### What to build

1. `tools/blender/fish.py`: re-runnable procedural Blender builder for `ca-ngu`, `muc-ong`, `ca-noc`, `ca-duoi`, `ca-kiem` using `bmesh` + Subdivision Surface + Catmull-Rom spline tubes + per-part materials + vertex-colour gradients, exported via `sea_import.extract` + `sea_import.write_glb` to `public/models/fish-<id>.glb`.
2. Wire `tools/blender/fish.py` into `tools/blender/assets.json` and `tools/blender/rebuild.py`.
3. Add the 5 species to `src/ocean/fishing.ts`, add time/weather weights to `src/ocean/fishing-conditions.ts`, and align `giantWeights()` in `src/ocean/world-event.ts` with `GIANT_SPECIES` from `src/ocean/event-board.ts`.
4. Update `tests/fishing.test.mjs` (15 species, recorded seeded draws), `tests/fish-models.test.mjs` (triangle counts for the 5 new models), and `tests/ocean-book-browser.mjs` (15 species in Sổ cá).

### Not to touch, and limits that must hold

- Do not touch existing 10 community `fish-*.glb` files or applied `supabase/migrations/*.sql`.
- Do not modify the user's open Blender scene (`Scene`); build in a NEW scene (`SeaCreatures`), never call `lib.reset()`, never save `.blend`.
- Do not push to `main` or modify live Supabase/Render/Vercel without user approval.

### Owners

| Step | Agent | Files owned | State |
| ---- | ----- | ----------- | ----- |
| Concept sheets | `image-generator` | Artifact dir only | done (user approved) |
| High-detail Blender models + script (5/5) | lead (via Blender MCP) | `tools/blender/fish.py`, `public/models/fish-{ca-ngu,muc-ong,ca-noc,ca-duoi,ca-kiem}.glb` | done (user approved 5/5) |
| Catalog, rebuild & game integration | lead | `tools/blender/assets.json`, `tools/blender/rebuild.py`, `src/ocean/fishing.ts`, `src/ocean/fishing-conditions.ts`, `src/ocean/world-event.ts`, `tests/fishing.test.mjs`, `tests/fish-models.test.mjs`, `tests/ocean-book-browser.mjs` | done |
| Verification & Review | lead + read-only `research` reviewer | read-only | done |

## Evidence

- **Checks (lead's own run after exporting final HQ GLBs):**
  - `npm run format:check`: PASS
  - `npx tsc --noEmit`: PASS
  - `npm run lint`: PASS
  - `npm run test:unit`: **706 / 706 PASS** (0 fail, 27.09 s), including `assets-manifest`, `fish-models`, `economy`, `fishing`, `fishing-conditions`, `collection`, `hot-spots`, `quests`, `world-event`.
- **Browser tests:**
  - `node scripts/qa.mjs ocean-book`: **PASS** (1/1 passed, 125 s — confirms all 15 species render in Sổ cá on 844×390 and 667×375).
  - `node scripts/qa.mjs ocean-fishing`: timed out under software WebGL in earlier run (known software-WebGL flakiness documented in `docs/workflow.md`).
- **Exported final HQ GLBs:**
  - `fish-ca-ngu.glb`: 11,398 tris (ceiling 11,630), 322 KB
  - `fish-muc-ong.glb`: 31,640 tris (ceiling 32,280), 890 KB
  - `fish-ca-noc.glb`: 42,996 tris (ceiling 43,860), 1.21 MB
  - `fish-ca-duoi.glb`: 41,296 tris (ceiling 42,130), 1.16 MB
  - `fish-ca-kiem.glb`: 13,288 tris (ceiling 13,560), 375 KB
- **Images (not committed):** Artifact dir `preview_ca_noc_hq.png`, `preview_muc_ong_hq.png`, `preview_ca_duoi_hq.png`, `preview_ca_ngu_hq.png`, `preview_ca_kiem_hq.png`, `blender_fish_preview_final.png`, `concept_sea_creatures_1_1795768219909.jpg`, `concept_sea_creatures_2_1795768246341.jpg`.
- **Not verified:** Real phone GPU/FPS, live Supabase/Render/Vercel deployment, `ocean-fishing` under real hardware WebGL.

## Review

Read-only reviewer (`research` subagent `dda781d2-2989-471e-af08-419a49a0de08`) verified `format:check`, `tsc`, `lint`, `test:unit`, migrations, balance, and Blender pipeline rules. All 4 low/info findings were resolved, and all 5 models were subsequently upgraded with Subdivision Surface + sculpted details and approved individually by the user.

## Approval and publication

- Concept approval: 2026-11-27 (`concept_sea_creatures.md`).
- Model approvals: 2026-11-27 – 2026-11-30 (Cá nóc, Mực ống, Cá đuối, Cá ngừ, Cá kiếm — all 5/5 approved by user).
- Deploy approval: 2026-11-30 ("Giữ nguyên 5 model đi, deploy luôn").
- Commits: `1ba03c8` — `feat(ocean): add five sea creature species with procedural Blender models` (740/740 unit tests passed on `main` before push).
- Deploys checked:
  - GitHub Actions: `Work record` passed, `Deploy` passed (`1ba03c8`).
  - Vercel production: `success` ("Deployment has completed") at `https://web-g-3d.vercel.app` (`https://vercel.com/web-g-3d/web-g-3d/GgjEhAitBgD2VTWxqpMgU4KFJtAZ`).
  - Live asset verification (HTTP 200, exact byte match): `fish-ca-ngu.glb` (322,144 B), `fish-muc-ong.glb` (889,504 B), `fish-ca-noc.glb` (1,210,244 B), `fish-ca-duoi.glb` (1,158,084 B), `fish-ca-kiem.glb` (375,400 B).

## Follow-ups

- Refresh affected OpenWiki pages via the OpenWiki lifecycle when convenient.
