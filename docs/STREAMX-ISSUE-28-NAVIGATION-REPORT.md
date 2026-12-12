# Issue 28: navigation, search and focus regressions

## Baseline and scope

Started from `feature/phase-2-3-integration`, exactly
`16763e1d39093d71160e6436fb23c2f99b4c85fe` (1.3.4). The remote target was
verified at the same SHA. Working branch: `feature/issue-28-navigation-focus`;
PR target: `feature/phase-2-3-integration`, not `main`. The previous PR #31
branch was not reused.

Read `AGENTS.md`, the performance plan, repository workflow, issues #24,
#26 and #28, and PR #27's audit before implementation. The explicit owner
decision in #24 and assignment in #28 supersede the historical main-only
development prerequisite for this isolated non-storage task. PR #27's older
main-baseline recommendation is not followed. Storage release/merge gates and
failed acceptance cases remain unchanged.

No storage architecture, schema, privileges, sync/reset implementation,
playback logic, Series indexing, Phase 3 design, manifest identity or version
changes. No new dependencies, private data, signing, deployment, TV/SDB access
or merge.

## Reproduction and fix

Synthetic interleaved search results reproduced an incorrect group marker at
sequence 13: focus referred to `Synthetic 13`, but the marker still displayed
`Synthetic 12`. A virtual-list scroll can rebind the already focused button
to another record. Calling `focus()` on that same DOM element does not emit a
new native focus event, so the application missed the logical selection change.
Replacing a cached Live view with Movies on the same focused button also left
the marker blank. Session search additionally lacked a numeric/catalog group
reference and never marked its existing name-based group.

The virtual list now optionally notifies its owner when focus remains on the
same button. Only the main content list opts in, using the same selection and
marker handler as native focus events. Session results use their existing
group name when no catalog group ID is present. Result marking does not
activate the result's group filter, query another group, start playback or
change indexing. Existing focus-ownership and stale-response fences remain.

These are demonstrated host defects, not proof that the owner's intermittent
TV observation has the same cause. No other navigation defect was established
by the regression suite; no speculative paging or remote-controller fix was made.

| Changed file | Purpose |
| --- | --- |
| `app.js` | Share logical-focus handling and resolve session result groups. |
| `js/virtual-list.js` | Notify the opting-in owner for same-element logical focus. |
| `tests/navigation-paging.test.js` | Five focused regressions with fictional fixtures. |
| `.github/workflows/validate.yml` | Explicit focused regression check alongside the existing full suite. |
| This report | Results, compatibility, device acceptance and rollback. |

## Automated results

Local Node.js `v26.13.0`; GitHub Actions remains configured for Node.js 20.
All production checks use public source and synthetic data only.

| Check / command | Exact result |
| --- | --- |
| New tests against exact baseline production files loaded from Git into RAM | 5 tests: 1 passed (stale-response protection), 4 failed as expected (both scroll variants, cached replacement, session marker). |
| `node --test --test-name-pattern='issue 28' tests/navigation-paging.test.js` | 5/5 passed; 0 failures, cancellations or skips. |
| `node --test --test-concurrency=1 tests/*.test.js` | 623/623 passed; 0 failures, cancellations or skips. |
| `node --check` for tracked `app.js`, `js/*.js`, `scripts/*.js` | All passed, exit 0. |
| `node --expose-internals scripts/check-es5.js` | 18 production files and 21 inline startup markers passed. |
| `node scripts/validate-offline.js` | Passed structure, privacy, manifest identity and storage isolation. |
| `node scripts/prepare-release.js --check` | Passed: 21 public files plus local-config slot; local config not accessed, no package built. |
| `python scripts/validate-project.py` | Passed all structure and Tizen configuration checks. |
| `node --expose-internals --test tests/tizen4-avplay-probe/host.test.js` | 45/45 passed; 0 failures, cancellations or skips. |
| Isolated AVPlay lab validator and XML parse | Passed: 5 ES5 runtime files, isolated manifest/boundaries, 8 release sources; XML parsed successfully. |
| CI synthetic benchmarks: playlist, repository, series-index comparison, offline-app, Phase 2F baseline and optimized | All six invocations exited 0. Published references: `a31336b382b76d81681028b1192015e4e7830327` and `da172894456188db7adfd8f3401d8e54d9a99529`. |
| `git diff --check` | Passed. |

Full regressions include bidirectional 49/50/51-group and 99/100/101-content
boundaries, held keys, sparse scans, explicit retry, stale callbacks and modal
focus ownership. New cases check logical selection, enabled/non-hidden focused
rows, matching result markers, unchanged active filter, no navigation autoplay,
clamped asynchronous scroll events, cached area replacement, superseded reads,
empty replacement results and session groups.

Benchmark results are synthetic host checks, not first-list, browser paint,
TV performance, native quota or storage acceptance evidence. Local results do
not substitute for the PR's Node.js 20 GitHub Actions result.

## Tizen 4.0 and remaining physical-TV acceptance

Production remains ES5 and dependency-free. The change uses existing DOM
`focus()`, `activeElement` and ordinary optional callbacks; no new browser API,
CSS feature, worker or storage feature is introduced. IDs, profile and
`required_version="4.0"` remain unchanged. Lists without the optional callback,
including playback overlays, retain their existing behavior.

After separate signing/device authorization, the owner must test the exact
candidate on the 2018 Samsung TV:

1. Confirm global search across Live TV, Movies and Series; traverse
   interleaved results with held Up/Down, including 99/100/101 boundaries.
   Compare the focused title's group with the marker without changing the
   active filter; verify visible focus and no autoplay.
2. Traverse 49/50/51 groups in both directions, return to results, switch
   cached areas and enter/leave Series hierarchy. Verify selection and focus,
   especially when recycling rows.
3. Replace or clear a search during pending work; exercise sparse/no results,
   Settings open/close and retries. Verify no stale marker, focus theft or
   hidden focused control. Check session search only if already applicable.
4. Smoke-test existing Live/VOD playback and resume while browsing; these
   paths were not modified. Do not sync, reset, uninstall or re-import as a
   test shortcut. Storage acceptance remains deferred/blocked under #24.

No item above is marked TV-passed by this task.

## Risks and rollback

Native TV focus/scroll timing remains unverified. Same-element notifications
reuse the existing debounced selection persistence; long held-key behavior
needs device confirmation. The optional callback does not change pool sizes,
read bounds or playback-list behavior. The intermittent device symptom may
have another cause.

Source rollback point is the exact baseline SHA above. If integration is
later authorized and a regression appears, use a reviewed forward revert of
this PR rather than resetting shared history. A source revert neither
recovers deleted catalog data nor guarantees a device-package downgrade.
