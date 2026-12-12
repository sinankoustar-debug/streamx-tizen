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

## Future TV protocol and safety gate

This is a proposal for independent review, **not an authorization or a claim
of review or device testing**. No signing, deployment or device access was
performed. Before any owner-run session, review the exact source and controls,
approve a separate isolated package identity and database, verify Tizen 4.0
API compatibility, and obtain explicit owner consent and a recovery plan.
Do not install over, reset, enumerate or access StreamX's production database.
Distinct databases or packages can still share physical storage.

Start with at most 100 synthetic records, one generation, batches of at most
50, and a fixed deadline. Arm each write explicitly; do not automatically
write, retry, fill storage, clean up, or increase the bound. Verify persisted
records after close/reopen and record only counts, timings, logical estimates,
safe error names and terminal outcomes. Test abort and publication only after
the basic run is independently reviewed. On quota, unexpected behavior,
deadline, or missing terminal event stop immediately; a timeout is not proof
of rollback. Never delete an active catalog to make space. Any cleanup must be
separately confirmed and limited to the exact isolated probe database.
Do not infer quota, available space, or flash reclamation from logical bytes.

Desktop browser evidence is not Tizen evidence. No signed WGT or physical-TV
test has been performed. Source rollback is to revert the isolated lab and this
document; a source revert cannot restore device data.
