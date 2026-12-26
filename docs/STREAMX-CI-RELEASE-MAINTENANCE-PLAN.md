# StreamX CI and release maintenance plan

## Scope and baseline

This document coordinates, but does not replace or close, [issue #3](https://github.com/sinankoustar-debug/streamx-tizen/issues/3) (deprecated action runtime) and [issue #4](https://github.com/sinankoustar-debug/streamx-tizen/issues/4) (push run restriction). Keep implementation in a separately reviewed change coordinated with the active `hotfix/1.3.4-storage` work; this plan makes no workflow, code, manifest, permission, billing, or release-setting changes.

The verified `main` baseline is `a7639109b4200877fd49b7601d0f489e5057f849` (2026-12-11), also the parent of this Copilot-managed documentation branch. The current workflow is [`.github/workflows/validate.yml`](../.github/workflows/validate.yml). It grants only `contents: read`, uses `ubuntu-latest`, and runs Node-based checks, Python project validation, integration tests, synthetic benchmarks, and the release source allow-list check.

## Issue #3: update action runtime only

Run [48870079454, attempt 2](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48870079454) succeeded on the verified `main` SHA after a manual rerun. Its job log warns that `actions/checkout@v4`, `actions/setup-node@v4`, and `actions/setup-python@v5` target deprecated Node.js 20 and were forced to run on Node.js 24. This warning concerns the JavaScript runtime used to execute those actions, not the Node version selected for project commands.

For a separate action-only PR, upgrade to the first upstream major releases confirmed to declare `runs.using: node24`; use the official full-length commit SHAs resolved from their release refs:

| Action use today | Proposed runtime generation | Verified release-ref commit SHA |
| --- | --- | --- |
| `actions/checkout@v4` | `actions/checkout` v5 | `fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` |
| `actions/setup-node@v4` | `actions/setup-node` v5 | `a0853c24544627f65ddf259abe73b1d18a591444` |
| `actions/setup-python@v5` | `actions/setup-python` v6 | `ece7cb06caefa5fff74198d8649806c4678c61a1` |

These are immutable pin candidates resolved from the upstream `v5`, `v5`, and `v6` refs respectively. Before adoption, recheck each current official release/tag, action metadata, changelog, and the [GitHub guidance on pinning actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions#using-third-party-actions); retain a nearby version comment so later maintainers can audit the pin. The [checkout v5.0.0 release notes](https://github.com/actions/checkout/releases/tag/v5.0.0) require Actions runner v2.327.1, whose [release notes](https://github.com/actions/runner/releases/tag/v2.327.1) include support for executing Node 24 actions. The workflow currently uses GitHub-hosted `ubuntu-latest`; recheck hosted-runner compatibility when implementing the upgrade, and require at least that runner version if self-hosted runners are introduced.

Keep `node-version: "20"` and `python-version: "3.x"` unchanged in that action-runtime maintenance PR. Those select project toolchains and are not the actions' execution runtime. Any policy to pin or change project language versions is a separate reproducibility decision. Do not change project dependencies, app JavaScript, ES5 validation, Tizen 4.0 support, or app identity here.

**Validation for a later implementation PR:** review the SHA-to-release mapping and upstream changes; run the existing workflow on a PR and an authorized push; confirm all existing checks pass and the Node 20 deprecation warning is absent; confirm the selected project Node/Python versions from their setup steps; retain the read-only workflow permissions. A green PR run alone does not establish that a push-trigger policy is fixed.

## Issue #4: push-run evidence and limits

The issue records push run [48868295481](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48868295481) on `c3a2fc48fcde47057ca7dd96d64afb206049dc42` as `action_required` with no jobs or exposed reason. A current Actions API lookup reports a failed run with **zero jobs**; it exposes no failed step or root cause. The PR run [48868324159](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48868324159), for the same commit, succeeded. Thus the available record does not identify whether the push outcome resulted from a run-approval restriction, repository/organization policy, a branch/ruleset condition, or another control. Do not infer a cause from the conclusion label.

Investigate read-only with a repository administrator: inspect the run's event/approval details in the Actions UI, repository and organization Actions policies, branch protection/rulesets and required-check configuration, and relevant billing/usage status. Record which settings and audit details were actually visible. The current run metadata and zero-job response do not expose those settings or establish a policy cause. Do not change approval requirements, workflow permissions, security controls, billing, branch rules, or merge gates as part of diagnosis.

Close or mark issue #4 resolved only after a normal authorized push-triggered run is observed and its cause/fix is evidenced. Keep issue #3 and #4 distinct unless new evidence establishes a shared root cause; do not create duplicate tracking issues.

## Measure CI before proposing optimization

The successful main run above took about **6 minutes** from job start to completion (20:37:31–20:43:32 UTC; excludes queue time). Its job metadata attributes about **3:05** to the parser/catalog/app integration-test step, **1:33** to the Phase 2F comparison benchmark, and **0:28** to the paired series-index benchmark. Other individual synthetic benchmarks took roughly 12–13 seconds. These timings identify likely cost centers for measurement, not a basis to remove tests or claim a runner bottleneck.

Before any optimization, compare several successful runs of the same workflow revision. Capture queue time separately from job time and retain per-step durations, runner image, and conclusion. Compare like-for-like revisions and report a median or range. Only then consider a narrowly scoped change; preserve every existing privacy, ES5, Tizen configuration, package-source, behavior, and regression gate. Do not split jobs, add caching/dependencies, or delete/relax benchmarks based on one run.

## Release package, signature, and template gates

Current release checks are deliberately separate from CI signing:

- `scripts/prepare-release.js --check` validates the public source allow-list and release identity without accessing local `playlist-config.js`. `--verify` checks the staged file set and public source contents; `--verify <dir> --signed` additionally expects the two signature filenames but intentionally does **not** inspect their contents or cryptographically validate a signature.
- `scripts/build-wgt.sh` stages an isolated allow-listed project, runs `tizen build-web`, and verifies the build-result file set. It skips signing unless the owner supplies a Samsung certificate profile, then invokes `tizen package -t wgt -s "$PROFILE"`. It does not publish or deploy the package.

For a separately authorized release, keep signing owner-operated and outside CI. Do not add certificates, profiles, passwords, private playlist configuration, or real provider data to the repository, workflow inputs, logs, artifacts, PRs, or issue templates. In the release record, capture the exact source SHA, app/package identity, SDK/tool version, package filename and locally calculated WGT digest; independently verify the signed package with the supported Tizen/Samsung tooling and record the result. Treat the existing `--signed` mode as a filename/file-set check only, not proof of signature validity. Keep the WGT and verification material in an owner-controlled location, not a public CI artifact.

If templates are added later, use a small separate PR: a PR template should require scope, exact source/base SHAs, checks and manual-TV gates; an issue template should capture package identity, source SHA, reproducible steps and evidence without requesting credentials, private URLs, screenshots containing secrets, or raw user data. Templates must not authorize signing, deployment, or automatic release.

## Sequence and stop conditions

1. Keep this plan documentation-only and independently reviewed.
2. Coordinate a separate minimal action-runtime PR with the active storage hotfix and its CI requirements. No workflow edits are authorized by this plan.
3. Investigate issue #4 using read-only administrator evidence; leave the cause unresolved until evidence supports a conclusion.
4. Measure repeatable CI timings before proposing optimization.
5. Handle signed-package verification and templates only in a separately authorized release-engineering task.

No signing, deployment, release publishing, permission or billing change, production/test/manifest change, Phase 3 work, private configuration access, WGT build, or TV/SDB validation is part of this assignment. Preserve ES5/Tizen 4.0, app/package identity, and current architecture.

## Sources

- [Issue #3](https://github.com/sinankoustar-debug/streamx-tizen/issues/3), [issue #4](https://github.com/sinankoustar-debug/streamx-tizen/issues/4), and [successful main run 48870079454](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48870079454).
- [Official checkout v5 metadata](https://github.com/actions/checkout/blob/v5/action.yml) and [checkout v5.0.0 release notes](https://github.com/actions/checkout/releases/tag/v5.0.0); [runner v2.327.1 release notes](https://github.com/actions/runner/releases/tag/v2.327.1); [setup-node v5 metadata](https://github.com/actions/setup-node/blob/v5/action.yml); [setup-python v6 metadata](https://github.com/actions/setup-python/blob/v6/action.yml).
- [GitHub Actions Node 20 deprecation notice](https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/) and [GitHub action pinning guidance](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions#using-third-party-actions).
- [Repository workflow and release gates](STREAMX-REPOSITORY-WORKFLOW.md), [workflow definition](../.github/workflows/validate.yml), and release scripts/tests named above.
