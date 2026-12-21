# Phase 3E – Consolidated Integration Audit and Acceptance Preparation

Issue #46. Audit of the integrated Phase 2 checkpoint and Phase 3A–3D on
`feature/phase-2-3-integration`. This phase adds **no functionality and no
production change**: only one host regression test file, its CI wiring, this
report and the consolidated physical-TV checklist
(`docs/PHASE-3-TV-ACCEPTANCE-CHECKLIST.md`).

No version change, build, WGT, signing, SDB, install, deploy or merge was
performed. The deferred storage investigation (#24) was not reopened, and
`tests/tizen4-idb-probe` was not run. No sync, reset, reimport, uninstall or
migration test was run. Only fictional/synthetic data was used.

**This report makes no physical-TV acceptance claim.**

## 1. Baseline and evidence identity

| Item | Value |
|---|---|
| Audited integration tip | `75abef2787a12a5ea63e8f6da9338267a4f1973d` (Merge PR #45, Phase 3D) |
| Baseline CI | run 49030795429, push, success, head `75abef2` |
| Comparison base (pre-Phase-2 regressions) | `16763e1d39093d71160e6436fb23c2f99b4c85fe`, verified ancestor |
| Phase 2 checkpoint | `f491d78` (Merge PR #37) |
| Cumulative diff `16763e1..75abef2` | 26 commits, 48 files, +4140 / −339 (19 added, 29 modified) |
| Merged PRs in range | #35, #36, #37 (Phase 2); #34, #39, #41, #43, #45 (Phase 3 handoff, 3A–3D) |
| Tested source commit (this branch) | `8a26667` = `75abef2` + 3E test file + CI list entry; runtime files are byte-identical to `75abef2` |
| Working branch | `phase-3e-integration-audit` → PR into `feature/phase-2-3-integration` |

The documentation commit that follows `8a26667` changes only `docs/`, so
runtime and test evidence carry over unchanged. The PR records the final head
SHA and its CI run.

## 2. Environment

- Linux x64, kernel 6.12, 2 CPUs, 7 GB RAM.
- Node **v20.20.2**, the CI major. The official tarball was checksum-verified
  and kept outside the repository. The full suite was repeated on the host's
  Node v26.13.0.
- Python 3.12.3. Installed Google Chrome `/usr/bin/google-chrome`, run as the
  non-root `vscode` user with the normal sandbox (no `--no-sandbox`).
- Each `run:` step of `.github/workflows/validate.yml` ran in file order from
  a parsed copy of the workflow, the same way CI runs them. Benchmarks ran on an
  otherwise idle host.
- Host Chrome is far newer than the TV's Chromium-56-era engine. Host results
  are **not** TV, AVPlay, IME, paint, RAM, quota or flash evidence.

## 3. Automated results (exact)

### 3.1 CI workflow, all 22 run steps, Node 20, commit `8a26667`

| # | Step | Result | Time |
|---|---|---|---|
| 01 | JavaScript syntax | pass | 1.4 s |
| 02 | Production ES5 grammar | pass | 0.2 s |
| 03 | Fetch integrity reference `370c03b` | pass | 0.3 s |
| 04 | Parser/catalog/app integration suite (now incl. `phase3e-integration`) | **559/559 pass**, 0 fail/cancelled/skipped/todo | 196.9 s |
| 05 | `check-layout.js` 1920×1080 + 1280×720 | PASS both, `bodyOverflow:false` | 2.6 s |
| 06 | `check-detail-geometry.js` | PASS: start 5 cols/263.4 px/pitch 440; back720 4 cols/219.75 px/pitch 300; back1080 5 cols/263.4 px/pitch 440 | 1.7 s |
| 07 | `check-player-settings.js` both viewports | PASS both: fullscreen video `[0,0,w,h]`, transparent layers, `Läuft:` label | 17.0 s |
| 08 | `benchmark-phase3c.js` | completed (see §3.4) | 10.2 s |
| 09 | Issue-28 search marker / recycled focus | 5 pass (41 excluded by name pattern) | 3.0 s |
| 10 | `validate-offline.js` | PASS structure, module order, DOM IDs, privacy, manifest identity, icon, storage isolation | 0.1 s |
| 11 | Productive AVPlay lifecycle/integration | **147/147 pass** | 11.3 s |
| 12 | Resume races / nonseekable intent | 6 pass (52 excluded by name pattern) | 0.2 s |
| 13 | Isolated AVPlay lab models | **45/45 pass** | 0.2 s |
| 14 | Lab ES5/manifest | PASS: 5 runtime files ES5, 8 release sources | 0.1 s |
| 15 | `prepare-release.js --check` | PASS: 22 public files + local-config slot; local config not accessed | 0.1 s |
| 16 | Playlist benchmark | completed | 11.6 s |
| 17 | Repository-model benchmark | completed | 10.8 s |
| 18 | Series-index paired benchmark vs `a31336b` | completed | 26.6 s |
| 19 | Progressive Series vs `16763e1` | completed | 30.6 s |
| 20 | `validate-project.py` | PASS, incl. "No known private playlist URL embedded" | 0.1 s |
| 21 | Offline startup benchmark | completed | 10.1 s |
| 22 | Phase 2F baseline vs optimized | completed | 86.0 s |

On untouched `75abef2` the same 22 steps also passed. There the main step had
554/554, matching the Phase 3D report exactly; the five extra tests are the new
3E file.

### 3.2 Complete root suite

`node --test --test-concurrency=1 tests/*.test.js` (24 files, a superset of
the CI subsets):

| Runtime | Tests | Pass | Fail | Cancelled | Skipped | Todo |
|---|---|---|---|---|---|---|
| Node v20.20.2 | 706 | 706 | 0 | 0 | 0 | 0 |
| Node v26.13.0 | 706 | 706 | 0 | 0 | 0 | 0 (203.4 s) |

706 = 701 inherited + 5 new Phase 3E tests.

### 3.3 Host screenshots (not committed, not TV evidence)

- `check-layout.js` produced 10 synthetic-DOM PNGs: movies, series, seasons,
  episodes and detail, each at both viewports.
- `check-player-settings.js` produced 24 production-app PNGs with stubbed
  AVPlay and fictional data: Live fullscreen, channel/group overlay, VOD
  unknown/known/unsupported, settings, masked settings, reset, resume,
  playback-error and operation dialogs, each at both viewports.
- A sample covering both viewports was reviewed visually:
  - No clipping or overlap. The focus ring, selected bar, `LÄUFT` badge and
    long-title ellipsis are all visible.
  - Masked credentials show `•••••••• (hinterlegt)`.
  - The VOD bar keeps the title, time and controls on one line.
  - The overlay shows `Läuft:` and its ellipsis.
- These are host renders only.

### 3.4 Benchmarks (Node 20, synthetic, medians [min–max])

The startup and Phase 2F benchmarks each record one run per invocation. They
were invoked 5× on an idle host, with alternating baseline/optimized order.

**Offline startup model** (`benchmark-offline-app.js`, 5 runs, existing
catalog, 0 playlist requests in every run):

| Entries | Local catalog ready | First sender node | First view ready |
|---|---|---|---|
| 2 000 | 31.2 [28.3–33.2] ms | 49.8 [47.1–53.6] | 55.6 [54.0–60.7] |
| 10 000 | 19.7 [19.3–28.5] | 23.6 [23.2–36.4] | 33.4 [29.2–43.5] |
| 50 000 | 75.5 [66.2–79.1] | 79.5 [70.1–83.3] | 84.2 [74.8–88.0] |
| 100 000 | 135.1 [128.0–165.7] | 139.4 [132.3–172.3] | 148.0 [143.4–187.6] |

**Phase 2F**, published `da17289` repository ("baseline") vs current
("optimized"), 5 runs each:

| Entries | First sender node, base → current | Group switch | Group page | Sender overlay |
|---|---|---|---|---|
| 2 000 | 73.2 → 47.3 ms | 7.4 → 8.0 | 0.4 → 0.5 | 9.8 → 12.1 |
| 10 000 | 107.7 → 22.6 | 6.4 → 7.9 | 0.9 → 1.1 | 13.5 → 13.9 |
| 50 000 | 415.5 → 75.0 | 6.7 → 7.1 | 1.1 → 1.1 | 51.8 → 42.5 |
| 100 000 | 836.9 → 159.9 | 6.6 → 7.5 | 0.9 → 1.0 | 83.5 → 85.6 |
| 200 000 | 1710.6 → 324.5 | 6.4 → 7.8 | 0.9 → 1.1 | 185.8 → 172.0 |

The ranges for current results are: first sender node 22.6 ms
[21.5–28.6] to 324.5 ms [292.9–329.3]; group switch at most 9.6 ms; overlay
at most 185.8 ms.

`startupIncludingMaintenance` is measured after the harness settles, so it
includes the bounded post-first-view background audit (50-record batches). For
current code it is 175.8 ms at 2k and 10.25 s at 200k. This is background
work after the first view, by design (1.3.2 startup contract). It is not the
time to first view, and not TV time.

**Series** (vs issue-30 baseline `16763e1`, 3 paired reps; first page):

| Shape / entries | Baseline first page | Current first page (provisional) | Current full title list |
|---|---|---|---|
| grouped 2 000 | 10.58 [9.07–14.13] ms | 4.77 [4.66–6.46] | 10.45 |
| grouped 200 000 | 1060.0 [1049.9–1116.2] | 4.15 [4.05–4.41] | 1073.3 |
| interleaved 10 000 | 53.08 [51.62–54.09] | 0.43 [0.40–0.44] | 54.25 |
| interleaved 200 000 | 1121.4 [1111.6–1182.1] | 0.66 [0.66–3.89] | 1093.6 |

- First-page queries fall from 8–800 to 1–4. The full index still costs the
  same, and opening the complete hierarchy still waits for it by design.
- Series-index first page vs `a31336b` (1.3.2 → current):
  - 2k: 33.49 → 9.40 ms.
  - 100k: 1560.5 → 8.22 ms.
  - 200k: 3117.6 → 9.91 ms, with 2000 → 800 repository queries.
- 3C poster model:
  - First titles about 0.8–1.1 ms with 1 query at every size.
  - Poster pool fixed at 15 nodes.
  - 1000 geometric moves 1.0–5.9 ms.
  - The full index remains separate: 13.4 ms at 2k, 1231 ms at 200k.

**Parser / repository model**:
- Parser medians: 4.16 ms (2k), 19.2 ms (10k), 84.0 ms (50k), 166.6 ms (100k).
- Repository-model import plus validation: 0.18 s (2k) to 5.28 s (100k).
- Group page at most 0.61 ms and group search at most 0.41 ms at every size.
- Maximum write batch is 215.

**Mapping to the TV targets** (start 2–5 s, group switch < 300 ms, list
< 200 ms, channel switch about 2 s):
- The host models stay well inside these numbers.
- This is **not** evidence that the 2018 TV meets them. TV timing, paint,
  native IndexedDB, remote repeat and AVPlay latency must be measured with
  the checklist.

## 4. Audit scope and method

The audit covered the actual source at `75abef2`, file by file in
`git diff 16763e1..75abef2`, and inspected call sites and invariants rather
than relying on reports.

| Area | Finding |
|---|---|
| Manifest / identity | `config.xml` diff is only `<icon src="icon.png"/>`. Version 1.3.4, app ID `StrmX2026A.StreamX`, package `StrmX2026A`, `required_version="4.0"`, profile `tv-samsung` and privileges (internet, tv.display, tv.inputdevice) are unchanged. |
| Launcher icon | `icon.png`: 117×117, 8-bit RGB, SHA-256 `4edc7cd1…0e027`. It is on the release allow-list (22 files) and was checked by `validate-offline`. |
| Release packaging | `prepare-release.js` change is only the allow-list entry for the icon. `--check` does not read local config. No `.wgt`, `.p12` or certificate files are tracked. `playlist-config.js` is gitignored; only the empty example is tracked. |
| Storage | **Zero diff**: `idb-store`, `catalog-repository`, `catalog`, `m3u-parser`, `resume-store`, `list-data`, `logo-loader`, `remote-controller`, `startup-trace`. In `app.js`, call-site counts are identical at base and head: `localStorage.get/setItem` 2/2, `setSelection` 1, `setLiveGroup` 3, `cleanup` 1, `sync` 1, `resetCatalog` 1. Counts of `put`/`delete`/`add`/`deleteDatabase`/`createObjectStore` in `js/*.js` are unchanged. The only new reads are the bounded Series cover `getEntries` (3C) and progressive title reads (#37). No write path, schema or migration was added. |
| Network | `fetch(` count in `app.js` is 4 at both base and head. No new network endpoint or image service. Posters use the existing logo loader for visible tiles only. |
| Player (#36) | `player-avplay.js`: an `ended` flag settles ENDED when completion arrives during busy/seek. `seekBy` on linear sources reaches `readInfo` and posts the SEEK message. A read-only `capabilities()` was added (3D). `playback-session.js`: busy snapshots are not saved, and a nonseekable Resume plays from the start. All covered by step 11/12 tests. |
| Series (#30/#37, 3C) | Provisional first 50 rows with 4-read patience, then 100-row pages. `detach`/`titleCount`. A `SERIES_INDEX_LIMIT` after publication becomes a stale/replaced page. Covers use a nullable numeric reference. The hierarchy is gated on the full index. |
| Virtual list (3B/3C) | Grid ≤ 5 columns; `setRowHeight`/`setGeometry`/`moveGrid`; main pool ≤ 40; data pages ≤ 100; groups ≤ 50. |
| VOD controls (3D) | 2-D navigation. Capability hiding always also disables (`js/vod-controls.js:11`). `target()` fallback order is play/menu/stop/settings (`:16`). |
| `app.js` | About 340 lines added and 82 removed, all UI/ownership logic: detail, search status, view publication, credential masking, geometry, Live info. No functions were removed. |
| ES5 / Tizen 4.0 floor | ES5 grammar gate passes. The audit found no Grid, `gap`, custom properties, transforms, workers or new APIs; reports 3A–3D record the per-feature fallbacks. |

**Planned UI changes** (from 3A–3D):
- Tokens and styles.
- Three-column Live TV and sender info.
- Search states.
- Poster grid and movie detail.
- Series covers.
- Player overlays, VOD bar and settings layout.
- Credential masking.
- `Läuft:` label.
- Launcher icon.

**Behavioral (non-UI) changes**, all from reviewed and merged PRs:
- AVPlay ENDED/seek/capabilities.
- Session snapshot/resume rules.
- Progressive Series pages.
- Grid virtualizer.
- `series.first` metric phase.

No unreviewed production change exists on the branch.

## 5. Cross-phase regression added (tests only)

`tests/phase3e-integration.test.js` uses the host model, synthetic data and
the Blue key registered through `tizen.tvinputdevice`. It contains 5 tests:

1–3. VOD focus on the audio, format or progress control, then Blue opens
Settings. While Settings is open, the capability or timeline disappears, so
the control becomes hidden and disabled. On close, focus must land on the
visible, enabled `vod-play`. Right must still navigate, with no extra native
open/prepare.

4. A still-usable `vod-off` is restored exactly.

5. Live overlay on a 134-entry catalog:
   - Down 3, then Blue opens Settings, then Back.
   - The same `streamxKey` row is restored.
   - `overlay-playing` stays on the playing entry.
   - Arrows never retune; open/prepare counts are unchanged.

Mutation check in a scratch copy:
- Removing `!saved.element.disabled` from `closeSettings` fails tests 1–3.
- Replacing the overlay restore with `restoreFocus(null)` fails test 5.

The file is wired into CI step 04, the only workflow change. Permissions stay
`contents: read`.

## 6. Findings

| ID | Severity | Finding | Evidence | Disposition |
|---|---|---|---|---|
| F1 | — | No blocker, data-loss, privacy or identity defect found in the integrated source. | §3, §4 | — |
| F2 | Low / informational | `closeSettings` (`app.js:666`) returns VOD focus to the saved element or else `#vod-play`. It does not reuse `vod-controls`' `target()` fallback, and it calls `$('vod-play').focus()` without checking `disabled`. This is safe today because of two invariants. First, hiding always disables (`vod-controls.js:11`). Second, Play is disabled only in BLOCKED, and BLOCKED makes the VOD bar invalid and hidden. | Tests 1–4 lock current behavior | Not changed (no production change in 3E). A possible later hardening is to reuse the VOD focus fallback and guard Play. |
| F3 | Blocker for design parity only | Figma could not be reviewed: `figma.com` fails DNS resolution here (curl error 6). Nodes 7:46, 7:107, 7:180, 7:253, 7:287, 7:311, 7:339, 7:368, 12:95, 12:127, 12:165, 12:197, 12:229, 12:261 were not inspected. | DNS failure | **No visual-parity claim.** Owner/designer review needed. |
| F4 | Info | Phase 3B uses one error color outside the token set. | 3B report | Owner design decision; no functional effect. |
| F5 | Info | A masked credential proxy hides which value is stored, which is intended privacy behavior. | 3D | Confirm acceptable on TV. |
| F6 | Info | The complete Series hierarchy waits for the full derived index, as designed. Only the first title page is progressive. | §3.4 | Measure on TV. |

## 7. Gate matrix

| Gate | Host status | TV status |
|---|---|---|
| Compatibility (ES5, Tizen 4.0 manifest, no new deps) | PASS (steps 01, 02, 10, 14, 20) | Pending (Chromium-56-era engine) |
| Layout 1920×1080 / 1280×720 | PASS (05, 06, 07) | Pending (actual viewport, 4K scaling, overscan, legibility) |
| Remote navigation / focus | PASS (host model + Chrome key events, 3E regressions) | Pending (repeat cadence, held keys) |
| Catalog reads / paging / Series | PASS (suite, benchmarks 18, 19, 08) | Pending |
| Playback / AVPlay / resume | PASS against stubs and lab models (11, 12, 13) | Pending (real streams, transparency, tracks) |
| Performance | Host models only (§3.4) | Pending (5 cold/warm starts, 20 transitions) |
| Privacy / credentials / release allow-list | PASS (10, 15, 20, masking checks) | Pending (IME, relaunch) |
| Physical TV acceptance | — | **Not performed** |
| Storage capacity / quota / flash (#24) | Deferred, unchanged | Deferred |

## 8. Known limitations and unresolved risks

- Not verified on the TV:
  - IME key codes 65376/65385 and window blur.
  - `visibilitychange`/`pagehide` ordering.
  - AVPlay transparency behind the shell.
  - Remote repeat cadence.
  - 4K panel scaling.
  - Image fitting and native image-request retirement.
- Host benchmarks are not TV latency, RAM, quota or flash evidence.
- Storage capacity and quota stay deferred under #24. This audit does not
  change or assess them.
- One in-place update may not be enough. Any corrective install needs separate
  owner authorization.
- Figma parity is unreviewed (F3).

## 9. Readiness recommendation

- The integrated branch is **eligible for one owner-authorized signed TV
  candidate**, provided CI on the final PR head is green. That candidate must
  come from `75abef2` or a later reviewed integration commit with identical
  runtime files.
- Use it only for the consolidated checklist.
- Merging to the release or main branch stays **blocked** until:
  - The physical-TV checklist has passed.
  - The owner has decided on the storage deferral (#24).
  - Design parity has been reviewed (F3).
- Signing, building and installing need separate owner approval and are not
  part of this task.

## 10. Rollback

This PR adds only documentation and tests. To roll back, revert the 3E merge
commit on `feature/phase-2-3-integration` through a reviewed forward revert,
returning to `75abef2`. No data, storage, manifest or version migration is
involved.

## 11. Commands

```sh
node --check <each js file>                               # via workflow step 01
node --expose-internals scripts/check-es5.js
node --test --test-concurrency=1 tests/*.test.js          # 706/706, Node 20 and 26
node scripts/check-layout.js /usr/bin/google-chrome [shots]
node scripts/check-detail-geometry.js /usr/bin/google-chrome
node scripts/check-player-settings.js /usr/bin/google-chrome [shots]
node scripts/prepare-release.js --check
python3 scripts/validate-project.py
node --expose-gc scripts/benchmark-offline-app.js         # ×5
node --expose-gc scripts/benchmark-phase2f.js baseline|optimized   # ×5 alternating
node scripts/benchmark-phase3c.js
node --expose-gc scripts/benchmark-series-index.js a31336b382b76d81681028b1192015e4e7830327
node --expose-gc scripts/benchmark-series-progressive.js 16763e1d39093d71160e6436fb23c2f99b4c85fe 3
```

Plus every other `run:` step of `.github/workflows/validate.yml`, verbatim and
in order. Chrome ran as a non-root user with the sandbox enabled.
