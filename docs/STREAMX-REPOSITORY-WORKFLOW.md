# StreamX repository and release workflow

| Branch | Purpose and start condition |
| --- | --- |
| `main` | Reviewed integration baseline; integration does not imply physical-TV acceptance or release approval. |
| `chore/repository-consolidation` | Infrastructure and documentation only; independent review and green validation before merging into `main`. |
| `hotfix/1.3.4-storage` | Existing storage-stability investigation; parked until the owner reopens it. Preserve its branch and PR. |
| `feature/1.3.5-performance` | Proposed functional performance work; start focused work from reviewed `main` or its reviewed successors, independently of the parked hotfix. This does not authorize a release. |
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

**Current status (2026-12-12):** The owner has deferred storage investigation
and prioritized Phase 2 and non-storage Phase 3 functional work. The explicit
development baseline is `main` at
`a7639109b4200877fd49b7601d0f489e5057f849` (1.3.3), not the installed
1.3.4 candidate. See the [priority decision and audit](STREAMX-PERFORMANCE-PLAN.md#owner-priority-decision--2026-12-12).
Do not merge or incorporate storage experiments into functional work.
[Physical-TV storage acceptance remains blocked](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318);
neither functional development nor passing host checks waives the release
gates or establishes that refresh or reset is safe.
