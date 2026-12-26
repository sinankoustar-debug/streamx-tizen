# Issue #30: progressive Series title navigation (host evidence only)

Baseline: `16763e1d39093d71160e6436fb23c2f99b4c85fe` on
`feature/phase-2-3-integration`. This work uses the narrow owner-approved
development exception from #24 (see the
[repository workflow](STREAMX-REPOSITORY-WORKFLOW.md)). That exception is not
a release waiver. **No TV evidence exists for this change.** Every number
below comes from synthetic host models.

## Problem (from PR #8 analysis)

Before this change, the first Series title page waited for the full derived
Series index. The index scan reads the whole Series catalog in 250-record
pages, so the first visible titles scaled with catalog size: about 1.1 s host
time and 800 index reads for 200k entries. A late search waited just as long.

## Design

- **Stable prefix.** Series titles are appended to the index in
  first-occurrence order, and an appended title never moves. Every prefix of a
  filtered title list (group filter, or search deduplicated by group and
  title) is therefore final once it has been scanned. `js/series-browser.js`
  answers top-level title pages from the running scan when the page is final:
  - a full 100-row page is available; or
  - at least 50 rows are available (`progressiveRows`); or
  - at least one row is available after 4 index reads (`progressiveReads`),
    which covers sparse matches.
- **Explicit provisional state.** Early pages carry `provisional: true` and
  `done: false`. They are never empty, so the UI never shows a false empty
  list or a false end. The item count shows
  `· vorläufig, Serienindex wird aufgebaut …` until `onIndex('complete')`.
  Empty and `done` pages are only returned from the completed index.
- **Hierarchy waits.** Seasons, episodes and restore of a remembered path
  still wait for the complete index, so season/episode lists are never
  partial. Startup restore (no autoplay) still waits for the full index, and
  the Live TV fallback is unchanged.
- **Opening a provisional title** uses `detach()`, which invalidates
  outstanding title answers but keeps the scan alive. The previous code
  aborted and restarted the scan. `cancel()`/`reset()` semantics are
  unchanged.
- **Stale replies.** Answers are fenced by request serial and catalog
  generation (`index!==data&&job!==data` for entry reads). Superseded waiters
  settle `REPO_STALE_PAGE` asynchronously.
- **Index limit after publication.** Title-position anchors cannot be
  reinterpreted as raw sequences. All outstanding waiters receive
  `REPO_STALE_PAGE`, the owner receives `onIndex('replaced')`, and the app
  reloads from the top using the existing raw fallback. A limit reached
  before publication keeps the previous behaviour.
- **Incremental filtering.** Group and search filters advance incrementally
  over the growing title list (two-entry LRU). The output is identical to the
  previous filter.
- **Terminal states after publication** (review of `022f2387`). A shown
  provisional page may have no pending request left to carry the scan's
  outcome, so the owner is always notified:
  - **Completion** (`onIndex('complete')`): the app settles the shown page
    with `titleCount()`, the final filtered title count. `provisional` is
    cleared. If the page ends exactly at the final count, `done` is set, so
    Weiter is disabled and search status reads "Suchbereich abgeschlossen."
    Focus does not move, unless it was on the now-disabled Weiter; then it
    falls back to Zurück or the list.
  - **Read failure** (`onIndex('failed', error)`): rows stay (they remain
    valid titles), `done` stays false (no false end or empty list), and the
    label becomes "Serienindex unvollständig" with the hint "Weiter: erneut
    versuchen". Building stops; the next query starts a new scan. The
    provisional Series search cache is dropped.
  - **Stale generation** (`REPO_STALE_PAGE` from the repository): title
    anchors are invalid, so the view reloads from the first title page, as
    after an index limit.
  - **Generation switch / owner `reset`/`cancel`:** the old scan is aborted
    silently; its waiters settle stale and its late replies are ignored.
  - **Guards:** while a newer read is active, the notification changes
    nothing; that read's `applySnapshot` (or its error/cancel path) settles
    instead. Other areas, Xtream episode lists, reset, seasons/episodes and
    open modals are not overwritten. Catalog, playback and storage are not
    touched.
- **Metric.** `series.first` ("Serien erste Titelseite zuletzt") is recorded
  alongside `series.index`.

### 50-record UI window evaluation

The 100-row derived data page, the 250-record index read size and the
50-record startup audit are unchanged. The bounded DOM pool stays ≤40 nodes.
The 50-record window is used only as the progressive publication threshold
(`progressiveRows=50`). Changing the data page to 50 rows would double the
number of page requests and conflict with the 99/100/101 boundary tests in
PR #35, without improving first-result latency, which the threshold already
achieves.

## Measurements

Raw results: [STREAMX-ISSUE-30-SERIES-BENCHMARK.json](STREAMX-ISSUE-30-SERIES-BENCHMARK.json).

`node --expose-gc scripts/benchmark-series-progressive.js 16763e1d39093d71160e6436fb23c2f99b4c85fe 5`
was run on Node v26.13.0, linux x64. Each case was repeated 5 times in
alternating paired order with an asynchronous `setImmediate` repository. The
script asserts that the completed title order is identical to the baseline.
Values are medians in ms, with [min–max]. Grouped means all episodes of a
title are contiguous. Interleaved means titles round-robin across the
catalog.

| Shape | Entries | First page before | First page after | Reads before→after | Full list before | Full list after | Late search before | Late search after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| grouped | 2k | 10.8 [8.6–25.4] | 4.6 [4.3–7.2] | 8→4 | 10.8 [8.6–25.4] | 10.0 [9.6–14.8] | 10.0 [9.3–12.1] | 12.7 [9.6–14.8] |
| grouped | 10k | 52.3 [50.4–56.6] | 4.1 [4.0–4.5] | 40→4 | 52.3 [50.4–56.6] | 53.2 [52.1–55.4] | 52.2 [50.6–53.5] | 51.6 [50.8–54.0] |
| grouped | 50k | 266.1 [261.1–294.1] | 4.4 [4.1–5.4] | 200→4 | 266.2 [261.2–294.3] | 269.4 [267.7–301.0] | 265.9 [260.1–273.2] | 269.2 [264.0–278.7] |
| grouped | 200k | 1077.8 [1070.9–1139.4] | 4.2 [4.1–6.8] | 800→4 | 1078.4 [1071.4–1139.9] | 1085.3 [1075.0–1146.4] | 1090.2 [1068.6–1138.8] | 1075.1 [1070.1–1081.9] |
| interleaved | 2k | 9.3 [9.1–9.6] | 4.2 [4.1–8.4] | 8→4 | 9.3 [9.1–9.6] | 9.3 [9.2–13.7] | 9.4 [8.1–11.8] | 4.1 [4.0–4.8] |
| interleaved | 10k | 52.7 [50.8–55.0] | 0.4 [0.4–0.6] | 40→1 | 52.7 [50.8–55.0] | 53.4 [50.4–55.6] | 50.8 [49.7–55.4] | 4.3 [4.2–5.0] |
| interleaved | 50k | 279.0 [275.6–293.9] | 0.8 [0.7–1.2] | 200→1 | 279.0 [275.7–294.0] | 281.2 [269.5–301.2] | 275.6 [273.5–294.0] | 5.5 [5.1–8.2] |
| interleaved | 200k | 1134.6 [1122.0–1157.6] | 0.8 [0.7–0.9] | 800→1 | 1135.1 [1122.5–1158.1] | 1120.9 [1116.8–1142.1] | 1124.7 [1119.0–1161.9] | 13.4 [13.2–17.0] |

Opening a title and returning stayed at ≤0.2 ms medians in both versions.
The grouped late search for a title that occurs only near the end still waits
for the scan; this is the correct sparse/late behaviour.

The existing paired benchmark `scripts/benchmark-series-index.js` keeps its
complete-index metric: it now waits for the index to finish before the
season and episode steps. It also reports `seriesFirstPage`, the time to
the first grouped search page. In that script the current tree is labelled
"1.3.3" (3 runs, medians in ms, complete index / first page): 2k 11.1/9.7,
10k 41.7/8.9, 50k 207.2/8.6, 100k 408.3/8.3 and 200k 811.0/8.2. The 1.3.2
reference is 3179.7 ms at 200k.

**Startup** (`scripts/benchmark-offline-app.js`, Live TV fallback path, 3 runs
each): `startupFirstViewReady` medians before/after were 2k 49.8/49.6,
10k 23.5/24.7, 50k 65.9/70.0 and 100k 106.6/115.0 ms. The ranges overlap
(100k before 106.5–124.4, after 113.9–116.4). The startup path is unchanged
and the differences are within host noise. Logo loading was not changed and
is not part of these measurements. It must be measured separately on the TV.

## Tests

`tests/series-progressive.test.js` (25 tests) covers:

- the first page from the running scan, with a completed stream identical to
  an independent oracle;
- boundaries at 0/1/49/50/51/100/101 titles;
- sparse/interleaved data and late search with patience;
- the hierarchy waiting for the complete index;
- superseded and out-of-generation replies, and read errors;
- an index limit before and after publication;
- the completion notification;
- read failure after publication with no pending request, followed by a
  retry; stale generation (newer catalog aborts silently, a late reply is
  ignored, a repository mismatch reports stale); exact-boundary `titleCount`;
- DOM, with Series index reads gated deterministically:
  - a delayed failure while idle leaves an incomplete state, and Weiter
    retries to completion;
  - idle completion at the exact boundary, including behind an open
    settings modal (no focus jump);
  - search during the build: settled status, focus moves off a disabled
    Weiter, and the cache holds the settled page;
  - failure during an area switch: cache invalidated, Live TV untouched,
    returning retries;
  - a title opened while the scan is held: Staffeln are not overwritten;
  - a stale-generation failure reloads from the first page;
- `detach` versus `cancel`/`reset`;
- a DOM test: explicit provisional label, opening a provisional title shows
  its complete seasons/episodes, the node pool stays ≤40, and Back restores
  focus.

`tests/series-startup.test.js` was adapted so that its scale case asserts
the provisional first page and the complete hierarchy.

## Tizen 4.0 / ES5

All production changes are ES5. They use no new APIs, workers, storage
features or CSS, and `scripts/check-es5.js` passes. There are no storage
write-path, schema, privilege, app ID, package ID or `required_version`
changes. Coordination with PR #35: no overlapping lines. `js/virtual-list.js`
and the app.js navigation lines touched by PR #35 are unchanged, and the
100-row page size that PR #35's 99/100/101 tests depend on is unchanged.

## Physical TV checks still required

On the 2018 Samsung TV (Tizen 4.0), deferred to consolidated acceptance per
#24:

- Series first-title latency and the provisional label on the real catalog;
- remote paging while the index builds;
- opening a title during the build;
- Back focus;
- completion without list jumps;
- search during the build;
- logo timing;
- no playback/AVPlay regressions.

## Risks and rollback

- **Paging past a provisional page end.** Paging beyond the end of a
  provisional page waits for the scan. On very slow storage this wait looks
  like the previous behaviour.
- **Index limit after publication.** An index limit after publication causes
  a visible list reload into the raw fallback, which is rare and limited to catalogs
  with more than 25k titles.
- **Rollback point:** `16763e1d39093d71160e6436fb23c2f99b4c85fe`. This change
  has no storage or schema impact, so a source revert is sufficient.

## Phase 5A follow-up: stale reads (#59)

The reported TV sequence is not sufficient to identify its native callback
order or a storage cause. In the host model, cancelled list-data work reports
`REPO_STALE_PAGE`; an obsolete multi-step view preparation could still start
a later Series query, superseding the current Series serial. A superseded
asynchronous episode sort could also return without settling its callback.
Previously a current stale read called the shared failure status, which is
displayed in Settings and Sync and was not cleared by a later successful view.
None of these observations establishes a quota failure.

View preparations now check their owner before each read and after each reply.
Superseded sorts settle stale. A current stale read gets at most one automatic
retry after checking the active catalog metadata; behind Settings or after
persistent failure the view instead offers explicit retry. A repeatedly stale progressive scan stops after one
restart. Stale view failures no longer replace shared storage/sync status;
real read and integrity failures retain their existing handling. Existing
bounded repository reads and cancellation still apply; no write, storage
schema, playback, sync, or playlist changes were added.

Synthetic host regressions cover delayed cancellation, a provisional title,
different season counts and Back focus, a mismatched active generation,
bounded retry, a real read failure, a late reply after a different title is
selected, search entry/exit, and preservation of an unrelated status.
Existing Series and navigation tests cover search entry/exit, paging and group
changes. These are host-model results, not native IndexedDB or TV evidence.

For a separately authorized signed candidate, on the 2018 Tizen 4.0 TV retain
the installed catalog and settings; do not reset or synchronize for this test.
Open Series while indexing, open two titles with different season counts,
page and use Back through episodes, seasons and titles; check focus and rows.
Enter and leave Search, change group/title quickly, and visit Settings and
Live. If a list fails, use its retry control and check that only its resolved
warning disappears, while any genuine storage/sync warning remains. Record
the exact steps and timing without capturing private playlist data. Do not
assume the original intermittent trigger has been reproduced.

Rollback source point for this follow-up: `372a66ed13c5617876c08948330c72c6767140d5`.
TV validation and independent review remain pending.
