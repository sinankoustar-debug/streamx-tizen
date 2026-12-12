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
