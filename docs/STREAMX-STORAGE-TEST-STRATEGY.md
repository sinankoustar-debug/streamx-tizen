# Storage benchmark reproducibility and release gates

## Scope and status

Analysis only. **Release and merge remain blocked.** This strategy does not
authorize production-data access, signing, installation, TV/SDB operations,
deletion or changes to the app, probe, manifest, schema, permissions or CI.
No new dependency is proposed. All future runtime/probe changes must preserve
ES5 and the Tizen 4.0 floor and be separately reviewed.

The tested baseline is PR [#11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11),
`hotfix/1.3.4-storage` at
[`16763e1d39093d71160e6436fb23c2f99b4c85fe`](https://github.com/sinankoustar-debug/streamx-tizen/commit/16763e1d39093d71160e6436fb23c2f99b4c85fe).
This document is developed separately from `main` baseline
`a7639109b4200877fd49b7601d0f489e5057f849`, not from that tested commit;
its host results cannot be attributed to the tested candidate. Re-run any
candidate checks on the exact candidate SHA; do not merge the hotfix to obtain
test data. Source rollback reference: `a7639109b4200877fd49b7601d0f489e5057f849`;
source rollback cannot restore deleted data or guarantee device downgrade.

Coordinate findings and candidate/source hashes on PR #11 with the isolated
probe owner before defining a new experiment. Agree on fixture shape, operation
boundaries, safe diagnostic fields and stop conditions; the probe owner owns
probe changes and their review, not this document. Coordinate CI/release work
with [PR #10](https://github.com/sinankoustar-debug/streamx-tizen/pull/10),
[#3](https://github.com/sinankoustar-debug/streamx-tizen/issues/3) (action
runtimes) and [#4](https://github.com/sinankoustar-debug/streamx-tizen/issues/4)
(`action_required`); do not change permissions or treat an unrun job as passing.

## Evidence, not causal conclusions

The owner-reported [TV result](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318)
for the tested candidate is A 10/10; B UI 8/8 but storage scan incomplete
(deadline); C sync failed; D incomplete; E reset failed; F blocked. Native
`QuotaExceededError` was reported in append and maintenance/cleanup; cleanup
reported 2,250 removed records, lease release OK, and cleanup pending true.
Reset returned `REPO_TRANSACTION_TIMEOUT` at 20,039 ms with uncertain outcome.
Channels remained visible, but persistence and integrity were not established.
The partial scan reported one generation, 5,038 entries, 239 groups and
7,012,668 **estimated logical** bytes; it was not a completed snapshot.
JS ready was 5,266 ms and consistency check 4,412 ms. No `REPO_SYNC_BUSY` was
confirmed. The owner reported an in-place installed WGT; independent
cryptographic signature verification was not performed.

Possible causes such as actual quota exhaustion, cleanup overhead, transaction
ordering, delayed native callbacks or lease contention are hypotheses only.
These observations do not establish an exact quota, physical database size,
flash reclamation, operation ordering or root cause. In particular, a timeout
is not proof of abort, commit or deletion, and visible rows are not proof of
the persisted catalog. Record unknowns rather than filling gaps with estimates.

PR #11 reports 618/618 product and 45/45 isolated AVPlay host tests, and its
[candidate CI run](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48894862868)
attempt 2 succeeded. Those results are host/CI evidence, not proof of native
storage or TV acceptance. The later TV observations above remain blocking.

## Fixtures and reproducible host measurements

Use only generated, deterministic fictional M3U/M3U Plus data with reserved
`.invalid` URLs; never use real playlist data, sources, credentials or records
in fixtures, results, logs or artifacts. The existing
`scripts/generate-synthetic-playlist.js` produces sequential entries with
Live/Movies/Series types, group and logo attributes, periodic `EXTGRP` and
fixed `.invalid` URLs. It is not a representation of the owner's catalog.
Use separate synthetic cases for duplicate names, missing groups, long
metadata, malformed records and reordered entries; specify exact construction,
counts and checksums before any future implementation rather than assuming
the existing generator covers them.

For a reproducible **host model** baseline, in a clean checkout already at the
exact candidate SHA, record `git rev-parse HEAD`, `git status --short`,
`node --version`, OS/architecture, CPU and memory, the invocation and UTC
date. On a clean host with no competing benchmark, run the following from the
repository root; output stays under `/tmp` and must contain synthetic data only:

```sh
node scripts/generate-synthetic-playlist.js 2000 /tmp/streamx-synthetic-2000.m3u
sha256sum /tmp/streamx-synthetic-2000.m3u
node --test --test-concurrency=1 tests/storage-134.test.js tests/repository.test.js
node --expose-gc scripts/benchmark-repository.js --output /tmp/streamx-repository-run-1.json
```

`tests/storage-134.test.js` exists at the tested SHA, not at this document's
main baseline. The repository benchmark itself generates 2,000, 10,000,
50,000 and 100,000 records, plus a retained 10-record reference generation;
it asserts import counts, write-batch and query bounds. It outputs source hashes,
logical JSON sizes, model transactions/requests, sampled memory and timings.
Record the generator's own hash too. Run three measured repetitions, each in a
fresh process and with distinct output names; report every run, median and
range for each size and metric, not just the fastest. For paired candidate
comparisons use the same host, Node version, options and fixture hashes,
alternate baseline/candidate order and report per-pair differences. Any
failure or omitted repetition is recorded, never silently discarded.

These are API-model results, not native IndexedDB, first-list readiness,
browser paint, TV timing, physical storage, crash durability or quota
capacity. The reported logical size includes the retained generation and
excludes native storage/index overhead; heap sampling is not a true peak.
There is no established timing threshold from the TV observations. Do not
convert model timings or logical bytes into device performance claims.

## Test matrix and bounded stress

The host rows below specify required future evidence, not completed tests.
Existing `tests/storage-134.test.js` and `tests/repository.test.js` are the
starting point; record exact test names, injection points and outcomes on the
candidate. Missing cases require a separately assigned test change, not changes
in this analysis. Faults are injected only into a synthetic host model.

| Case | Synthetic setup / observation | Required invariant |
| --- | --- | --- |
| Baseline and reopen | Empty store, then reference and candidate generations; reopen and read | Expected counts and matching catalog/source pair; no automatic refresh |
| Append quota | Inject at first, middle and last bounded write batch | Failure identified at append; previously active pair remains usable; no automatic reset |
| Maintenance quota | Inject before and after bounded cleanup progress, separately from append | Cleanup failure and removed count reported separately; active generation protected; pending cleanup not reported complete |
| Publish/abort | Fail validation, metadata/publish or transaction; test terminal abort and late commit separately | Atomic catalog/source pair; reconcile late outcome before releasing write fence |
| Timeout/late events | Delay or omit terminal event; deliver late success and abort in separate runs | Report uncertainty, exactly one completion, reject unsafe mutations until persisted state reconciles; no timeout-as-abort claim |
| Lease and concurrency | Two synthetic connections, active and expired leases, delayed callbacks | No overlapping writers or clearing another live owner; successful release distinguished from cleanup; stale callbacks cannot publish |
| Reset | Reset while sync active; confirmed reset success, abort and uncertain/late outcome | Busy reset does not cancel sync; explicit confirmation and safe AVPlay stop; retain source, settings and independent resume; no automatic re-import |
| Diagnostics | Empty, small and multi-batch stores; deadline, cancellation, concurrent mutation and retry | Pending/terminal feedback; no stale completion; interrupted/partial results marked; logical estimates only, native quota unknown |
| Restart/integrity | Reopen after each confirmed outcome; simulate corrupted entries and metadata | Fast consistency is provisional, full audit validates in bounded 50-record batches; corrupt active generation is quarantined |
| Playback/navigation | Synthetic catalog while sync or scan runs, and after confirmed reset | Focus and playback remain usable as specified; no stale catalog rows after confirmed deletion; no autoplay |

For host stress, use the fixed four benchmark sizes above, at most three
measured repetitions per size per candidate, and stop on first unexpected
error, assertion failure, timeout or resource pressure; retain partial safe
results as incomplete. Record the operation, phase, synthetic record counts,
batch size, elapsed time, allowed error name and terminal outcome. Do not
intentionally fill physical storage or infer a device quota from an injected
limit. Define any further bounds before execution and require separate review.

The existing isolated Tizen IndexedDB probe is a different application, not
StreamX or its database. Coordinate with its owner on a versioned test plan
and distinct application/package/database identity before any future device
work. Do not modify or run it in this task. Any future device experiment needs
explicit owner authorization, a separately signed isolated package, bounded
synthetic data, an upfront stop on the first quota/error/deadline or resource
warning, and no deliberate storage filling, production inspection, reset or
uninstall. Probe results cannot prove StreamX behavior; host fault injection
cannot reproduce physical Tizen storage semantics or process death.

## Package isolation verification

On the exact candidate SHA, host-only `node scripts/prepare-release.js --check`
and its release-package tests check the source allow-list without opening local
configuration. Future authorized staging must use a new directory outside the
repository, generated empty seed and no `--include-local-config`; run
`--verify` on the staged directory. Check that the exact file set and public
bytes match the candidate, and that tests, fixtures, probe files and benchmark
outputs are absent. A future owner must verify the final WGT's file set and
manifest identity/profile/`required_version="4.0"` against the candidate,
and independently verify signatures, reference digests and the installed
author identity locally. `--verify --signed` checks file names and public
bytes, **not** signature validity, signing identity or private seed contents.
Record only safe hashes, sizes and pass/fail, never upload packages or secrets.
No package was built or inspected for this analysis.

## Release acceptance gates

All gates apply to the same reviewed final source SHA and associated package
hash; any candidate change requires applicable checks to be repeated. Record
PASS, FAIL, BLOCKED or NOT RUN, evidence links and owner for each. A model
failure, unknown or incomplete device case is not a pass.

1. **Review and host:** independently review fixes and fault cases above; pass
   existing full validation, ES5/privacy and release isolation checks on the
   final SHA. Report synthetic benchmark repetitions and regressions without
   substituting host numbers for device thresholds.
2. **CI:** required checks for that exact SHA run and pass. Resolve or
   explicitly coordinate `action_required` with #4; a successful earlier SHA
   or zero-job run is insufficient. Coordinate runtime changes through #3/#10.
3. **Package:** separately authorized owner verifies isolated staging, exact
   WGT contents, unchanged app/package/profile/permissions and signing
   identity as above. No automatic signing/deployment or unverified package.
4. **TV, non-destructive first:** separately authorized owner records source
   and package hashes, ordinary in-place update and retained settings, source,
   catalog and resume. Complete storage diagnostics, restart/offline integrity,
   manual sync, remote navigation and Live/Movies/Series playback checks.
   Record safe phase/error/count/timing evidence, not private data. A partial
   scan or visible channels alone does not satisfy persistence/integrity.
5. **TV reset/recovery:** only with separate explicit owner consent after
   non-destructive checks, verify reset refusal during sync, safe AVPlay stop,
   confirmed reset, retained source/settings/resume, no automatic re-import,
   restart and explicit manual reimport. If a timeout is uncertain, stop and
   reconcile the actual outcome; do not retry deletion or assert rollback.
6. **Decision:** all failed/incomplete A–F cases and any new defect must be
   resolved and rechecked, results reviewed with the owner on PR #11, and
   explicit physical-TV acceptance obtained before merge or release. No
   forced uninstall, database wipe or quota-filling shortcut is acceptable.

Report device, runtime and package identifiers only as non-sensitive metadata;
record test ID, fixture hash and counts, preparation, repetitions, timing
boundaries, outcomes and remaining unknowns. Keep real-TV and host tables
separate. No screenshots, raw exception text, URLs, credentials or records.
