# StreamX 1.3.4 – Storage Stability Implementation Report

Status: implementation and remediation independently reviewed at
`fee22eb95399ab1268ac3e7857895c62892e1915`. Version-only release preparation
updates the candidate to **1.3.4** on `hotfix/1.3.4-storage`.
Not merged, signed or installed. **No physical-TV evidence exists for these
changes; physical-TV acceptance is required before merging PR #11.**
See the [release candidate record](STREAMX-1.3.4-RELEASE.md) for the source
baseline, final candidate validation, local PowerShell build/signing
instructions, upgrade procedure and acceptance checklist.

- Main baseline: `a7639109b4200877fd49b7601d0f489e5057f849`
- Analysis commit: `4d5eb74c11c6a67398ca974a336627e4a4c22475`
  ([root cause analysis](STREAMX-1.3.4-ROOT-CAUSE-ANALYSIS.md))
- Governing documents: [AGENTS.md](../AGENTS.md),
  [repository workflow](STREAMX-REPOSITORY-WORKFLOW.md),
  [performance plan](STREAMX-PERFORMANCE-PLAN.md),
  [1.3.4 hotfix plan](STREAMX-1.3.4-STORAGE-HOTFIX-PLAN.md)

The [independent review remediation](#independent-review-remediation)
(Findings 1–3, reviewed head `14cceaddd9aa17b444758321985838380bd729e3`) is
documented below.

Implementation scope is limited to the authorized packages A–F and the review
remediation below. Release preparation changes only `config.xml`'s version
from 1.3.3 to 1.3.4, its existing release validator/test assertions and release
documentation. There are no database schema, store name, other manifest,
privilege, application/package ID or dependency changes. The 50-element UI
window, series performance work, 1.3.5 and Phase 3 are untouched.

## Summary

| RCA finding | Before | After |
| --- | --- | --- |
| A. Preflight `REPO_QUOTA` | Reported as phase `preflight`; native name and suboperation lost; UI claimed missing free space | Safe code kept; allow-listed `nativeName`, `store`, exact `subphase` (`acquire`, `validate-active`, `cleanup`, …), `elapsedMs`, `requests`; UI says the write was refused and that free space is not measurable |
| B. Cleanup failure in preflight | Sync continued with a warning and could keep three generations; `cleanupIncomplete` true when nothing was removed and false when cleanup really failed | Any preflight cleanup error stops sync before download/stage; at most active + debris remain; `cleanupIncomplete`/`cleanupFailure` exactly reflect real cleanup failures |
| C. Reset `REPO_STORAGE_FAILED` | Atomic rollback already worked; cause invisible | Atomicity unchanged; error carries `nativeName`, `store`, `subphase:'reset'`; diagnostics record the failure |
| D. `REPO_SYNC_BUSY` | Repository reset cancelled an active sync; failed lease release blocked all mutations for up to 120 s | Reset is refused while any mutation is active, with no side effects; the instance can reclaim its own orphaned lease; foreign leases still block until expiry |
| E. Timeouts | Missing terminal event meant no callback; a later error overwrote the first cause | Bounded callback after timeout + grace; first cause wins; readwrite outcome reported `uncertain` and further writes fenced until the native event arrives |
| F. Storage information | No pending feedback; one unbounded readonly scan | Immediate pending text, dedupe, 250-record batches with yields, change detection, cancellation, 20 s repository and 25 s UI deadlines |

## Changes by package

### A – Observability

`js/idb-store.js`
- `NATIVE_NAMES` (line 14) is an allow-list of DOMException names.
  `annotate()` (line 19) copies only these fields: an allow-listed
  `nativeName`; a `store` among the three schema stores; `subphase` and
  `operation` matching `/^[a-z][a-z-]{0,39}$/`; non-negative integer
  `elapsedMs` and `requests`; `outcome:'uncertain'`; and `timedOut:true`.
  Messages, keys, records, URLs, tokens and stacks are never copied.
- `safeError()` (line 32) keeps the existing safe codes and adds the
  annotation. `storeOf()` (line 39) reads only the store name from
  `request.source`.
- Errors returned from `run()` carry `elapsedMs` and `requests`. Request and
  transaction errors record the failing store.

`js/catalog-repository.js`
- `newReport()` / `detail()` / `step()` (lines 58–65) separate `failure`,
  `cleanupFailure` and `releaseFailure`, and add `leaseReleased`.
  The `run` wrapper stamps the owner's current `step` as `subphase`.
- `getStorageDiagnostics()` (line 1148) also returns
  `uncertainTransactions`, `lateCommits` and `lateAborts`.

`app.js`
- `errorDetail()` (line 136) appends `(code / nativeName / subphase)` only
  after checking each value against a pattern.
- The quota message (line 144) no longer claims that free space was measured.
- New `REPO_STORAGE_UNCERTAIN` and uncertain-outcome texts.
- `failReset()` (line 368) gives distinct texts for busy, uncertain and failed
  outcomes.
- `storageSummary()` (line 576) includes failure details.

`index.html` (line 83)
- Adds a dedicated `#storage-status` (`role="status"`, `aria-live="polite"`)
  under the storage-information button. This avoids overwriting the shared
  status line and keeps the feedback visible in Settings.

### B – Transaction liveness (`js/idb-store.js` `run()`, lines 132–205)

- **First failure wins.** A later timeout, cancel or follow-up request
  `AbortError` only asks for an abort and never replaces the recorded cause.
- **Synchronous native exceptions.** A native exception thrown
  synchronously inside a handler (for example `UnknownError` from `clear()`)
  keeps the existing contract in `tests/phase2f-performance.test.js:18`: it
  maps to `REPO_TRANSACTION_ABORTED`, and now carries
  `nativeName:'UnknownError'`. Errors raised asynchronously by a request still
  map to `REPO_STORAGE_FAILED`.

  **Observable change.** In native Chrome the baseline reported
  `REPO_STORAGE_FAILED` for a thrown `clear()` failure. That happened only
  because the follow-up request `AbortError` overwrote the first cause
  (last-error-wins); the model already reported `REPO_TRANSACTION_ABORTED`.
  First-cause precedence makes both consistent.
  - Both codes are in the same retryable storage-error class.
  - The reset UI shows the same "Kataloglöschung fehlgeschlagen" text and now
    adds the native name and subphase.
- **Bounded completion.**
  - On timeout, `timedOut` is set and an abort is requested.
  - If no terminal event follows within `terminalGraceMs` (default
    `min(timeout, 5000)`), the watchdog (line 175) calls back once.
  - For readwrite transactions that callback carries `outcome:'uncertain'`.
  - Timeout alone is never treated as rollback.
- **Fencing.** While any readwrite outcome is uncertain, new readwrite runs
  return `REPO_STORAGE_UNCERTAIN` (line 137); readonly runs continue.
- **Reconciliation.**
  - A late `complete` or `abort` calls `settled()` (line 155). This lifts the
    fence, counts `lateCommits`/`lateAborts` and calls `options.onSettled`.
  - The repository's `onSettled` (catalog-repository line 56) drops the
    verified/provisional caches, so the next read re-validates the persisted
    active catalog.
  - The user callback is never invoked twice.
  - `oncomplete` stays authoritative even when `tx.abort()` throws.
- **Repository side.** When an owner receives an uncertain outcome, its lease
  token is marked orphaned, which affects only this instance. Sync, cleanup
  and reset all check `driver.uncertain()` before starting.

### C – Sync and cleanup (`js/catalog-repository.js`)

- **Exact steps.** Sync records these steps: `open`, `acquire`,
  `validate-active`, `retire-previous`, `cleanup`, `stage`, `download`,
  `append`, `seal`, `validate-staged`, `prepare`, `publish`. Failures report
  the step that actually failed.
- **Cleanup failure stops preflight.** Any cleanup error (around line 795),
  whether quota or storage I/O, ends the sync before download or staging and
  sets `cleanupIncomplete`. The old `REPO_CLEANUP_INCOMPLETE` warning path
  that continued importing was removed. This prevents a third generation.
- **Accurate failure cleanup.** `fail()` (line 123):
  - keeps the original error and records `failure` separately from
    `cleanupFailure`;
  - runs failed-stage cleanup (step `failed-stage-cleanup`) only if the owner
    actually staged (`owner.staged`, set at line 595);
  - releases only if a lease was attempted (`owner.leaseAttempted`, set at
    line 572).
- **Lease release** (line 108) records `leaseReleased` and `releaseFailure`.
  On failure the token is orphaned. `acquire()` may replace an unexpired lease
  only if this instance orphaned that token. The ownership check is unchanged
  for every other token, and the 120 s expiry still applies across reloads and
  other instances.
- **Active catalog protection.** Active-catalog deletion paths are unchanged,
  and nothing deletes the active catalog to make space.
- **Maintenance cleanup** (`cleanup`, line 1154) uses its own `maintenance`
  report and the uncertain fence, and stops storage-info scans.

### D – Manual reset (`resetCatalog`, line 1026)

- **Refusal before side effects.** Reset returns `REPO_SYNC_BUSY` if a reset,
  sync or maintenance owner is active. This happens before any state change;
  reset no longer calls `cancel(op)` and no longer polls.
- **Uncertain fence.** Reset returns `REPO_STORAGE_UNCERTAIN` while a native
  write outcome is unknown.
- **Unchanged atomic transaction.** The single clear-and-verify transaction
  over `catalogEntries`/`catalogMeta`/`appState` is unchanged. It retains
  `resetSource`, sets `bootstrap.attempted`, and verifies counts in the same
  transaction. A live foreign lease is still rejected inside that transaction;
  only this instance's orphaned tokens are accepted.
- **Unchanged retention.** The UI confirmation, safe AVPlay stop, settings,
  navigation, independent resume history and the no-automatic-re-import
  behavior are unchanged.

### E – Storage information (`storageInfo`, lines 1084–1146; `app.js` 390–405)

- **Bounded reads.** Each batch reads at most `INFO_BATCH = 250` cursor
  records in a fresh readonly transaction. The next batch resumes with
  `IDBKeyRange.lowerBound(lastKey, true)` after a `schedule(…, 0)` yield.
- **Snapshot semantics** (strengthened by the review remediation, Finding 2).
  - Each batch compares a signature of the active `catalogId`/revision, the
    lease token, `catalogId` and `expiresAt`, and the `catalogMeta` row count.
  - The first batch also records the `catalogEntries` count. After the last
    batch, a final readonly transaction requires the same signature, an
    unchanged entry count equal to the entries visited, and a meta count equal
    to the meta rows visited.
  - Any change ends the scan with `status:'interrupted'`, `complete:false`.
  - Even a `complete` result is labelled `coherent:false`, `estimate:true`:
    a multi-transaction scan cannot prove a snapshot.
  - The overall deadline (`storageInfoDeadlineMs`, 20 s) ends it with
    `status:'deadline'`.
  - `stopInfo()` from sync, cleanup, reset or close ends it with
    `status:'cancelled'`.
- **Deduplication.** Concurrent calls share one scan and are each called back
  once. Every caller gets its own cancel handle: cancelling removes only that
  caller (one `status:'cancelled'` callback) and stops the scan only when no
  caller remains. A handle for a finished scan is a no-op.
- **Result shape.** The callback receives
  `{generations, entries, groups, bytes, status, complete, coherent, estimate,
  batches, records, elapsedMs}`.
- **Logical estimates only.** Bytes are serialized-size estimates. Native
  quota and physical usage are still reported as unknown.
- **UI behavior.**
  - "Speicherinformationen werden ermittelt …" appears immediately.
  - A repeat press shows "noch ermittelt" and does not start a second scan.
  - A 25 s UI deadline shows "Zeitlimit erreicht".
  - A token fence ignores stale callbacks after Settings closes, a sync starts
    or a reset begins (`cancelStorageInfo()`).
  - Incomplete results are labelled "unvollständig". Complete results are
    labelled "Schätzung aus N Leseabschnitten; keine Änderung erkannt, aber
    keine garantierte Momentaufnahme".
  - Cancelling (closing Settings, sync, reset) replaces the pending text with
    "Speicherinformationen abgebrochen".

### F – Validation

- New `tests/storage-134.test.js` with 34 tests (22 from packages A–F, 12
  from the review remediation), run in CI from
  `.github/workflows/validate.yml`.
- `tests/helpers/idb-model.js` gains `keyRange.lowerBound`, open upper bounds,
  and `request.source`.
- `tests/phase2-132.test.js:123`: the empty `storageInfo` expectation now
  includes `status:'complete'`, `complete:true` (additive result fields).

## Regression tests for each confirmed defect

| RCA | Test in `tests/storage-134.test.js` |
| --- | --- |
| R1 | `R1 quota at lease acquisition…`: no download, active and source kept, `subphase:'acquire'`, `nativeName`, `cleanupIncomplete:false` |
| R2 | `R2 quota renewing the lease during active validation…` (`validate-active`) |
| R3 | `R3 preflight cleanup quota stops before download…`, `R3b storage I/O failure in cleanup…`: no third generation, active never deleted |
| R4 | `R4 reset UnknownError keeps all stores unchanged…` |
| R5 | `R5 repository reset refuses an active sync without side effects…`, `R5b … during maintenance cleanup and concurrent resets` |
| R5 (retention) | `reset retains source and settings; no automatic re-import` |
| R6 | `R6 failed lease release…`, `lease ownership: a live foreign lease blocks sync, cleanup and reset until expiry` |
| R7 | `R7 storageInfo reads at most 250 cursor records per transaction…`, `storageInfo: … interrupted, deduplicated, deadline-bounded and cancelled by sync` |
| R8 | `R8 UI shows immediate pending feedback…`, `UI storage-info deadline…`, `UI quota text…` |
| R9 | `R9 missing abort event…`, `delayed commit after timeout is reported uncertain…`, `adapter: delayed abort keeps the first error…`, `adapter: complete stays authoritative when abort throws…`, `adapter: missing terminal event is bounded…` |
| R10 | `R10 safeError keeps safe codes and only allow-listed native diagnostics`, `adapter: a synchronously thrown native storage error stays the first cause…` |

| Review F1 | `F1 late publication commit…`, `F1 late publication abort…`, `F1 late reset commit…`, `F1 late reset commit during catalog-backed live playback…`, `F1 late reset abort…`, `F1 repository: recovery fences…`, `F1 repository: a reconciliation read failure keeps the fence…` |
| Review F2 | `F2 storageInfo: a complete second-connection cleanup between batches…`, `F2 storageInfo: lease acquire and release on a second connection…` |
| Review F3 | `F3 storageInfo handles…`, `F3 UI: uncertain quota shows the uncertainty warning…`, `F3 UI: cancelling storage information replaces the pending text…`; `scripts/check-layout.js` asserts `#storage-status` visibility at 1920×1080 and 1280×720 |

All 11 original review tests were run against the pre-remediation code
(`git stash` of `js/idb-store.js`, `js/catalog-repository.js`, `app.js`) and
**all 11 failed**; with the remediation all 11 pass. The 12th test (late
reset during live playback) failed with only `app.js` and `js/playback-ui.js`
reverted ("deleted rows must not remain selectable") and passes with the
correction.

Existing startup, playback, navigation, reset-UI and repository suites run
unchanged (see Validation).

## Independent review remediation

Reviewed head: `14cceaddd9aa17b444758321985838380bd729e3`. Every finding was
reproduced with synthetic fixtures (model IndexedDB with held native terminal
events, the app harness) before it was changed.

### Finding 1 – Late commit and application-state reconciliation (confirmed)

**Reproduction (before).** `holdTerminal()` let the model commit the
publication transaction but withheld `complete` until after the watchdog's
uncertain callback.

- Late publication commit: persisted active = new catalog (source B), while
  the app still had the old `state.catalog`, `state.activeUrl` = A and the
  localStorage mirror = A. The status stayed "…bleiben bis zur Klärung
  gesperrt. Der bisherige Katalog bleibt verfügbar." Nothing ever adopted the
  persisted catalog.
- Late reset commit: persisted state had no active pointer and 0 entries, but
  the app kept `state.local=true`, the catalog and 14 rendered rows. A
  following read failure produced "…Der bisherige Katalog bleibt verfügbar.
  (REPO_NO_CATALOG)", which was false.

**Correction.**

- `js/idb-store.js` (`run()` watchdog, line ≈181): new `onUncertain` hook when
  a readwrite outcome becomes uncertain.
- `js/catalog-repository.js`:
  - `recovery` state is set by `onUncertain`; `onSettled(outcome)` records the
    late outcome (`committed` wins) and calls `reconcile()` (line 135).
  - `reconcile()` runs only when no outcome is uncertain, no operation is
    running and no reset is in progress. It defers otherwise, so the owner of
    the uncertain operation always receives its error first.
  - It re-reads and fully validates the persisted active pair with the same
    `active()` path as `getActive()`, rewrites the localStorage mirror from the
    persisted source, clears `recovery` and calls
    `options.onReconciled(null, {outcome, catalog, activeUrl, warning})`.
  - A read failure keeps the fence (`recoveryRequired:true`,
    `recoveryFailure` in diagnostics) and reports the error. The next mutation
    attempt retries reconciliation.
  - `fenced()` (line 157) replaces the plain uncertain check in `sync`,
    `resetCatalog` and `cleanup`: all return `REPO_STORAGE_UNCERTAIN` until
    reconciliation completes. Reads stay available.
  - Timeout alone is still never treated as rollback; only the native event
    and the persisted re-read decide.
- `app.js`:
  - `adoptCatalog()` (line 472) is the former sync-success body, shared by
    sync success and late-commit reconciliation: search cache and derived
    series index cleared, `playback.refresh()` only (no restart), navigation,
    selection and focus re-applied against the new catalog.
  - `storageReconciled()` (line 166):
    - persisted catalog differs: `adoptCatalog()` with "Speichervorgang
      nachträglich bestätigt" (or, after an uncertain reset that did not
      apply, "Kataloglöschung wurde nicht übernommen");
    - no persisted catalog after a reset: `clearBrowsing()` with
      "Kataloglöschung bestätigt … bitte ausdrücklich synchronisieren"; no
      reload, no playback stop, no automatic re-import;
    - unverifiable: stays fenced with a restart hint; integrity failures use
      the existing `invalidateActiveCatalog()` path;
    - an in-memory Xtream session is left untouched;
    - deferred while startup, a sync or a reset is running.
  - Explicit recovery-required state: `recoveryPending()` (line 160) blocks
    `loadPlaylist`, reset confirmation and maintenance with "Ein
    Speichervorgang ist noch unbestätigt …".
  - `failure()` no longer claims "Der bisherige Katalog bleibt verfügbar"
    while recovery is pending; it says the stored state is being checked and
    the display may be stale.
  - `failReset()` on an uncertain outcome clears browsing instead of
    re-rendering possibly deleted rows (the player was already stopped by the
    confirmed reset flow).

**After.**

- Late publication commit: app catalog = persisted catalog; active URL and
  mirror = B; search cache and series index rebuilt; AVPlay calls and URL
  unchanged; focus inside the document; the next sync works.
- Late publication abort: old catalog and mirror A confirmed.
- Late reset commit: empty browsing, 0 entries, source and settings retained,
  no reload, no re-import.
- Late reset abort: persisted catalog re-adopted.

**Late reset commit during live playback (follow-up correction).**
The UI reset flow stops AVPlay before calling `resetCatalog`, and an
uncertain reset clears browsing, so catalog-backed live playback is not
expected to be running when a late reset commits. The state was therefore
reached defensively by calling the repository reset API directly while a
catalog channel played with the sender overlay open.

- *Before:* playback continued, but the overlay kept rows from the deleted
  catalog selectable. Overlay reads went to the deleted catalog and showed
  "Laden fehlgeschlagen. Pager mit OK erneut versuchen.", a retry that could
  never succeed. `chooseGroup` dereferenced `state.catalog.catalogId` (null),
  and a stale row could start a channel from the deleted catalog.
- *Defined behaviour (after):* the running stream continues with no stop,
  restart or reload, and no re-import. `storageReconciled()` calls
  `playback.refresh()` so deleted rows are removed and shows a toast.
  `catalogGone()` in `app.js` makes catalog-backed overlay `read`, `group`,
  `lookup`, `adjacent` and `position` return `REPO_ACTIVE_MISSING` without
  reading storage. `prefetch` is skipped, `chooseGroup` is a no-op, and the
  overlay `play` callback refuses entries from a removed catalog. The overlay
  status reads "Kein lokaler Katalog. Senderliste erst nach erneuter
  Synchronisierung verfügbar." (`js/playback-ui.js`, read-error branch).
  Xtream session playback is unaffected (`sessionMode()`).
- Test: `F1 late reset commit during catalog-backed live playback…` asserts
  unchanged AVPlay calls, URL and `play()` count, no reload, source retained,
  no selectable deleted rows in the sender or group lists, the specific status
  text, and no sync started.

### Finding 2 – Storage information consistency (confirmed)

**Reproduction (before).** With unreferenced debris (2 syncs,
`previousCatalogId` cleared, old meta row removed), a second repository
instance ran a full `cleanup()` (lease acquire, delete, release) between two
batches of the first instance's scan. The result was `status:'complete'`,
`entries:1101`, while the real count was 1201 before and 601 after: a mixed
result labelled complete. The active pointer and the released lease were
identical before and after, so the signature could not detect it.

**Correction.** Meta row count in every batch signature; entry count at start
and in a final verification transaction compared with the visited totals;
`coherent:false` and `estimate:true` on every result; UI estimate label (see
package E). Both the second-connection cleanup and a full second-connection
sync (lease acquire, publish, release) between batches now yield
`interrupted`.

**Residual limit.** A concurrent change that leaves the active pointer, lease
signature and both store counts identical cannot be excluded. This is why no
result is labelled a coherent snapshot. No such writer exists in the current
code.

### Finding 3 – Diagnostic UI and error precedence

| Concern | Result | Correction |
| --- | --- | --- |
| Uncertain quota failure | **Confirmed**: `failure()` checked `REPO_QUOTA` before `outcome==='uncertain'`, so the uncertainty warning was suppressed | Uncertainty checked first; `REPO_QUOTA` stays visible in the safe detail |
| Stale pending text after cancel | **Confirmed**: `cancelStorageInfo()` never updated `#storage-status`, so "werden ermittelt …" stayed | Replaced with "Speicherinformationen abgebrochen." |
| Cancel handle affecting a newer or shared request | **Confirmed**: `storageInfo` returned a shared `{cancel: stopInfo}`; an old or deduplicated handle cancelled the current scan for every caller | Per-caller handles (package E) |
| `#storage-status` visibility | **Not a defect**: host Chrome 158 measured top 685 / bottom 745 within the dialog 20–1060 at 1920×1080, and 298 / 358 within 20–700 at 1280×720 | Permanent assertion in `scripts/check-layout.js` (long synthetic text, `#storage-info` focused) |

## Validation

Host: Linux, Node.js 26.13.0, Python 3, Google Chrome 158.0.8127.88. This is
host evidence only; none of it was run on Tizen.

| Check | Result |
| --- | --- |
| `node --test --test-concurrency=1 tests/*.test.js` | **618/618 pass**, 0 fail, 0 skipped after the review remediation including the late-reset playback correction (617 before that correction; 606 before the remediation; 584 on main) |
| New review tests (`--test-name-pattern="^F[123]"`) against pre-remediation code | 0/11 pass (all fail as expected); 11/11 pass with the remediation. Late-reset playback test: fails with `app.js`/`js/playback-ui.js` reverted, passes with the correction |
| Storage subset (`repository*`, `offline-app*`, `phase2-final-fixes`, `phase2-132`, `storage-134`) | 190/190 pass at an intermediate state, superseded by the full run; `storage-134` + `phase2f-performance`: 60/60 after the final change |
| `node --test tests/avplay.test.js tests/playback-session.test.js tests/series-startup.test.js` | 116/116 pass |
| `node --expose-internals --test tests/tizen4-avplay-probe/host.test.js` | 45/45 pass |
| `node --expose-internals tests/tizen4-avplay-probe/scripts/validate.js` | PASS |
| `node --expose-internals scripts/check-es5.js` | ES5 PASS for all runtime files and 21 inline startup markers |
| `node --check` on all `js/*.js` and `app.js` | pass |
| `node scripts/validate-offline.js` | PASS |
| `python scripts/validate-project.py` | pass |
| `node scripts/prepare-release.js --check` | PASS: allow-list of 21 public files; local config not accessed |
| `runuser -u nobody -- node scripts/check-layout.js /usr/bin/google-chrome` | PASS at 1920×1080 and 1280×720, including the new `#storage-status` visibility assertion |
| Benchmarks from `validate.yml` (playlist, repository, series-index paired, offline-app, Phase 2F baseline/optimized) | all exit 0 |
| `actionlint` v1.7.7 | clean |
| `git diff --check` | clean |

**Native host IndexedDB.** A temporary probe outside the repository ran on
headless Chrome 158 with a fresh profile, which was deleted afterwards. It
used only the public modules and synthetic `.invalid` data, and covered four
cases:

- a 20-entry sync, then storageInfo returned `status:'complete'` in 2 batches;
- an injected synchronous `UnknownError` on `clear()` returned
  `REPO_TRANSACTION_ABORTED` with `nativeName:'UnknownError'`,
  `subphase:'reset'`,
  rollback kept all 20 entries, and diagnostics recorded the reset failure;
- `api.fail(QuotaExceededError)` returned `REPO_QUOTA` with
  `nativeName:'QuotaExceededError'` and no uncertain transaction;
- an atomic reset succeeded with the source retained.

On its first run, this probe exposed the public-code change described under
package B. A trial remapping to `REPO_STORAGE_FAILED` broke the existing 2F
contract and was reverted. The existing contract is kept, and the probe now
asserts it. This is host-browser evidence, not Tizen evidence.

### GitHub Actions status

- Independent review is complete for implementation head
  `fee22eb95399ab1268ac3e7857895c62892e1915`. PR run **48892094138** (#61)
  **succeeded** on attempt 2 after the owner's manual rerun: **23/23 steps**
  successful. The candidate version is now 1.3.4; CI for the new preparation
  commit is checked and recorded on PR #11 separately. The prior green run is
  not substituted for validation of the new HEAD.
- Pull-request run **48886115253** for reviewed head `14ccead` **succeeded**
  after a manual rerun by the repository owner (attempt 2).
- Earlier runs 48885793722 (push) and 48885841369 (pull request) for
  `d3e7939`, and the first attempt of 48886115253, ended `action_required`
  with 0 jobs. That unexplained gate is tracked in **issue #4**. Issue #3
  tracks the separate deprecated Node.js 20 action runtimes.
- No gate was bypassed and no CI permission was changed. Green CI is a merge
  precondition; it is not evidence of TV acceptance.
- The CI result for the remediation head is recorded in a PR #11 comment.

### Release-candidate preparation validation

Independent review is complete for `fee22eb`. The version-only preparation
updates `config.xml`, `scripts/prepare-release.js`, `scripts/validate-offline.js`,
`scripts/validate-project.py` and the existing version assertions in
`tests/avplay.test.js`, `tests/phase2-b.test.js` and
`tests/playback-session.test.js`. README and the
[1.3.4 release record](STREAMX-1.3.4-RELEASE.md) describe the candidate and the
separate local build/TV gates. No functional application source was changed.

The complete suite was rerun on these version-bumped sources: **618/618**
product tests and **45/45** AVPlay lab host tests passed (**663/663 total**,
0 failures or skips). All syntax/ES5 (including 21 inline markers), probe
validation/XML, offline/privacy, Python structure, release allow-list, all six
workflow benchmark invocations, Chrome layouts at both resolutions, Bash
helper syntax, actionlint v1.7.7 and `git diff --check` passed.
A byte comparison against `fee22eb` confirmed the manifest differs only at
the approved version string; runtime files, schema, permissions, identities
and workflow are unchanged. These are local Linux host results, not TV data.

The Windows PowerShell instructions are documented, not executed or validated
against the owner's local SDK/certificate profile here. No WGT, certificate
access, signing, installation, tag or public release was performed. **Physical-TV
acceptance is required before merging PR #11**, even after green candidate CI.

## Compatibility (Tizen 4.0 / ES5)

- Production code stays ES5. It uses only `var`/functions, callbacks,
  `setTimeout`/`clearTimeout`, IndexedDB 1.0 cursors, and
  `IDBKeyRange.lowerBound` (IndexedDB 1.0, already exported via `keyRange`).
- It does not use `IDBTransaction.commit`, durability hints, `getAll`, the
  StorageManager or quota APIs, workers, promises or async functions.
- The `aria-live` attribute is inert where unsupported.
- No new dependency; the schema version and store layout are unchanged.

## Data integrity and transaction safety

- Native `complete` remains the only publication authority. A timeout or the
  watchdog never claims rollback: readwrite outcomes are `uncertain` and fence
  writes until the native event arrives. Caches are then dropped, so the
  persisted state is re-read.
- **Orphan reclamation is narrow.** It applies only to tokens issued by this
  repository instance whose owner has already finished, either through a
  failed release or an uncertain outcome. It also requires that no readwrite
  outcome is still pending. Foreign or unknown leases still require expiry.
- Preflight cleanup failure aborts before any new staging, so the active
  catalog and its source are never touched by the failure path.
- Reset remains a single clear-and-verify transaction. If it aborts, catalog,
  source, settings and resume history are unchanged (R4, plus the native
  check).

## Remaining device-specific hypotheses (unverified)

The root cause of the TV symptoms is still unproven. The new diagnostics are
meant to distinguish between these candidates:

- genuine native capacity or quota pressure, or delayed reclamation;
- native clear or commit I/O failures;
- missing or delayed terminal events on Tizen 4.0;
- a lease held by a prior process (still expires after 120 s);
- slow diagnostic scans on flash storage.

## Known limitations

- The UI deadline (25 s) is longer than the repository deadline (20 s), so the
  repository normally reports `deadline` first. The UI timer is the outer
  bound.
- Storage-info change detection relies on the active-pointer and lease
  signatures plus store counts. A count-preserving change between batches
  would not be detected, so results are always labelled estimates.
- The uncertain and recovery fence is per instance and in memory. After a
  reload, the persisted state, the startup audit and lease expiry govern.
- If a reset that was reported uncertain commits late while catalog-backed
  live playback continues (not reachable through the normal UI flow), the
  stream keeps playing. The sender overlay then has no channel list and no
  channel change until the user explicitly synchronizes again; this is
  intentional, because the catalog was deleted.
- If the native terminal event never arrives, mutations stay fenced for the
  rest of the session and the UI asks for an app restart.
- The `terminalGraceMs` default (≤ 5 s) is a host choice and is not tuned on
  the device.
- Preflight now fails, rather than importing, when cleanup cannot remove old
  debris. The user keeps the current catalog and gets an explicit error.
  Recovery is a later sync or an explicit reset.

## Manual TV acceptance checklist (requires separately authorized signed WGT)

1. Upgrade over 1.3.3 with the existing catalog, then check that the catalog,
   source, settings, navigation position and resume history are all intact.
2. Cold start: the last area/group/title is restored with no autoplay, and
   Live TV, Movies and Series all play.
3. Press Storage Information: pending text appears at once; pressing it again
   shows "noch ermittelt"; a result or bounded timeout follows; nothing
   happens after closing Settings.
4. Sync: on success, record the phase and diagnostics. On `REPO_QUOTA`, record
   the displayed `nativeName`/`subphase` and confirm the existing catalog
   still plays.
5. During a sync, open reset and confirm: a busy message appears, and both
   the catalog and the sync are unaffected.
6. With owner consent only: run reset with the explicit confirmation. AVPlay
   stops safely, the source and settings are retained, and no automatic
   re-import happens. On failure, record the displayed code, native name and
   subphase.
7. Immediately afterwards, run sync, storage info and reset again: there must
   be no persistent `REPO_SYNC_BUSY` beyond 120 s and no
   `REPO_STORAGE_UNCERTAIN` that persists.
8. If any "unbestätigt" message appears, record it, wait for the follow-up
   ("nachträglich bestätigt", "nicht übernommen" or "Kataloglöschung
   bestätigt") and confirm the shown catalog matches the state after an app
   restart.
9. Copy the storage diagnostics text from Settings into the acceptance
   record. Do not include URLs or credentials.

## Rollback

All changes are in separate commits on `hotfix/1.3.4-storage` after
`4d5eb74`.

- To roll back, `git revert` the 1.3.4 implementation commits (do not use
  reset or force push).
- The schema and stored data formats are unchanged, so 1.3.3 can read data
  written by this build. New diagnostic fields are in-memory only.
- A failed TV acceptance needs no schema migration, but reinstalling an older
  package is not guaranteed. Retain the previously signed 1.3.3 package
  outside the repository; stop rather than uninstalling or clearing data to
  force a downgrade.
- **Limitations.** A source revert cannot restore catalog data that was
  already deleted (by an explicit reset or by cleanup of an old generation);
  it must be re-imported by an explicit sync. A source revert also cannot
  guarantee that an older package can be installed on the TV: that depends on
  the owner retaining the signed 1.3.3 WGT and on the TV accepting the
  reinstall.
