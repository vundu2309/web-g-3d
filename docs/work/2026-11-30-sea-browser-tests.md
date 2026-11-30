---
title: ocean-babylon and ocean-multiplayer pass on main again
state: published
opened: 2026-11-30
owner: session "Kéo main mới và làm tiếp task cải thiện workflow"
agents: reviewer
decision: docs/decisions/0023-agentic-engineering-workflow.md
---

# ocean-babylon and ocean-multiplayer pass on main again

## Feedback and goal

"Sửa hai test" (2026-11-30). Both browser tests fail on unchanged `main` (seen on 2026-11-27, records
`2026-11-27-edge-arrow-minimap.md` and `2026-11-27-refit-read-order.md`): `ocean-multiplayer` at line 98
(`7 !== 1`), `ocean-babylon` at varying places (lines 137, 363, 156).

## Brief

### Acceptance criteria

| #   | Must be true                                                                          | Check                                              | Before           | After                       |
| --- | ------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------- | --------------------------- |
| 1   | `ocean-multiplayer` passes on `main`'s code                                           | `node scripts/qa.mjs ocean-multiplayer`            | fail (`7 !== 1`) | pass                        |
| 2   | `ocean-babylon` passes on `main`'s code, three runs in a row                          | `node scripts/qa.mjs ocean-babylon`                | fail             | 3 of 3                      |
| 3   | Guard: each repaired assertion still fails when the thing it protects breaks          | a deliberate break per repair, quoted              | pass             | pass, and fails when broken |
| 4   | A touch that cannot be cancelled logs no error; guard: the gear ghost tap stays fixed | `ocean-babylon` (no console errors), `ocean-input` | fail 3 of 3      | pass                        |

### What to build

1. Find each failure's cause by running and reading, not by guessing.
2. Repair the test where the game is right and the test is stale or timing-bound. If the game is wrong, stop
   and tell the user before changing `src/`.

### Not to touch, and limits that must hold

No assertion removed or loosened so that it can no longer fail. No budget raised to make a number pass without
the user's say. `src/`, `server/`, `supabase/` unchanged unless rule 2 leads to the user's say.

### Owners

The lead: the two tests, `tests/support/` if needed, this record; with the user's approval also one line of
`src/ocean/input-layer.ts` and its sentence in `docs/ocean.md`.

### How the user will judge it

The outputs below; no visible change.

## Plan and owners

| Step   | Agent      | Files owned | State |
| ------ | ---------- | ----------- | ----- |
| Build  | lead       | see Owners  | done  |
| Review | `reviewer` | none        | done  |

## Evidence

All runs on this Mac, software WebGL, 2026-11-30. Machine load reached 18 to 21.

Causes found:

- `ocean-multiplayer` line 98: the selector counted the patrol ships' labels (7 in place of 1). Then, once past
  it, the second window did not get in within 120 s with four live pages; the two finished pages are now closed.
- `ocean-babylon` names (`['Bạn']`): the fake connection reported the boats once, and a boat silent for 30 s
  (`PRESENCE_MS`) is hidden. It now reports them every 2 s.
- `ocean-babylon` rain and see-through sea (lines 363 and 137): both compared whole-frame triangle counts, but
  on a touch screen the mirror is drawn every other frame (`reflection.ts`), so a count swings by a mirror pass
  (found by the reviewer; the view also differs between the two moments). The rain check now reads the `rain`
  mesh itself; the see-through check draws the mirror every frame while counting, with an on frame on both
  sides of the off frame.
- `ocean-babylon`, then reached for the first time: a console error "Ignored attempt to cancel a touchend event
  with cancelable=false", failing in 3 of 3 runs. It comes from the game: `src/ocean/input-layer.ts`
  called `preventDefault` on every `touchend` (added in `f66e9b3`). Reported to the user first (rule 2).

  The user then approved the line ("Sửa dòng đó"): the call is made only when the event can be cancelled.

Final code, one test after another (`--no-rerun`): `ocean-multiplayer` pass (184 s), `ocean-babylon` pass
three times in a row (74 s, 77 s, 110 s), `ocean-input` pass (54 s; the ghost tap guard). Format, `tsc`,
lint and unit 740 of 740 pass. One earlier run of `ocean-multiplayer` with the test repairs but without the
closing of pages timed out at the second window (219 s). Not run: the rest of the `ocean` group, a real phone.

Rebased on `4ab0169` (fishing HUD and five new species, published by another session) before the push: format,
`tsc`, lint, unit 742 of 742, then `ocean-multiplayer` (161 s), `ocean-babylon` (73 s) and `ocean-input`
(37 s) pass.

Deliberate breaks (criterion 3), one at a time, each file restored after:

| Break                                  | Test fails with                          |
| -------------------------------------- | ---------------------------------------- |
| the see-through layer is never drawn   | `the layer's pass drew 0 meshes`         |
| the same, with the mesh count faked    | `449106 on, 449106 off, 449638 on again` |
| the rain mesh is never shown           | `drawn: false`, expected `true`          |
| boats reported once, `PRESENCE_MS` 3 s | names `['Bạn']`                          |
| patrol labels not marked               | `7 !== 1`                                |

## Review

`reviewer` agent (136 s, about 88,000 tokens), 2026-11-30: **changes requested**. Done: (1) the first repair of
the see-through check, a retry loop, could pass with a layer that adds nothing, because of the mirror above;
replaced as described. (2) The stated rain cause corrected. (3) This record brought up to date. (4) The rain
check also requires the mesh among the active meshes. (5) The comment on the game line reworded. (6) Accepted:
errors of the two closed pages during the takeover are no longer collected. It found that the game line cannot
bring the ghost tap back (a call on an event that cannot be cancelled does nothing). The changes made after the
review were not reviewed again.

## Approval and publication

- User approval: to repair the two tests ("Sửa hai test", 2026-11-30); to change the touch line in
  `src/ocean/input-layer.ts` ("Sửa dòng đó"); to push to `main` ("Đưa lên main", 2026-11-30).
- Commit: `c1db383` on `main`. GitHub Actions runs 46341205995 (Work record) and 46341206097 (Pages) passed.
- Render `dep-dc6dv4a9lscs738cr3rg` live (2026-11-30 02:30:42 UTC), `/health` `{"ok":true}`; Vercel
  `dpl_3VA9B1zQvVUaZVirKBr7wJ1Gv1mQ` ready, alias `web-g-3d.vercel.app`; the live ocean chunk contains the
  `cancelable` condition. The sea was not entered on the live site (it needs a sign-in).

## Follow-ups

- `ocean-babylon`'s budget check reads one frame (either mirror parity); a later view measured 531,353
  triangles, above the 470,000 budget, and one start 463,612. Budget not changed; the user's call.
- `VITE_FS_ALLOW` has to be set by hand to run `ocean-multiplayer` in a worktree.
