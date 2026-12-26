# Isolated storage architecture comparison

**Status: exploratory host model, not an architecture selection or release
approval.** [PR #11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11)
remains release-blocked pending owner physical-TV acceptance. No migration,
automatic refresh, app schema, permissions, production behavior, signing, or TV
access is authorized by this report.

## Provenance and prior evidence

This branch's initial commit was `c7db113d95bb709e7b0d40b57bfba2e2407a56b8`,
whose actual parent/base was `a7639109b4200877fd49b7601d0f489e5057f849`
(`main`); it was **not** based on the tested 1.3.4 candidate. No dependency
branch was merged. Inspected candidate
[`16763e1d39093d71160e6436fb23c2f99b4c85fe`](https://github.com/sinankoustar-debug/streamx-tizen/commit/16763e1d39093d71160e6436fb23c2f99b4c85fe):
its `js/idb-store.js` has the same three stores and entry key paths used as
inspiration here, but includes uncertain-transaction fencing and late-outcome
handling absent from this simplified model. Its repository validates a staged
generation before publication and uses bounded startup audits. This is not a
benchmark of that candidate's code.

* [#11](https://github.com/sinankoustar-debug/streamx-tizen/pull/11): 1.3.4
  release candidate, still gated on physical TV acceptance.
* [#16](https://github.com/sinankoustar-debug/streamx-tizen/pull/16):
  isolated IDB probe. The
  [owner's TV evidence](https://github.com/sinankoustar-debug/streamx-tizen/pull/16#issuecomment-7650202061)
  reports 4,000 baseline rows / 3,154,370 logical bytes / 25,002 ms and
  10,000 unlimitedstorage rows / 7,721,476 logical bytes / 62,474 ms. Both
  probe databases were reset and verified empty. Different workloads do not
  establish a speedup, quota increase, root cause, or physical reclamation.
* [#17](https://github.com/sinankoustar-debug/streamx-tizen/pull/17) discusses
  storage alternatives without selecting one.
* [#18](https://github.com/sinankoustar-debug/streamx-tizen/pull/18) discusses
  diagnostic correlation and masking; this lab emits no record contents.
* [#19](https://github.com/sinankoustar-debug/streamx-tizen/pull/19) sets out
  benchmark reproducibility and release gates; native quota remains unknown.

## Reproduce

From the repository root, with Node and no installed dependencies:

```sh
node --test tests/storage-architecture/model.test.js
node --expose-gc tests/storage-architecture/benchmark.js
node --expose-internals -e "var a=require('internal/deps/acorn/acorn/dist/acorn'),f=require('fs'); ['tests/storage-architecture/model.js','tests/storage-architecture/benchmark.js'].forEach(function(p){a.parse(f.readFileSync(p,'utf8'),{ecmaVersion:5});console.log('ES5 PASS '+p);})"
```

The host parser command uses Node's internal Acorn, as does the repository's
existing ES5 check; it fails if the host no longer exposes it. The benchmark
prints JSON lines and does not persist fixtures. Three sequential repetitions,
forced GC before each when exposed, fixed order production/compact/hybrid,
and 2,000/10,000/50,000 records. No warmup, randomized order or confidence
interval; GC/JIT and host contention affect the ranges. Larger runs were not
made; 50k is the bounded maximum here. Environment: Linux
`7.0.0-1020-azure`, x86_64, Node `v24.22.1`, AMD EPYC 7763 64-Core Processor.
Synthetic `.invalid` URLs are not operational or private.

## What is actually modeled

The common fixture uses this branch's `catalog.encodeRecord` to make ordered
Live/Movies/Series records with actual production-derived group, search, and
collision-free, URL-bearing identity fields. Synthetic identities never appear
in output. One generation uses an offset to produce different records. Each
design preserves all fixture fields:

* **Production-shaped** retains those JSON records and counts modeled primary,
  type, group and identity composite keys. It is not the production repository:
  no group metadata, appState, IndexedDB transactions or native indexes.
* **Compact** stores positional arrays and dictionaries for types, groups and
  full stable IDs, with generation-local integer references and short modeled
  indexes. Interning compares full strings, not truncated hashes, so distinct
  values cannot collide; references are not stable across generations.
  Derived fields are reconstructed on read. The full identities are retained,
  not assumed free. Mapping an identity to its numeric reference efficiently
  would itself need a persisted lookup/index; its cost is **not** modeled.
* **Hybrid** stores serialized immutable 100-record chunk strings and a modeled
  per-row location key. The pointer is a single in-memory `{id, source}`
  assignment representing a proposed atomic IndexedDB publication transaction.
  Chunks are **not files**: there is no filesystem or IndexedDB I/O, flush,
  rename, permission, durability or cross-store synchronization. There is no
  group/search index for hybrid; all lookups read and scan all rows. Its key
  count represents an idealized location key, not a complete file offset index.

Measurements are JSON UTF-8 bytes: `payload` is the record array or sum of
chunk JSON; `dictionary` is the serialized dictionary arrays; `keys` is the
sum of serialized composite key arrays, including their JSON punctuation.
`total` sums these three, not a native database size. Two-generation peak is
the sum of separately sized old and new generations before cleanup; source
and pointer bytes, metadata, keys for dictionaries, IDB value copies, disk
blocks, write-ahead logs, transient buffers and free-space fragmentation are
excluded. Hybrid chunk manifests/offsets and file metadata are excluded.
The host retains extra objects and maps, so this is not heap or disk peak.

For comparison only, suppose native bookkeeping added **64 bytes per modeled
key** (an invented sensitivity parameter, not a measured Tizen constant).
At 50k this adds 12,800,000 bytes per generation for production or compact
(four keys/row), or 3,200,000 for hybrid (one key/row). Doubling the
parameter doubles these increments; adding a hypothetical 128 bytes per
hybrid chunk adds another 64,000 bytes for 500 chunks. These illustrative
numbers exclude dictionaries, metadata and real native index/value overhead,
and cannot predict quota or capacity.

## Logical bytes

| Rows | Model | Payload | Dictionary | Keys | Total | Two-generation peak |
|---:|---|---:|---:|---:|---:|---:|
| 2000 | production | 774384 | 0 | 350719 | 1125103 | 2239248 |
| 2000 | compact | 191836 | 179073 | 114890 | 485799 | 965009 |
| 2000 | hybrid | 191855 | 179073 | 26890 | 397818 | 789047 |
| 10000 | production | 3946511 | 0 | 1803646 | 5750157 | 11382688 |
| 10000 | compact | 994769 | 930672 | 592220 | 2517661 | 4965399 |
| 10000 | hybrid | 994868 | 930672 | 138890 | 2064430 | 4058937 |
| 50000 | production | 19777186 | 0 | 9151653 | 28928839 | 57740052 |
| 50000 | compact | 5062770 | 4652007 | 3138890 | 12853667 | 25637411 |
| 50000 | hybrid | 5063269 | 4652007 | 738890 | 10454166 | 20838409 |

For an illustrative 50k migration, the modeled old production generation
(28,811,213 bytes) plus the new compact or hybrid generation above is
41,664,880 or 39,265,379 bytes respectively, excluding the omissions above.
Never delete the old catalog to make space. Those totals are not quota bounds.

## Host timings

Milliseconds, median [minimum–maximum], three runs. Append encodes the whole
new generation in memory; verify is a full structural scan and seal; startup
only checks an in-memory pointer (not the production fast check or audit).
Group, substring search and series-title equality each decode and scan the
whole generation; no production paging, series index, season/episode sorting,
paint or first interactive list is measured. The search matches 0, 666 and 0
records for the 2k/10k/50k new generations; group and series counts are
67/17, 334/84 and 1667/417. Migration measures reading an already built
production-shaped source, encoding, verifying and publishing a new model;
rollback changes the modeled pointer while retaining the old generation;
cleanup deletes an in-memory reference, not physical storage.

| Rows | Model | Append | Verify | Startup | Group | Search | Series | Migration | Rollback | Cleanup |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2000 | production | 22.00 [20.44–22.50] | 1.55 [1.55–1.64] | 0.00 [0.00–0.10] | 0.22 [0.15–0.68] | 0.40 [0.34–0.69] | 0.24 [0.19–0.54] | 21.60 [21.41–27.59] | 0.00 [0.00–0.03] | 0.01 [0.01–0.08] |
| 2000 | compact | 10.12 [10.07–10.60] | 2.39 [2.38–5.96] | 0.01 [0.01–0.01] | 2.09 [1.88–2.52] | 2.23 [1.38–2.78] | 1.94 [1.24–2.14] | 10.04 [9.76–18.22] | 0.00 [0.00–0.00] | 0.01 [0.00–0.01] |
| 2000 | hybrid | 8.86 [8.33–8.90] | 3.38 [2.39–3.83] | 0.02 [0.01–0.02] | 3.29 [2.02–3.72] | 2.45 [1.98–5.70] | 2.21 [1.86–3.45] | 9.94 [9.06–17.93] | 0.00 [0.00–0.00] | 0.01 [0.01–0.01] |
| 10000 | production | 99.50 [99.49–101.51] | 8.80 [8.56–8.97] | 0.02 [0.02–0.03] | 1.27 [1.11–1.32] | 1.77 [1.54–2.20] | 0.93 [0.49–1.02] | 87.65 [86.23–88.89] | 0.00 [0.00–0.00] | 0.01 [0.01–0.01] |
| 10000 | compact | 69.21 [67.99–69.43] | 9.35 [9.25–9.60] | 0.01 [0.01–0.02] | 6.17 [5.93–7.21] | 7.97 [7.88–11.45] | 23.80 [23.06–25.64] | 58.55 [57.31–67.15] | 0.00 [0.00–0.00] | 0.01 [0.01–0.01] |
| 10000 | hybrid | 51.33 [49.47–51.84] | 12.59 [12.21–13.08] | 0.01 [0.01–0.01] | 8.49 [8.26–8.66] | 10.90 [10.27–11.51] | 24.85 [24.82–25.33] | 37.08 [37.03–37.61] | 0.00 [0.00–0.00] | 0.01 [0.01–0.01] |
| 50000 | production | 467.93 [464.28–475.73] | 36.84 [36.08–40.03] | 0.02 [0.01–0.02] | 3.97 [3.18–4.12] | 6.28 [5.73–9.42] | 2.65 [2.54–3.62] | 478.30 [477.92–507.18] | 0.00 [0.00–0.00] | 0.01 [0.01–0.01] |
| 50000 | compact | 300.25 [294.97–307.35] | 58.17 [55.44–65.02] | 0.02 [0.01–0.02] | 27.58 [26.71–35.26] | 79.39 [77.25–96.55] | 54.12 [53.76–65.18] | 269.64 [264.38–291.31] | 0.01 [0.00–0.04] | 0.01 [0.01–0.01] |
| 50000 | hybrid | 240.58 [235.09–241.86] | 68.96 [67.70–71.15] | 0.02 [0.01–0.02] | 65.52 [64.44–66.16] | 95.20 [93.65–96.66] | 67.67 [67.33–67.74] | 313.80 [277.13–314.17] | 0.01 [0.00–0.01] | 0.01 [0.01–0.01] |

These are not native indexed queries, real file operations, first-list timings,
or TV performance. They cannot rank the designs on a TV.

## Semantics, failure boundaries, and missing evidence

The 12 host tests compare every decoded fixture record and selected group,
search and series results, reject duplicates/incomplete/invalid rows, and
exercise special dictionary keys. They simulate interruption after a partial
append, a quota exception, aborted publication, reopen, successful publication,
rollback and cleanup while checking that the old catalog/source pair survives.
Quota is an artificial per-generation encoded-row/key counter, not native
quota; dictionaries may have partial additions after failure. The harness
discards failed staging explicitly. The single assignment models atomicity
rather than testing real transaction abort, power loss, partial file writes,
uncertain native completion, concurrent writers, corruption of otherwise
well-formed values, or a full startup audit. Validation is intentionally less
strict than production's `validateStored`; no cryptographic integrity proof
is implied. Fixtures do not cover all M3U/M3U Plus, duplicate ordinal, paging,
sorting, series hierarchy, or source restoration semantics. Those are mandatory
before a production proposal.

Candidate model and harness use ES5 syntax, checked as above; the Node harness
and its `require`, `process`, and `node:test` are **not TV runtime code**. The
model relies on this branch's existing ES5 catalog encoder. A future TV design
must separately verify every actual IndexedDB and Tizen filesystem API,
privilege, transaction/flush behavior and callback fallback on Tizen 4.0; this
model does not establish API compatibility. It must preserve per-record
validation, the bounded 50-object startup audit, safe playback and navigation,
and the active catalog/source atomic pair.

## Decision matrix and next experiment

| Criterion | Production-shaped | Compact IDB candidate | Hybrid candidate |
|---|---|---|---|
| Logical bytes in this fixture | Highest | Lower, lookup cost omitted | Lowest, file/offset costs omitted |
| Existing behavior | Closest schema; still simplified | New encoding and lookup required | New encoding, files, consistency protocol required |
| Publication/recovery | Existing app path, not tested here | Native transaction and old-version readers unproven | Cross-resource durability and orphan handling unproven |
| Lookup | Production indexes omitted here | Dictionary identity index uncosted | Full scans here; real index needed |
| Migration/rollback | Existing catalog already present | Two generations and reversible compatibility required | Same, plus safe file lifecycle and permissions |
| TV/API evidence | Existing bounded probe only | None | None |

No winner is selected. For owner review, propose a **separate**, synthetic,
isolated test application with its own identity and stores/files, not the
installed StreamX catalog: first confirm Tizen 4.0 filesystem API availability,
privileges and persistence semantics with a small fixed bound. Only after
explicit owner approval and a reviewed protocol, compare equivalent small
IDB/compact/chunk workloads, repeated append/read/verify/pointer publish and
controlled interruption/reopen. Keep an independent old generation and test
quota/error injection without filling device storage; stop on unexpected
errors, never reset the installed app, and clean only explicitly identified
probe data with confirmation. Record exact package/source, device and logical
bytes, elapsed distributions and failure outcomes; native quota and physical
reclamation remain unknown. A signed WGT and owner-run physical-TV testing are
separate gates, not performed here. Roll back this lab by reverting its isolated
files; that does not alter or restore any device data.
