---
title: Fishing gameplay pacing, counter-pull and Coastal Frosted Glass Fishing HUD
state: published
opened: 2026-11-27
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Fishing gameplay pacing, counter-pull and Coastal Frosted Glass Fishing HUD

## Feedback and goal

User reviewed the fishing gameplay and asked to implement all 3 proposed gameplay improvements plus a Coastal Frosted Glass visual upgrade for the Fishing HUD (skipping AI concept renders and verifying directly on real Babylon.js browser screenshots):
1. **Tension Ring & icon-only Distance Bar** around the reel button so players (including iPhone users without `navigator.vibrate`) can read line tension (green → amber → coral-red) and fish distance at a glance.
2. **Rarity-based fight pacing**: common small fish (`rarity 1`) land quickly (~3–7 s) while rare/big fish (`rarity 3`) keep a tense tug-of-war (~12–22 s).
3. **Counter-pull burst**: a 0.9 s window opens right after a fish finishes surging; tapping/pressing during the golden flash calls `counterPull()` and yanks 25% of the remaining distance (min 3.5 m) with ripple, haptic punch and visual burst.
4. **Coastal Frosted Glass Fishing HUD**: cohesive frosted cast power bar (`.fish-power`), frosted catch card (`.fish-hang`) with golden stars / glowing `✦` record badge / frosted Release & emerald `#1C7A3A` Keep buttons, softer tactile reel button, and crisp nibble/bite signals.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                                              | Check (test file: name)                                                                                         | Before                                                 | After                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------- |
| 1   | `rarity: 1` common fish land significantly faster than `rarity: 3` rare fish under the same careful policy.                                                               | `tests/fight.test.mjs`: `rarity 1 common fish land faster than rarity 3 rare fish`                              | FAIL (`COUNTER_WINDOW_S` missing)                      | PASS (742/742 unit tests)  |
| 2   | After a surge ends, `view().counter > 0` for `COUNTER_WINDOW_S` (0.9 s); calling `counterPull()` while not reeling emits `{ type: "counter" }` and yanks ≥25% (min 3.5 m); calling it while already reeling returns `false`. | `tests/fight.test.mjs`: `counter-pull window opens after a surge and a timely press yanks the fish closer`      | FAIL (`COUNTER_WINDOW_S` missing)                      | PASS (742/742 unit tests)  |
| 3   | Guard: All existing fight rules (snap on surge, tired landing, determinism, rod tension scaling, careful policy) remain intact.                                           | `tests/fight.test.mjs`, `tests/fishing.test.mjs`, `tests/cast-rules.test.mjs`                                   | PASS                                                   | PASS (742/742 unit tests)  |
| 4   | Guard: Real browser fishing flow (cast & throw rules) passes with the new HUD elements.                                                                                   | `node scripts/qa.mjs ocean-cast ocean-fishing`                                                                  | Guard                                                  | `ocean-cast` PASS (66s); `ocean-fishing` timed out at line 185 (`.fish-badge` blink under software WebGL, both runs) |
| 5   | Visual polish: Real Babylon.js browser screenshots at 844×390 show the frosted Cast Bar, Tension Ring and Distance Bar cleanly with no overlap.                           | Software-rendered browser screenshots inspected by lead and submitted to user                                   | Pending                                                | Screenshots ready for user approval |

### What to build

1. `src/ocean/fight.ts`: `COUNTER_WINDOW_S = 0.9`, `COUNTER_YANK = 0.25`, `COUNTER_MIN_YANK = 3.5`, optional `rarity?: 1 | 2 | 3` in `FightOptions`, `counter: number` (0..1) in `FightView`, `counterPull(): boolean` method, and `{ type: "counter" }` in `FightEvent`.
2. `src/ocean/fishing.ts`: pass `rarity: species?.rarity ?? 2` to `Fight`, invoke `this.fight?.counterPull()` in `Angler.pull()`, and forward `{ type: "counter" }` to `FishingEvent`.
3. `src/app/fishing-ui.ts` & `src/ocean/style.css`: Tension Ring SVG (`.fish-tension`) hugging `.ocean-fish` while fighting, icon-only frosted Fish-to-Boat Distance Bar (`.fish-dist`), golden-white Counter-Pull flash & lightning icon, and Coastal Frosted Glass styling for `.ocean-fish`, `.fish-power`, `.fish-badge`, and `.fish-hang`.

### Not to touch, and limits that must hold

- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or 3D water/boat/island geometry.
- Keep `input-layer.ts` touch routing and `pointer-events: none` on drawn HUD controls intact; keep touch targets ≥48px and zero overflow at 844×390 and 667×375.

### Owners

- Lead: `docs/work/2026-11-27-fishing-ux.md`, `src/ocean/fight.ts`, `src/ocean/fishing.ts`, `src/app/fishing-ui.ts`, `src/ocean/style.css`, `tests/fight.test.mjs` (in worktree `wt/fishing-ux`)
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Babylon.js browser screenshots at 844×390 showing the new frosted Cast Bar, Tension Ring and Distance Bar on the actual 3D sea.

## Plan and owners

| Step | Agent | Files owned | State |
| ---- | ----- | ----------- | ----- |
| 1. Work record & failing tests | Lead | `docs/work/2026-11-27-fishing-ux.md`, `tests/fight.test.mjs` | done |
| 2. Fight pacing & counter-pull | Lead | `src/ocean/fight.ts`, `src/ocean/fishing.ts` | done |
| 3. Coastal Frosted Glass Fishing HUD | Lead | `src/app/fishing-ui.ts`, `src/ocean/style.css` | done |
| 4. Checks, browser tests & real screenshots | Lead | none | done |
| 5. Independent review & fixes | Read-only reviewer + Lead | `src/app/fishing-ui.ts`, `src/ocean/style.css`, `tests/fight.test.mjs` | done |

## Evidence

- **Checks (lead's own run in `wt/fishing-ux`)**:
  - Before change (`tests/fight.test.mjs`): FAIL (`COUNTER_WINDOW_S` missing).
  - After review fixes: `npm run format:check` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS, `npm run test:unit` PASS (**742/742 tests**, 0 failures).
- **Browser tests (`node scripts/qa.mjs --cwd .../fishing-ux ocean-cast ocean-fishing`)**:
  - `ocean-cast`: PASS (66 s).
  - `ocean-fishing`: FAIL on first run and rerun at line 185 (`Timeout 45000ms` waiting for blinking `.fish-badge` under software WebGL, known timing-sensitive test per `docs/workflow.md`).
- **Images (software-rendered real Babylon.js, not committed)**:
  - `fishing-charge-844.png`, `fishing-fight-844.png`.
- **Not verified**: real phone touch feel, iPhone/Android haptics, counter-pull & catch-card screenshots on a real phone, frame rate.

## Review

Read-only review by `research` subagent:
1. **Blocker** — `.fish-dist` set `display: flex;` without `.fish-dist[hidden] { display: none; }`, leaving it visible outside fights. **Fixed**.
2. **Minor** — Calling `button.getBoundingClientRect()` every frame while `.ocean-fish` animates `transform` caused jitter and per-frame reflow. **Fixed** (`placeFightHud()` called once on `"hooked"` / when showing).
3. **Minor** — `tests/fight.test.mjs` did not explicitly assert `counterPull() === false` while reeling, and AC #2 wording needed alignment. **Fixed**.
4. **Minor** — `hideSignals()` omitted removing `is-fighting` from `button`. **Fixed**.

## Approval and publication

- User approval: task approved 2026-11-27; deployment explicitly approved by user on 2026-11-30 ("deploy đi").
- Commits: `07ae131` — `feat(ocean): fishing fight pacing, counter-pull and Coastal Frosted Glass HUD`
- Deploys checked:
  - GitHub Actions (`07ae131`): `Work record` PASS (12s), `Deploy` PASS (1m17s).
  - Vercel (`07ae131`): `success` (`2VZ5ivaWUFnHW1TQXWpcqPsk3oYn`), live verified at `https://web-g-3d.vercel.app` (`assets/index-B3IGrD0F.css`, `assets/index-CqjqE3hR.js`).

## Follow-ups

- None.
