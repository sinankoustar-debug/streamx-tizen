# Phase 5G integration audit and TV retest

## Scope and source

Audit only, not a 1.4.2 release, version change, signing or installation
authorization. The draft targets `feature/phase-2-3-integration`.
The 1.4.1 comparison is `372a66ed13c5617876c08948330c72c6767140d5`;
the integrated base is `2b88741f2bf9ce8d0f1771265bf156620aa998b5`;
the audited worktree is `f89f6cda957fc92d15c1a79513bdf8df920e0077`.
The latter has the integrated base as a parent and identical tree content.
The six integration commits, in order, are:

| Phase | PR | Merge commit | Review focus |
| --- | --- | --- | --- |
| 5A | #67 | `d5a794254b0c338dab1a13b3e9eac5eeeb147e57` | Series request ownership, stale recovery and scoped warnings |
| 5B | #68 | `cc5a2a69f40084da1a5519d82d1fa5342580dd78` | Remote navigation across visible rows and columns |
| 5C | #69 | `1a71ba14a61463ee0d93c9042808020d36a27033` | Immediate settings category selection and single-panel visibility |
| 5D | #70 | `ef3cff2a78f8d570ce9211cfdc1660dc326871f8` | Search field before scope controls |
| 5E | #71 | `33c5122778e5292fe894cb0e2b811a3306cdcd54` | Library, detail and playback layout |
| 5F | #72 | `2b88741f2bf9ce8d0f1771265bf156620aa998b5` | Loading, counts and contextual status |

Compared to 1.4.1, the production diff is confined to `app.js`, `index.html`,
`styles.css`, `js/catalog-browser.js`, `js/series-browser.js` and
`js/vod-controls.js`; tests, browser checks, workflow and the Series performance
report also changed. `config.xml`, `js/player-avplay.js`, `js/idb-store.js`,
`js/catalog-repository.js` and `js/resume-store.js` are unchanged. Manifest
version remains 1.4.1, application/package identity, `tv-samsung` and Tizen
4.0 floor remain unchanged. Review of the changed paths and synthetic tests
found no intended new storage schema/write path, automatic refresh or playback
backend. That is not proof of device behavior or preservation of all existing
settings. Chrome uses stubbed AVPlay, not native playback. Privacy checks and
masking tests use fictional data only; never publish real provider details.

## Host and CI evidence

All host results are for the audited tree above, not a signed WGT or TV.
Linux x64, Node 24.22.1, Python 3.12.3 and Chrome 158.0.8127.88 were used.

* `node --expose-internals scripts/check-es5.js`,
  `node scripts/validate-offline.js`, `python3 scripts/validate-project.py`,
  and `node scripts/prepare-release.js --check`: pass. The last is a read-only
  allow-list check, not package preparation; it does not access local config.
* `check-layout.js`, `check-detail-geometry.js`, and
  `check-player-settings.js` with `/usr/bin/google-chrome`: pass. Layout,
  search exits, settings and stubbed player checks cover 1920×1080 and
  1280×720; detail also exercises hidden resize. Chrome is not Tizen 4.0,
  the native IME, remote, IndexedDB or AVPlay.
* Phase 5A targeted synthetic race command from `validate.yml`: 13/13 pass
  in 1151 ms. The same current tests copied into an isolated 1.4.1 tree
  produced six failures and two passes before being stopped when the run
  did not finish; this is partial, not a complete baseline test result.
  It exercises obsolete preparation, unsettled callbacks, bounded retry,
  warning ownership and a genuine failure control, not the TV's actual
  callback sequence. The retry comparison asserts no additional writes,
  sync or playback in its synthetic scenario.
* `node --test --test-concurrency=1 tests/*.test.js`: 755/755 pass,
  244535.537 ms; this includes native-only AVPlay lifecycle and integration
  host models. The separate isolated AVPlay lab host suite passed 45/45 in
  125.093 ms; its ES5/manifest validation also passed.
* The [integrated workflow](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50748226134)
  succeeded on `f89f6cda957fc92d15c1a79513bdf8df920e0077` (job
  07:05:25–07:11:40 UTC, 2026-12-21), including the workflow's browser,
  race, AVPlay and synthetic benchmark steps. A later documentation-only
  [PR-head run](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50749012331)
  on `54e5c7b9504c80c50011aa815d049a511ea8cbde` was `action_required`
  with no jobs; it is not a successful check on the later head. The earlier
  [5F workflow](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50745983907)
  succeeded at `eb542bee3b4ec58e63f25692e4dcf39b47fd4277` on attempt 2;
  that is not a CodeQL run. Earlier failed workflow runs inspected had no
  jobs/logs, so do not imply a diagnosed code failure.

### Outstanding security gate

- [ ] Complete JavaScript CodeQL on the integrated source including
  `d5a794254b0c338dab1a13b3e9eac5eeeb147e57`, recording the exact analyzed
  SHA, conclusion and findings. The earlier analysis of `ec47a3d` timed out.
  For the present documentation-only audit the available checker returned
  “Skipped: all changes are trivial”; **no integrated JavaScript analysis
  ran and no clean result is claimed**. Code-scanning alert access returned
  403. The owner accepted the previous gap for integration only, not release.

## Paired synthetic comparison

Command: `node --expose-gc scripts/benchmark-series-progressive.js 372a66ed13c5617876c08948330c72c6767140d5 3`.
Three alternating paired runs per size and shape, on the host above while
other checks were running. Series source SHA-256: baseline
`f6134aff971632b72ffd37523e70e2b298dfafe98dbabf7146126e05425fc3b1`;
integrated `da570eff3dcc092193664994b4c04dfabfcc2fe4e5d4f08409fd30ae1dd23242`.
The callback repository uses synthetic records and 250-record maximum index
reads; completed title order is asserted equal. Values are median milliseconds,
baseline → integrated. First callback is a model callback, **not first-list or
TV performance**. The test excludes parsing, native IndexedDB, layout/paint,
network, input, images and playback.

| Shape / entries | First callback ms | Complete title pagination ms | First / total queries, both versions |
| --- | --- | --- | --- |
| grouped / 2,000 | 8.564 → 8.080 | 21.000 → 16.463 | 4 / 8 |
| grouped / 10,000 | 7.573 → 6.609 | 69.697 → 58.250 | 4 / 40 |
| grouped / 50,000 | 5.265 → 5.189 | 313.831 → 295.122 | 4 / 200 |
| grouped / 200,000 | 5.200 → 5.254 | 1374.717 → 1212.490 | 4 / 800 |
| interleaved / 2,000 | 5.258 → 5.253 | 11.556 → 11.516 | 4 / 8 |
| interleaved / 10,000 | 0.727 → 0.788 | 55.901 → 55.425 | 1 / 40 |
| interleaved / 50,000 | 1.127 → 0.781 | 295.739 → 300.881 | 1 / 200 |
| interleaved / 200,000 | 0.888 → 1.151 | 1419.003 → 1291.166 | 1 / 800 |

For 200,000 grouped entries, complete-pagination ranges were 1203.181–1704.117
and 1126.234–1611.457 ms; interleaved ranges were 1276.856–1457.987 and
1258.289–1294.773 ms. At 50,000 grouped entries, late-search medians were
295.542 → 341.575 ms (ranges 289.485–314.928 and 319.740–372.578): a
synthetic observation worth rechecking, not a proven TV regression. Results
are noisy and do not establish an overall speedup or non-regression.

`node scripts/benchmark-phase3c.js` also passed its three-run synthetic
poster/navigation model. For 2,000, 10,000 and 50,000 entries respectively,
complete title paging with covers required 1, 5 and 25 `getEntries` calls
and 100, 500 and 2,500 sequence reads; without covers it required zero such
calls. Each nonempty page read is bounded to at most 100 sequences. This
zero-latency model does not measure native IndexedDB cost.

The first-view consistency check is not a full-content proof; the subsequent
startup audit uses bounded 50-record batches and quarantines an invalid active
generation. Series index reads of 250 records are a separate bound. Series
title search in the app still depends on the complete derived index, and the
confirmed-search cache is capped at 900 references. Native storage latency,
quota, physical usage and flash reclamation remain unknown.

## Owner TV retest — all pending

Prior owner evidence is for **1.4.1**, not this candidate: reported A1–A14 OK,
about 5 seconds startup, and displayed counts 35,467 Live, 7,553 Movies and
31,779 raw Series entries. Counts are not a record-by-record verification.
The later warning and overlapping settings photos did not establish callback
order or a quota cause. Record pass/fail/untested, steps, timing and sanitized
observations for each case; do not record URLs, credentials or private content.
Use the existing installation and catalog; do not reset, sync, uninstall,
downgrade or conduct quota experiments. Any signed candidate and installation
require separate owner authorization and matching signing identity.

- [ ] On Samsung GQ55Q8FNG, Tizen 4.0, record candidate/source identity and
  output resolution. Compare multiple matched cold starts with the 1.4.1
  reported 5 s: same catalog, network and starting area; state timing start
  and first usable view endpoints. Record each result, not just the fastest.
- [ ] Restart offline with the existing catalog. Verify restored area, group,
  title and Series hierarchy without autoplay; compare displayed counts and
  resume history with the previous installation, without changing settings.
- [ ] Search: native IME Done/Cancel/Back, clear, no results and scope switches;
  retained query, results, focus and Back restoration in all three scopes.
- [ ] Remote: directional rows/columns, first/last item, held keys, disabled
  controls, pagers, dialogs, Back and single OK; no unintended playback,
  confirmation, refresh or reset.
- [ ] Settings: rapidly move among every category, including About and
  Storage; exactly one matching panel, correct focus, scrolling, draft/cancel,
  masked credentials, and no overlap after playback or delayed diagnostics.
- [ ] Series: open during indexing, quickly switch two titles with different
  season counts, page and Back, enter/exit Search; check rows, local counts,
  focus and warnings. If a genuine read failure occurs, verify bounded retry
  and explicit recovery without clearing unrelated errors. Do not induce it
  through reset, sync or storage manipulation.
- [ ] Live: browse and play, show/hide overlays and return focus; check status,
  playback continuity and a naturally unavailable stream's error/recovery.
- [ ] VOD: movie/episode detail, play, pause, seek where supported, resume,
  completion and Back; check overlay focus, geometry and failed-stream recovery.
- [ ] Run a 60-minute mixed browsing/playback session, noting timings,
  responsiveness, audio/video, focus, errors and recovery without private data.
- [ ] Check 1920×1080 and 1280×720 where the TV/output setup supports them,
  including complete visible rows, long labels, covers and scroll reachability.
  Record an unavailable mode as untested, not passed.

## Blockers and forward fix

Physical TV checks and integrated JavaScript CodeQL remain open. The actual
TV warning trigger, native callback ordering, IME behavior and storage cause
are unconfirmed; host models do not resolve them. Storage investigation
[#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24) remains
open and its release gate is not waived.

For a failure, preserve the working catalog and sanitized evidence, reproduce
with synthetic fixtures if possible, and open a narrowly scoped forward-fix
PR against the integration branch with regression tests and fresh CI. Re-run
the affected owner cases after separately authorized signing/installation.
Do not silently reset, reimport or roll back device data. Source rollback
reference is the tested 1.4.1 `372a66ed13c5617876c08948330c72c6767140d5`;
source rollback does not authorize or guarantee a TV downgrade or data recovery.
Version-only preparation, signing, installation, release and merge are separate
decisions and are not part of this audit.
