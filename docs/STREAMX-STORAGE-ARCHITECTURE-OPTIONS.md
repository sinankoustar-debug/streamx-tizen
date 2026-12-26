# Catalog storage alternatives — analysis only

## Status and evidence

No architecture is selected. Release remains blocked; coordinate decisions and
evidence through [PR #11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11).
This analysis changes no production code, schema, manifest or permission and
authorizes no device access, signing, migration, deletion or release.

The working branch starts at main `a7639109b4200877fd49b7601d0f489e5057f849`
(plus the initial plan commit), **not** the tested hotfix. The baseline inspected
for this analysis is PR #11's
[`16763e1d39093d71160e6436fb23c2f99b4c85fe`](https://github.com/sinankoustar-debug/streamx-tizen/tree/16763e1d39093d71160e6436fb23c2f99b4c85fe)
on `hotfix/1.3.4-storage`; it was fetched and inspected without merging.
Links to source below refer to that exact commit, not the working tree.

The [owner's TV report](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318)
records A 10/10; B UI 8/8 but scan incomplete (deadline); C sync failed;
D incomplete; E reset failed; F blocked. Native `QuotaExceededError` appeared
in append and maintenance/cleanup. Cleanup reported 2,250 removed records,
successful lease release and cleanup pending. Reset returned
`REPO_TRANSACTION_TIMEOUT` after 20,039 ms with an uncertain outcome. Channels
were still visible; persisted state and integrity were not established. The
partial scan reported one generation, 5,038 entries, 239 groups and 7,012,668
estimated logical bytes. JS ready was 5,266 ms and the consistency check
4,412 ms. Native quota, physical use and reclamation are unknown. There is no
confirmed `REPO_SYNC_BUSY`. These observations do not establish an exact quota,
full scan, causal sequence, or that compaction, an index or any one write caused
the failures. Neither the timing nor the partial count establishes capacity.

### What the tested code establishes

* [Schema](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/idb-store.js#L48-L57):
  `catalogEntries` has a compound primary key and three indexes (`byType`,
  `byGroup`, unique `byIdentity`); `catalogMeta` has two indexes, and `appState`
  has none. An index entry exists only for a valid index key; counts below are
  structural maxima, not physical byte measurements.
* [Record encoding](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog.js#L12-L16)
  makes `stableId` from length-prefixed type, ID, URL, name, group and logo;
  [stored records](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog.js#L45-L59)
  also hold fields and derived search/group values. The identity index can
  therefore duplicate substantial key material, but native encoding and its
  physical cost have not been measured. Identity is private and URL-bearing.
* [Sync and publication](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/catalog-repository.js#L782-L885)
  stage in batches, validate and atomically publish the catalog/source pair.
  Active and, when retained, previous data are protected. Cleanup and staging
  can fail; a timeout is not proof of abort. The tested
  [transaction adapter](https://github.com/sinankoustar-debug/streamx-tizen/blob/16763e1d39093d71160e6436fb23c2f99b4c85fe/js/idb-store.js#L132-L180)
  fences writes after an uncertain outcome until the native terminal event.
* Storage diagnostics are logical estimates, not native IndexedDB bytes or a
  coherent snapshot. Reset is explicit and catalog-only; settings, stored source
  and independent resume history are not disposable space.

## Accounting model, not a capacity claim

Let `A`, `P`, `S` be the *native physical* cost of active, retained previous
and staged catalogs including their indexes; `O` be other app storage, `J` be
transient journal/copy/compaction cost and `R` be failed-stage/orphan cost.
At staging peak use `O + A + P + S + J + R`; `P` can be zero only after a
safe, explicitly defined retirement. After publication old active may become
previous; do not assume immediate physical reclamation. For logical estimates,
use analogous variables but **never add native overhead to a JSON estimate as
if it had been measured**. Multiple overlapping copies, index rebuilds and
failed cleanup can increase the peak. Actual `J`, `R`, physical use, shared
quota and free space require measurement and may not even be exposed.

For comparison only, suppose one catalog has 10 MB logical records plus an
assumed 4 MB native indexes/overhead, another is the same size, `O = 2 MB`,
`J = 3 MB`, `R = 0`, and no previous catalog is retained. The arithmetic
illustration is **33 MB**, not a prediction: `2 + 14 + 14 + 3`.
If a 14 MB previous copy is retained the same illustration becomes **47 MB**.
All components are invented, independent of the partial TV scan, and the
logical-to-native addition is only a hypothetical modeling assumption. Vary
record lengths, duplicate rate, change fraction, index costs and journal peak;
there is no evidence that these numbers or a particular multiplier apply to TV.

For the partial scan, at most 5,038 × 3 = 15,114 entry-index associations
and (239 + 1) × 2 = 480 metadata-index associations would be considered for the
reported groups and generation if all their index keys were valid. Additional
metadata may exist but was not established by that partial scan. Index
associations are not necessarily separate physical copies, and index sizes cannot
be inferred from these counts. Measure qualifying keys in synthetic probes.

## Options to compare, not recommendations

| Candidate | Illustrative peak and index consequences | Consistency, migration and principal uncertainty |
| --- | --- | --- |
| Compact IndexedDB records | `O + A + P + S_compact + J + R`; after a separately validated migration, replace `A`/`P` with compact equivalents. Dictionaries for repeated groups and omitting/recomputing search fields can reduce values; exact duplicate detection still needs a collision-safe identity. Fewer/shorter indexes save an **unknown** amount and may make paging/search more expensive. | Stage a new complete generation, validate every record and publish catalog/source in one transaction. Replacing the long identity with only a short hash risks collisions and changes duplicate/remap semantics; use collision verification or another exact scheme. Old and new data plus indexes coexist during migration; no guarantee it fits. |
| Incremental immutable updates | `O + A + P + D + M + J + R`: `D` is changed/new immutable content, `M` the new ordered membership/overlay and its indexes. For a synthetic 10% change, only `D` may approach 10% of content; `M`, reordered sequences, duplicate handling, deletions and indexes can still approach a full catalog. Worst case is full replacement **plus** overlay. | Never mutate objects visible through active or previous generations. Stage all changes and a complete manifest, validate references, then atomically switch the manifest/source pointer. Crash-safe reachability/GC must protect active, previous, staged and readers; interrupted GC and refcount errors can lose data. M3U sources may offer no stable IDs or reliable deltas; compare full parsed contents and account for reorder/duplicates. |
| Compressed chunks in IndexedDB | `O + A + P + C + X + I + J + R`: `C` is new compressed payload, `X` bounded rewrite/temporary chunks, `I` lookup and ordering indexes. Example **assumption**: 10 MB payload at 50% is 5 MB, plus independently measured metadata/indexes; incompressible input can grow. Rewriting a chunk needs old and new chunks until publication. | Index keys cannot query inside compressed values: retain compact external indexes or decompress bounded chunks for paging/search. Validate lengths, checksums and every decoded record; cap output and work per turn. ES5-compatible implementation, format, licensing, heap and TV CPU require separate verification; no built-in compression support is assumed. |
| Tizen filesystem catalog | `O + A_IDB + P_IDB + F_new + T + J + R`, including both backends while migrating, temp files `T`, and IDB metadata; use sum unless separate quota domains are **measured**. File indexes/offsets and integrity metadata add space; chunk replacement and incomplete files add peak cost. | Filesystem and IDB are not one transaction. Write immutable versioned files, close and verify all contents, then commit a small IDB pointer/source transaction. On restart validate pointer and files; incomplete files are not active. File rename, flush, power-loss durability and quota behavior must not be assumed atomic or durable. If a committed pointer can outlive its files, retain and validate a fallback pair and fail closed. |
| Hybrid IDB indexes + filesystem chunks | `O + A + P + F_new + I_new + T + J + R`; payload savings must exceed file/index/temporary overhead. Index rebuilds and two backends can have higher peak than compact IDB. | IDB queries remain bounded, but indexes must refer to the exact immutable file generation. Publish only after file close and validation and a transactional IDB index/manifest/source commit. Recovery must detect missing, truncated or mismatched files and indexes; cross-backend atomicity is not provided. Preserve old files and indexes through rollback and readers. |

Compression, compact records and deltas may be combined, but their savings
cannot be multiplied without measurements. Peak storage can be worse than steady
state, including when a delete or index update itself requires temporary space.
No option may delete the active catalog or automatically reset/reimport on quota.

## Common safety and migration requirements

* Preserve M3U/M3U Plus, all three areas, ordering, duplicates, group/title
  selection, series hierarchy, remote focus, search and playback. Startup must
  restore the last valid selection without autoplay. Keep the existing fast
  pre-view consistency check and full bounded 50-record audit afterward; validate
  each returned record and quarantine/invalidate corrupt active generations.
* Stage beside the active generation, under exclusive ownership; bound parsing,
  writes, validation, reads, decompression and cleanup, yielding to playback/UI.
  Verify all records, indexes, counts, duplicates and source pairing before the
  single logical publication. On confirmed pre-publication failure retain the
  old catalog/source. If publication outcome is uncertain, fence writes and
  reconcile persisted state before another mutation: a late commit can make
  the new pair active. Never infer rollback from timeout.
* A migration must be opt-in and separately approved. Keep old-format reader and
  complete old data until the new generation is validated and rollback is
  explicitly retired. A source revert alone cannot make an older binary read a
  new schema, restore deleted records or guarantee an installable downgrade.
  Specify a versioned reader, forward/reverse compatibility, disk peak and
  rollback procedure before implementation. If coexistence does not fit, fail
  safely; do not silently migrate in place or discard the active generation.
* Confirmed manual reset remains distinct: refuse while sync is active, safely
  stop AVPlay, clear catalog data only, retain source/settings/resume and do not
  automatically reimport. A future multi-backend reset requires its own
  crash-safe protocol and review, not a partial file/IDB delete.
* No URLs, identities, credentials, playlist content or provider-specific
  values in probes, logs or artifacts. Use synthetic data only. Keep the current
  app/package IDs, `tv-samsung`, Tizen 4.0 floor and existing privileges.

## Evidence needed before an architecture decision

First agree on a separate, owner-approved, non-production probe and safe cleanup;
this task performs none. Start on host synthetic datasets, then only with separate
authorization use an isolated probe on the target TV. Do not access or modify
the installed production catalog or use destructive reset as a measurement.

1. Generate deterministic synthetic playlists varying entry count, URL/name
   lengths, groups, duplicates, change fraction and reordering; never use real
   data. Report distributions and logical bytes separately from native estimates.
2. Measure each candidate's steady and peak storage, index and journal overhead
   **where the platform exposes them**, plus unexplained/unavailable values.
   Record write/delete/cleanup outcomes and reopening; do not equate reported
   deletes or logical bytes with physical reclamation or exact quota.
3. Inject quota errors, cancellation, timeout with late commit/abort, interrupted
   staging/publication/cleanup and lost/corrupt chunks. Check old/new pair,
   exclusive ownership, fallback, settings, resume, playback and reader safety.
   Simulated crashes do not prove power-loss durability.
4. Compare bounded read/write/decode CPU, peak heap, responsiveness, startup
   audit and remote navigation using the same synthetic workloads. Distinguish
   host models, native browser and owner-observed TV results; no host result is
   first-list or TV performance evidence.
5. Before any filesystem, compression, new privilege or schema proposal, verify
   the exact Tizen 4.0 TV API, permissions, encoding, file close/rename/durability
   semantics and quota interactions on documentation and the authorized probe.
   Document unknowns and explicit fallback; a later selection requires review.

Platform references: Samsung's
[W3C/HTML5 storage documentation](https://developer.samsung.com/smarttv/develop/api-references/w3chtml5-api-references.html)
lists IndexedDB and its `unlimitedstorage` privilege; this does not establish a
quota or justify changing the manifest. Samsung's
[file-operations guide](https://developer.samsung.com/smarttv/develop/guides/data-handling/managing-file-operations.html)
describes filesystem roots, file streams and read/write privileges; current
guide snippets are not verification of the exact API, privilege requirements
or file durability on the target 4.0 TV. A filesystem option could require a
separately approved manifest change. The
[IndexedDB specification](https://www.w3.org/TR/IndexedDB-2/) describes
transaction atomicity within a database; it does not provide a transaction
spanning IndexedDB and filesystem files. Documentation is not evidence that a
particular device has the proposed quota, file durability or compression API.

Rollback point for this analysis is removal of this document; the tested source
baseline remains `16763e1d39093d71160e6436fb23c2f99b4c85fe`. No rollback
claim is made for device data or a future migration. Physical-TV acceptance and
release remain blocked.
