# StreamX 1.3.4 storage stability: root cause analysis

## Executive summary

**Analysis only; storage implementation requires separate approval.**
The four physical-TV failures are reported observations, not a complete
native error trace. Several application defects and diagnostic gaps are
confirmed below, but **the physical cause of the TV's quota and deletion
failures remains unverified**. A readable existing catalog is consistent
with failures in the separate write, cleanup and lease paths; it is not proof
that those paths have enough capacity or can complete.

The confirmed issues are:

1. Storage information has no immediate pending feedback or UI deadline and
   scans the entire catalog in one transaction.
2. Transaction timeout requests an abort but cannot complete a callback when
   the native terminal event is missing. A later timeout can also overwrite
   an earlier quota reason. Pending repository ownership then blocks writes
   even after the persistent lease expires.
3. The repository reset API cancels an active sync instead of refusing it.
   The current UI guards this case; it is not a proven cause of the TV reset
   failure.
4. Preflight can continue after failed cleanup, retaining an extra generation.
   A successful import returns a cleanup warning but diagnostics report
   `complete / OK / cleanupIncomplete=false`.
5. Native error identity and preflight suboperation are lost, preventing an
   accurate explanation of the reported failures.

Failed lease release was also reproduced: the committed catalog remains
readable while a subsequent mutation reports `REPO_SYNC_BUSY`. This is a
safe fencing response to a retained live lease, not evidence that ordinary
release leaks locks. Missing terminal events and native release failures on
the TV remain hypotheses.

## Baseline, authorization and scope

- Repository: `sinankoustar-debug/streamx-tizen`.
- Verified source and branch baseline:
  `a7639109b4200877fd49b7601d0f489e5057f849`, `main`.
- [Main validation run 48870079454](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48870079454):
  attempt 2, `success`, all 23 reported steps successful. The original
  `action_required` was resolved by a manual rerun; its cause is unknown.
- `hotfix/1.3.4-storage` was created from that exact baseline and pushed with
  upstream tracking before analysis. The working tree was initially clean.
  `main`, `ui-redesign`, `tv-redesign` and the chore branch were preserved.
- Read completely: [AGENTS.md](../AGENTS.md),
  [repository workflow](STREAMX-REPOSITORY-WORKFLOW.md),
  [architecture plan](STREAMX-PERFORMANCE-PLAN.md),
  [1.3.3 release](STREAMX-1.3.3-RELEASE.md),
  [1.3.3 TV acceptance](STREAMX-1.3.3-TV-ACCEPTANCE.md),
  [1.3.4 plan](STREAMX-1.3.4-STORAGE-HOTFIX-PLAN.md) and
  [1.3.5 plan](STREAMX-1.3.5-CATALOG-PERFORMANCE-PLAN.md).

Only this document is included in the analysis commit. Production source,
tests, schema, manifest, version, CI and dependencies were not changed.
No private playlist configuration or real provider data was accessed.
No WGT, TV, SDB, 1.3.5 implementation or Phase 3 work was performed.

All source references below refer to the baseline above; line numbers are
unchanged by this documentation-only commit.

## Physical-TV evidence and its limits

The [owner record](STREAMX-1.3.3-TV-ACCEPTANCE.md#owner-observations) reports:
the existing catalog loads; most functionality works; Series is slow;
`REPO_QUOTA` occurs during preparation/preflight; catalog deletion reports
`REPO_STORAGE_FAILED`; a storage operation reports `REPO_SYNC_BUSY`; and
storage information gives no visible feedback. The panel reportedly shows
incomplete cleanup and one removed generation; the apparent 3,040 removed
records are uncertain screenshot evidence.

The exact sequence, native exception names, request/transaction events,
store sizes, lease ownership and elapsed times are unavailable. Do not
infer that all messages came from one operation, that a timeout occurred,
or that the TV has a particular quota. Host validation is not TV acceptance.

## Source trace and confirmed findings

### A. `REPO_QUOTA`: preflight performs writes, not a capacity check

[`sync`, lines 735-767](../js/catalog-repository.js#L735-L767), runs:
`init -> acquire -> active/full validation -> retirePrevious ->
cleanupOwned -> stage`, before download. Acquisition writes `syncLease`
([540-547](../js/catalog-repository.js#L540-L547)); owner validation uses
readwrite transactions and renews that lease
([75-81](../js/catalog-repository.js#L75-L81),
[150-155](../js/catalog-repository.js#L150-L155)).
Retirement atomically detaches the previous pointer, then bounded cleanup
and staging also write metadata/app state.

Consequently, a quota exception on a small lease or metadata write can
produce a preflight error with **zero download requests**. This was reproduced
at acquisition and at the first lease renewal during active validation.
It does not establish why a TV write raised that exception.

[`safeError`, adapter lines 12-18](../js/idb-store.js#L12-L18), correctly
maps native `QuotaExceededError` to `REPO_QUOTA`, but returns a new generic
`Error` carrying only a safe code. `UnknownError`, `AbortError`,
`TransactionInactiveError` and `InvalidStateError` collapse to
`REPO_STORAGE_FAILED` at the default request/synchronous error boundary.
Transaction-only errors can instead become `REPO_TRANSACTION_ABORTED` or
`REPO_TRANSACTION_FAILED`; these codes do not preserve native identity.

[`fail`, lines 98-121](../js/catalog-repository.js#L98-L121), records only
the coarse progress phase. Before download that is `preflight`, covering all
the operations above. It also waits for cleanup and release before delivering
the original error. Its `cleanupIncomplete` includes failures during cleanup
or release, not necessarily failure to remove actual staged rows.

**Confirmed gap:** missing sanitized native name, exact operation and failure
subphase. The UI wording
([app.js:136-144](../app.js#L136-L144)) says insufficient space for the new
catalog even when no new entries were written. Preserve the safe code, but
do not describe it as measured physical capacity.

### B. Cleanup can retain three generations and underreport failure

[`retirePrevious`, 548-559](../js/catalog-repository.js#L548-L559), protects
the fully checked active pair while detaching its older recovery pointer.
[`removeGeneration`, 826-858](../js/catalog-repository.js#L826-L858),
rechecks active, previous and lease-stage protection in each transaction
and deletes at most 250 rows. Metadata is removed after entries/groups.
[`cleanupOwned`, 859-910](../js/catalog-repository.js#L859-L910), also
finds orphan rows whose generation metadata is absent.

However, [sync lines 758-764](../js/catalog-repository.js#L758-L764) treats
cleanup errors other than cancellation, lease loss and version change as
a warning and proceeds to staging. Injected quota on deletion after two
successful imports allowed a third import to publish, with **three retained
entry generations** and `REPO_CLEANUP_INCOMPLETE` in the result.
The diagnostic getter nevertheless returned `cleanupIncomplete=false`,
`phase=complete`, `code=OK`
([806-811](../js/catalog-repository.js#L806-L811),
[1062](../js/catalog-repository.js#L1062)).

**Confirmed reporting defect and capacity-risk path:** cleanup failure can
negate the intended active-plus-staging storage bound. Continuing may be
intentional best-effort behavior, but must not be reported as clean.
Whether all such errors should stop preflight is an implementation decision
for review, not a blanket claim that every warning currently loses data.
The active catalog was not deleted in these reproductions.

### C. `REPO_STORAGE_FAILED` during reset: atomic rollback works; cause unknown

[`resetCatalog`, 977-1039](../js/catalog-repository.js#L977-L1039), uses one
readwrite transaction over the three existing stores. It validates and retains
the source in `resetSource`, sets `bootstrap.attempted=true`, removes active,
lease and quarantine state, clears catalog metadata/entries and verifies
the resulting state. Other app-state settings/navigation are not cleared.
Independent resume storage is outside this transaction.

Requests following asynchronous work are enqueued inside native request
callbacks. No promise/timer gap was found within the clear/verify transaction.
There is no source evidence that reset inherently requires an inactive
transaction. Both model and native Chrome tests confirmed full rollback on
an injected `UnknownError`; native Chrome also completed normal reset with
the source retained.

The [UI, app.js:353-380](../app.js#L353-L380), requires confirmation,
rejects startup/sync/Xtream activity, suspends VOD and waits for safe AVPlay
stop before reset. Its 30-second stop wait does not bound the subsequent
repository transaction callback. Native I/O, clear/commit failure, excessive
transaction duration or lost terminal events could explain the TV message,
but none is identified by the generic code.

**Confirmed API contract defect:** reset checks `resetting`, but calls
`cancel(op)` when a repository operation exists (lines 978-990). A direct
reset during a held download cancelled the sync, deleted the old catalog and
ignored the late download response. The existing UI concurrency test never
calls this API in that state; it does not establish repository-level refusal.
Do not remove the UI guard or reset automatically after quota.

### D. `REPO_SYNC_BUSY`: two independent forms of ownership

[`sync` local gate, 741-745](../js/catalog-repository.js#L741-L745),
[`cleanup` gate, 1063-1067](../js/catalog-repository.js#L1063-L1067), and
the reset flag reject overlapping local operations. Acquisition also rejects
any unexpired persistent `syncLease`; defaults are 120 seconds for the lease,
60 seconds for download and 15 seconds for an adapter transaction.

Renewal requires the same token and a live lease. Release
([91-97](../js/catalog-repository.js#L91-L97)) deletes only a matching
owner's lease. Failed staging cleanup uses a separate capability under the
same token, then release. Late publication/cancellation callbacks are fenced
by owner state. These safeguards must remain.

Injecting a release-delete `UnknownError` after publication returned
`REPO_LEASE_RELEASE_FAILED`; the next cleanup returned `REPO_SYNC_BUSY`.
The committed catalog remained readable; after removing the injection and
advancing the test clock past expiry, cleanup succeeded.

**Confirmed reproducible failure path, not a proven unconditional leak:**
release can fail in storage and leave a lease. Legitimate concurrency or
process restart before expiry can also explain busy. Expiry permits a new
owner on another/new instance, but cannot clear a stranded local `op`.

### E. Timeout is not a callback-completion guarantee

[`idb-store.js:99-135`](../js/idb-store.js#L99-L135) schedules timeout
to call `abort(REPO_TRANSACTION_TIMEOUT)`. Abort catches native exceptions
but does not call `finish`. Completion still requires `onabort`/`oncomplete`.
There is no second watchdog. Each abort also overwrites `reason`.

Controlled injection suppressed the acquisition transaction's abort event
after a quota request failure. After 60 ms with a 20-ms timeout, the sync
callback count was zero. Advancing the logical clock beyond lease expiry
still left same-instance cleanup busy. Delivering the held abort event
finally reported **timeout instead of the first quota reason**, completed once,
and allowed cleanup.

**Confirmed conditional liveness and error-precedence defects:** these occur
under missing/delayed events; such events have not been demonstrated on Tizen.
The model emitted an abort internally; only adapter delivery was suppressed.
This is not evidence of a native uncommitted transaction surviving abort.

Simply calling a success/failure callback and clearing ownership on timeout
would be unsafe: native outcome may still be unknown. Expose a bounded error
to the UI while fencing further mutation until connection/transaction outcome
and the persisted catalog/lease are reconciled. Preserve the first failure,
record timeout separately, and ignore stale callbacks after reconciliation.
Never interpret timeout as a rollback or release proof.

Open timeout handling is different
([adapter 52-98](../js/idb-store.js#L52-L98)): it delivers an error, retains
`pendingOpen`, rejects accumulating retries and closes a late unused connection.
Existing blocked/open tests pass; bypassing that protection is not a fix.

### F. Storage information: confirmed no-pending-feedback path

[`app.js:381-383`](../app.js#L381-L383) changes status only after
`repository.storageInfo` calls back. There is no pending text, spinner,
disabled button, deduplication, action token or independent UI deadline.
A delayed callback injection left text unchanged and the button enabled
for 50 ms; the eventual callback produced the expected summary.
A callback that never arrives would leave that action without feedback.

[`storageInfo`, 1040-1058](../js/catalog-repository.js#L1040-L1058), counts
entries and walks **all** entry and metadata records with `JSON.stringify`
inside one readonly transaction. A 2,000-entry fixture visited 2,121 records
in one transaction (121 metadata records). It is not bounded by the 50-object
startup audit or UI row limits. Multiple requests may queue long overlapping
diagnostics; no callback necessarily occurs before the transaction finishes.
Native transaction scope can delay overlapping write transactions.

This proves unbounded total work per transaction, not TV blocking duration
or a particular peak RAM value. JSON lengths multiplied by two are logical
serialized-size estimates; they exclude indexes, journaling, storage overhead
and physical flash reclamation.

The result is written to shared status text, not a dedicated visible panel.
[`index.html:82-87`](../index.html#L82-L87) places it below other Settings
controls; off-screen text or later status overwrites are additional hypotheses,
not reproduced layout defects in this analysis.

## Reproduction results and method

Executed against unchanged public modules on Linux / Node.js 26.13.0.
Fixtures used the existing synthetic generator and `.invalid` URLs; no
network download or provider access was needed. Ten isolated assertion tests
were stored outside the repository. All **10/10 passed**, meaning the baseline
exhibited the specified behavior, not that fixes have been implemented.

| ID | Controlled experiment | Observed result |
| --- | --- | --- |
| R1 | 2,000-entry catalog; quota on `appState.put(syncLease)` | `REPO_QUOTA`, no download, active/source retained, `preflight`, native name lost; cleanup marked incomplete although zero rows removed. |
| R2 | Quota on the second lease put (first validation renewal) | `REPO_QUOTA`, active retained; still only `preflight`. |
| R3 | Imports of 2,000 then 2,001; quota on entry deletion during next preflight; import 2,002 | Successful publication with cleanup warning; three generations retained; diagnostics incorrectly clean. |
| R4 | `UnknownError` on `catalogEntries.clear` | `REPO_STORAGE_FAILED`; all three stores byte-equivalent in the model before/after failure. |
| R5 | Hold sync download callback; invoke repository reset directly | Sync cancelled; reset succeeds; active absent; late response cannot republish. |
| R6 | `UnknownError` on matching lease delete after successful publication | Release warning; next cleanup busy; read works; cleanup works after expiry without injection. |
| R7 | Storage information on 2,000 entries | One transaction; 2,121 cursor records; complete accurate logical summary. |
| R8 | Delay only the storageInfo callback after app startup | No immediate or 50-ms pending status; button enabled; eventual completion updates status. |
| R9 | Suppress abort delivery after quota; 20-ms adapter timeout | No callback after 60 ms; local busy beyond lease expiry; late abort reports timeout, once. |
| R10 | Map five controlled native names with `safeError` | Quota preserved as safe code; four non-quota names collapse; returned native name is `Error`. |

Four additional checks passed in **native IndexedDB on Chrome
158.0.8127.88**, using a new temporary browser profile and only the public
catalog/parser/adapter/repository modules: 20-entry sync and storageInfo;
synchronous injected `UnknownError` on clear with old-pair rollback;
controlled `api.fail(QuotaExceededError)` yielding `REPO_QUOTA`; normal
atomic reset with zero entries and source retained. The temporary profile
was removed. No Tizen or physical quota exhaustion is established.

Initial `--dump-dom` attempts could not await IndexedDB completion reliably;
the final native check awaited the result through a localhost browser debugging
connection with real wall-clock execution, not accelerated virtual-time evidence.

### How to repeat the model experiments

Use `tests/helpers/idb-model.js` and existing `makePlaylist` with
`Repo.create({indexedDB:db,keyRange:db.keyRange})`.
The following minimal setup is sufficient; run from the repository root:

```javascript
const Repo = require('./js/catalog-repository');
const {model} = require('./tests/helpers/idb-model');
const make = require('./scripts/generate-synthetic-playlist').makePlaylist;
const db = model();
const repo = Repo.create({indexedDB: db, keyRange: db.keyRange});
const call = (name, ...args) => new Promise((resolve, reject) =>
  repo[name](...args, (e, v) => e ? reject(e) : resolve(v)));
const input = n => ({
  sourceUrl: 'https://streamx-test.invalid/rca', text: make(n)
});
```

Seed with `await call('sync', input(2000))`; then use `db.onRequest` to return
the exact native error name for the store/method/key in R1-R4/R6. Reset the
hook to `null` before reading the active state or retrying. R2 increments a
counter only for `method==='put' && key==='syncLease'`. R3 seeds two imports,
faults `store==='catalogEntries' && method==='delete'`, then checks
`result.warning`, distinct catalog IDs in `db.inspect(Repo.DATABASE_NAME,
'catalogEntries')`, and `repo.getStorageDiagnostics()`.

For R5 hold `load(cb)` without answering it, attach the sync rejection
handler immediately, wait until `cb` exists, reset, then deliver the late text.
For R6 inject `now:()=>clock`, fail release deletion, clear the fault and
advance `clock` by 120,001 ms. For R7 compare transaction and cursor metrics.
For R8 use `tests/helpers/app-model.harness({db})`, await `settle()`, open
Settings, replace only `h.repo.storageInfo` with a callback holder, activate
the button and compare status before/after; restore and deliver the original
result. Close the harness and repository.

For R9 wrap the model connection's `transaction` for just the next
acquisition transaction: capture the assigned `onabort` handler with a
property setter and make its getter return `null`. Fault the lease put,
set adapter timeout to 20 ms, and check pending callback/local cleanup
after 60 ms and logical expiry. Clear the fault, invoke the captured handler
and assert one timeout callback and successful subsequent cleanup. This
explicitly simulates missing event delivery; do not modify the shared helper
or treat the hook as native Tizen behavior.

## Existing regressions and missing coverage

The smallest combined storage/startup regression run passed **169/169**,
zero failures/skips:

```sh
node --test --test-concurrency=1 \
  tests/repository.test.js tests/offline-app.test.js \
  tests/phase2-final-fixes.test.js tests/phase2-132.test.js
```

Existing evidence includes request quotas and publication rollback,
duplicate operations, timeout/late downloads, version change, lease takeover
([repository tests:113-209](../tests/repository.test.js#L113-L209));
bounded cleanup, orphan data and interrupted synthetic generations
([final-fixes tests:24-45](../tests/phase2-final-fixes.test.js#L24-L45));
reset rollback/source/bootstrap retention and serialized diagnostics
([phase2-132:115-134](../tests/phase2-132.test.js#L115-L134)); and UI reset
refusal/AVPlay stop ([223-233](../tests/phase2-132.test.js#L223-L233)).
The helper explicitly identifies itself as a model, not crash simulation.

Future focused regressions must add:

- Adapter first-error precedence, delayed/missing abort and complete events,
  abort throwing, stuck request/connection, exactly-once notification and
  fail-closed reconciliation. Include delayed commit with timeout so a valid
  committed pair is not falsely described as rolled back.
- Quota/error injection at acquisition, validation renewal, retirement,
  generation scans/deletes, staging, seal, publication, failed-stage cleanup
  and release. Record correct suboperation and retain the active/source pair.
- Cleanup-warning flag accuracy; no hidden accumulation of a third generation.
  Test the reviewed stop/continue policy without deleting active data.
- Same-instance and second-connection contention, expiry, failed release and
  stale callbacks. A timeout must not clear a different owner's lease.
- Repository-level reset refusal during sync/cleanup, not only the UI guard.
  All source/settings/navigation/resume preservation and clear/verify abort
  cases remain; concurrent reset attempts must complete deterministically.
- Immediate diagnostics feedback, no duplicate scan, success/error/timeout,
  late result after Settings closure or catalog change, visible/reachable
  status, bounded sections and yield to playback/navigation. Do not report
  mixed-generation totals as one coherent snapshot.

No tests were added to the production tree during this analysis. Preserve
the existing full CI suite for implementation; green baseline tests do not
cover the newly reproduced defects automatically.

Production ES5 (including 21 inline startup markers), offline/privacy
structure, Python project validation and the 21-public-file release allow-list
also passed. The analysis's relative file/line references and scoped
`git diff --check` were checked before publication.

## Previous Tizen 4.0 storage evidence

[Phase-1 step-0 report](PHASE-1-STEP-0-REPORT.md#3-ergebnisse-der-neun-baseline-tests)
records the original 9/9 isolated baseline tests on the 2018 TV without
`unlimitedstorage`: opening, index/cursor access, 2,000/10,000/50,000 writes
in 250-record transactions, explicit abort rollback, upgrade and a restart
marker. Separate complete validations covered 62,000 records across those
three datasets; app-update retention and Baseline 1.1.2 `onblocked` were
confirmed. The 50,000-row write took 28,890 ms in total across 200 transactions,
not one transaction or a demonstrated production capacity.

No actual quota exhaustion, maximum capacity, native database/RAM size,
hard process termination or crash recovery was proved. UnlimitedStorage
and resource comparisons were skipped. Different database/app namespaces
and synthetic record shapes prevent a capacity inference for StreamX.
The [existing quota analysis](PHASE-2-QUOTA-ANALYSIS.md) likewise distinguishes
logical deletion from flash reclamation. Do not resume the isolated probe,
add a privilege, uninstall the app or weaken catalog validation on this evidence.

## Unverified device-specific hypotheses

| Hypothesis | What would distinguish it safely |
| --- | --- |
| Genuine native quota/capacity pressure, including index/journal overhead or delayed reclamation | Sanitized native name, exact failing operation, record counts and timing on an approved device session; no deliberate exhaustion or invented free-space estimate. |
| Native clear/commit I/O failure or unusually long reset | Error/event sequence and elapsed operation/transaction time, retaining the confirmed catalog/source state. |
| Delayed or missing terminal callbacks | Observe request error, abort request and actual terminal events separately; the injection shows consequences, not occurrence on TV. |
| Live lease from another operation, prior process or failed release | Sanitized owner relationship and expiry/phase, not raw token; successful reads alone cannot disprove it. |
| Long full diagnostics scan, queued requests or off-screen/overwritten shared status | Immediate UI pending state plus bounded diagnostic timings and owner-run visibility/input checks. |

These can coexist. No single causal chain from quota to reset failure to
busy is established. Ordinary catalog reads being successful is expected
when mutations are fenced or failing.

## Recommended implementation order

1. **Sanitized observability and immediate diagnostics feedback.** Keep fixed
   safe error codes; add allow-listed native names, operation/store/subphase,
   elapsed time and aggregate counts. Distinguish original failure from
   cleanup/release failure. Never log records, URLs, provider identities,
   raw exceptions/messages/stacks or tokens. Show pending state at once,
   deduplicate the action and surface explicit completion or bounded error.
2. **Adapter liveness and repository reconciliation.** Preserve the first
   failure, detect missing terminal events, notify without pretending the
   transaction rolled back, and keep writes fenced until outcome and lease
   are reconciled. Test every late-callback/commit case before unlocking.
3. **Lease and preflight cleanup stability.** Track all failure suboperations
   and cleanup warnings accurately. Review stopping preflight on cleanup
   quota/I/O failure to avoid adding a generation; retain the validated
   active pair and protected ownership checks. Never delete active data to
   make an import fit.
4. **Repository reset refusal and unchanged atomicity.** Reject active
   operations directly. Preserve the single atomic clear/verify transaction
   and explicit AVPlay-safe UI flow unless independent review approves a
   crash-safe alternative. Do not split reset into independently committed
   deletes or clear source/settings/resume.
5. **Bounded storage information.** Cursor batches in fresh transactions with
   timer yields, generation/change fencing, cancellation and an overall
   deadline, or a clearly labeled metadata-based estimate. Keep accuracy
   semantics explicit; do not use the 1.3.5 UI page-size work as a shortcut.
6. **Full validation and separate owner acceptance.** Run all CI/host checks,
   then separately authorize a signed update and integrated TV tests. Test
   reset only with owner consent and a recorded baseline; preserve the
   existing catalog for other testing. Do not begin 1.3.5 until 1.3.4 storage
   acceptance; Phase 3 remains excluded.

## Compatibility, data integrity, risks and rollback

Implementation must remain dependency-free ES5 and use the Tizen 4.0-tested
IndexedDB callback/cursor subset. New host-only test syntax is not permission
to introduce promises/async syntax into production. Do not assume support
for `IDBTransaction.commit`, durability options, quota APIs, workers or
`getAll`; preserve feature-checked fallbacks and the 50-object startup audit.
Keep application/package identity, manifest and schema unchanged.

Native transaction completion is the publication authority. Staging must
remain separate; complete metadata, active pointer, committed URL and
selection mapping must remain atomic. Preflight retirement intentionally
removes an older rollback pair only after full active validation; interrupted
cleanup can leave recoverable debris, not permission to delete active rows.
Reset abort must retain the old catalog and source; reset success intentionally
removes catalog contents and cannot be undone by reverting source.

Main risks are incorrectly unlocking an uncertain native write, stale callback
publication, masking a cleanup/release failure, losing a coherent diagnostic
snapshot across batches, and falsely inferring TV capacity from host results.
Retain crash/physical durability as unverified: the old probe and these tests
do not establish power-loss recovery.

For this analysis, rollback is a reviewed revert of the documentation commit,
not a force push or branch reset. The future implementation rollback baseline
is `a7639109b4200877fd49b7601d0f489e5057f849`; revert new fixes with reviewed
forward commits while preserving identity and data. The historical 1.3.3
source `a3ed4910ca48ca7fd50b38638468c63dbfb750c3` is not a storage-stable
acceptance claim. A source rollback cannot recover a successfully deleted
catalog, undo a confirmed publication, guarantee an install downgrade or
restore physical flash space. Signing and deployment require separate approval.
