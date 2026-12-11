# StreamX Security and Privacy Audit

**Status:** Analysis only; no application, test, CI, manifest, or schema changes.

## Basis and boundaries

- The remote `main` ref was verified at `a7639109b4200877fd49b7601d0f489e5057f849` during this review.
- Reviewed source snapshot: `c722a56eec09c9f737b4ea9f07d4a40c760841d8`, whose parent is that exact base. The source diff from the base is empty.
- Reviewed public application source, manifest, release staging code, and existing tests. No local `playlist-config.js`, provider credentials, private playlist data, or live endpoint was accessed. Test endpoints and data are synthetic and use `.invalid`.
- Static source review and host-model tests do not establish exploitability, native Tizen behavior, or physical-TV results. No signed WGT, SDB, or device testing was performed.

Severity describes the potential impact if the stated condition occurs. Confidence describes confidence in the source-level observation, not exploitability.

## Findings

| # | Severity | Finding and impact | Evidence / confidence | Narrow recommendation |
|---|---|---|---|---|
| 1 | HIGH | **Provider credential transport — owner review required before publishing source-level details.** A confirmed issue exists in the Xtream authentication and playback-URL handling. The accepted transport configuration creates a credential confidentiality risk. No credential values, live requests, or exploit payloads were used; detailed source tracing is intentionally withheld pending owner review. | Evidence held for owner review. **9/10** that the source-level risk exists; exploitability depends on provider configuration and network path. | Obtain owner approval for the public disclosure/remediation detail. Decide whether to disallow cleartext transport or provide an explicit, informed compatibility warning; ensure credential-bearing URLs are never included in diagnostics or errors. Regression tests should use a mocked `.invalid` endpoint and synthetic credentials only. |
| 2 | MEDIUM | **Playlist-selected logo requests disclose client network activity.** An imported `tvg-logo` value is passed to `Image.src` without an explicit scheme/origin check. A playlist can therefore cause the TV to request a logo from a playlist-selected host, revealing a request and the device's network address/timing to that host. This is a client-side network/privacy exposure, not evidence of server-side request forgery or script execution. | `js/m3u-parser.js:44-45, 93-99`; `app.js:199-207`; `js/logo-loader.js:14-16`. **9/10** for the request flow; no remote-host behavior was tested. | Validate logo URLs before scheduling image loads (at minimum allow only the schemes the product intends to support, with a bounded URL length). Add fake-Image tests for rejected schemes and allowed synthetic `.invalid` URLs; do not make real requests in tests. |
| 3 | LOW | **Provider and catalog data persist on the device.** The active M3U source URL is mirrored to local storage and stored with the active catalog state; catalog records retain stream URLs and metadata in IndexedDB. These values can contain provider tokens or other sensitive URL components. The explicit catalog-reset flow intentionally retains the source URL, while resume history is separate. This is a residual privacy risk, not a defect against the repository's stated retention behavior. | `app.js:21, 33-36`; `js/catalog.js:16-24`; `js/catalog-repository.js:86-90, 977-1037, 1095-1112`; `js/resume-store.js:19-35`. **9/10** for the storage paths. | Keep diagnostic output free of URLs and raw identities. If product policy changes, add a separate, explicit “forget source” flow rather than changing the catalog-reset retention contract. Continue to describe storage-size diagnostics only as logical estimates. |
| 4 | LOW | **Opt-in release packaging can include local configuration.** The release allow-list includes a `playlist-config.js` slot; explicit `--include-local-config` staging copies an existing local file as opaque bytes. Default staging uses a blank config, and the synthetic tests do not inspect a real local config. A mistaken opt-in could put provider data in a package. | `scripts/prepare-release.js:5-15, 33-50`; `tests/release-package.test.js:6-16`. **9/10** for the packaging behavior; no private config was accessed. | Keep the default blank-config path. Require a deliberate owner-reviewed release decision before opting in, and verify any release artifact using synthetic stand-ins and the existing file-set checks. Never print or attach local config contents. |
| 5 | LOW | **Broad network access is part of the current provider model.** `config.xml` grants Internet access and allows all origins; this permits user-selected playlist, API, logo, and media hosts. The current app's provider model is not based on a fixed host allow-list, so this is not independently established as an unnecessary privilege. | `config.xml:1-10`; network call sites above. **8/10** for the declared access; necessity is a product/compatibility decision. | Do not change Tizen privileges or access policy as part of this audit. Revisit only if the product adopts a supported provider-host policy and verifies it on Tizen 4.0. |

## Reviewed data flows

### M3U/Xtream data, URLs, and DOM

The M3U parser treats playlist lines and selected attributes as strings; it does not interpret metadata as markup (`js/m3u-parser.js:24-50, 77-100`). Catalog normalization checks field types and rejects empty or multiline URLs, but does not establish a trusted origin (`js/catalog.js:17-24`). Rendered names and groups use `textContent`; the production `innerHTML` assignments found in the app clear a logo container before appending an image node (`app.js:194-207`). No `eval`, `document.write`, or HTML-string insertion path was found in the production modules reviewed.

The native AVPlay adapter accepts only bounded `http`/`https` URL strings before calling `api.open` (`js/player-avplay.js:22, 97-117`); the existing AVPlay test rejects a synthetic `javascript:` URL (`tests/avplay.test.js:24-29`). This is useful sink validation, not a complete URL-origin policy. Logo loading is a separate URL sink and is covered in finding 2. No confirmed playlist-to-HTML script execution was found in this review.

Xtream JSON metadata is displayed through the same text-only list rendering path. Credentials are held in application state for the connection and are not written to local storage or IndexedDB by the reviewed Xtream path; however, the credential transport issue in finding 1 requires owner review before publishing the detailed source trace.

### Logs and diagnostics

The performance collector accepts a fixed set of phase names and numeric counts and keeps bounded in-memory samples (`js/performance-metrics.js:1-31`). Storage diagnostics expose status codes, counts, and logical serialized-size estimates, with native quota/used bytes reported as unknown (`js/catalog-repository.js:1039-1059`; `app.js:553`). Playlist download and player errors are mapped to fixed status messages rather than displaying raw response bodies or exception text (`app.js:136-145, 387-395`; `js/player-avplay.js:12-19`). No production logging path that intentionally records full playlist or stream URLs was found.

### Persistence and lifecycle

The source URL is mirrored under `streamx_playlist_url`, while the repository keeps the active source with the catalog state. Catalog entries persist their URL, name, group, logo, and derived identity in IndexedDB. A confirmed catalog reset clears catalog stores but retains the source URL and bootstrap state; it does not clear independent resume history. Resume history is separately bounded to 100 records and stores a deterministic digest plus numeric position, duration, and timestamp—not the raw URL (`js/resume-store.js:19-35`). The digest is not encryption and should not be described as anonymization against someone who already knows candidate media identities.

These are persistent browser/app data stores, not encrypted credential vaults. Their native physical-storage deletion and flash-reclamation behavior was not evaluated. The documented reset/source-retention behavior is intentional and was not changed.

### Manifest and release allow-list

The manifest retains the existing app/package identity, Tizen TV profile, `required_version="4.0"`, Internet privilege, and TV display/input privileges (`config.xml:1-10`). No privilege or manifest changes are proposed. Release preparation stages a fixed public source list and a local-config slot; by default it creates a blank config, and its verification does not open private config or signature data (`scripts/prepare-release.js:5-15, 25-50`). Release tests use a synthetic config stand-in (`tests/release-package.test.js:6-16`).

## Existing test coverage and gaps

Relevant existing tests use host models, synthetic values, and `.invalid` URLs:

- Parser/catalog tests cover malformed M3U metadata, unused hostile attributes, URL type/multiline validation, and catalog integrity (`tests/parser-catalog.test.js:53-74, 135-160`).
- App tests verify untrusted download exception text is not surfaced and use synthetic Xtream credentials/hosts (`tests/app-data.test.js:73-100`).
- AVPlay tests reject a `javascript:` source without disturbing active playback (`tests/avplay.test.js:24-29`).
- Xtream integration/review tests exercise URL parameter compatibility and stale-response handling with mocked fetch (`tests/release-review.test.js:33-42`).
- Release tests verify default blank staging, synthetic opt-in config, extra-file rejection, and exact file-set checks (`tests/release-package.test.js:6-24`).

Gaps worth addressing only in a separately approved implementation are: an explicit test for credential-safe transport policy; scheme/length tests for logo URLs; an end-to-end assertion that hostile M3U names/groups render as literal text; and clear user-facing documentation of the source/catalog retention behavior. The current test suite does not establish behavior on Samsung hardware or against a real provider.

## Validation run

The following existing checks were run; all test/network behavior used host models and synthetic data:

- `node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/offline-app.test.js tests/avplay.test.js tests/release-review.test.js tests/release-package.test.js` — **185 passed, 0 failed**.
- `node --expose-internals scripts/check-es5.js` — **PASS**, production modules and inline startup markers satisfy the ES5 check.
- `node scripts/prepare-release.js --check` — **PASS**, fixed release allow-list; local config not accessed.
- `python scripts/validate-project.py` — **PASS**, project structure and Tizen 4.0 configuration.

These are host-side checks only. They are not WGT-signing, native browser, network-provider, or physical-TV validation.

## Recommended next steps

1. Review finding 1 privately with the owner before publishing its detailed source trace or remediation decision.
2. Independently review this audit; decide whether the non-urgent hardening recommendations fit a future, explicitly scoped task.
3. Keep this branch analysis-only. No production, test, CI, manifest, privilege, or schema changes; no 1.3.5 or Phase 3 work.

**Compatibility and validation boundary:** This document changes no runtime syntax, API, storage behavior, app identity, or Tizen privilege. The findings and recommendations are not device-validated. Physical-TV testing is not applicable to this documentation-only audit; a future approved runtime fix would require the repository's separate signed-WGT and target-TV validation gates.

**Rollback point:** Remove this document and return to source base `a7639109b4200877fd49b7601d0f489e5057f849`. The reviewed source snapshot was unchanged from that base.
