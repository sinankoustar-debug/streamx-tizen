# Instructions for GitHub Copilot

Before changing StreamX, read `docs/STREAMX-PERFORMANCE-PLAN.md` and follow the
[repository workflow](docs/STREAMX-REPOSITORY-WORKFLOW.md).

## Project constraints

- Samsung Smart TV web app; target compatibility floor is the user's 2018 Samsung TV on Tizen 4.0.
- Keep the implementation dependency-free unless a dependency is clearly justified and verified to work on Tizen 4.0.
- Preserve the current app ID, package ID, Tizen profile, and `required_version="4.0"` unless the user explicitly approves a change.
- Preserve M3U/M3U Plus support, current Live TV / Movies / Series behavior, remote-control navigation, and playback.
- Startup restores the last valid area, group, title and series hierarchy without autoplay. Live TV is the fallback only (owner decision for 1.3.1). Persist bounded hashes/numeric references, never raw URL-bearing entry identities; resolve catalog changes atomically and fail optional preferences without blocking startup/playback.
- In the 1.3.2 startup path, a fast active catalog/URL/metadata consistency check precedes the first view; the full catalog audit runs afterward in bounded 50-record batches. This is not a full-content proof at first render. Validate every returned record, and quarantine/invalidate the active generation if the audit finds corruption.
- Catalog deletion is never automatic: require the explicit confirmation flow, stop AVPlay safely before deletion, delete only catalog stores, and retain settings, the stored playlist source, and independent resume history. Quota errors must not trigger reset.
- Storage diagnostics may report logical serialized-size estimates only; native IndexedDB quota, physical storage use, and flash reclamation remain unknown.
- In the local 1.3.3 candidate, confirmed search prepares bounded first pages across Live TV, Movies, and Series with a one-term cache capped at 900 result references. Series-title results still wait for the full derived index; the 250-record index read size is not the 50-object startup-audit limit. Do not describe the synthetic benchmark as first-list or TV performance.
- Manual reset must not cancel an active sync, must retain the stored playlist source, settings, and independent resume history, and must not trigger an automatic re-import. Keep its explicit confirmation and safe AVPlay stop.
- No EPG.
- Do not commit or request private playlist URLs, provider credentials, local `playlist-config.js`, or real user playlist data.
- Never put credentials into fixtures, test output, screenshots, logs, or CI artifacts.
- Do not copy proprietary code or assets from other IPTV applications.

## Working method

- Work in small, reviewable phases from the performance plan. Do not rewrite the whole app in one task.
- Phase 0 is measurement and synthetic test data only; do not change production behavior in Phase 0.
- Before using an API, CSS feature, worker, storage feature, or syntax feature, verify support for Tizen 4.0 / the 2018 TV. Provide a fallback where practical.
- Prefer bounded parsing work, precomputed indexes, virtualized DOM rendering, and lazy image loading over adding a framework.
- Keep the UI responsive and maintain remote-control focus behavior during list updates.
- Keep existing user settings and stored playlist URL behavior intact.
- Add tests and update GitHub Actions validation with each implementation phase.
- Run all available checks before reporting completion. Clearly distinguish automated checks from tests that still require a signed WGT and the physical TV.
- Do not merge or claim real-TV validation unless the user has tested the signed package on the target television.

## Completion report

For every task, report:
1. What changed and why.
2. Files changed.
3. Automated checks run and exact results.
4. Tizen 4.0 compatibility considerations.
5. Manual tests still required on the physical TV.
6. Known risks and rollback point.
