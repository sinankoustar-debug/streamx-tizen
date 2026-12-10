# StreamX 1.3.2 – Local implementation report

## Targeted final review – remediation (2026-12-10)

The previously reproduced `AbortError` path is corrected and covered by
regressions. A storage error is no longer treated as proof of catalog
corruption; a changed generation and explicit cancellation also have distinct
outcomes. Only a confirmed integrity error on the still-current generation
quarantines it and enters recovery. Temporary storage errors leave the current
view/playback intact, remain provisional, and receive at most two retries after
the initial attempt. Permanent storage unavailability is surfaced without
retry. None of these paths automatically switches generations, syncs a
playlist, or deletes a catalog.

The audit budget now counts group records and their representative entry
records together. Entry sections and group sections are each capped at 50
objects per transaction and always yield to the event loop; the 250-record
limits in unrelated repository operations are unchanged.

The root causes established by source and host reproduction were:

- The old audit returned a storage error without an outcome category, while
  the app treated every non-null audit error as corruption and called
  `invalidateActiveCatalog()`. That function cleared state, stopped the player,
  and started full recovery. Regression tests now inject a one-time and a
  repeated `AbortError`, and a permanent connection/version change.
- During remediation, the provisional proof's metadata revision was compared
  to the active-pointer revision. Those are different revision domains; valid
  audits were consequently reported stale. Startup now retains both and
  compares the active pointer with its own captured revision.
- The test wrapper assumed callbacks were always the last argument. The
  `auditStartup(callback, shouldYield)` callback-first API was miswrapped,
  calling `shouldYield` as if it were the completion callback. The harness now
  wraps the correct callback position and explicitly records duplicate
  exactly-once callbacks while still forwarding every delivery.

The 1.3.1 TV observations supplied by the owner are documented in
[PHASE-2-TV-ACCEPTANCE-1.3.1.md](PHASE-2-TV-ACCEPTANCE-1.3.1.md). They establish
reported symptoms, not necessarily their TV-specific causes. The Live-TV
search cause remains unknown: the paged 1.3.2 host path reproduces and fixes a
separate empty-nonterminal-window case, but that does not reproduce the 1.3.1
device symptom. A series-reference defect is reproduced by comparing the
1.3.1/1.3.2 source against a synthetic raw M3U episode: 1.3.1 saved it as a
generic entry without its season, while 1.3.2 saves its episode level and
season. This establishes a source-level defect class, not that it caused the
owner's TV symptom; device attribution remains unknown. Evidence is detailed in
the TV report.

### A–G completion matrix

| Work item | Implementation and evidence | Status |
| --- | --- | --- |
| A – Fast startup and complete integrity audit | Bounded pre-view consistency check, provisional trust state, complete background audit; audit outcome and corruption/recovery regressions. | Host-verified |
| B – Audit limits and foreground priority | Combined 50-object limit for entry/group objects, both bulk and cursor entry paths, event-loop yields and playback/navigation/sync/reset gates. | Host-verified |
| C – Search in Live TV, Movies and Series | Deliberate activation, search continuation beyond empty bounded windows; mixed-case results beyond record 1,000 in all three views. | Host-verified; TV retest pending |
| D – Series/season/episode restoration | Saved numeric/hash references and correct episode-level classification/season matching; series paging and restart hierarchy tests. | Host-verified; TV retest pending |
| E – Deliberate text-field activation | Focus proxy opens native text input only on OK; remote and IME behavior regression tests. | Host-verified; TV retest pending |
| F – Confirmed reset and diagnostics | AVPlay-safe confirmation, catalog-only deletion, retained URL/preferences/resume history, no quota-triggered reset, logical-size diagnostics. | Host-verified; TV retest pending |
| G – Protected synchronization and release validation | Full candidate validation before atomic publish; prior catalog/URL retained on failure; source allow-list and workflow checks. | Host-verified; remote CI passed; signing blocked by missing SDK/profile |

This is not device acceptance. No TV installation or SDB operation is claimed.

## Summary

Startup now renders from a bounded consistency check while retaining the
complete persisted-catalog audit. The early catalog state is provisional, each
record returned to the UI is still validated, and a cancellable background
audit examines the full catalog in batches of no more than 50 records. Foreground
navigation, input, playback, synchronization and reset take priority. Integrity
failures fence the affected generation and use the existing safe recovery path;
storage and I/O errors are surfaced rather than hidden by retrying as a full
scan or restoring an older generation.

Search fields require deliberate activation. Catalog reset is an explicit
confirmed action, waits for AVPlay to reach an allowed safe state, and clears
only catalog stores. Storage diagnostics sum serialized entries and metadata as
a logical JSON-size estimate, not native quota or physical flash usage. The
IndexedDB schema and record format are unchanged.

## Files changed

The release-source commit contains 37 implementation/review files; its complete
file list is:

- Project and UI: [validate.yml](../.github/workflows/validate.yml),
  [AGENTS.md](../AGENTS.md), [README.md](../README.md), [app.js](../app.js),
  [config.xml](../config.xml), [index.html](../index.html),
  [styles.css](../styles.css).
- Runtime: [catalog-repository.js](../js/catalog-repository.js),
  [performance-metrics.js](../js/performance-metrics.js),
  [remote-controller.js](../js/remote-controller.js),
  [series-browser.js](../js/series-browser.js).
- Scripts: [benchmark-phase2f.js](../scripts/benchmark-phase2f.js),
  [benchmark-phase2-release.js](../scripts/benchmark-phase2-release.js),
  [benchmark-offline-app.js](../scripts/benchmark-offline-app.js),
  [check-layout.js](../scripts/check-layout.js),
  [prepare-release.js](../scripts/prepare-release.js),
  [validate-offline.js](../scripts/validate-offline.js),
  [validate-project.py](../scripts/validate-project.py).
- Tests: [app-model.js](../tests/helpers/app-model.js),
  [idb-model.js](../tests/helpers/idb-model.js),
  [avplay.test.js](../tests/avplay.test.js),
  [navigation-paging.test.js](../tests/navigation-paging.test.js),
  [offline-app.test.js](../tests/offline-app.test.js),
  [phase2-a.test.js](../tests/phase2-a.test.js),
  [phase2-b.test.js](../tests/phase2-b.test.js),
  [phase2-c.test.js](../tests/phase2-c.test.js),
  [phase2a-remediation.test.js](../tests/phase2a-remediation.test.js),
  [phase2-132.test.js](../tests/phase2-132.test.js),
  [playback-session.test.js](../tests/playback-session.test.js),
  [series-startup.test.js](../tests/series-startup.test.js).
- Documentation: [STREAMX-PERFORMANCE-PLAN.md](STREAMX-PERFORMANCE-PLAN.md),
  [PHASE-2-IMPLEMENTATION-PLAN.md](PHASE-2-IMPLEMENTATION-PLAN.md),
  [PHASE-2-QUOTA-ANALYSIS.md](PHASE-2-QUOTA-ANALYSIS.md),
  [PHASE-2-STARTUP-OPTIMIZATION.md](PHASE-2-STARTUP-OPTIMIZATION.md),
  [PHASE-2-TV-ACCEPTANCE-1.3.1.md](PHASE-2-TV-ACCEPTANCE-1.3.1.md),
  [STREAMX-STARTUP-ARCHITECTURE.md](STREAMX-STARTUP-ARCHITECTURE.md),
  and this report.

Pre-existing dirty `.vscode/` and `tools/` contents were preserved and not
modified as part of this work. No private playlist configuration or user
playlist data was read.

## Test inventory and assertion review

The exact pre-change product suite was run from a clean worktree at
`107dc24a0555ca4caa1d26e1618f3c59885fbd59`: **554/554 passed**, 0 failed,
0 skipped. The current complete product suite is **575/575 passed**, 0 failed,
0 skipped. The current tree adds 21 cases over baseline: 20 focused
[phase2-132.test.js](../tests/phase2-132.test.js) regressions and one
raw-episode selection-reference regression in
[series-startup.test.js](../tests/series-startup.test.js). The previous
554-test inventory remains represented.
The previously quoted 567-product-test count was not reproduced by this final
run: the observed total is 575 product tests plus 45 Player Lab tests, or
620 passing tests overall.

Existing remote/UI assertions were updated only where the intended behavior
changed: focus remains on the activation proxy until OK transfers focus to a
native input, and startup uses the fast `startup()` contract. No assertions,
exceptions or callbacks were weakened or suppressed, and no test timeout was
increased. The 100k offline-startup case now waits for first-view readiness
with the same timeout instead of accidentally waiting for the full background
audit; separate tests and the release benchmark await and verify audit
completion.

The pending-callback harness decrements its pending count on the first
completion only, but forwards every callback invocation. Its regression calls
the wrapper twice, verifies both invocations reach the consumer, and verifies
the duplicate is reported as a test failure. It does not hide repeated
productive callbacks.

## Automated checks

| Check | Result |
| --- | --- |
| Complete product command: `node --test --test-reporter=tap --test-concurrency=1` with all 17 CI product suites, including `phase2-132.test.js` | **575/575 passed**, 0 failed, 0 skipped; 804,352.581 ms. |
| Product suite at release baseline `107dc24a0555ca4caa1d26e1618f3c59885fbd59`, clean worktree and same 16 original suites | **554/554 passed**, 0 failed, 0 skipped; 274,812.092 ms. |
| Isolated Player Lab: `node --expose-internals --test tests/tizen4-avplay-probe/host.test.js` | **45/45 passed**, 0 failed, 0 skipped. Host models only; not device evidence. |
| Actual Remote CI #33 on release commit | **459 + 116 = 575** product tests and **45/45** Player Lab tests; all workflow steps **completed / success**. |
| Production grammar: `node --expose-internals scripts/check-es5.js` | **Passed** for 18 production modules and 21 inline startup markers. |
| Offline/privacy validation: `node scripts/validate-offline.js` | **Passed**; module order, DOM hooks, privacy boundaries, manifest identity and storage isolation. |
| Release source allow-list: `node scripts/prepare-release.js --check` | **Passed**; 21 public files plus the local-config slot. Local config was not accessed. |
| Python structure and TV configuration validator | **Passed** using Python 3.15.2; Tizen 4.0, required HTML hooks, module order, offline startup and remote-focus checks. |
| Player Lab ES5/manifest validator and XML parsing of both manifests | **Passed**; production-facing probe modules, isolated identities and privileges checked. |
| JavaScript syntax checks and `git diff --check` | **Passed** for modified modules, scripts, tests and helpers. Git reported only LF-to-CRLF normalization warnings. |
| Synthetic app layout in installed Edge: `node scripts/check-layout.js` | **Passed** at 1920×1080 and 1280×720. |
| Synthetic Player Lab layout in installed Edge | **Passed** at 1920×1080 and 1280×720. |
| Existing synthetic benchmarks: playlist, repository, offline first-view, Phase 2F baseline and optimized | **All passed**. Phase 2F remains a separate historical 1.2.3 check. The offline benchmark now measures first-view readiness separately from the still-running background audit. |
| Corrected release benchmark | **36/36 runs recorded**, three per version at six sizes, with zero synthetic playlist requests. Detailed results follow. |

### Corrected synthetic release comparison: 1.3.1 vs 1.3.2

The actual 1.3.1 baseline is release commit
`107dc24a0555ca4caa1d26e1618f3c59885fbd59`; the earlier
`da172894456188db7adfd8f3401d8e54d9a99529` is 1.2.3 and is not used as the
release baseline here. The benchmark ran the complete 1.3.1 and 1.3.2 app and
repository sources in separate worktrees, with the same current synthetic
DOM/IndexedDB harness, generated records, Node runtime and Windows host.
Versions were paired in alternating order. Each of six catalog sizes had
three valid runs per version (36 runs total); table values are median
milliseconds with the observed min-max span. No private playlist data or URL
was used.

“First item” is the first row attached to the host DOM model, not screen paint
or a measured remote-key event. “Pre-UI entries” counts returned catalog-entry
objects read before that row; it includes data needed for the initial page and
does not count catalog metadata objects. The 1.3.1 validation is synchronous
before the first view, so it has no separate post-view audit completion or
foreground-during-audit value. The 1.3.2 audit metrics count full background
work after initial view readiness. “Foreground view” measures a modeled
Movies-view switch triggered during an audit section, not physical remote
latency.

| Synthetic entries | 1.3.1 first item ms | 1.3.2 first item ms | Pre-UI entry objects 1.3.1 / 1.3.2 | 1.3.2 full audit ms | 1.3.2 foreground view ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 139 (131-480) | 117 (111-195) | 2,155 / 35 | 1,103 (1,031-1,122) | 14 (13-14) |
| 10,000 | 188 (179-203) | 112 (105-115) | 10,221 / 101 | 4,882 (4,792-4,916) | 13 (4-14) |
| 50,000 | 667 (637-810) | 222 (202-374) | 50,221 / 101 | 22,812 (22,597-23,024) | 9 (6-9) |
| 75,000 | 865 (817-893) | 212 (208-236) | 75,221 / 101 | 33,070 (32,905-33,318) | 13 (12-13) |
| 100,000 | 1,034 (1,022-1,214) | 361 (274-744) | 100,221 / 101 | 44,107 (38,508-48,648) | 6 (6-27) |
| 200,000 | 1,539 (1,507-1,752) | 314 (314-318) | 200,221 / 101 | 107,094 (107,022-107,657) | 15 (4-16) |

Each 1.3.1 run checked the whole entry catalog before the first item. The 1.3.2
fast path read at most 101 entry objects before first-item readiness at sizes
10,000 and above; those are not a full scan. Its background audit completed
all entries and 120 synthetic group records: 2,120, 10,120, 50,120, 75,120,
100,120 and 200,120 entry objects respectively. Across all 18 optimized runs,
the largest combined section was exactly 50 objects; section counts by size
were 47, 207, 1,007, 1,507, 2,007 and 4,007. All 36 runs made zero automatic
playlist requests.

The 50-object cap applies to each background audit section, including group
records plus their representative entries. It is distinct from the existing
250-record batches used by imports and other repository operations; those
limits were not changed by the audit work. The relatively long modeled
background completion at 100k/200k is a known host-model cost, not a reason to
block the first view. This benchmark does not establish native IndexedDB,
screen-paint, TV RAM, quota, AVPlay, physical remote-input latency or
crash-recovery behavior. Full JSONL data is kept outside the repository.

### Separate historical Phase 2F comparison against 1.2.3

The existing Phase 2F benchmark and CI comparison use
`da172894456188db7adfd8f3401d8e54d9a99529`, which is 1.2.3. That benchmark is
retained only as a historical Phase 2F check and is not evidence for the
1.3.1-to-1.3.2 release comparison above.

## Tizen 4.0 compatibility

The widget version is 1.3.2. The application ID remains
`StrmX2026A.StreamX`, package ID remains `StrmX2026A`, and
`required_version="4.0"` is unchanged. No dependency, privilege, database
schema, or record-format change was introduced. Production ES5 grammar passed.
The bounded bulk-read path has a cursor fallback; host checks do not prove
which IndexedDB path or timing the 2018 TV runtime will use.

The implementation preserves offline startup, explicit-only synchronization,
atomic catalog/URL publication, M3U/M3U Plus handling, Live TV/Movies/Series
navigation, remote-control behavior, AVPlay playback, no-autoplay restoration,
and bounded persisted selection references. No EPG was added.

## Manual tests still required on the physical TV

No signed WGT was built or installed, and no TV/SDB action was performed.
After the owner prepares and signs the intended package, verify on the 2018
Samsung Tizen 4.0 target:

1. Cold and warm startup with a catalog: restored area/group/title/series
   hierarchy, no autoplay, responsive first remote input, and offline behavior.
2. Explicit search activation and search/results/focus traversal in Live TV,
   Movies and Series; group and episode paging in both directions.
3. Playback and channel switching with AVPlay, including startup/audit work
   during playback and recovery after an observed integrity error if a safe
   controlled test is available.
4. Synchronization success and failure: the prior catalog and source URL remain
   usable until atomic publication completes.
5. Reset dialog cancellation and confirmation: active playback reaches a safe
   stop before deletion; catalog data is removed while playlist source,
   preferences and resume history remain; a later import is user-initiated.
6. Storage diagnostics and visible error handling on-device, without treating
   logical JSON bytes as native quota or free-flash measurements.

Do not deliberately corrupt a user's only catalog. Any fault-injection or
recovery test must use a disposable test catalog and owner-approved procedure.

## Known risks and rollback reference

- A catalog is provisional between the bounded consistency check and completion
  of the full audit. An undetected corrupt row may exist until the audit reaches
  it, although rows returned to the UI are individually validated.
- Native IndexedDB transaction ordering, background scheduling, AVPlay stop
  timing, physical storage reclamation and crash durability require TV testing.
- The logical storage estimate is not an IndexedDB quota, disk-use or flash
  measurement. Host heap and benchmark timing are not TV resource evidence.
- A blocked or unresolved player intentionally prevents a recovery reload; this
  can leave the app fenced until the native player reports a safe state.
- Rollback reference is branch `ui-redesign` at the previous 1.3.1 release commit
  `107dc24a0555ca4caa1d26e1618f3c59885fbd59`. The pre-existing untracked
  `.vscode/` and `tools/` directories were left untouched and excluded.

Source release commit `a31336b382b76d81681028b1192015e4e7830327` was pushed to
`origin/ui-redesign`; actual Remote CI run
[#33](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48669756321)
completed successfully, including **459 + 116 = 575** product tests and
**45/45** Player Lab tests. No WGT was built: the Tizen CLI and existing
`StreamX-Samsung` profile were unavailable in the checked standard paths.
No private playlist configuration or certificate material was accessed, and
no TV validation is claimed.
