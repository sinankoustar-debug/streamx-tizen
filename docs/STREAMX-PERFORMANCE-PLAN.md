# StreamX Performance & Architecture Plan

Status (2026-12-08): **Phase 1 implementation authorized; isolated IndexedDB step 0 closed with owner-accepted limitations.** This revision updates documentation only; production implementation and integrated acceptance remain pending.
Target device: Samsung GQ55Q8FNG (2018), Tizen 4.0, Samsung TV Web Runtime.
Repository branch at planning time: `ui-redesign`.
Primary goal: make large M3U/M3U Plus playlists responsive and usable on the target TV without sacrificing remote-control navigation or existing playback.

## 0. Current decision and authoritative phase mapping

The project owner has explicitly ended the isolated IndexedDB test phase and authorized implementation of Phase 1, steps 1–7, under the [implementation plan](PHASE-1-IMPLEMENTATION-PLAN.md). The [step-0 report](PHASE-1-STEP-0-REPORT.md) records the original **9/9** Baseline tests, complete validation of **2,000 + 10,000 + 50,000 = 62,000 synthetic records**, persistence, retained data across app updates, transaction rollback, and the successful `onblocked` test on **Baseline 1.1.2**. These probe results do not certify the unimplemented StreamX integration.

Hard process termination and crash recovery remain **not established**; further isolated tests are explicitly skipped. Resource measurement, UnlimitedStorage comparison and manual StreamX isolation after probe uninstallation are also **skipped / not established**. The owner accepts these limitations; they no longer block implementation. No omitted test is PASS, no maximum quota is known, and no new privilege is planned. The probe and SDB experiments are not continued as a prerequisite.

This phase mapping supersedes the older optional-cache/later-storage ordering: **Phase 1 now includes the required offline catalog and startup/sync integration as well as parser/indexing**. Phase 2 delivers the group-based virtual UI, central remote/focus handling and compact playback overlays. Phase 3 hardens and measures the integrated behavior where evidence is available; Phase 4 performs final regression/release. Step 7 testing accompanies the Phase-1 work rather than requiring an installation after every source step.

## 1. Current-state findings

The current implementation is a single-page, dependency-free HTML/CSS/JavaScript app. Inspection of `app.js`, `index.html`, and `styles.css` found several concrete scaling problems:

1. `loadPlaylist()` downloads the entire response as one text value, then calls `parseM3U()` synchronously. Parsing uses `split(/\\r?\\n/)` and `forEach`, so a large playlist can block the UI thread.
2. `render()` filters the active catalogue, rebuilds category controls, filters again for the visible result, clears the list, and creates a DOM card for every matching entry.
3. Category collection uses `groups.indexOf()` for every entry. This repeatedly scans the growing category array and is avoidable.
4. Every card is created with its logo image immediately. A large catalogue can therefore create many DOM nodes and trigger many image requests even though only a small portion is visible.
5. The search `input` event calls `render()` for every keystroke, repeating the full filtering and DOM rebuild.
6. The loading UI reports a generic loading message but does not show download/parse/render stages or useful progress.
7. The existing app targets Tizen 4.0. Modern APIs, CSS features, build tooling, or worker assumptions must not be introduced without verifying compatibility with the actual 2018 TV.

These findings are based on the current repository source, not a measured performance profile. The first implementation stage must establish a repeatable baseline on the real TV.

## 2. Product and compatibility principles

- Keep the current lightweight, dependency-free web-app approach unless measurements prove a library or larger rewrite is necessary.
- Treat Tizen 4.0 / the 2018 TV as the compatibility floor. Avoid assuming current Chromium behavior.
- Keep the UI thread responsive during download, parsing, indexing, filtering, and rendering.
- Keep only the visible list window plus a small buffer in the DOM.
- Preserve Samsung remote navigation, focus visibility, Back behavior, and video playback.
- Keep the classic compact TV interface; remove the synthetic aggregate group “Alle” in Phase 2 and navigate actual content groups instead.
- Always start in Live TV and restore the last valid Live-TV group, with a deterministic nonempty-group fallback.
- Centralize remote activation and focus handling; a single OK press must not activate a second action after focus moves or a native click follows. Arrow-key repeat remains usable for navigation.
- Do not add EPG.
- Do not log, commit, or expose playlist URLs, Xtream credentials, or provider data.
- Prefer progressive, testable changes over a full rewrite.
- Do not switch to a React/Vue framework or introduce a bundler solely to solve list performance.

## 3. Target architecture

### 3.1 Data pipeline

Separate playlist handling into explicit stages:

1. **Download** — fetch the playlist and validate the HTTP response.
2. **Parse** — parse M3U entries incrementally in bounded batches on the main thread with timer yields. Do not block the UI with one large synchronous pass. Phase 1 assumes neither Web Workers nor ReadableStream and adds no dependency.
3. **Normalize** — produce consistent entry records (name, group, type, logo, id, URL, searchable name/group).
4. **Index** — build category indexes and per-view indexes in one pass using maps/sets or plain-object lookup structures supported by the target runtime.
5. **Publish** — expose the completed catalogue to the UI only when safe, while retaining the previous catalogue if a reload fails.
6. **Required local catalog (Phase 1)** — use the device-tested IndexedDB subset as the canonical offline store. Stage a separate generation in bounded batches (250 records as starting value), cursor-validate its persisted contents and publish complete metadata, active pointer and active source URL in one transaction. Keep the old catalog/URL usable until commit. Preserve the matching URL per completed generation for previous-pair recovery. No LocalStorage catalog fallback or UnlimitedStorage default.

Show distinct status/progress for downloading, parsing, indexing, and ready state. If exact byte progress is unavailable, show stage and processed-entry counts rather than inventing a percentage.

### 3.2 Catalogue and filtering

- Keep the canonical catalog in IndexedDB and compatible in-memory indexes, not as thousands of DOM elements; release transient text/record copies promptly.
- Build category names and category-to-entry indexes once during normalization.
- Precompute lowercase searchable fields once; do not lowercase every field on every render.
- Filter by view/category/search without mutating the canonical catalogue.
- Debounce search input modestly and avoid rebuilding unaffected UI.
- Preserve stable entry identifiers so selection does not depend on object reference identity.
- Distinguish within-generation sequence from cross-generation entry identity; reordering/duplicate labels must not break selection reconciliation.
- Group queries expose canonical ordering and a fallback content group for entries without a group. Phase 2 removes “Alle” without hiding ungrouped entries; search and channel navigation operate within the selected group.

### 3.3 Virtualized list

Implement a TV-friendly virtualized list/window:

- Render only the visible rows plus a small buffer (initial target: approximately 2–3 screens of rows, tuned on device).
- Reuse or replace a bounded number of item elements; do not create one card per playlist entry.
- Maintain correct scroll height/position while only rendering the current window.
- Keep keyboard/remote focus stable when the rendered window changes.
- Ensure Up/Down navigation, category changes, search results, and selected item remain predictable.
- Load logos lazily only for visible items; provide a fallback tile and avoid repeated failed image requests.
- Test long category lists separately; do not let thousands of categories become another unbounded DOM list.
- Remove the “Alle” aggregate selector and keep the selected real group visible and restorable. Use the same group data contracts for compact channel/group overlays.
- Centralize remote focus/activation for list windows, groups and overlays; recycled DOM nodes must not become unintended activation targets.

### 3.4 Playback and memory

- Keep one active video element.
- On channel change or leaving playback, release old media sources and listeners correctly.
- Avoid loading previews or logos for off-screen items.
- Avoid unnecessary full-screen repaint/layout work during focus movement; prefer transform/opacity-only focus effects where possible.
- Keep memory use bounded during repeated playlist reloads and view changes.

### 3.5 Persistence

- Preserve the existing local playlist URL behavior.
- Do not overwrite a URL already saved by the user on the TV with the build-time example config.
- Implement IndexedDB as the canonical local catalog in Phase 1, using the Baseline evidence and explicitly accepted gaps. Normal startup is local; after successful initial loading only explicit **Synchronisieren** downloads the playlist again.
- A newly entered source URL remains in memory until the final catalog transaction commits; retain the old catalog and URL on any pre-commit failure. Update the existing URL mirror only afterward, with nonfatal mirror repair from the committed pair on restart.
- Store the last selected valid Live-TV group as a small preference separately from catalog publication. A normal app update/restart preserves it; missing groups use a deterministic fallback. Always open Live TV regardless of the previous view.
- Do not put private playlist configuration into Git or GitHub Actions artifacts.

## 4. Delivery phases

### Phase 0 — Baseline and test fixtures

- Add a small synthetic M3U fixture generator or committed sanitized fixtures (never use the user's provider playlist).
- Test representative playlists at 2,000, 10,000, and 50,000 entries.
- Record download, parse, index, first-render, search, category-switch, and memory observations.
- Use Samsung Web Inspector on the actual TV where possible; record the limitation that startup work may occur before the inspector attaches.
- Capture the current behavior before changing it.

**Exit criteria:** repeatable test data and baseline notes; no private URLs or credentials in fixtures/logs.

### Phase 1 — Offline-first catalog, parser and indexing

- Refactor parsing into a testable module without changing supported M3U/M3U Plus fields.
- Implement bounded parsing batches with progress updates and cancellation/reload safety.
- Build category and view indexes in one pass.
- Add unit tests for metadata, quoted attributes, commas in names, CRLF/LF, BOM, EXTGRP, empty/malformed lines, and classification.
- Keep the old catalog/URL usable through download, parsing, persisted validation and final commit; a successful parse alone must never replace it.
- Implement the steps 1–7 in the Phase-1 plan: versioned IndexedDB staging, persisted-content validation, atomic catalog/URL publication, previous-pair recovery and safe quota/write-error handling. Never delete the active catalog to make room.
- Replace automatic startup downloads with local catalog startup in Live TV and restoration of the last valid Live group. Only the guarded one-time initial bootstrap may download automatically; mark the attempt before the request and do not retry silently after failure.
- Provide manual **Synchronisieren**, keeping playback, selection, group, current navigation and focus usable during work. No automatic playlist synchronization after successful initial loading, on later launches, on timers or view changes.
- Preserve existing app/package/profile/required-version values and private configuration behavior. No new dependency, no UnlimitedStorage standard and no EPG.

**Exit criteria:** parser/index/repository/startup/sync and fault-injection checks pass; ordinary integrated TV checks confirm local startup, manual sync, URL integrity, group restoration and existing remote/playback behavior. Parsing is bounded and tested with synthetic 2k/10k/50k data. List accepted step-0 omissions explicitly; host models do not prove physical crash recovery. Step 0 no longer blocks implementation.

### Phase 2 — Group navigation, virtual lists and compact playback UI

- Replace all-entry DOM rendering with a bounded visible window.
- Implement lazy logos and stable focus/selection restoration.
- Optimize category rendering and category-to-entry lookup.
- Debounce search and precompute normalized search strings.
- Verify remote navigation and scrolling at 2,000 / 10,000 / 50,000 entries.
- Remove group **“Alle”**. Use selected content groups for list/search/channel navigation; retain a real fallback group for ungrouped entries and restore the last valid Live group.
- Keep a **classic, compact TV interface** with bounded virtual channel lists and delayed sender-logo loading for the visible window/buffer; no framework or poster-first redesign.
- Provide **full-screen playback** with previous/next channel only within the selected group; define/test behavior at group boundaries.
- Provide compact **channel-list and group overlays** during playback. Opening/closing or navigating overlays must not recreate or interrupt the video; channel confirmation alone retunes. Back dismisses the active overlay first.
- Use one **central remote-control/focus route** for normal lists, group selection, overlays, settings and sync. Capture the activation target, suppress repeated OK keydowns and trailing native clicks even after focus changes, retain arrow repeats and recover safely from missing/late keyup. Automatic focus changes never activate controls. Verify with the Samsung Smart Remote; do not claim a host event model as real-TV proof.
- No EPG.

**Exit criteria:** no “Alle” selector; every entry remains reachable through a content group. DOM size and logo requests are bounded by the visible list window, group navigation/search are responsive, focus survives virtualization, one OK gesture produces one intended activation, overlays preserve playback, and channel switching stays within the selected group. Test actual remote/Back behavior on the TV.

### Phase 3 — Integrated performance and storage hardening

- Measure repeat-startup cost.
- Tune the already implemented IndexedDB/parser/index/startup pipeline using reproducible synthetic inputs and observations; storage is not optional or deferred to this phase.
- Keep committed source URLs and catalog stream URLs only in app-private storage; no credentials in diagnostics, public fixtures or build/CI artifacts.
- On normal startup, restore the saved catalogue locally and do not contact the playlist provider. A network refresh must happen only after the user explicitly chooses **Synchronisieren**.
- Recheck generation cleanup, error recovery, retained group preference and sync latency as the UI becomes virtualized. Unknown RAM/quota metrics remain unknown; no deliberate storage exhaustion and no silent reopening of the accepted probe omissions.

**Exit criteria:** record actual available startup/query/sync measurements and regressions without stale/mixed catalog-URL pairs; preserve offline startup and manual-only refresh. Missing physical crash/resource/privilege evidence remains explicitly qualified rather than fabricated.

### Phase 4 — Regression and release

- Run syntax checks and repository validation in GitHub Actions.
- Test the signed WGT on the actual 2018 TV.
- Verify M3U live channels, movies, series categorization, playback, search, category filters, reload failure, Back key, and remote focus.
- Compare timings against Phase 0 baseline.
- Keep a known-good release/commit available for rollback.

**Exit criteria:** all functional checks pass and performance improves against baseline on the real TV.

## 5. Initial acceptance targets

These are engineering targets to measure and refine, not guarantees before testing:

- 2,000 entries: playlist processing should complete without a noticeable UI freeze; loading stages remain visible.
- 10,000 entries: UI and remote remain responsive during processing; list DOM remains bounded.
- 50,000 entries: app should either handle the catalogue in a controlled manner or show a clear, recoverable limit/error rather than freezing/crashing.
- Search should not rebuild thousands of DOM nodes per keystroke.
- Only visible logos should be requested.
- No regression in playback, remote navigation, or Tizen 4.0 compatibility.


## 5.1 Offline-first catalogue and manual synchronization

This is a product requirement, not an optional optimization:

- Only a successfully opened, newly initialized database with a configured URL and no prior bootstrap attempt may perform the one-time initial download/parse/store. Commit the attempt marker first. Missing/corrupt existing catalog, storage-open failure or previous bootstrap failure must show manual recovery, not an automatic download.
- On every later launch, load the saved catalogue and make it usable without automatically requesting the playlist URL. Startup must not depend on provider/network availability.
- Do not silently refresh on launch, on a timer, or when changing views.
- Provide an explicit **Synchronisieren** action. Only this action may request the configured playlist URL again.
- During synchronization, keep the current catalogue and playback usable. Download/parse into a staging area; validate the result and publish it only after the full operation succeeds.
- If download, parsing, validation, storage, or the app process fails, retain the previous known-good catalogue. Never replace it with an empty or partially parsed catalogue.
- The tested IndexedDB subset is the chosen store. If it cannot be opened, show a recoverable storage error and retain any already-loaded catalog; do not publish volatile sync data as an offline catalog and do not fall back to LocalStorage catalog writes. Unknown quota cannot be inferred from the successful synthetic probe; fail staged writes safely while retaining active data.
- Publish the complete catalog and newly entered source URL atomically. Before commit keep the previous active URL; after commit repair an unavailable LocalStorage URL mirror from the canonical pair. Keep each previous complete generation paired with its own URL for recovery.
- Show last successful synchronization time and a clear success/failure message. A failed sync must explain that the previous catalogue is still available.
- Do not expose the private playlist URL in logs, diagnostics, fixtures, Git history, or UI error messages.

**Acceptance criteria:** after a successful first load, repeated cold launches work offline from the saved catalogue; no playlist network request occurs until the user explicitly selects **Synchronisieren**; failed or interrupted sync leaves the old catalogue intact.

## 5.2 Live-TV playback and group-aware channel navigation

When the user selects a live channel from a group, switch to a dedicated full-screen playback view. Keep this view optimized for the TV remote and preserve the current group context.

- **Full-screen playback:** show the video as the primary content. Display channel name/number briefly after a channel change, then keep overlays unobtrusive.
- **Previous/next channel:** Up/Down (or another clearly documented remote mapping after testing) navigates only within the currently selected group. Define behavior at the first/last channel consistently; do not unexpectedly jump to another group.
- **Group channel-list overlay:** an explicit remote action opens a compact, readable overlay listing channels from the current group. The video continues playing behind it and must not be re-created or restarted just because the overlay opens/closes.
- **Selection:** highlight the currently playing channel. The user can move focus through the overlay and confirm another channel; only confirmation changes playback.
- **Dismissal:** Back closes the overlay first. It should return to full-screen playback, not leave the player, unless the overlay is already closed.
- **Group changes:** keep group switching as a separate, intentional action. After a group is changed, update the overlay and previous/next navigation to that group.
- **Compact group overlay:** offer actual content groups, never “Alle”; navigating/opening it leaves the current video running. Confirm the group deliberately, then confirm a channel to retune. Keep the last selected Live group for subsequent app starts.
- Preserve focus visibility, predictable Back behavior, and Samsung remote compatibility. Exact key mapping must be validated on the physical remote; do not assume every remote sends identical key events.

**Acceptance criteria:** opening/closing the channel overlay does not interrupt playback; previous/next stays inside the active group; the overlay shows only that group's channels; confirming a different channel switches playback; Back closes the overlay before leaving playback.



## 5.3 Startup destination

- After restoring the locally saved catalogue, StreamX must open **Live TV** by default on every launch.
- Restore the last selected valid Live-TV group. If it no longer exists or has no channels, select the first nonempty Live group in canonical order; if none exists, show the compact empty state. A legacy “Alle” preference is not a valid group to restore.
- Do not restore the last-used Movies or Series view as the startup destination.
- If no local catalogue exists yet, guide the user through the initial playlist load; after a successful load, open Live TV.
- If the local catalogue is available but empty or invalid, show a clear recoverable state rather than attempting an automatic network refresh.

**Acceptance criteria:** every normal launch with a valid local catalogue opens Live TV in the last valid group (or documented fallback), with no automatic playlist request, including after an ordinary app update or prior Movies/Series use.


## 5.4 UI direction: classic and compact IPTV receiver

The visual and interaction direction is **classic, compact IPTV receiver**, not a Netflix-style poster-first interface.

- Prioritize fast channel access, compact lists, clear group navigation, and predictable remote-control operation.
- Use a restrained dark theme with high text contrast and a clear focus indicator.
- Prefer compact rows with channel number, logo (when available), and channel name. Avoid oversized cards and excessive empty space.
- Keep the live video as the primary surface; overlays should be compact, readable from normal TV viewing distance, and dismissible with Back.
- Use posters in Movies/Series where they add value, but keep the library information-dense and easy to browse with the remote.
- Keep transitions short and subtle; avoid decorative animation, autoplay previews, and background work that competes with playback.
- Maintain consistent placement and behavior for Back, OK, group switching, search, favorites, and synchronization.
- Design for the actual 1080p TV resolution and validate font sizes, focus states, and overscan-safe spacing on the physical Samsung TV.
- Centralize focus ownership and action routing across lists/overlays. Focus moved by rendering, disabling a button or closing an overlay remains predictable and never triggers an extra action from a held OK key or native click.

**Acceptance criteria:** common actions (open a group, select a channel, open/close the channel list, switch channels, and return) require few remote presses; the current focus and selected channel are always obvious; no oversized poster-first layout is introduced.

## 6. Codex implementation workflow

Codex should implement the plan in small, reviewable pull requests/commits. Do not ask Codex to rewrite the whole app in one task.

1. Connect the GitHub repository `sinankoustar-debug/streamx-tizen` to Codex.
2. Start with the repository's `ui-redesign` branch and ask Codex to read this document before editing.
3. Have Codex complete Phase 0 first, then submit a reviewable change with fixtures/tests and baseline instructions.
4. Assign one phase at a time. Require Codex to:
   - inspect the current code and preserve existing behavior;
   - check Tizen 4.0 compatibility before using APIs/CSS;
   - avoid dependencies unless justified;
   - add/update tests and GitHub Actions validation;
   - run all available checks;
   - summarize changed files, risks, test results, and manual TV tests still required.
5. Review source/test packages before integration. For Phase 1 combine steps **1+2**, **3+6**, then **4+5** with remaining URL wiring; step **7** accompanies each package. Keep URL commit semantics in the storage package, not as a late patch.
6. After host checks, plan **one integrated signed WGT/device session** for Phase-1 functional acceptance, instead of an intermediate build/install per step. Additional corrected candidates require an actual defect, not merely a completed source step. Do not merge or claim device validation without real results. No builds, installations, commits or pushes are performed by this documentation update.

### Next authorized implementation task (separate from this documentation update)

Implement Phase-1 steps 1–7 under the updated implementation plan in its A/B/C packages, with dependency-free host tests from the start. Treat step 0 as closed with accepted limitations. Preserve catalog/URL atomicity, current playback, private config, ES5/Tizen 4.0 and manual-only post-bootstrap sync. Prepare one integrated device candidate after host verification; do not resume probe/SDB work or treat omitted evidence as PASS. The current task ends with documentation only.

## 7. References

- Samsung Developer — [Web App (HTML5) Memory Optimization Guide](https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html): DOM/list virtualization, memory, image loading, JavaScript and media resource management.
- Samsung Developer — [Launch Time Optimization](https://developer.samsung.com/smarttv/develop/guides/application-performance-improvement/launch-time-optimization.html): minimize startup code and defer non-critical work.
- Samsung Developer — [Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html): inspect layout, memory, network, and JavaScript on a target TV.
- Samsung Developer — [Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): verify web API and engine support by Tizen version.

---
This plan records the owner's implementation authorization and accepted evidence limits. Implement in reviewable packages, then report actual integrated host/TV results separately. The documentation revision changes no application behavior.
