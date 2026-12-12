# Isolated compact IndexedDB investigation

This is an experimental synthetic-only lab, not a production architecture
approval. [PR #11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11)
remains release-blocked pending physical-TV acceptance. No production code,
schema, permissions, manifest, CI, or user data is changed. Hybrid storage is
deferred, not rejected permanently.

## Provenance

The actual starting commit of this work is
`bdc3ce734e3212cd8308d4eb78f4aa97869931bf`, whose parent is main
`a7639109b4200877fd49b7601d0f489e5057f849`. Neither dependency was merged.
[PR #21](https://github.com/sinankoustar-debug/streamx-tizen/pull/21) at
`a71d58b4428a2aaa49a164825ba07a2b7e269fe1` was a host in-memory model, not a
native database benchmark; its compact model omitted persisted identity lookup.
Its `static-validation` check succeeded. The tested candidate
`16763e1d39093d71160e6436fb23c2f99b4c85fe` was inspected without merging:
its IndexedDB adapter has three stores, compound type, group and identity
indexes, and fences mutations when a timed-out transaction has an uncertain
native outcome. The candidate is not the code under test here.

[PR #16](https://github.com/sinankoustar-debug/streamx-tizen/pull/16)'s
isolated protocol uses explicit one-run write permission, bounded batches and
deadlines, native terminal events, and close/reopen verification. Owner-reported
quota and timeout observations do not establish native capacity, root cause,
or physical reclamation. Its probe and the production catalog are not modified.

The production identity is a length-prefixed tuple plus a duplicate ordinal.
Search scans case-insensitive name and group substrings, and the series browser
builds a complete derived index before presenting titles, grouped by provider
group and title with separately sorted seasons and episodes. A title count or a
single indexed page is not proof of equivalent search or series behavior.

## Desktop-only prototype: incomplete

The native lab has separate production-shaped and compact stores with
type/group indexes, group metadata, generation markers, compact type/group and
identity dictionaries, and a persisted unique full-identity index. It checks
selected identity lookups including a duplicate and a missing identity after
reopen. The experiment records first type/group pages, full verification and
50-record audit batches. The safety experiment uses a separate database;
it tests synthetic publication and failures, not the benchmark stores.

Logical estimates count UTF-16 JSON lengths of every modeled value, primary
key, and secondary index key plus its associated primary key. They include
the prototype's group/type/identity dictionaries, generation markers and
metadata. These components are counted separately even when a primary key
also appears in its value. This is a reproducible logical accounting
convention, not native IndexedDB allocation, quota, physical storage or
flash reclamation. It is not a full accounting of the production schema or
application state. The compact synthetic fixture assigns identity references
and duplicate ordinals from fixture positions, rather than allocating them
through a general persisted lookup on insertion.

The search and hierarchy comparison covers the deterministic fixture and
selected adversarial oracle checks; it does not yet establish equivalent
behavior for arbitrary M3U/M3U Plus catalogs or all production paging and
navigation paths. The current lab is not a production implementation or
architecture approval, and must not be run on a TV. A reviewed, bounded,
separately packaged TV implementation remains a prerequisite.

The safety experiment's injected quota abort is not a native quota event or a
capacity measurement. Its two-connection ownership race is not a complete
lease implementation. A deliberately lost application acknowledgement is
not, by itself, proof that a native transaction outcome was uncertain.

The current native runner and safety scenarios have not been verified together
in Chromium. Three matched repetitions at each size and final-commit native
results are still required. The runner reports the unresolved native-outcome
experiment as a blocker and exits nonzero even if its benchmark runs finish.
If an actual native outcome remains unresolved, it stops immediately without
starting benchmark writes.

Reproduction command for the current desktop runner:

```sh
node tests/compact-idb-probe/host-run.js 2000 10000 50000
```

The host runner binds a loopback server and launches Chromium with
`--no-sandbox`; use it only in a suitably isolated disposable host environment.
It requires a Node version with a built-in `WebSocket` implementation.

The **earlier preliminary implementation**, not the current source, produced
one Linux x86_64, Node 24.22.1 and Chromium 158.0.8127.0 run with total
experiment times of 2,214 / 12,079 / 62,507 ms and
cleanup times of 2,151 / 11,722 / 59,895 ms for 2k / 10k / 50k respectively.
The two-generation serialized-value estimates were 3,599,768 / 18,134,264 /
91,926,572 bytes for the production-shaped arm and 2,599,500 / 13,137,808 /
67,159,136 bytes for compact, respectively. These omit native index costs
and are neither quota nor physical storage measurements.

These historical numbers used a different schema and accounting convention;
they are not comparable to the current source and are not medians or ranges.
Desktop timings are not first-list rendering, native quota, physical storage,
or TV measurements.

## Future TV protocol and safety gate

This proposal received an independent source review, which found the existing
lab does not implement its device bounds or safety gates. It is **not ready
for execution or an authorization for device testing**. No signing,
deployment or device access was performed. Before any owner-run session,
implement and independently review a separate small probe and its controls,
approve a separate isolated package identity and database, verify Tizen 4.0
API compatibility, and obtain explicit owner consent and a recovery plan.
Do not install over, reset, enumerate or access StreamX's production database.
Distinct databases or packages can still share physical storage.

Start with at most 100 synthetic records, one generation, batches of at most
50, a 120-second overall deadline, a 15-second transaction deadline and a
5-second terminal-event grace. Arm each write explicitly and consume the arm
on starting it; do not automatically
write, retry, fill storage, clean up, or increase the bound. Verify persisted
records after close/reopen and record only counts, timings, logical estimates,
safe error names and terminal outcomes. Test abort and publication only after
the basic run is independently reviewed. On quota, unexpected behavior,
deadline, or missing terminal event stop immediately; a timeout is not proof
of rollback. Never delete an active catalog to make space. Any cleanup must be
separately confirmed and limited to the exact isolated probe database; no
device cleanup implementation is provided here.
Do not infer quota, available space, or flash reclamation from logical bytes.

The first session must use a new reviewed app, widget and database identity,
distinct from both StreamX and the existing baseline and unlimited-storage
probes; verify the new probe database is empty before writing. Do not install
over an existing probe. Use no unlimited-storage privilege. The initial
allow-list is open/empty verification, one armed small write, and reopen/read
verification only. No schema-upgrade experiment, forced termination, cleanup,
or separate abort/publication experiment is authorized in that initial session.
The current 2k/10k/50k desktop lab has no TV-sized mode or one-run arming
and does not implement this protocol.

Desktop browser evidence is not Tizen evidence. No signed WGT or physical-TV
test has been performed. Source rollback is to revert the isolated lab and this
document; a source revert cannot restore device data.
