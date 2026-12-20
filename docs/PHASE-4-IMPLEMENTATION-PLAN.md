# StreamX — Phase 4 UI correction and 1.4.1 candidate plan

**Status (2026-12-20): owner approved the proposed UI scope and documentation/issue preparation. Implementation, merge, version change, signing, installation and release are not authorized by this planning decision.** This is the follow-up to Phase 2/3 TV acceptance, not a waiver of historical Phase 4 release gates. GitHub Copilot is the implementation agent. Keep tasks unassigned until the owner authorizes individual work.

## 1. Baseline and evidence

- Target: Samsung GQ55Q8FNG (2018), Tizen 4.0, firmware last recorded T-KTM2DEUC-1360.0 (reconfirm for final TV tests). App ID `StrmX2026A.StreamX`, package `StrmX2026A`, TV profile and required version 4.0 unchanged.
- Tested candidate: `6db2ecd8f4e23acec26e22d28cd24eb31f675a8e`, merged PR [#48](https://github.com/sinankoustar-debug/streamx-tizen/pull/48) on `feature/phase-2-3-integration`; [CI run 49039203355](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/49039203355) was reported green for that SHA. The branch tip was rechecked at plan preparation and still equals that SHA.
- Signed StreamX 1.4.0 WGT: 143,962 bytes; SHA-256 `A2E9BAB3D76B5ADA4F6868800E1F64E751602F71ED1B922153BDC0CED8EA0171`. Owner verified 23 application files + 2 signature files, allow-list, manifest, empty embedded playlist seed, first embedded author/distributor certificate fingerprints matching verified previous 1.3.4 package. This is not a full cryptographic signature verification. The owner confirmed in-place installation; no uninstall. Source validation passed in an LF worktree after a CRLF-dependent offline check failed on initial Windows checkout.
- Owner's 20 Dec TV feedback: bespoke Phase A form A1–A10 all OK (new launcher icon, startup without error, existing list available, no automatic sync, last area restored, no autoplay, media areas reachable, overall layout fits, immediate remote response, settings open/close). Reported start ~5 s, search and Series load very quickly. These are owner observations, not standardized repeated benchmarks. Screens show 35,467 Live entries, 7,553 movie entries and 31,779 series entries (74,799 raw catalog entries; not necessarily distinct series titles). No private media titles or URLs are reproduced here.
- The bespoke form IDs are not identical to the canonical [Phase 3 physical-TV checklist](PHASE-3-TV-ACCEPTANCE-CHECKLIST.md). Its A1/A2 are supported; A3 offline/restart and A4 matched pre/post count and designated resume item still lack complete candidate-specific evidence. Other cases only pass if individually documented with sufficient evidence; do not infer playback sound, repeatability or complete acceptance from photos. Overall layout feedback does not waive the specific defects below.
- Observed: a vertical gray line (sometimes two) crosses Playlist settings only after the local catalog has rendered. Lines align approximately with underlying list edges; visible even with focus outside the URL field. No line before catalog readiness. Suspected native scrollbar/compositing leak, not a proven platform or CSS cause.
- Observed: settings show the same storage diagnostic twice. Partial scan displays 1 generation, 19,763 records, 239 groups, estimated logical 25,924,138 bytes, incomplete/aborted. Native quota/physical storage/RAM unknown. Partial count is not total catalog size or evidence of data loss. Code inspection: `storageStatus()` calls `status()`, which writes `settings-status` and `sync-status`, then also writes `storage-status`. List containers are scrollable (`overflow-y:auto`), and `openSettings()` shows a modal without suppressing underlying catalog rendering.
- Observed: owner reports manual playlist synchronization and local catalog deletion still fail. These are previously deferred storage defects ([#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24)); exact current failure phase and physical storage conditions are not verified. Do not retry on the working TV catalog.
- A photo shows a playing/last-running sender label with a connection/media-format failure. Determine state lifecycle before changing it: source unavailability is not necessarily a player defect. Do not infer native state from static evidence.
- UI mismatches: primary navigation has Live TV/Filme/Serien, persistent per-library search row and separate PLAYLIST button, while approved Figma has five equal primary destinations including separate search and settings screens. The earlier implementation reports [3A](PHASE-3A-IMPLEMENTATION-REPORT.md), [3B](PHASE-3B-IMPLEMENTATION-REPORT.md) and [3D](PHASE-3D-IMPLEMENTATION-REPORT.md) explicitly note unverified Figma parity. Buttons/text have some truncation, bottom visible list/poster row is partly obscured by scrolling bounds, some series covers look vertically letterboxed. Distinguish intentional scroll cutoff from clipped actionable controls; preserve responsive scrollable content.

## 2. Design references and owner decisions

Original approved hybrid design: [StreamX Figma](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8). Static reference concept, not production data or code; keep working native video and existing safe functional contracts. Owner reviewed and approved the proposed changes on 20 Dec 2026.

| Screen | Figma node | Review |
|---|---|---|
| Live browser | [7:46](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-46) | inspected |
| Movie library | [7:107](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-107) | unavailable due to tool limit |
| Series library | [7:180](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-180) | inspected |
| Seasons/episodes | [7:253](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-253) | inspected |
| Movie detail | [7:287](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-287) | inspected |
| VOD controls | [7:311](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-311) | inspected |
| Live overlay | [7:339](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-339) | inspected |
| Settings | [7:368](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-368) | inspected |
| Search entry | [12:95](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-95) | inspected |
| Search results | [12:127](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-127) | inspected |
| Search pending | [12:165](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-165) | inspected |
| Search empty | [12:197](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-197) | unavailable due to tool limit |
| Search error | [12:229](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-229) | inspected |
| Remote rules | [12:261](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-261) | inspected |

Review missing frames once access is available, or obtain sanitized exports; do not claim inspected visuals when unreachable. The enhanced settings categories are an owner-approved expansion of the simplified Figma reference, not a claim that original Figma already has these categories. Do not modify the Figma file without a separate task.

**Navigation**: StreamX | Live TV | Filme | Serien | Suche | Einstellungen, with consistent button size and spacing. Keep the approved launcher icon, conditional return-to-playback, progress and cancellation affordances. Remove the permanently visible search row from the three media libraries. Replace main PLAYLIST label by Einstellungen. Search and Settings are dedicated screens, not overlay dialogs over scrollable libraries. Dialogs for explicit confirmation, playback errors, resume and keyboard may remain where required. No fabricated mock groups such as All or newly added; use real playlist data and actual capabilities.

**Layout**: 1920×1080 reference, meaningful safe edges (64 px at 1080 reference and proportional adaptive bounds), focus stroke, tokenized colors/spacing and system font per Phase 3. Check 1280×720 and actual TV logical viewport. No CSS zoom/transform on native video; no unverified CSS features, framework, font download or external artwork service. Use quieter surfaces, distinct active/focused/playing states, not extra decorative labels. Preserve current compact, performant behavior.

## 3. Work packages and sequencing

| Package | Issue | Dependency | Output |
|---|---|---|---|
| 4A Navigation/search | [#49](https://github.com/sinankoustar-debug/streamx-tizen/issues/49) | reviewed plan + owner authorization | one scoped PR |
| 4B Settings/diagnostics | [#50](https://github.com/sinankoustar-debug/streamx-tizen/issues/50) | reviewed 4A | one scoped PR |
| 4C Libraries/visual corrections | [#51](https://github.com/sinankoustar-debug/streamx-tizen/issues/51) | reviewed 4B | one scoped PR |
| 4D Playback/integration/regression | [#52](https://github.com/sinankoustar-debug/streamx-tizen/issues/52) | reviewed 4A–C | one scoped PR plus acceptance evidence |
| Storage investigation | [#24](https://github.com/sinankoustar-debug/streamx-tizen/issues/24) | separate owner reopening/authorization | separate reviewed safety plan and work; still deferred |

Work on isolated branches from the reviewed integration tip; PRs target `feature/phase-2-3-integration`, not main. Proposed branch names `feature/phase-4a-navigation-search`, `feature/phase-4b-settings`, `feature/phase-4c-layout`, `feature/phase-4d-integration`. Start only one authorized package at a time; review diff, tests and exact CI SHA before owner-approved integration. Documentation branch `docs/phase-4-implementation-plan` is planning only. Do not force-push, squash/rebase, delete history or merge main.

### 4A — Primary shell and dedicated search

Audit current index.html, styles.css, app.js, js/remote-controller.js, js/catalog-browser.js, js/virtual-list.js, search/list/paging consumers and host tests. Keep logical media area (live/movies/series) separate from transient screen (search/settings), search scope and query; a new screen is not a new storage type. No invalid preference persistence. Capture entry context (area, real group, page key, logical title focus, scroll position and valid series hierarchy); restore deterministically after closing/search/settings or returning from details; if generation/record invalid, revalidate and use existing safe fallback. Startup restores last valid media area without autoplay; Live TV fallback only. Opening a dedicated screen must not cause another full catalog scan or provider request. In 4A, wire the settings menu item to existing settings behavior, while 4B replaces it.

Search: search entire selected media type across real groups independent of last focused group. Keep explicit Live TV / Filme / Serien scope controls, initially the originating media type; query remains on switching scope. No additional combined All category unless separately approved. Reuse existing cross-area preparation, bounded one-term cache and index behavior. No new DB indexes, unbounded scans or change to write path. Show field, native TV IME edit, clear, result group context and genuine pending/partial/completed-empty/error/retry states. Do not announce final zero while work remains. For Live TV use bounded list, for Movies/Series bounded poster grid; resolve real records on explicit OK only. Series hit opens real hierarchy, not arbitrary autoplay. Back closes IME first (cancel restores prior term), details return to search results, search Back restores original media context. Preserve live playing session/audio and VOD pause contract; focus arrows never retune or start anything. Late async results must never take focus from other views, update a stale query/scope or activate playback.

Acceptance: identical five header destinations, no persistent library search row, return-to-playback/retry/cancel reachable; search works in all three scopes, including same query across scope changes; no fake data, no dropped rows, still bounded and responsive; offline/initial-busy/failed/stale inputs safe; D-pad, held arrows, one OK, Back, IME Done/Cancel and paging through all controls. Host tests and later physical TV tests required.

### 4B — Standalone settings, rendering and diagnostic UX

Replace settings overlay with dedicated screen maintaining shell and existing logical player context. Left category selector (Playlist, Xtream Codes, Speicher & Diagnose, Über StreamX); right content. Do not render visually exposed underlying list/overlay scroll layers while the screen is active; explicitly test whether this fixes lines. Use Tizen 4.0-compatible layout and preserve underlying geometry/virtual list offsets. Avoid global scrollbar removal, video teardown/scaling, unbounded re-render or hidden focus. Handle settings opening before local catalog startup completes; late reads may update valid state but may not steal focus or expose underlying layers. Ensure settings accessible from header, Live overlay and VOD control; close with Back / return and restore previous valid logical focus. Preserve Live audio and VOD pause behavior; never reopen AVPlay just to enter/exit settings.

- **Playlist**: masked configured status/URL, explicit edit, manual Synchronisieren/cancel, last successful sync, real operational status. Preserve existing source/atomic swap contract and uncertain operation fences. Sync is not exercised on target during this UI task.
- **Xtream Codes**: masked server, username, password; short readable labels, edit/Done/Cancel/Back semantics; connection action and safe feedback. Existing credential persistence/transport behavior unchanged. No raw secrets in rendered proxy, logs, screenshots, test fixtures or extra persistence.
- **Speicher & Diagnose**: manual read-only information, categorized rows, visible recorded count, generations/groups, logical estimated bytes with scope/complete or partial/interrupted/deadline state, fixed diagnostic phase/error and unknown native capacity/physical use/RAM. One presentation per message in the active screen (library status can separately reflect sync operation). Do not combine 19,763 partial scan with total catalog entry count or infer quota. No automatic full scan/extra storage work when settings opens; preserve cancellation/time budgets. Performance view remains reachable and readable. Catalog delete behind existing explicit confirmation and safe player-stop flow; history deletion separate and retains its own safety semantics; do not trigger either on physical TV. A UI layout change must not alter destructive handlers, reset auto-reimport rule or allow a disabled action to bypass fences.
- **Über StreamX**: real version and available platform information, not fabricated measurements or duplicated hardcoded version. The current manifest remains 1.4.0 until separate candidate preparation.

Host reproduction: use real production DOM with synthetic catalog data to open settings before/after population, from multiple scroll offsets and each view, including delayed callbacks, native-keyboard surrogate/cancel, storage info complete and partial, duplicated-status assertions, settings-return focus, operations/errors/confirm dialogs reachable at both viewports. No actual provider requests or destructive native actions. Gray-line fix requires real-TV confirmation; native compositing root cause remains hypothesis until observed. No global hiding of scrollbars on active list.

### 4C — Library and detail polish

Keep selected real group, catalog paging and virtualized presentation, and three-column Live layout (group / sender / info). Remove repeated group text within sender rows where redundant; preserve context in cross-group search and sender detail. Align and unify footer instructions. Distinct states for focus, active group, actual playback (lifecycle mapping in 4D). More room for readable list titles. Avoid fake info, EPG, autoplay, thumbnail network bursts or invented metadata.

Movies/Series: aim for two fully visible poster rows and five columns at reference viewport; adapt as necessary to 720 and target actual viewport. Preserve aspect ratio; consistent cover frames without stretching, fallback for missing art (reuse existing assets; no external service). Two-line title/ellipsis for long names; no focus outline clipping; avoid visible partial actionable row due to geometry mismatch while retaining scrollable virtual list and legitimate offscreen content. Verify row metrics, cache/pool sizing and page navigation; do not render all records. Series distinct title, actual seasons/numeric episodes, progressive index and partial/error behavior. Film detail shows real supplied title/group/format; if a valid resume exists allow explicit Continue/Restart (retain existing resume confirmation semantics) otherwise Play; Back returns to selected grid cell. Do not invent description, runtime, release year, artwork or unavailable action. Keep working transparent fullscreen Live overlay and native AVPlay controls; static Figma rectangles are not a request for smaller video or player relocation. Test two viewports, long labels/covers, missing metadata, scope-results, grid boundaries, held arrows, series nesting, detail focus, resume and return. Native UI parity and acceptable viewing distance still require TV review.

### 4D — Playback status, integration and quality gates

Reproduce the observed failed/unavailable source and compare existing player state, session token, requested entry, selected focus and actual playing entry. UI labels for active playback, preparing/retry, paused, error and stopped must reflect real current session state. `LÄUFT` only when justified; do not confuse last selected/requested source with a playing one. If stream fails, show safely sanitized error and keep deliberate new selection available; bounded retry/unknown outcome rules unchanged. No claim of picture/audio solely from AVPlay prepare/progress events. Test failed prepare/timeouts, previously firing stale callbacks vs newest choice, stop/back/seek and background transitions, same-source return, fast switches/group boundaries, overlay/control settings entry, VOD resume and pause, supported audio/subtitle/format and unsupported controls, single native engine, no arrows retune. Use synthetic stubs or approved lab streams on host, never record real playlist URLs.

Audit final diff against candidate and reviewed 4A–C. Maintain all prior regressions; update tests only for documented approved UI behavior and never weaken privacy, atomicity or release gates. Record host evidence, exact CI run, paired benchmark medians/ranges and resource ceilings; physical-TV cases separate. Update/add CI coverage as required per AGENTS.md; no implementation claimed by this document.

#### 4D implementation and review record

- The issue separately authorized 4D only. Integration base is
  `9d3c5b8f4582b06253ff660755ef0c8cfbca0894`; playback implementation is
  `864cd1d551f21b148259a7952cc55756f905572d`, with additional regression
  coverage in `c07981c94640576e531fc4cc51d39e9780e29855`. The latter's
  [CI run 50676378236](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/50676378236)
  was `action_required`, not green. Require a completed green run for the
  final reviewed head; a documentation commit changes that head.
- The session retains a requested source while preparing, retrying or paused;
  the overlay also retains its own navigation anchor after session failure.
  Previously both could be presented as running despite no active session.
  The label and badges now use AVPlay's current `PLAYING` state, while
  preparing, retrying, paused and failed states do not claim running.
  `PLAYING` means the native play call succeeded, not proof of picture or
  sound. Stale native callbacks remain fenced by the existing owner and
  session tokens. Unsupported or unavailable sources are not inherently
  app defects; error messages remain fixed and sanitized.
- The differential against 1.4.0 source
  `6db2ecd8f4e23acec26e22d28cd24eb31f675a8e` includes the reviewed 4A–C
  navigation/search, settings and layout work. Native AVPlay, session,
  resume store, catalog repository, IndexedDB store and manifest are
  unchanged in that comparison. Prior test changes reflect the separate
  search screen and focus handoff, categorized settings and single diagnostic,
  and compact measured poster geometry; the underlying privacy, storage and
  playback regressions remain in the suite. 4D adds state/race assertions
  without removing prior assertions. Figma movie-frame parity and native
  settings-line root cause remain unverified.
- Synthetic browser checks passed at 1920×1080 and 1280×720 for layout,
  production detail geometry and player/settings with stubbed AVPlay.
  Examples: [channel overlay, 1920×1080](https://github.com/user-attachments/assets/4695288f-82c6-43a0-bf17-be2e27364afd)
  and [error dialog, 1280×720](https://github.com/user-attachments/assets/ab2ab446-51b8-41a3-b212-4f9fd2b5ddd2).
  They are synthetic screenshots, not TV, decoder or audio evidence.
- Paired synthetic IndexedDB/DOM host model, three alternating runs per
  source, 1.4.0 versus 4D (milliseconds: median, min–max):

  | Synthetic entries | model node callback, 1.4.0 / 4D | background audit, 1.4.0 / 4D | foreground Movies model, 1.4.0 / 4D |
  | --- | --- | --- | --- |
  | 2,000 | 49.6 (48.6–52.0) / 56.3 (50.5–56.6) | 123.1 (123.0–123.1) / 132.8 (123.3–135.6) | 6.4 (6.0–6.6) / 7.3 (6.5–7.5) |
  | 50,000 | 94.2 (92.1–114.1) / 101.0 (95.4–194.8) | 2692.1 (2604.9–2869.7) / 2680.2 (2599.5–2694.2) | 7.6 (7.0–8.3) / 10.4 (9.8–11.1) |
  | 74,799 | 175.0 (114.6–196.9) / 197.8 (113.7–293.2) | 4865.0 (4175.1–5531.6) / 4861.9 (3949.9–5211.1) | 9.4 (7.6–11.7) / 14.3 (12.4–22.7) |

  Concurrent host checks and wide ranges limit comparison; this is neither
  first-list nor television timing and does not establish a perceptible
  regression or improvement. Each model audit used at most 50 combined
  objects per batch, with zero automatic playlist requests. Before the model
  view callback, both sources read 35 entry objects at 2,000 and 101 at the
  two larger sizes. Existing list, read-gate and cache limits above remain
  unchanged. These observations say nothing about native quota, flash or RAM.
- Owner-reported bespoke A1–A10 and approximately 5 s startup apply to the
  earlier 1.4.0 candidate, not this source. Its 74,799 displayed raw entries
  are not distinct Series titles; the partial diagnostic was not a full scan.
  Canonical A3 offline/restart and A4 matched pre/post count and designated
  resume item remain unestablished. Re-run the applicable original A–F cases
  and P4-01–P4-12 separately, including failure/retry, focus versus running,
  same-source return, settings/search/hierarchy, VOD pause/seek/tracks, actual
  picture and sound and background. Record each pass, failure or unrun case.
  Existing storage failures and #24 remain open; do not experiment with sync
  or reset on the working TV.
- Recommendation: review only; do not merge final source, prepare a version,
  sign, build, install or release without separate owner authorization.
  If later authorized, prepare 1.4.1 manifest/version assertions separately,
  verify on LF checkout and check the allow-list and signed archive. Owner TV
  testing requires a separately authorized signed WGT, matched certificate
  identities and in-place update, without uninstall or downgrade. Rollback
  point is the reviewed integration base above; use a reviewed forward fix or
  revert, not a destructive device rollback. Main and release remain blocked
  by #24.

## 4. Cross-cutting performance, privacy and safety

Read AGENTS.md, [performance plan](STREAMX-PERFORMANCE-PLAN.md), [repository workflow](STREAMX-REPOSITORY-WORKFLOW.md), Phase 3 plan and checklist first. Existing non-storage integration exception under #24 is a development baseline, not authorization to release or merge main. The owner approves this plan's scope only; explicitly authorize each implementation task.

- Keep dependency-free ES5 runtime compatible with Tizen 4.0; verify new APIs/CSS on compatible environment and target TV. Preserve approved icon, manifest identity/privileges, M3U/M3U Plus, Xtream, AVPlay-only, manual-only refresh after a successful initial catalog load, existing startup audit/quarantine, safe cancel/operation fences and atomic active catalog + source semantics. No storage schema/write path redesign, new privilege, auto-reset, downgrade, forced import or data deletion. Retain independent settings and resume history.
- Preserve bounded work: current checklist DOM 40/24 rows per list, 80/48 globally, main poster/Live pool ≤40; read gate 2 active/4 waiting; catalog read cache 3 × 100 entries + one 50-entry group page; one-term search cross-area reference cache capped at 900; logos 3 active/40 queued/64 cached. These are existing bounds, not permission to increase them. If a changed layout needs a different bound, demonstrate necessity and request explicit approval with benchmarks before changing. Audit uses 50-record batches; don't confuse with other series-index batch sizes. No additional full reads at startup due to new screen.
- Engineering targets, not pass claims: usable start 2–5 s, group change <300 ms, channel-list overlay <200 ms, picture+sound switch ~2 s. Baseline 5 s anecdotal; paired host runs with synthetic 2k/50k/75k (larger as existing benchmark suite) and same measurement method, compare against 1.4.0. Record actual device runs separately, no regression that user can feel, startup remains local and responsive. Native quota/RAM/flash remain unknown.
- Default private source masked; during explicit editor reveal only what is needed and re-mask on every Done/Cancel/Back/blur/close/operation/background path. Never expose raw URL/token/credentials or copy real media catalog into tests, logs, reports, screenshots or fixture artifacts. Use neutral IDs and synthetic examples. Do not commit local playlist-config.js.
- No intermediate signing/installations; preserve installed working catalog while implementing on host. No sync/reset experiments, uninstall, downgrade, probe, quota exhaustion or raw dumps. Stop if catalog lost, wrong source, autoplay, uncontrolled playback or secret exposure. #24 remains deferred until separately reopened and passed; main/release gate remains closed.

## 5. Verification and acceptance matrix

Each PR: run applicable existing/new checks and full CI. At final integration, execute all scripted validation (JS syntax and ES5, offline structure/privacy/manifest, Node tests, release prepare allow-list, Python structural validator, check-layout.js, check-player-settings.js, synthetic parser/repository/series/offline/phase benchmarks as present in `.github/workflows/validate.yml`). Use LF source checkout; version/manifest assertions stay consistent if changed in later separately authorized packaging step. Test changes preserve the original behavioral guarantees. Report real tool results and failures, unrun checks as pending. Do not claim CI success without a completed green run for exact SHA. Host screenshots use synthetic data at both logical viewports. 

| ID | Verification | Expected |
|---|---|---|
| P4-01 | Header/view routes, all five entries | one logical visible focus, no duplicate library search; current playback return reachable |
| P4-02 | Search all scopes, edit/clear, native TV IME Done/Cancel/Back | same term on scope switches, correct results/group context, no hidden focus |
| P4-03 | Pending/partial/empty/error/retry, held arrows, stale reads and boundary 49/50/51 and 99/100/101 | bounded and honest results, no skipped/duplicated entry or stale takeover |
| P4-04 | Search results/detail/play, close to previous library, generation invalidation, restart/offline | logical selection restored, explicit playback only, safe fallback, local catalog retained |
| P4-05 | Settings before/during/after startup and after scrolling both lists, from search/live/VOD | no gray lines on actual TV, visible active menu, correct return focus and scroll |
| P4-06 | Settings categories, editor masking, operation state/confirm dialog and diagnostics | accessible controls, one diagnostic presentation; partial count identified, unknown quota; no destructive TV operation |
| P4-07 | Live/info, movies and series grid layout, long strings and varied/missing artwork | readable two-row aim, safe edges, correct virtual geometry, no stretch, clipping or fake metadata |
| P4-08 | Movie detail with/without valid resume, series nesting, Back, search-to-detail | actual metadata/actions, no autoplay, original logical parent restored |
| P4-09 | Unavailable/failed stream, rapid switches and late callbacks, same-source return | correct status, bounded retry, no false playing marker, no retune from arrows |
| P4-10 | SD/HD/FHD/4K, overlays, menu/back, VOD pause/seek/track/history, ≥60 min session | verify actual picture and sound plus session controls; physical stream-dependent checks not inferred |
| P4-11 | Controlled cold/warm startup, offline, group/search/overlay responsiveness and channel change | record median/range per prior TV checklist, preserve elapsed performance and resource bounds |
| P4-12 | Existing catalog/source/count/settings/resume pre/post update | in-place preservation, no automatic import; no reset/sync tests, no hidden privacy leaks |

All P4 TV cases initially **TV pending**. Complete relevant original A–F checklist without conflating IDs, and record remaining NOT SHOWN items. Use exact source SHA, CI run, signed WGT hash and manifest/version, matched author/distributor identity, firmware, viewport, network, timing method and Inspector status. Record neutral source IDs, actual picture + sound, explicit error codes, pass/fail/unrun. If official checklist criteria are missed, report them, do not waive. 

## 6. Candidate preparation, release block and rollback

After reviewed 4A–D integration, ask owner for approval to prepare version 1.4.1 candidate. Perform version-related manifest/assertion updates on separate reviewed PR only after authorized, do not alter identity or approved icon; validate release allow-list and release project with no embedded credentials. Owner signs using same approved profile, verifies signed archive/identity and exact WGT hash; owner authorizes each in-place TV install. No sign/build/install/release during this planning action, no automatically selected configuration. Then one consolidated functional TV re-acceptance; further corrections may require another explicitly authorized forward candidate. No guarantee that a single install is sufficient.

**Production release and main merge remain blocked by #24 regardless of UI success.** Sync/deletion issue remains on its original separate track and is not authorized for investigation or implementation here. Safe source rollback is a reviewed forward revert/fix on integration branch; device downgrade is not guaranteed. Never uninstall/clear or overwrite the installed catalog as rollback. Preserve original 1.4.0 source and locally verified package. 

For every implementation package, return what changed and why, changed files, exact automated/CI results, Tizen 4.0 compatibility, physical TV tests still needed, known risk and rollback point. A green documentation PR is not app/device acceptance.

## 7. Exact next decision

The owner should review the documentation-only PR and separately approve assigning **#49** to GitHub Copilot. Keep #50–52 unassigned until their preceding package is independently reviewed. No source changes have been authorized by approval of this plan.
