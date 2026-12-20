# Phase 3D – Player and Settings – Implementation Report

Issue: #44 · Plan: `docs/PHASE-3-IMPLEMENTATION-PLAN.md` · Base: `feature/phase-2-3-integration` @ `fcff2e7caef9de391197132f4ba547d3dabbe841` · Branch: `feature/phase-3d-player-settings`

Status: review candidate only. Not merged, signed, packaged, deployed, installed or tested on the TV. Phase 3E has not started.

## What changed and why

- **Native playback overlays:** the channel and group overlays now show a `Läuft: <name>` status line (`#overlay-playing`). It shortens long names with an ellipsis, so the playing channel stays visible separately from the focused row. Fullscreen video, transparency, native AVPlay ownership and the open/prepare counts are unchanged.
- **VOD controls:**
  - The header shows the title and the time on one line.
  - The progress bar sits below the header.
  - Buttons form three groups: transport; audio, subtitles and format; and menu, Stop and Settings. The settings button moved inside the panel.
  - Live shows `Live TV`.
  - With a known duration, the time keeps the exact previous format `pos / dur | Rest: rem`.
  - With an unknown duration, only a known position is shown. The timeline is hidden and disabled. No total or remaining time is invented.
  - Remote navigation is 2-D: Up goes to the timeline (only when shown), Down goes to Play, and Left/Right move along the visible, enabled buttons.
- **Capability detection:** `player-avplay.js` adds a read-only `capabilities()` check. It uses `typeof` only and makes no native call. Audio, subtitle and format buttons whose AVPlay APIs are missing are hidden, disabled and skipped by navigation. `playback-session.js` passes this through and treats everything as supported if the check is absent.
- **Settings layout:**
  - Compact dialog with an M3U row (field plus Sync button).
  - An Xtream row with three columns.
  - A new section `SPEICHER & DIAGNOSE` with one row of buttons: storage info, catalog reset, clear film positions and metrics.
  - Resume, error and operation dialogs use a compact layout. All existing IDs and flows are unchanged.
- **Credential masking:**
  - When a playlist URL, Xtream server, username or password is stored, its button shows `•••••••• (hinterlegt)`. It never mirrors the stored value. This also fixes the earlier leak where the playlist URL was copied into the button text.
  - The value is revealed only in the field you are actively editing. The password field stays `type="password"`.
  - Masking is restored after: Enter, IME Done (65376), IME Cancel (65385), leaving the field (blur), closing settings, the reset dialog, the operation dialog, Xtream start or failure, a sync that disables the field, the app going to the background, and `pagehide`.
  - Stored values and synchronization behaviour are unchanged.

## Files changed

`app.js`, `index.html`, `styles.css`, `js/vod-controls.js`, `js/player-avplay.js`, `js/playback-session.js`, `js/playback-ui.js`, `tests/phase2-132.test.js` (updated the masked-proxy assertion), new `tests/phase3d-player-settings.test.js`, new `scripts/check-player-settings.js`, `.github/workflows/validate.yml`, and this report.

## Automated checks (local, Node 26; CI uses Node 20)

| Check | Result |
| --- | --- |
| `node --check` list (incl. new script) | pass |
| `check-es5.js` | pass |
| Main suite (19 files incl. new Phase 3D test) | 545/545 pass |
| Playback suite (avplay, playback-session, series-startup, series-progressive) | 147/147 pass |
| Phase 3D host test | 6/6 pass |
| `check-layout.js` (Chrome, 1920×1080 + 1280×720) | PASS |
| `check-detail-geometry.js` (Chrome) | PASS |
| `check-player-settings.js` (Chrome, production app, stubbed AVPlay, both viewports) | PASS |
| AVPlay probe host test + lab validation | pass |
| `validate-offline.js`, `prepare-release.js --check`, `validate-project.py` | pass |
| Benchmarks (playlist, repository, series-index, series-progressive, offline-app, phase2f baseline/optimized, phase3c) | pass |

What `check-player-settings.js` verifies:

- Live fullscreen: the video covers `[0,0,w,h]` with transparent layers.
- The playing label stays separate from the focused row, and arrow keys never retune.
- VOD with unknown and known duration, and the visual and navigation order.
- Unsupported capabilities are hidden and skipped.
- The settings fit the screen and every control is reachable with the remote's arrow keys.
- Credential masking, with no leaked sentinel text.
- The reset, resume, error and operation dialogs.
- Totals: 2 opens and 2 prepares.

All of this is host Chrome evidence only. It is not TV, native AVPlay or IME evidence.

## Tizen 4.0 compatibility

- ES5 only (checked by `check-es5`). No new dependencies.
- CSS uses flex longhands, `:empty` and media queries only. No grid, `gap`, custom properties or transforms.
- Capability detection uses `typeof` only and calls no native API.
- Masking is plain `textContent` with no new storage, and works with the existing IME Done/Cancel key codes.

## Figma parity

The approved Figma file could not be reached from this environment (DNS failure). The layout follows the design tokens and Phase 3 plan already documented in the repository. Parity with the approved Figma design is unverified and needs owner review.

## Manual tests still required on the physical 2018 TV (signed WGT)

- AVPlay overlays on top of live video. Confirm the playing label, the focused row, and that arrow keys never retune.
- VOD controls with real streams that have known and unknown duration. Seek, and check track, subtitle and format APIs on the TV firmware.
- IME Done/Cancel and the Back key while editing credentials. The masked proxies must return.
- Settings readability and focus visibility at TV distance, and the reset, resume, error and operation dialogs.
- Background/foreground and app relaunch with stored credentials.

## Known risks and rollback

- The masked button shows that a value is stored but not which one. Users must start editing to see it.
- Capability detection depends on whether each function exists. If firmware exposes a function that then fails, the existing per-call error handling still applies.
- Rollback: reset to `fcff2e7caef9de391197132f4ba547d3dabbe841` (or revert the Phase 3D commit).

## Review fixes (PR #45, credential editing and VOD focus)

### Credential edit transitions
| Transition | Result |
| --- | --- |
| Enter / IME Done (13, 65376) | Commits the value to the in-memory form only. It is saved only after a successful sync or connect. |
| Back / Escape / IME Cancel (10009, 27, 65385) | Restores the value from before the edit, even an empty one. Focus goes back to the proxy. |
| Normal element blur (focus moves to another control) | Commits, as before. |
| Window-level blur (the input still has focus) | Ignored, so the edit stays open. |
| Close settings, reset dialog, background (`visibilitychange` hidden), `pagehide` | Ends the edit, restores the previous value and masks the fields again. |
| Sync start (user action or bootstrap), or the playlist proxy being disabled | Ends only a playlist-URL edit and restores its value. Focus moves to the proxy, or to the first enabled settings control. An unrelated Xtream edit stays open. |
| Connect start | Ends any credential edit before the values are read, so it never uses an unconfirmed draft. |
| Delayed startup config or sync completion | Never overwrites the open editor. It only updates the value that Cancel would restore. It does not close settings or move focus while an editor has focus. |
| Opening a second editor | Commits the first one, so only one editor is visible at a time. |

Each input has a fixed `aria-label` (for example "Xtream-Passwort eingeben") and points to `#credential-warning` via `aria-describedby`. The warning is shown only while editing. Proxy buttons use the label "<Name>, hinterlegt" or "<Name>, leer" and never contain the value. Focus never lands on a disabled proxy.

### VOD focus
`js/vod-controls.js` records which control had focus before an update hides or disables controls. If that control becomes unusable, or the browser has already moved focus to `body`, focus goes to the first visible, enabled control in this order: Play, Menu, Stop, Settings. This only happens while the overlay is in the foreground, so it never takes focus from settings or the error modal. `open()` and Up/Down never target a disabled Play button. Native AVPlay calls are unchanged: capability detection and navigation make no native calls.

### New and changed tests
- `tests/phase3d-player-settings.test.js` now has 15 tests (previously 6):
  - All four fields, each with different previous and new synthetic values.
  - Real IME Cancel, Back and Escape key events.
  - Unchanged and empty previous values.
  - Sync after Enter uses the submitted value. A cancelled draft is never requested, and an open draft is not read.
  - Failed and cancelled sync keep the active source (both in-memory and saved).
  - Sync completing late, and delayed startup config, while an edit is open.
  - Close, background, `pagehide`, the reset dialog and Connect while an edit is open.
  - Only one editor at a time; ordinary blur versus window blur.
  - No credential appears in text, accessibility attributes or captured console output.
  - VOD timeline or capability loss after the browser has already blurred the focused control.
  - Play unavailable falls back to Menu; modal focus is not taken.
- Against the previous implementation (8dc5ea8), 10 of the 15 tests fail.
- `scripts/check-player-settings.js` (real Chrome, 1920x1080 and 1280x720) adds checks for:
  - Capability loss while a control has focus, including Chrome's delayed blur.
  - Timeline loss.
  - Zero native calls during capability detection.
  - Privacy warning visibility and the fixed labels.
  - Back and `pagehide` restoring the previous value.
  - Attribute-wide leak scanning.
- With the old `js/vod-controls.js`, the Chrome check fails with `CAPABILITY_LOSS_FOCUS`.

### Results (local, every step from `validate.yml`)
| Check | Result |
| --- | --- |
| Main suite | 554/554 |
| Playback suite | 147/147 |
| `issue 28` | 5/5 |
| Resume races | 6/6 |
| AVPlay lab | 45/45 |
| ES5, layout, detail geometry, Phase 3D Chrome (both viewports), offline/privacy, release allow-list, `validate-project.py` | PASS |
| All benchmarks, including series-index, series-progressive and Phase 2F comparisons | Exit 0 |

### Limitations
- Not yet verified on the TV:
  - Tizen 4.0 IME events (65376 and 65385).
  - Whether the TV IME causes a window-level blur.
  - The order of `visibilitychange` and `pagehide`.
- Figma parity is still unverified because the file was not reachable.
- The Node harness does not parse button text from HTML, so empty-proxy labels are checked through `aria-label`. Real Chrome checks the visible text.
