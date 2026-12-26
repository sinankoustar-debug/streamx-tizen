# StreamX 1.3.5 catalog performance analysis

## Status and gate

Analysis only, against `main` commit
`a7639109b4200877fd49b7601d0f489e5057f849` and the identical-tree
Copilot branch starting at `a8c0e250b3072fd2485f7490f6d0aafe5a71e4e1`.
No application, test, CI, schema, package or device change is proposed here.
[1.3.3 TV acceptance](STREAMX-1.3.3-TV-ACCEPTANCE.md) records slow Series
loading and blocks full acceptance on storage issues; the reported cause is
not established. The [1.3.4 plan](STREAMX-1.3.4-STORAGE-HOTFIX-PLAN.md)
addresses storage first. **Do not implement 1.3.5 until 1.3.4 passes
physical-TV acceptance and its reviewed changes are integrated into main.**
Independent review of this analysis is required. Phase 3 is not authorized.

## Current behavior and likely costs

The following are source observations, not device measurements:

| Area | Evidence and consequence |
| --- | --- |
| DOM | `js/virtual-list.js:5-18` creates/reuses a viewport-sized pool with three-row buffer and hides surplus nodes. `app.js:228-229` configures at most 40 item and 24 group nodes; `js/playback-ui.js:11-12` does likewise for the playback overlay. Hidden pooled nodes remain in the DOM. These are separate lists, not one global 40-node limit. |
| Pages | `js/catalog-browser.js:45-70` requests 50 groups and up to 100 content records, with a scan limit of 1,000. Main prefetch and live overlay also use 100 content records (`app.js:591-600, 643-654`); derived Series pages are hard-coded to 100 (`js/series-browser.js:63-74`). A 100-record data page is not 100 rendered nodes. Group, index, audit and bulk limits are independent. |
| Series | `js/series-browser.js:6-34` scans the entire generation in sequence, reading 250 records per query, before calling title-query callbacks. Recognized episodes are grouped by group ID and normalized title; unrecognized names remain separate direct entries. Titles follow first occurrence, not alphabetical order. Seasons sort numerically; episodes sort by number then sequence, retaining duplicate episode numbers (`:35-46, 76-78`). Full-index limits are 250,000 records and 25,000 series by default; on exceeding them the existing fallback exposes individual entries (`:16, 22, 56`). |
| Search | Confirmed global search prepares the active and other areas when idle, avoids active playback, and yields over empty scan pages (`app.js:89-125`). One generation/term cache retains up to three 100-row pages in each of three areas: at most 900 result references (`app.js:52-87`). Series search filters the completed derived titles, with its own group/title deduplication (`js/series-browser.js:55-62`); a late match cannot currently appear before the full index finishes. |
| Restore and navigation | Saved Series restore invokes the same full index (`app.js:492-493`, `js/series-browser.js:83-113`). Startup restores valid selection without autoplay; Live is the fallback. Automatic arrow paging, reverse anchors, focus ownership, errors and retry interact with async reads (`app.js:560-620`, `js/playback-ui.js:23-45, 80-96`). Generation/revision checks must prevent old work from stealing focus or changing a newer view. |
| Artwork | `app.js:191-212` delays logo requests and checks context, binding, visibility and attachment. `js/logo-loader.js:5-26` allows three active jobs, 40 queued and 64 cached results. Release removes waiters; timeout reports failure but **does not cancel the underlying request**. Measure before changing it. |
| Startup integrity | The fast check precedes the first view and the full audit follows in sections of at most 50 records; each returned record remains validated. The 250-record Series index read is not an audit batch. Audit corruption must still quarantine/invalidate the active generation; see [startup architecture](STREAMX-STARTUP-ARCHITECTURE.md). |

The existing node pool already satisfies a per-list 50-content-node ceiling
in these paths, but not a proposed 50-record *data window*. Shrinking the
page alone cannot remove the Series full-index gate and may increase database
round trips. Count mounted content buttons, including hidden recycled nodes,
per list; exclude spacer, group and other non-content controls. Also test
main and overlay together rather than assuming a global 50-node limit.

## Synthetic evidence

On Linux x64, Node `v24.22.1`, the existing generated-data command
`node scripts/benchmark-playlist.js 2000 10000 50000 200000` completed
successfully. It uses fictional in-memory M3U data and no provider data.
The first two timing columns are medians of five runs; the asynchronous
pipeline column is a single wall-time sample:

| Entries | Current parse ms | Index + validation ms | Async pipeline wall ms |
| ---: | ---: | ---: | ---: |
| 2,000 | 3.650 | 4.142 | 21.075 |
| 10,000 | 13.041 | 23.140 | 84.199 |
| 50,000 | 59.949 | 120.310 | 428.996 |
| 200,000 | 273.289 | 545.406 | 2,011.318 |

These are parser/catalog-model measurements, not Series readiness, native
IndexedDB, layout, first interactive list, playback or TV timings. Async
values are not medians; sampled memory in that script is not peak memory.
Synthetic type counts can differ between legacy and current parsers because
quoted-comma parsing differs; use the script's same-current-record comparison
for like-for-like index comparisons.

On the same Linux/Node host, with other host validation running concurrently,
`node --expose-gc scripts/benchmark-series-index.js a31336b382b76d81681028b1192015e4e7830327`
also completed. It uses three paired runs, 100 synthetic episodes per title
and a callback repository. Current 1.3.3 index-plus-first-title-search
timings are median [minimum, maximum]:

| Entries | Milliseconds | Index queries |
| ---: | ---: | ---: |
| 2,000 | 11.301 [8.999, 11.783] | 8 |
| 10,000 | 55.551 [51.883, 62.363] | 40 |
| 50,000 | 269.466 [261.573, 285.882] | 200 |
| 200,000 | 1,056.668 [1,024.069, 1,074.039] | 800 |

This is the completed index and search callback, not a first rendered or
interactive list. Concurrent validation and synthetic inputs limit timing
comparability; it does not measure native IndexedDB, browser paint or TV.

The previously recorded three-run paired Series benchmark on a different
Windows/Node host gives 1.3.3 full-index-plus-first-title-search medians
98.805, 518.809, 5,055.173 and 11,223.512 ms at 2k, 10k, 50k and 200k,
with 8, 40, 200 and 800 index queries respectively. See
[benchmark report](STREAMX-1.3.3-BENCHMARK-REPORT.md) for ranges, baseline,
fixture shape and exclusions. These are **not** first-list or TV results;
do not compare their absolute timings to the Linux run above.

For a future before/after study, use identical synthetic catalogs and order,
host, runtime, warm/cold state and repetitions; report medians and ranges.
Instrument separately: request to first usable/focusable list and first
processed input; first provisional and first complete Series title/search
result; full index completion; restore; page-boundary input-to-focus latency;
query/read counts and scanned records; mounted content nodes per list; image
requests, active/queued jobs and late responses. Distinguish JS callbacks,
layout/paint proxies and real paint. No host model proves TV performance,
native storage quota, flash use or image-network cancellation. Signed-package
and owner-run TV measurements require separate authorization.

## Candidate design for later review

1. Define a shared **maximum 50 content records per UI data page**, separate
   from the existing <=40-node pool, groups, 250-record indexing and 50-record
   audit. Apply consistently to Live, Movies, Series title/season/episode,
   session lists and live playback overlays, including first, previous, next,
   prefetch and restore paths. Preserve automatic arrow crossing; 50 is not a
   total catalog or search cap. Recalculate cache bounds explicitly and test
   them; never blindly replace every `100` or change audit/storage batch sizes.
2. Prototype an in-memory, generation-bound, yielding sequence scan. Maintain
   first-occurrence order, existing recognized/direct identity rules and the
   existing separate search deduplication semantics. Only publish a prefix
   after every earlier sequence has been processed: later first occurrences
   append, so earlier ordered results and their stable identities do not shift.
   Filter the deduplicated stream with the existing title/search rules; do not
   infer completeness from a page being full or empty. Preserve duplicate
   episode numbers and group separation. Use logical keys and immutable
   sequence anchors, not recycled DOM indices, to reconcile focus and pages.
3. Explicitly label the view **incomplete/scanning** until the full generation
   is processed. At the current end, wait/yield and extend automatically;
   never assert no matches, final count or end-of-results before completion.
   A sparse query may have many empty batches. Results and any counts are
   provisional; test that the completed stream exactly matches today's
   full-index result for every group and search, including direct entries and
   title collisions. Preserve the existing limit fallback or propose any change
   separately; do not silently truncate catalogs.
4. An early title does not prove that its later seasons or episodes have been
   seen. Safest initial behavior is to allow title focus but defer opening
   its hierarchy until the whole scan is complete, with visible pending state
   and cancellable navigation. An independently completed per-title scan is
   an alternative only if it proves all matching records were read and
   preserves numeric order, duplicate episodes and current search semantics.
   Restore must likewise wait or prove the target hierarchy complete; it must
   not autoplay or silently fall back merely because a target has not yet
   been scanned.
5. Scope work and responses by generation, query, navigation and focus
   ownership; cancel or discard stale work on search/view change, sync,
   reset, audit invalidation and generation swap. Yield to input, playback and
   audit under the shared read budget. Errors, limits and cancellation must
   not masquerade as successful completion. Bound retained result/cache
   references and measure memory; the derived index currently retains
   metadata and numeric episode references for the full catalog. Avoid a new
   persistent index/schema without separate review.

This design is a hypothesis, not a promise of faster TV performance. It
requires ES5, dependency-free code and verified Tizen 4.0 behavior, with
fallbacks for any new API. Preserve M3U/M3U Plus, playback, remote, atomic
catalog/source publication, preference privacy and startup validation.

## Proposed verification matrix

- For 0, 1, **49, 50, 51, 100 and 101** content rows, traverse forward and
  backward with real remote-event host models, held arrows and no extra page
  action; assert every logical item exactly once, correct anchors, first/last
  states and <=50 mounted content nodes per list, including hidden pool
  nodes. Cover Live, Movies, Series title/season/episode, session and overlay,
  empty/final pages, separately bounded groups, selection and playback.
- Exercise sparse and cross-area confirmed search, matches after many empty
  batches, group/title collisions, direct entries and interleaved episodes;
  assert partial status, no false empty/end, exact final order/dedup/coverage
  against the current completed index and access beyond 50/100. Confirm cache
  limits and eviction cannot remove coverage.
- Delay and reorder replies; change term, group, view, focus, direction and
  catalog generation; inject read errors, index limits and audit corruption.
  Verify no stale rows/focus or premature completion, retry works, input
  yields, playback is not retuned by browsing, and old work cannot publish.
- Restore saved title/season/episode beyond boundaries, missing targets and
  invalid preferences; verify hierarchy, focus, safe fallback and no autoplay.
  Test recycled logo binding, failed/late images and queue limits; do not claim
  network cancellation from timeout.
- Retain existing regression coverage (`tests/navigation-paging.test.js`,
  `tests/series-startup.test.js`, startup/audit and playback suites), add
  focused implementation tests and CI validation in the later phase. Measure
  2k/10k/50k/200k and adversarial many-title/interleaved catalogs.

After 1.3.4 integration, record its exact accepted main SHA as the new
baseline and rollback point; re-trace shared read budget, reset/sync,
diagnostics, startup/audit and generation invalidation, rerun identical host
measurements, and revise this analysis before any implementation. 1.3.4 may
change those paths; this analysis is not a merge or performance baseline for
that future source. An owner-authorized signed WGT must then be tested on the
2018 Tizen 4.0 TV for first-list and full-index timings, all lists beyond 50,
focus, search, restore, playback and storage regressions. Source rollback does
not recover deleted data; no device result or rollback package is established
by this analysis.
