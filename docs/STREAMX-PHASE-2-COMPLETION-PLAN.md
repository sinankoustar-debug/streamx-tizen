# Phase 2 functional gap audit and completion plan

## Scope and baseline

This is an audit and plan, not implementation, device acceptance or release
approval. The owner prioritizes Phase 2/3 and parks storage investigation
([#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24)); failed
storage checks are not waived. Preserve the installed catalog, M3U/M3U Plus,
playback, settings, playlist source and independent resume history. No storage
redesign, experiments, schema or permission changes are authorized here.

The actual branch at audit start was `copilot/phase-2-final-audit-plan`,
`5da5ae47dc85ef0f6055516cee4ec31cc8965f90`, whose tree equals main
`a7639109b4200877fd49b7601d0f489e5057f849` (version 1.3.3).
The TV-tested candidate is **not main**: PR
[#11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11),
`16763e1d39093d71160e6436fb23c2f99b4c85fe` (1.3.4), is unmerged. Comparing
the trees shows 22 changed files: storage transaction/recovery and diagnostics
in `app.js`, `js/catalog-repository.js`, `js/idb-store.js`, storage-status UI
and a small playback-overlay change; storage tests, validation, version and
reports also differ. It is not just a version bump relative to main. The
manifest changes only version; widget/application/package identities,
`tv-samsung`, Tizen 4.0 and privileges remain unchanged. Candidate late reset
reconciliation clears catalog-backed overlay rows without stopping an already
playing stream; do not assume main has that behavior.

**Recommendation:** use the exact current main SHA above as the source
baseline and rollback reference for separately reviewed, non-storage
functional work, after recording its SHA in each PR. Reproduce any candidate
observation against that baseline before fixing it; do not cherry-pick or
merge the storage candidate as an incidental dependency. The installed 1.3.4
device is not this source baseline: do not downgrade, uninstall, clear data,
or force re-import to make it match. Source rollback cannot recover catalog
data or guarantee a package downgrade. Retain the prior signed package
privately. Re-evaluate the base if main changes.

The [repository workflow](STREAMX-REPOSITORY-WORKFLOW.md) and
[#8 performance analysis](https://github.com/sinankoustar-debug/streamx-tizen/pull/8)
gate the existing 1.3.5 performance implementation on 1.3.4 physical-TV
storage acceptance and integration. The priority decision permits functional
planning, not an implicit waiver of that gate. Seek an explicit owner decision
and a reviewed workflow/gate update before implementing that gated performance
work; otherwise keep it design-only. Do not silently substitute main for an
accepted 1.3.4 performance baseline.

## Evidence and 2A–2G matrix

“Host” below means synthetic/model or browser checks, not native TV proof.
“TV reported” is limited to the specified version and owner report, not a pass
for subsequent source. The [Phase 2 plan](PHASE-2-IMPLEMENTATION-PLAN.md)
contains the later 2A–2G decisions; older package labels and full-scan startup
requirements are superseded where later decisions say so.

| Requirement | Implementation and host evidence | Actual TV evidence | Remaining gap/status |
| --- | --- | --- | --- |
| **2A: remote navigation, bidirectional paging and focus**, including sparse searches, repeat, stale replies and bounded reads | `app.js`, `js/remote-controller.js`, `js/catalog-browser.js`, `js/virtual-list.js`, `js/playback-ui.js`; [navigation tests](../tests/navigation-paging.test.js), [remediation tests](../tests/phase2a-remediation.test.js). | [1.2.1: 13/13 reported](PHASE-2A-TV-ACCEPTANCE.md), without individual results or independently confirmed package fingerprint. [1.3.0](PHASE-2-TV-ACCEPTANCE-1.3.0.md) reports paging/navigation success; [1.3.2](PHASE-2-TV-ACCEPTANCE-1.3.2.md) reports an intermittent incorrect search-result group marker. | Implemented and host-covered; marker cause and current-build boundary/focus behavior unverified. Reproduce before a narrow fix. |
| **2B: exclusive AVPlay lifecycle**, bounded retry, errors, remote and video surface | `js/player-avplay.js`, `app.js`; [AVPlay tests](../tests/avplay.test.js) and [integration report](PHASE-2B-AVPLAY-INTEGRATION-REPORT.md). The later owner decision selected native AVPlay only, not the original proposed HTML5 fallback. | [1.2.2: 18/19](PHASE-2B-TV-ACCEPTANCE-1.2.2.md); M3U series failed then. [1.3.0](PHASE-2-TV-ACCEPTANCE-1.3.0.md) reports SD through 4K, previously problematic channels, series, 50+ changes and 60 minutes playback. | Implemented; historical device evidence is positive but not exhaustive codec, error or lifecycle proof for either current SHA. Repeat on a separately authorized candidate. |
| **2C: playback session independent of browsing**, Live continues, VOD pause intent, same-source return without retune, stop/background | `js/playback-session.js`, `js/playback-ui.js`; [session tests](../tests/playback-session.test.js) model same-source, pause, retries and races. | 1.3.0 owner summary reports playback session and menu changes; details, native open counts and individual cases were not supplied ([TV record](PHASE-2-TV-ACCEPTANCE-1.3.0.md)). 1.3.3 was only a broadly positive smoke test. | Implemented/host-covered, partly TV-reported historically; exact current-device session, source change, background and failure behavior remains unverified. |
| **2D: VOD controls, seek and independent resume; series hierarchy** | `js/vod-controls.js`, `js/resume-store.js`, `js/series-browser.js`; [playback/session](../tests/playback-session.test.js) and [series/startup](../tests/series-startup.test.js) tests cover seekability, bounded history, resume and ordering. The later implementation uses coalesced ±15-second seeks ([report](PHASE-2CDE-IMPLEMENTATION-REPORT.md)), not the earlier proposed ±10 seconds. | 1.3.0 reports film pause/seek, resume after restart and series/seasons/episodes. 1.3.1 reported incorrect Series restore; 1.3.2 reported hierarchy restored ([1.3.1](PHASE-2-TV-ACCEPTANCE-1.3.1.md), [1.3.2](PHASE-2-TV-ACCEPTANCE-1.3.2.md)). | Implemented; exact episode identity, non-seekable streams, resume and track behavior on a current candidate still need specific TV results. No claim that a host-reproduced restore defect caused the TV symptom. |
| **2E: full-screen surface and accessible focus**, modal precedence, no hidden focused controls | `styles.css`, `js/playback-ui.js`, `js/remote-controller.js`; [playback tests](../tests/playback-session.test.js), [2E report](PHASE-2E-VIDEO-OVERLAY-FOCUS.md) and host layout checks. | 1.3.0 reports remote/menu and playback functionality, but its summary does not give individual border, compositor, hidden-focus or modal results. | Implemented and host-covered; native compositor and explicit focus/overlay cases on the target remain unverified. |
| **2F: startup, performance and stability** | `js/catalog-repository.js`, `js/performance-metrics.js`, `js/logo-loader.js`; [startup/audit tests](../tests/phase2-132.test.js), [performance tests](../tests/phase2f-performance.test.js). Current startup performs a fast active catalog/URL/metadata consistency check before first view, then a full audit in at most 50 returned entry/group objects per batch; every returned record is validated and corruption invalidates/quarantines the active generation. This first check is not a full-content proof. | 1.3.0 reported ~15 s cold and warm; 1.3.2 reported ~4–5 s startup and ~20 s Series search. Candidate 1.3.4 reported JS ready 5266 ms and consistency check 4412 ms, not an independently measured first interactive list ([TV record](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318)). | Implemented/host-covered; actual first interactive view, input latency, Series readiness, native read path and resource costs remain unverified. Synthetic benchmarks are not TV or first-list measurements. |
| **2G: integrated regressions and joint acceptance** | [2G integration report](PHASE-2G-INTEGRATION-REPORT.md); [1.3.3 report](STREAMX-1.3.3-IMPLEMENTATION-REPORT.md); candidate's [1.3.4 report](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/docs/STREAMX-1.3.4-IMPLEMENTATION-REPORT.md). Candidate PR CI [run 48894862868](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48894862868), attempt 2, passed 23/23 steps; host results are not TV acceptance. | 1.3.0 owner reported 61/62 form points plus a separately reported Series search defect, with no individual responses ([record](PHASE-2-TV-ACCEPTANCE-1.3.0.md)). [1.3.3](STREAMX-1.3.3-TV-ACCEPTANCE.md) had a positive general smoke test, not item-by-item acceptance, and storage failures. [1.3.4](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318): A 10/10, B UI 8/8 but scan incomplete, C sync failed, D incomplete, E reset failed, F blocked. | Local integration exists; **full Phase 2 acceptance remains blocked**. Storage scan deadline, sync quota and uncertain reset timeout are not passes; visible channels do not prove persistence/integrity. No quota, root cause or release approval inferred. Storage work is deferred per #24. |

Search is confirmed deliberately and prepares bounded pages for all three
areas; the one-term cache holds at most 900 references. Series-title results
still wait for the full derived index (`js/series-browser.js`, 250 records per
index read, distinct from the 50-object startup audit). [1.3.2 host tests](../tests/phase2-132.test.js)
cover sparse matches beyond 1,000 and cache bounds; the earlier 1.3.1 Live
search failure was not reproduced and its cause is unknown. The 1.3.2 TV
report says search generally worked, but Series was slow and the group marker
sometimes wrong. Do not infer a fix from a different host failure.

## Prioritized work and acceptance criteria

Each implementation task needs a focused PR from an explicitly recorded,
current reviewed base, synthetic regression tests added to existing CI,
independent review, green checks and a separately authorized owner-run TV
check. Do not change playback or storage merely to make measurements look
better.

1. **P0 — establish functional evidence and reproduce.** Trace the intermittent
   search-result group marker and current paging/focus against main with
   synthetic data and delayed/reordered callbacks. Only if reproducible, fix
   the smallest ownership/selection defect. Acceptance: correct result group
   without changing the active filter, stable logical selection and visible
   focus after view/group/search/generation changes, error/retry and held
   remote keys; no stale response can steal focus. Exercise 49/50/51 groups
   and 99/100/101 content in both directions, including sparse matches.
2. **P0 — protect playback/session/resume.** Regress Live menu audio, VOD
   pause intent, same-source return without re-open, explicit source change,
   stop, background, delayed prepare/seek, bounded retries, linear VOD and
   restart/resume. Fix only demonstrated functional failures. Acceptance:
   one native owner, no retune from browsing, no unintended autoplay, explicit
   seek/resume and privacy-safe bounded hashes/numeric references; optional
   preference failures cannot block startup/playback. Host tests plus
   individually recorded owner TV cases are required.
3. **P1 — startup and Series/search responsiveness: measurement only until
   the performance gate is resolved.** Measure with
   existing instrumentation and fictional data: cold/warm startup, first
   usable/focusable list and processed input, full Series index/search,
   return-to-Series, page-boundary focus and logo work separately. Maintain
   valid last area/group/title/series hierarchy without autoplay; Live is
   fallback only. Keep the consistency check, bounded full audit and
   corruption invalidation. Acceptance: no lost catalog coverage, false
   empty/end, stale focus, broken restore or weakened validation; report
   medians/ranges and distinguish host model from real TV results. No Series
   index, logo or other gated performance implementation is authorized by this
   measurement task.
4. **P1 — gated performance design, not implementation yet.** Review [PR #8](https://github.com/sinankoustar-debug/streamx-tizen/pull/8)
   before any work on a 50-record UI page or progressive Series indexing.
   Current content data pages can be 100 while the per-list DOM pool is
   already bounded; changing a page size alone does not remove the full-index
   wait. A future design must preserve ordered/deduplicated complete results,
   explicit incomplete state, stable focus, safe restore, cancellation and
   generation isolation, and allow traversal beyond 50/100. Validate
   0/1/49/50/51/100/101, sparse and interleaved results, errors and stale
   replies; no schema change. Obtain explicit gate resolution first as above.
5. **Deferred — storage and final joint acceptance.** Preserve all evidence
   and existing catalog; no new sync/reset experiments or redesign until the
   owner explicitly reopens and authorizes storage work. Subsequent work must resolve and
   separately verify failed/incomplete checks; no automatic deletion, quota
   reset or forced re-import. Storage diagnostics are logical serialized-size
   estimates, not native quota, flash use or reclamation.

## Phase 3 entry and release gates

Phase 3 **design** may proceed in parallel, without production implementation,
schema/permission changes or a claim that Phase 2 is complete. For Phase 3
implementation, first obtain explicit owner authorization and a reviewed
baseline, completed functional gap fixes with focused host/CI regressions,
and recorded owner-run target-TV results for the affected Phase 2 paths. Any
remaining unverified functional cases must be explicitly identified and their
disposition approved for Phase 3 entry; that decision cannot turn failed or
incomplete storage checks into passes or close the storage release gate. Full Phase
2 completion and release/merge of PR #11 still require resolution and
separate acceptance of its failed/incomplete storage cases under a reopened,
authorized effort, plus the existing review and release gates.

Use the [joint TV acceptance plan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md)
T01–T16 as the starting case matrix, adapted and approved for the exact
candidate and later startup decision: include a group of at least 134 items,
99/100/101 and 50/51 boundaries, 50 channel changes, 60 minutes playback,
series hierarchy, seek, resume, focus and session. Record unavailable cases
as not verified. T14's sync case remains blocked until storage work and device
testing are separately authorized; do not perform it in this task. For
performance, the plan asks for at least five defined cold and warm starts and
20 group/overlay/channel changes, with medians and ranges.

Future device checks require a separately authorized signed WGT and the 2018
Samsung Tizen 4.0 TV: navigation across boundaries, focus/modals, search and
Series restore, Live/VOD sessions, seek/resume, startup and responsiveness.
Record exact source/package identity and individual results without private
URLs or credentials. Retain ES5, dependency-free code, current IDs/profile,
`required_version="4.0"`, privileges and compatibility fallbacks. No device,
signing, merge or release action is performed by this audit.
