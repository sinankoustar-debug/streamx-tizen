# Tizen 4.0 storage investigation — issue #12

**Release remains blocked.** Coordinate findings against
[PR #11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11);
this investigation neither changes nor approves that candidate.

## Source and scope

- Tested TV source, supplied by owner:
  `16763e1d39093d71160e6436fb23c2f99b4c85fe` (`hotfix/1.3.4-storage`).
- Investigation branch: `copilot/storage-failure-investigation`, starting from
  `main` at `a7639109b4200877fd49b7601d0f489e5057f849` (initial planning
  commit `7e74e1eeeb815d2ea02857654eda5608bc305137`).
- The tested commit was fetched and inspected without merging. Its
  `js/idb-store.js` schema and `js/catalog.js` record encoding are the read-only
  references for the synthetic shapes. This branch is **not** the tested hotfix.
- Changes are confined to `tests/tizen4-idb-probe/` and this document.
  Production code, manifest, schema, permissions and release version are
  unchanged. No production data, private configuration, TV/SDB, signing,
  credentials, screenshots or real playlists were accessed.

## Owner-supplied TV evidence (not independently reproduced)

| Package / observation | Supplied result |
| --- | --- |
| A | 10/10 |
| B | UI 8/8; storage scan incomplete at deadline |
| C | Sync failed |
| D | Incomplete |
| E | Reset failed |
| F | Blocked |
| Native storage failures | `QuotaExceededError` during append and maintenance/cleanup |
| Cleanup diagnostics | 2,250 removed records; lease release OK; cleanup pending true |
| Reset | `REPO_TRANSACTION_TIMEOUT`, 20,039 ms; outcome uncertain |
| Post-reset owner observation | Channels still visible; persistence/integrity not proven |
| Partial storage scan | 1 generation, 5,038 entries, 239 groups; 7,012,668 estimated logical bytes |
| Startup | JS ready 5,266 ms; consistency check 4,412 ms |

The scan is partial, not a complete count or a native quota measurement.
There is no confirmed `REPO_SYNC_BUSY` in the supplied screenshot evidence.
Visible channels do not establish which reset transaction committed or whether
the rows were re-read from disk. Do not infer an exact quota, flash use,
reclamation, or a causal ordering among these observations.

## Hypotheses and discriminating experiments

| Hypothesis, not a finding | Isolated comparison |
| --- | --- |
| Record payload plus compound indexes/generation overlap contributes to storage pressure | Fixed 768 / 1,400 / 4,096-byte records, one versus two generations, matched batches |
| IndexedDB mutation/maintenance may itself need space near a limit | Observe cleanup/delete and reset/clear errors separately after a bounded append failure; never auto-clean on error |
| Request errors or a deadline are mistaken for transaction rollback | Record `error`, `complete`, `abort`, timeout/abort-request and late terminal events; close/reopen and validate persisted contents |
| A storage privilege changes the isolated failure boundary | Matched independent baseline/unlimitedstorage packages; no production privilege proposal |
| Native operation latency rather than a proven deadlock explains an uncertain reset | Terminal timing and reopen verification, not timeout alone |

Neither a host model nor desktop Chromium can confirm these TV hypotheses.
The probe does not emulate the production lease, publication, UI, playback or
startup path; it isolates storage shapes and operations only.

## Isolation and compatibility

The existing package/app/widget identities remain unchanged and distinct:
baseline `Sx4bA1dP01.ProbeBaseline`, unlimitedstorage
`Sx4uA1dP02.ProbeUnlimited`. Only the latter isolated manifest already requests
`http://tizen.org/privilege/unlimitedstorage`; this task changes no manifest.
The legacy databases/tests remain untouched by the new screen. New database
names are hard-coded per variant:

- `tizen4-idb-probe-baseline-capacity-v1`
- `tizen4-idb-probe-unlimitedstorage-capacity-v1`

No database enumeration, `deleteDatabase`, network request, localStorage,
production script or external asset is used. The `.invalid` URL-bearing fields
are deterministic synthetic record content, never fetched or logged.
Diagnostics contain only fixed steps/events, counts, elapsed times and
allow-listed native names; no raw exceptions, keys, records or URLs.

The new database has three stores with the tested production key/index shapes:
`catalogMeta` (`key`), `catalogEntries` (`[catalogId, sequence]`) and `appState`
(`key`). Metadata has unique `byGroupOrder` on
`[catalogId, type, firstSequence]` and nonunique `byCatalog` on `catalogId`.
Entries have nonunique `byType` on `[catalogId, type, sequence]`, nonunique
`byGroup` on `[catalogId, type, groupId, sequence]`, and unique `byIdentity` on
`[catalogId, stableId]`. All fields in generated entries satisfy the production
encoder's derived-field contract. The 239 synthetic group slots are distributed
across Live TV, Movies and Series. Group/catalog metadata and the count journal
are updated atomically with each batch; the journal is probe-only, not a
production record-format change.

The implementation uses ES5, callbacks, timers, IDB-1 transactions, compound
keys/indexes, cursors and `IDBKeyRange.bound`, matching the existing Tizen 4.0
probe/adapter subset. No `getAll`, promises, workers, transaction `commit()`,
durability options, storage-quota API or new dependency is shipped.
Unsupported/missing IndexedDB fails closed. A desktop check does not certify
the 2018 TV implementation. Controls use basic block layout and focus outlines;
no new CSS feature is needed.

## Exact manual protocol (future separately authorized owner session)

This task does **not** build, sign, install, access the TV, or authorize a
device session. Use only the existing isolated build helper when separately
authorized; never use a production package or uninstall/clear StreamX.

1. Record source SHA, exact isolated package identity, runtime/device, variant,
   run ID, configuration and each final result as safe text. No screenshots or
   private data. Open the legacy probe and choose **Isolated bounded capacity
   experiments** (Baseline: reveal the legacy button panel first). Entering
   either screen performs no database operation.
2. Choose records/generation (100, 2,000, 10,000, 50,000), target record bytes
   (768, 1,400, 4,096), append/read/delete batch (50 or 250), and generations
   (1 or 2). Start with **100 / 768 / 50 / 1**.
   ASCII JSON entry lengths are within four bytes of the selected target.
   This is a deliberately synthetic profile, not real playlist sampling.
3. Press **Write permission** once, then **Append to selected bound**.
   Permission is consumed for one run; changes to configuration clear it.
   Appends use deterministic `g1` then `g2` keys; repeated identical runs stop
   at the selected count rather than growing indefinitely. Each committed
   batch reports cumulative committed rows. Writes stop at the first failure,
   cancellation or deadline; no automatic retry, cleanup, reset or fill loop.
4. Wait for the terminal outcome and automatic close/reopen verification.
   Each entry is reconstructed and compared in primary-key pages of at most
   the selected batch size. Verify exact generation counts, metadata,
   store/index shapes and index counts. Metadata is bounded at 480 records.
   Reported sizes include serialized entries, metadata and journal only;
   index/engine/physical overhead is unknown.
5. Arm writes and choose **Reopen and fully verify** independently, including
   after an owner-confirmed full app restart. Even verification writes and
   releases the probe-only ownership marker; it does not change catalog data.
   Verification never creates a missing
   database. Do not turn a missing database or malformed data into PASS by
   appending first.
6. Arm writes and choose **Write and intentionally abort**. It queues an
   entry mutation, metadata clear and journal deletion in one transaction, requires
   native `abort` (not `complete`), then reopens and verifies the previous
   committed state. This proves only explicit transaction abort behavior,
   not process-crash recovery.
7. For the two-generation profile, arm and choose **Cleanup g1**.
   It refuses without retained `g2`. It deletes `g1` in bounded tail batches,
   updating metadata/journal atomically so each intermediate committed
   generation remains contiguous. Reopen validation checks every surviving
   `g2` record unchanged. This is a maintenance-shape experiment, not the
   production cleanup implementation.
8. To reset only this capacity database, arm writes, explicitly choose
   **Confirm probe reset / exclusive recovery: YES**, then **Reset probe
   catalog and journal**. Clearing the two catalog stores and deleting the
   journal are one transaction; the ownership marker remains until verified
   release. Native terminal
   success must be followed by reopened empty-store/index verification.
   Neither legacy probe records nor any production database are touched.
   Reset does not automatically append.
9. **Abort current run** stays available. Back requests abort during a run;
   otherwise it focuses Return without changing data. Do not leave the screen
   during an unresolved mutation. A native abort/complete during cancellation
   may need explicit recovery before another operation. Save uncertain/failure
   evidence and stop on quota errors; do not automatically request cleanup.
10. For each new configuration, explicitly reset first; a populated database
    refuses an incompatible append profile. Repeat the same bounded matrix in
    the other isolated package, including 50 versus 250 batches. Increase
    counts only by a fresh conscious selection and arm action; record rejected
    configurations rather than silently reducing the bound. Stop on unexpected
    device behavior; never intentionally fill the TV's whole storage.

**Shared storage risk:** distinct package/database IDs do not guarantee
separate physical storage or quota. The probe may harm production availability
if device storage is already constrained. Do not start when free space is
unknown or low without separate owner risk acceptance and a recovery plan.
The logical cap is not a reservation or available-space check. Even the
100-record starting profile can encounter quota errors. On any quota error,
stop the session immediately, preserve evidence and do not fill or reset
production. Probe cleanup only targets the exact capacity database; it cannot
guarantee physical flash reclamation.

Hard caps: 100,000 total entries, 128 MiB logical budget with a conservative
2 MiB metadata reserve, 120 seconds per run, 15 seconds per transaction and
5 seconds terminal grace and 15 seconds per open/upgrade request. For example, 50,000 × 2 × 1,400 is rejected by the
logical budget. These are experiment safety limits, not measured native quota
or device-tuned performance targets. A deadline requests abort; if no native
terminal event arrives within grace, the outcome is **uncertain**, never
rollback/PASS. A timed-out or blocked open may not be cancellable: late upgrade
is aborted and late successful connections are closed; that screen rejects
new operations while its open is pending. No new batch starts from a late
callback. Run/cancel can take up to the terminal grace beyond the overall
deadline; post-cancel verification is not promised when the deadline is exhausted.

Every action first claims a durable probe-only owner marker transactionally.
Every subsequent transaction checks that marker before issuing work. It is
released only after native completion and full reopen verification; failures,
uncertainty and interrupted runs retain it. Other instances fail closed rather
than overlap. After preserving evidence and separately deciding it is safe to
continue, **close all other instances**, arm writes, explicitly confirm
**exclusive recovery**, and choose **Recover and verify**. Recovery atomically
claims the marker, reopens and verifies the committed catalog and indexes, then
releases it only after verified completion. Earlier owners can no longer issue
new transactions using their old marker. A pending native transaction may block
recovery; timeout is not proof of rollback. Recovery reports the current
consistent state, not whether an uncertain original operation committed.
Failed verification retains the marker; do not repair or reset to obtain PASS.
Restart alone does not clear an existing marker. An open that never returns
requires closing/restarting the probe before attempting recovery.

This coordination relies on native IndexedDB atomicity and serial transaction
ordering, and does not coordinate with the legacy probe or StreamX. Physical
Tizen behavior remains unverified. Only a single capacity instance is
recommended; recovery is not permission to run concurrent experiments.
The historical legacy experiments are not covered by the new capacity-screen
ownership protocol or its 100-row default; do not treat them as equivalent or
run them as part of this safety protocol.

The screen retains the latest 80 event rows and final aggregate counts,
not a full historical trace. Record each final result before starting the next
run. Native QuotaExceededError on delete/clear is recorded as its own failure;
it neither proves a quota size nor justifies production reset.

## Host validation and remaining gates

Focused reproducible command from the repository root:

```sh
node --expose-internals --test tests/tizen4-idb-probe/host.test.js
```

Initial host IDB-model run: **13/13 passed, 0 failures/skips**. Expanded suite
adds actual UI permission/confirmation/input tests and strict empty-state reset
verification. Tests cover
ES5/packaging, production-derived synthetic records, hard bounds, both variants,
one/two generations, 50/250 batches, append/cleanup/reset quota aborts,
corruption, read-only missing-database handling, cancellation and missing
terminal-event fencing. Model fault injection is not native quota evidence.

The existing validation workflow is unchanged because
ownership expressly excludes `.github/workflows`; the new focused test command
must be run explicitly alongside existing checks until separately authorized
CI wiring. No green CI or host result unblocks the release.

### Earlier desktop native IndexedDB protocol (`fde6570`)

Only the staged isolated capacity sources were served from `/tmp` over
localhost. Browser: Linux HeadlessChrome **158.0.0.0**. No WGT, Tizen privilege,
private source or production database was used.

- Screen startup: no database opened; locked append rejected. Arrow/Enter
  consciously armed a single run and appended 2,000 records at 1,400 bytes,
  batch 250, one generation. Automatic reopen verification passed:
  **2,841,236 logical bytes**, **615 ms** total observed.
- Direct native-core host harness, sequentially for both namespaces:
  2,000 records/generation, 768 bytes, batch 50, two generations; append,
  independent reopen verify, intentional abort, cleanup g1, reset,
  independent empty verify. All **12/12** operation outcomes verified.
  Baseline was explicitly reset from the preceding UI profile first.

| Operation | Baseline ms | Unlimited namespace ms | Logical bytes after operation |
| --- | ---: | ---: | ---: |
| Append 4,000 total | 931 | 957 | 3,154,370 |
| Independent verify | 361 | 380 | 3,154,370 |
| Intentional abort + verify | 739 | 731 | 3,154,370 |
| Cleanup g1 + verify | 1,210 | 1,206 | 1,577,234 |
| Reset + empty reopen verify | 192 | 190 | 0 |
| Independent empty verify | 1 | 1 | 0 |

These are single-run desktop storage observations including verification,
not first-list, startup, throughput, native quota or TV performance benchmarks.
Both namespaces share one host origin; this does **not** compare installed
baseline/unlimitedstorage packages or their permissions. No native quota
failure was induced. Synthetic host fault injection covers quota paths.

### Earlier automated host results (`fde6570`)

| Check | Exact result |
| --- | --- |
| `node --expose-internals --test tests/tizen4-idb-probe/host.test.js` | **16/16 pass**, 0 failures/skips |
| `node --test --test-concurrency=1 tests/*.test.js` | **584/584 pass**, 0 failures/skips |
| Existing isolated AVPlay host suite | **45/45 pass**, 0 failures/skips; **645/645 total host tests** |
| `node --check` for app, `js/*.js`, `scripts/*.js`, probe shared JS | All pass |
| Existing production ES5/inline startup checker | Pass, 21 inline markers |
| Probe ES5 / inline grammar and packaging-source checks | Pass in focused suite |
| Offline/privacy, Python project, release allow-list checks | All pass; no local private config access |
| Existing AVPlay probe validator / three isolated manifest XML parses | All pass |
| All six existing workflow benchmark invocations | Exit 0, synthetic host only |
| Isolated build helper `bash -n` / `git diff --check` | Pass |
| `node scripts/check-layout.js /usr/bin/chromium` | Blocked before assertions: Chromium `SIGABRT`, `No usable sandbox!`; no sandbox bypass attempted |
| Secret scanning of all nine changed files | No secrets detected |
| Independent read-only implementation review | No significant issues found |

Initial CodeQL analysis found one test-only case-sensitive HTML script matcher;
the host check was corrected to accept uppercase tags and whitespace. The final
committed rerun result is reported with the PR completion status.

CI evidence read through GitHub Actions: tested candidate PR run
**48894862868**, attempt 2, success for `16763e1`. Initial investigation PR run
**48952847994** was `action_required`, with **0 jobs**; failed-job log retrieval
confirmed no failed jobs. This is a delivery/approval gate, not a reproduced
build failure. No workflow permissions were altered or approval bypassed.
Local checks are not a claim that the investigation's latest CI ran.

### PR #16 safety follow-up validation

The prior PR head `fde6570299dc12689d2680e0e45840ba3fc9a069` passed
GitHub Actions run **48954254922**, attempt 2. That run does not validate
this follow-up. The new implementation has a 15-second open deadline,
late-callback containment, a persistent probe-database ownership marker,
explicit exclusive recovery, per-record index lookups, and a 100-row default.
Interrupted or failed operations do not automatically release ownership.

On Linux HeadlessChrome **158.0.0.0**, using only synthetic files served from
`/tmp`, both isolated namespaces passed **14/14** sequential native operations:
100 rows per generation, 768 bytes, 50-row batches, two generations; append,
reopen verify, intentional abort, cleanup, reset, empty verify and recovery.
Append verified 200 rows and **187,683 logical bytes**; cleanup verified one
generation and **93,890 logical bytes**; reset verified zero bytes. This is
neither a Tizen package nor a privilege comparison.

A separate native interruption check cancelled after a committed 50-row batch.
For each namespace a second core was rejected, then explicit recovery, verify
and probe-only reset succeeded. This does not simulate a hard crash or a
missing native terminal event; those paths are covered by host fault models.
An earlier native run exposed normal `AbortError` bubbling from an intentional
abort; the implementation and regression test were corrected and the native
matrix rerun successfully. No real quota failure was induced.

| Follow-up host check | Result |
| --- | --- |
| `node --expose-internals --test tests/tizen4-idb-probe/host.test.js` | **26/26 pass**, 0 failures/skips |
| `node --test --test-concurrency=1 tests/*.test.js` | **584/584 pass**, 0 failures/skips |
| Isolated AVPlay host suite | **45/45 pass**, 0 failures/skips; **655/655 total** |
| ES5 production and probe grammar, offline/privacy, Python project, release allow-list, AVPlay probe validation, manifest XML and helper syntax | Pass |
| Interrupted open/upgrade, late commit/abort, concurrent cores, corrupted records/journal/index lookups, quota abort and explicit recovery | Passed host fault-model tests; not TV proof |

These are checks on the main-based investigation branch, not the tested PR
#11 production candidate. Native missing-terminal events, real device storage
pressure, quota sharing, Tizen package lifecycle and physical Smart Remote
behavior remain untested. No WGT was built, installed or signed.

Physical TV gates still open: signed isolated-package compatibility, Smart
Remote gestures, actual quota failures, delete/clear latency, terminal delivery,
full restart persistence, privilege comparison and impact on shared device
resources. No TV result is claimed. The new capacity screen preserves the
existing legacy probe's behavior, including its prior unproven crash/resource
experiments.

Rollback: revert this investigation's probe/document changes to source
`7e74e1eeeb815d2ea02857654eda5608bc305137`; production is unchanged. A source
rollback does not reclaim flash, restore deleted probe records or change a
native quota. Any later probe removal must target only its exact isolated
package, under separate owner authorization.
