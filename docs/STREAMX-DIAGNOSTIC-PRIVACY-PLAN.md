# Diagnostic privacy and operation correlation plan

**Status: analysis only.** Release remains blocked; this is not approval to
implement, merge, sign, access a TV or perform destructive tests.

## Basis and evidence

- Working branch starts at `19c4eeedc47efc859d1d423fc7cd18102e75d7ad`,
  from main baseline `a7639109b4200877fd49b7601d0f489e5057f849`.
  The separately fetched, tested PR [#11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11)
  candidate `16763e1d39093d71160e6436fb23c2f99b4c85fe` was inspected
  directly; it is not the working-tree base. Source citations below refer
  to that candidate, not to line numbers on main.
- Owner-reported [TV evidence](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318):
  A 10/10; B UI 8/8 but scan incomplete at deadline; C sync failed; D
  incomplete; E reset failed; F blocked. Native `QuotaExceededError` was
  reported for append and maintenance/cleanup; cleanup reported 2250 removed
  records, successful lease release and cleanup pending. Reset reported
  `REPO_TRANSACTION_TIMEOUT` at 20039 ms with an uncertain outcome. Channels
  remained visible, but persistence and integrity were not established.
- The partial scan reported one generation, 5038 entries, 239 groups and
  7012668 estimated logical bytes. Native quota and physical usage remain
  unknown. JS ready was 5266 ms and consistency check 4412 ms. No
  `REPO_SYNC_BUSY` is confirmed by the evidence.
- These observations do **not** establish exact quota, transaction ordering,
  a causal chain, reset rollback or reset commit. No private playlist,
  credentials, screenshots, production data or device was accessed here.

## Confirmed source observations and hypotheses

Candidate links:
[settings](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/index.html#L66-L70),
[initialization](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/app.js#L502-L511),
[reports](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog-repository.js#L66-L71),
[reset](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog-repository.js#L1061-L1072),
[diagnostics and maintenance](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog-repository.js#L1219-L1248),
[metrics](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/performance-metrics.js#L8-L21).

1. **Confirmed:** initialization copies the saved playlist URL into the
   visible edit proxy. Credentials can appear in userinfo, path, query or
   fragment, not just in parameters named password or token.
2. **Confirmed:** sync and maintenance initialize a shared storage report;
   cleanup increments its removal counts. A successful reset does not create
   a new report. A failed reset instead replaces it with a new failed report,
   so its reset failure and previous cleanup counts are not proven to be in
   the same report. Busy/fenced reset rejections happen before reset reporting.
   The metrics panel combines the current storage report with separate
   session-wide metrics; its snapshot uses a fixed `session-1` label.
3. **Hypothesis:** an older report or session-wide last values could be
   mistaken for reset measurements, especially after a successful reset or
   when views are captured at different times. This source-level possibility
   does not establish that it happened on the TV, nor correlate the observed
   append, cleanup and reset events.
4. **Confirmed:** a read-write timeout can return `uncertain` while the native
   terminal event is outstanding; late outcomes and reconciliation are
   tracked separately ([adapter](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/idb-store.js#L132-L183)).
   Timeout, visible rows, cleanup counts and lease release do not independently
   prove the persisted catalog state.

## Proposed future UI behavior

Requires a separately reviewed implementation. Show only a fixed
“playlist address configured” indicator by default, including after startup,
sync, reset, settings reopen and cancellation; show a distinct empty state.
Do not attempt partial URL redaction: hosts and arbitrary path segments can
also be sensitive. Never use the mask as the underlying URL or sync input.
An explicit remote-OK edit action may temporarily expose the existing value
in the editor, with a clear privacy warning; cancel restores the previous
value, while save/sync retains existing validation and publication behavior.
Remask on blur, close, cancel and completion, including accessibility labels
and focus proxies. Test keyboard/remote focus, empty and unchanged values,
failed sync and reset retention; preserve stored source and no-autoplay
behavior. Editing necessarily exposes the value locally while active; no
claim of protection from observers or the TV keyboard is made.

## Proposed future diagnostic model

- Use bounded, in-memory, session-local numeric sequence IDs, independent of
  catalog IDs, URLs, lease tokens, user data and timestamps. Assign an ID to
  each attempted sync, maintenance and reset, including busy/fenced rejection,
  without changing existing ownership, fencing or callback behavior.
  Identify related cleanup and lease release as suboperations of their owner;
  never export the lease token. Label startup/scan and session aggregates
  separately, not as the latest reset.
- Record bounded start, callback and native-terminal times as elapsed
  milliseconds relative to the session start, plus durations and explicit
  missing/unknown values. Clock changes can invalidate ordering: retain
  sequence order and mark invalid times unknown, never infer causality from
  timestamps alone. Specify an allow-listed operation kind, phase, subphase,
  status and error code, numeric counts and separate original, cleanup and
  release outcomes. Do not mix values from different IDs.
- Model `running`, `rejected`, `completed`, `failed`, `cancelled` and
  `uncertain` distinctly. An uncertain callback is not a native terminal
  result: associate a later commit/abort with the same operation and report
  reconciliation separately as pending, verified or failed. Preserve the
  original callback outcome and first failure. If association or terminal
  event is unavailable, explicitly report unknown rather than guessing.
  In-flight or evicted records must never be reassigned to another operation.
- Keep a small fixed-size ring of operation records, state its capacity and
  eviction/partial-history status, and prevent stale callbacks from updating a
  newer record. Preserve frozen startup metrics and label session totals;
  report scans as incomplete/estimated when appropriate. No automatic reset,
  retry, import, persistence or additional storage writes for diagnostics.

## Safe export and validation proposal

Export only after explicit user action and review of a preview. Construct a
new versioned, bounded object from a strict field-by-field allow-list of
fixed enums and validated finite numeric/boolean values; unknown strings and
unexpected fields are omitted or replaced by a fixed `unknown`, never copied.
Exclude URL components, hostnames, catalog names/identities, search terms,
credentials, lease tokens, raw errors/messages/stacks, storage records and
device identifiers. Do not hash secrets or treat hashes as anonymization.
Use no network upload, automatic clipboard, background export or raw console
logging. If a safe local export mechanism is unavailable on Tizen 4.0, keep
the sanitized on-screen view and defer export rather than adding a permission.
Logical serialized-size estimates are not quota, physical usage or reclaimed
flash; label unknowns explicitly.

Future synthetic tests should cover credentials in all URL components, input
cancel/reopen and sync/reset retention, hostile strings at every export
boundary, no secret in rendered/accessible text or output, bounded eviction,
interleaved operations, busy/fenced rejection, stale callbacks, clock
regression, timeout followed by late commit/abort and reconciliation failure,
and incomplete scans. Use synthetic `.invalid` data only. Update existing
proxy expectations, retain existing storage/privacy regressions, and add
the approved phase's CI validation. No real URLs, credentials or screenshots.

Coordinate the design and review with PR #11 and the separate
[security audit PR #9](https://github.com/sinankoustar-debug/streamx-tizen/pull/9);
do not duplicate or publish its owner-withheld transport details. No network
policy, manifest, permission, schema or production changes are authorized by
this plan.

## Compatibility, acceptance and rollback

This document adds no runtime behavior or API. Any future implementation
must remain dependency-free, ES5 and compatible with the 2018 Tizen 4.0
target, using existing supported primitives or a verified fallback. Host
tests cannot establish native timing or TV behavior. Separately authorized
owner testing of a signed WGT on the physical TV is required for any later
implementation; no merge or release follows from this analysis. The
documentation-only rollback is removal of this file; source rollback cannot
restore data or establish a transaction outcome.
