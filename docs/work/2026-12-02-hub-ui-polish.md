---
title: Hub & Auth UI Polish (Frosted Glass Coastal)
state: published
opened: 2026-12-02
owner: lead
agents: research (read-only reviewer)
decision: none
---

# Hub & Auth UI Polish (Frosted Glass Coastal)

## Feedback and goal

The user reported that the Login / Account modal UI looked rough and dated compared to the frosted-glass Harbor start screen ("Giao diện login tệ quá") and approved `hub_ui_improvement_plan.md` to unify the Auth screens (`src/app/account.ts`, `src/app/password-recovery.ts`, `src/style.css`) and polish Harbor / In-game Hub micro-interactions (`src/ocean/style.css`) using the approved sky/cobalt/yellow frosted-glass system (`docs/design/theme.md`).

## Brief

### Acceptance criteria

| #   | Must be true                                                                                                                                      | Check (test file: name)                                                        | Before | After   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ | ------- |
| 1   | Sign-up flow (email confirmation ON & OFF, XSS-safe email display, resend, login) continues to work with the redesigned Auth UI at 844×390.       | `tests/account-signup-browser.mjs`                                             | PASS   | PASS    |
| 2   | Guard: All existing unit tests, TypeScript check, ESLint, and Prettier formatting pass with 0 regressions.                                        | `npm run format:check && npx tsc --noEmit && npm run lint && npm run test:unit`| PASS   | PASS (752/752) |
| 3   | Visual polish: Real browser screenshots at 844×390, 667×375, and 390×844 show frosted-glass Auth card, inline eye toggle, segmented tabs, no clip.| Playwright browser screenshots inspected by lead and submitted to user         | Pending| Ready for user approval |

### What to build

1. `src/style.css`:
   - Shared `--ease-out` curve (`cubic-bezier(0.23, 1, 0.32, 1)`), themed `::selection` and `caret-color`.
   - Redesign `.account-card` / `.account-dialog` to translucent frosted glass matching `.hub` & `.hub-page` with smooth entrance animation (disabled under `prefers-reduced-motion: reduce`).
   - Add `.account-tabs` segmented control, circular glass `.account-close` icon button, `.field-label-row` (label + inline "Quên mật khẩu?"), full-width `.password-field` with inline right-aligned 44×44px eye toggle button, crisp focus ring, soft coral `.form-error` without one-sided bar, and gradient yellow `.button.primary`.
   - Optimize landscape mobile (844×390, 932×430, 667×375) so Login and Register fit cleanly without clipping or horizontal misalignment, while keeping inputs ≥ 16px and touch targets ≥ 44px.
2. `src/app/account.ts` & `src/app/password-recovery.ts`:
   - Update Auth & Password Recovery markup to use circular close `×` SVG button, segmented `Đăng nhập` / `Đăng ký` tabs, inline SVG eye toggle buttons, clean placeholders, and aligned footer switch button (preserving all `data-auth` hooks and accessible labels used by tests).
3. `src/ocean/style.css`:
   - Apply `--ease-out` to `.hub-round`, `.hub-cta`, `.hub-tab`, add subtle scale-in entrance on `.hub-shell` when opening the in-game hub, and respect `prefers-reduced-motion: reduce`.

### Not to touch, and limits that must hold

- Preserve all Supabase Auth behavior in `src/platform/account.ts` (do not touch `src/platform/*`, `server/*`, `supabase/*`).
- Preserve `docs/design/theme.md` palette (`#DCEEFF`, `#153B80`, `#FFD35A`, `#FFFFFF`, `#E97760`, `#385B8D`), Baloo 2 + Be Vietnam Pro fonts, ≥ 44px touch targets, ≥ 16px input font size, and safe-area insets.
- Escape user-controlled text (`textContent` for confirmation email).

### Owners

- Lead: `docs/work/2026-12-02-hub-ui-polish.md`, `src/style.css`, `src/app/account.ts`, `src/app/password-recovery.ts`, `src/ocean/style.css`
- Read-only reviewer (`research` subagent): diff review before commit

### How the user will judge it

Real Chromium screenshots of Login, Register, Forgot Password, and Harbor screens at 844×390, 667×375, and 390×844 (portrait).

## Plan and owners

| Step | Agent | Files owned | State |
| ---- | ----- | ----------- | ----- |
| 1. Work record | Lead | `docs/work/2026-12-02-hub-ui-polish.md` | done |
| 2. Auth & Hub UI polish | Lead | `src/style.css`, `src/app/account.ts`, `src/app/password-recovery.ts`, `src/ocean/style.css` | done |
| 3. Checks, browser test & review | Read-only reviewer + Lead | all changed files | done |
| 4. Screenshots & user preview | Lead | preview artifact | done |

## Evidence

- **Checks (lead's own run in `wt/hub-ui-polish`)**:
  - `npm run format:check` PASS
  - `npx tsc --noEmit` PASS
  - `npm run lint` PASS
  - `npm run test:unit` PASS (**752/752 tests**, 0 failures)
  - `node tests/account-signup-browser.mjs` PASS (`confirmation ON` + `confirmation OFF` + XSS-safe email escaping)
  - `npm run build` PASS
- **Real browser screenshots (inspected by lead, not committed)**:
  - `auth-login-844.png` (844×390), `auth-register-844.png` (844×390), `auth-reset-844.png` (844×390), `auth-login-667.png` (667×375), `auth-login-portrait.png` (390×844).
- **Not verified**: live real-device touch keyboard scroll behavior on iOS Safari / Android Chrome.

## Review

Read-only review by `research` subagent (`f17d3096`) — 2 blockers + 6 minor findings, all fixed and re-verified:
1. **Blocker** — `.account-link.is-inline` ("Quên mật khẩu?") had `min-height: 32px` (< 44px touch target). **Fixed**: raised to `min-height: 44px` with negative vertical margin so visual alignment stays tight while touch area is ≥ 44px.
2. **Blocker** — `.account-intro { display: none; }` in landscape hid `renderConfirm()`'s `[data-confirm-text]`. **Fixed**: scoped to `.account-intro:not([data-confirm-text])`.
3. **Minor** — `dialog:modal` overrode `.account-dialog` overflow/inset, incomplete `role="tablist"` semantics, landscape vertical overflow at 667×375, and `:focus` `outline: none` in forced-colors. **Fixed**: explicit `dialog.account-dialog:modal` / `dialog.account-screen:modal` (`inset: 0`), switched tabs to `role="group"` + `aria-pressed`, moved segmented switcher inline into `.account-heading` on landscape so Login & Register fit 100% without scroll at 667×375 & 844×390, and added `outline: 2px solid transparent` on input focus.

## Approval and publication

- User approval: visual & deploy approved 2026-12-02 ("oke đó").
- Commits: `3732984`
- Deploys checked: verified live on `https://web-g-3d.vercel.app` (2026-12-02, `assets/index-8vXjyXMA.css` -> `assets/index-pEmMvSPk.css`).
