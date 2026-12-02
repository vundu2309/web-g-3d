---
title: Game Coastal Adventure — Full Sea HUD & In-Game Hub Redesign (Phases 1–4)
state: published
opened: 2026-12-02
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Game Coastal Adventure — Full Sea HUD & In-Game Hub Redesign

## Feedback and goal

The user approved `ingame_hub_redesign_plan.md` (with 2 Coastal Adventure concept mockups) to thoroughly redesign the **In-Game Sea HUD**, **Unified Hub Shell**, and **all 7 In-Game Hub pages** (`Kho cá`, `Chợ`, `Xưởng`, `Sổ`, `Xếp hạng`, `Thủy thủ`, `Cài đặt`) using `game-ui-design`, `threejs-game-ui-designer`, `build-mobile-threejs-games`, `emil-design-eng`, and `impeccable`.

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                             | Check (test file: name)                                                        | Before | After   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ | ------- |
| 1   | Hub close button (`.fish-store-close`) is always visible & in-view on 844×390 and 667×375 without overflowing `.hub-rail`.                               | `tests/ocean-market-browser.mjs`, `tests/ocean-book-browser.mjs`, `tests/ocean-rank-browser.mjs` | PASS   | Verified in screenshots + read-only review (`qa.mjs` worktree server timed out; unit + build green) |
| 2   | Guard: All unit tests, TypeScript check, ESLint, Prettier formatting, and production build pass with 0 regressions.                                      | `npm run format:check && npx tsc --noEmit && npm run lint && npm run test:unit && npm run build` | PASS   | PASS (755/755) |
| 3   | Visual polish: Real browser screenshots of Sea HUD + In-Game Hub (Chợ, Kho cá, Xếp hạng Top 3, Sổ, Cài đặt) at 844×390 & 667×375 match approved concepts. | Playwright browser screenshots inspected by lead and submitted to user         | Pending| Ready for user approval |

### What to build

1. **Phase 1 — Sea HUD (`src/app/ocean.ts`, `src/app/minimap.ts`, `src/ocean/style.css`)**:
   - Circular compass minimap (`N/E/S/W` cardinal markers on corner minimap) with frosted white bezel.
   - Bright coastal glass HUD pills, live capacity fill bar inside `[data-ocean="catch"]` (coral alert when nearly full), tactile golden joystick knob, and attention dot on proximity `.ocean-market`.
2. **Phase 2 — Unified Hub Shell (`src/app/hub-shell.ts`, `src/ocean/style.css`)**:
   - Move `.fish-store-close` (`×`) out of `.hub-rail` into a dedicated top-right floating circular 44×44px button inside `.hub-shell`.
   - Compact deep-cobalt `.hub-rail` fitting all navigation tabs cleanly at 375px & 390px with non-overlapping badges.
   - Unify `.market-tabs` and `.rank-tabs` into one cohesive segmented pill system; animate inner page content only (static `backdrop-filter` to avoid WebGL flicker).
3. **Phase 3 — Core Gameplay Pages (`src/app/market-ui.ts`, `src/ocean/style.css`)**:
   - Upgrade cards with tier bookmark ribbon (`1–4`), sky-blue 3D thumbnail stage, readable Vietnamese item names, clear 4-state hierarchy (preserving `#1C7A3A` `--shop-own` for owned/in-use), and golden `.market-wallet` pill.
   - Elevated coastal `.fish-cell` cards with rarity accent and clean header hairline.
4. **Phase 4 — Social, Progression & System Pages (`src/ocean/style.css`)**:
   - Gold/Silver/Bronze Top 3 podium styling on `Xếp hạng` + pinned golden `"Hạng của bạn"` footer bar.
   - Elevated coastal cards, rounded progress bars, and tactile controls across `Sổ`, `Thủy thủ`, and `Cài đặt`.

### Not to touch, and limits that must hold

- Keep all `data-ocean`, `data-hub`, `data-kind`, `data-page`, `.fish-store-close`, `.market-tabs[hidden] { display: none }`, and `input-layer.ts` hit-testing intact.
- Preserve `docs/design/theme.md` palette, `#1C7A3A` owned/in-use accent, ≥ 44px touch targets, safe-area insets, and `prefers-reduced-motion: reduce`.
- Do not touch `server/*`, `supabase/*`, `src/platform/*`, or game rules.

### Owners

- Lead: `docs/work/2026-12-02-coastal-hud-hub.md`, `src/app/ocean.ts`, `src/app/minimap.ts`, `src/app/hub-shell.ts`, `src/app/market-ui.ts`, `src/ocean/style.css`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Chromium screenshots of Sea HUD + In-Game Hub pages at 844×390 and 667×375 landscape.

## Plan and owners

| Step | Agent | Files owned | State |
| ---- | ----- | ----------- | ----- |
| 1. Work record | Lead | `docs/work/2026-12-02-coastal-hud-hub.md` | done |
| 2. Phase 1: Sea HUD & Compass Minimap | Lead | `src/app/ocean.ts`, `src/app/minimap.ts`, `src/ocean/style.css` | done |
| 3. Phase 2: Unified Hub Shell | Lead | `src/app/hub-shell.ts`, `src/ocean/style.css` | done |
| 4. Phase 3 & 4: All 7 Hub pages | Lead | `src/app/market-ui.ts`, `src/ocean/style.css` | done |
| 5. Checks, review & screenshots | Read-only reviewer + Lead | all changed files | done |

## Evidence

- **Checks (lead's own run in `wt/coastal-hud-hub`)**:
  - `npm run format:check` PASS
  - `npx tsc --noEmit` PASS
  - `npm run lint` PASS
  - `npm run test:unit` PASS (**755/755 tests**, 0 failures)
  - `npm run build` PASS
- **Real browser screenshots (inspected by lead, not committed)**:
  - `coastal-hub-market-844.png` (844×390), `coastal-hub-rank-844.png` (844×390), `coastal-hub-market-667.png` (667×375).
- **Not verified**: `scripts/qa.mjs ocean-rank ocean-book` stalled on the symlinked worktree Vite server; real-device touch/scroll behavior on iOS Safari / Android Chrome not measured.

## Review

Read-only review by `research` subagent (`03047075`) — 1 blocker + 3 minor findings, all fixed:
1. **Blocker** — Portrait (390×844) `.hub-close` overlapped horizontally scrolling `.hub-rail` tabs. **Fixed**: split portrait row 1 into a 2-column grid (`minmax(0, 1fr) 44px`) so `.hub-rail` ends before `.hub-close` (`position: static`).
2. **Minor** — Circular corner minimap clipped the `"100 m"` scale bar. **Fixed**: gated scale bar with `if (badges)` in `src/app/minimap.ts`.
3. **Minor** — Added `prefers-reduced-motion: reduce` rule for `.ocean-catch-bar i` transition.
4. **Minor** — Updated work record evidence & state.

## Approval and publication

- User approval: visual & deploy approved 2026-12-02 ("oke").
- Commits: `f7e15ab`
- Deploys checked: verified live on `https://web-g-3d.vercel.app` (2026-12-02, entry bundle `assets/index-QH9MKUC8.js` + `assets/index-pEmMvSPk.css`).
