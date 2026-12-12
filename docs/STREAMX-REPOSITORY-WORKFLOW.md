# StreamX repository and release workflow

| Branch | Purpose and start condition |
| --- | --- |
| `main` | Reviewed integration baseline; integration does not imply physical-TV acceptance or release approval. |
| `chore/repository-consolidation` | Infrastructure and documentation only; independent review and green validation before merging into `main`. |
| `hotfix/1.3.4-storage` | Storage stability. Create from updated `main` only after the infrastructure PR is reviewed and merged. Analysis and implementation require a separate assignment. |
| `feature/1.3.5-performance` | Catalog performance. Create from `main` only after 1.3.4 passes physical-TV storage acceptance and its reviewed changes are integrated. |
| `ui-redesign`, `tv-redesign` | Historical branches. Retain their refs and commits; do not use them as bases for new work. |

## Review and CI

Start from current `main`; use `hotfix/`, `feature/` or `chore/` according to
scope, and open a focused PR targeting `main`. GitHub Copilot should follow
[AGENTS.md](../AGENTS.md) and the
[architecture plan](STREAMX-PERFORMANCE-PLAN.md). Show what changed, which
checks ran, and what still requires device testing. Wait for independent
review and passing checks on the PR before integration. Preserve history:
do not force-push, squash, rebase, or delete the historical branches. If a
correction is needed after integration, use a reviewed forward fix or revert
commit; do not move `main` backward.

[StreamX validation](../.github/workflows/validate.yml) runs on pushes to
`main`, `hotfix/**`, `feature/**`, `chore/**` and both historical branches.
It also runs on PRs **targeting** those branches (`pull_request` base filters).
The existing read-only workflow uses public source or synthetic fixtures;
no private playlist configuration, signed WGT or device access is needed.

## Release gates

1. Record the exact source SHA and host/CI results. A green build or a signed
   package does not establish TV acceptance.
2. Separately authorize signing and owner-run physical testing on the target
   2018 Samsung TV (Tizen 4.0). Preserve application/package identity, the
   installed catalog, playlist source, settings and resume history. Do not
   uninstall or use an automatic reset or forced import as a test shortcut.
3. Record the package identity, confirmed device results, open defects and a
   source rollback point. A forward source correction does not restore
   deleted catalog data or guarantee a device downgrade.

**Current status:** [1.3.3 passed host validation](STREAMX-1.3.3-RELEASE.md),
but [physical-TV storage acceptance is blocked](STREAMX-1.3.3-TV-ACCEPTANCE.md).
Resolve and accept 1.3.4 storage stability before 1.3.5 performance work.
Phase 3 remains out of scope.

**Narrow owner-approved development exception ([#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24), 2026-12-12):**
isolated non-storage functional work and catalog read/UI performance work may
be developed and reviewed on `feature/phase-2-3-integration`, based on the
TV-tested 1.3.4 source `16763e1d39093d71160e6436fb23c2f99b4c85fe` rather than
`main`. Such PRs target `feature/phase-2-3-integration`. This exception is
**not a release waiver**: storage release and merge gates, failed acceptance
cases, data preservation and separate signing/device authorization remain
unchanged. It does not authorize a production release, a merge into `main`,
downgrades, sync/reset experiments, storage write-path, schema or privilege
changes, or production Phase 3 implementation. Physical Phase 2 checks stay
pending for the consolidated acceptance of the final candidate.
