# StreamX Performance & Architecture Plan

Status: Proposed — planning only; no application code changed by this document.
Target device: Samsung GQ55Q8FNG (2018), Tizen 4.0, Samsung TV Web Runtime.
Repository branch at planning time: `ui-redesign`.
Primary goal: make large M3U/M3U Plus playlists responsive and usable on the target TV without sacrificing remote-control navigation or existing playback.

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
- Do not add EPG.
- Do not log, commit, or expose playlist URLs, Xtream credentials, or provider data.
- Prefer progressive, testable changes over a full rewrite.
- Do not switch to a React/Vue framework or introduce a bundler solely to solve list performance.

## 3. Target architecture

### 3.1 Data pipeline

Separate playlist handling into explicit stages:

1. **Download** — fetch the playlist and validate the HTTP response.
2. **Parse** — parse M3U entries incrementally in bounded batches. Do not block the UI with one large synchronous pass. Evaluate a Web Worker only after verifying worker support and behavior on Tizen 4.0; a timer-sliced main-thread parser is the safe fallback.
3. **Normalize** — produce consistent entry records (name, group, type, logo, id, URL, searchable name/group).
4. **Index** — build category indexes and per-view indexes in one pass using maps/sets or plain-object lookup structures supported by the target runtime.
5. **Publish** — expose the completed catalogue to the UI only when safe, while retaining the previous catalogue if a reload fails.
6. **Optional cache** — investigate IndexedDB support and reliability on Tizen 4.0. Cache parsed metadata only if it measurably improves repeat startup and can be invalidated safely. Do not store provider secrets in an insecure new cache.

Show distinct status/progress for downloading, parsing, indexing, and ready state. If exact byte progress is unavailable, show stage and processed-entry counts rather than inventing a percentage.

### 3.2 Catalogue and filtering

- Keep the complete catalogue as JavaScript data, not as thousands of DOM elements.
- Build category names and category-to-entry indexes once during normalization.
- Precompute lowercase searchable fields once; do not lowercase every field on every render.
- Filter by view/category/search without mutating the canonical catalogue.
- Debounce search input modestly and avoid rebuilding unaffected UI.
- Preserve stable entry identifiers so selection does not depend on object reference identity.

### 3.3 Virtualized list

Implement a TV-friendly virtualized list/window:

- Render only the visible rows plus a small buffer (initial target: approximately 2–3 screens of rows, tuned on device).
- Reuse or replace a bounded number of item elements; do not create one card per playlist entry.
- Maintain correct scroll height/position while only rendering the current window.
- Keep keyboard/remote focus stable when the rendered window changes.
- Ensure Up/Down navigation, category changes, search results, and selected item remain predictable.
- Load logos lazily only for visible items; provide a fallback tile and avoid repeated failed image requests.
- Test long category lists separately; do not let thousands of categories become another unbounded DOM list.

### 3.4 Playback and memory

- Keep one active video element.
- On channel change or leaving playback, release old media sources and listeners correctly.
- Avoid loading previews or logos for off-screen items.
- Avoid unnecessary full-screen repaint/layout work during focus movement; prefer transform/opacity-only focus effects where possible.
- Keep memory use bounded during repeated playlist reloads and view changes.

### 3.5 Persistence

- Preserve the existing local playlist URL behavior.
- Do not overwrite a URL already saved by the user on the TV with the build-time example config.
- Investigate an IndexedDB metadata cache as a separate optional enhancement, not as a prerequisite for the first performance fix.
- Do not put private playlist configuration into Git or GitHub Actions artifacts.

## 4. Delivery phases

### Phase 0 — Baseline and test fixtures

- Add a small synthetic M3U fixture generator or committed sanitized fixtures (never use the user's provider playlist).
- Test representative playlists at 2,000, 10,000, and 50,000 entries.
- Record download, parse, index, first-render, search, category-switch, and memory observations.
- Use Samsung Web Inspector on the actual TV where possible; record the limitation that startup work may occur before the inspector attaches.
- Capture the current behavior before changing it.

**Exit criteria:** repeatable test data and baseline notes; no private URLs or credentials in fixtures/logs.

### Phase 1 — Parser and indexing

- Refactor parsing into a testable module without changing supported M3U/M3U Plus fields.
- Implement bounded parsing batches with progress updates and cancellation/reload safety.
- Build category and view indexes in one pass.
- Add unit tests for metadata, quoted attributes, commas in names, CRLF/LF, BOM, EXTGRP, empty/malformed lines, and classification.
- Keep the old catalogue available until the new parse succeeds.

**Exit criteria:** parser tests pass; 10,000-entry parsing does not freeze remote/UI interaction on the target TV.

### Phase 2 — Virtualized catalogue UI

- Replace all-entry DOM rendering with a bounded visible window.
- Implement lazy logos and stable focus/selection restoration.
- Optimize category rendering and category-to-entry lookup.
- Debounce search and precompute normalized search strings.
- Verify remote navigation and scrolling at 2,000 / 10,000 / 50,000 entries.

**Exit criteria:** DOM node count remains bounded as catalogue size grows; search and navigation remain responsive on the TV.

### Phase 3 — Persistence and startup

- Measure repeat-startup cost.
- If worthwhile and compatible, add IndexedDB caching with versioning, playlist identity/fingerprint, safe invalidation, and graceful fallback.
- Do not persist secrets beyond the existing user-controlled URL storage.
- On normal startup, restore the saved catalogue locally and do not contact the playlist provider. A network refresh must happen only after the user explicitly chooses **Synchronisieren**.

**Exit criteria:** repeat startup is measurably faster without stale or cross-playlist data.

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

- On the first run (or when no valid local catalogue exists), download and parse the configured playlist, then save the completed catalogue locally.
- On every later launch, load the saved catalogue and make it usable without automatically requesting the playlist URL. Startup must not depend on provider/network availability.
- Do not silently refresh on launch, on a timer, or when changing views.
- Provide an explicit **Synchronisieren** action. Only this action may request the configured playlist URL again.
- During synchronization, keep the current catalogue and playback usable. Download/parse into a staging area; validate the result and publish it only after the full operation succeeds.
- If download, parsing, validation, storage, or the app process fails, retain the previous known-good catalogue. Never replace it with an empty or partially parsed catalogue.
- If IndexedDB is unreliable or unavailable on the target Tizen 4.0 TV, test a compatible persistence fallback before implementation. Confirm storage limits and behavior with realistic catalogue sizes.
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
- Preserve focus visibility, predictable Back behavior, and Samsung remote compatibility. Exact key mapping must be validated on the physical remote; do not assume every remote sends identical key events.

**Acceptance criteria:** opening/closing the channel overlay does not interrupt playback; previous/next stays inside the active group; the overlay shows only that group's channels; confirming a different channel switches playback; Back closes the overlay before leaving playback.



## 5.3 Startup destination

- After restoring the locally saved catalogue, StreamX must open **Live TV** by default on every launch.
- Do not restore the last-used Movies or Series view as the startup destination.
- If no local catalogue exists yet, guide the user through the initial playlist load; after a successful load, open Live TV.
- If the local catalogue is available but empty or invalid, show a clear recoverable state rather than attempting an automatic network refresh.

**Acceptance criteria:** every normal launch with a valid local catalogue opens Live TV, with no automatic playlist request.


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
5. Review the diff before merging. Do not auto-merge changes that have not passed CI and real-TV checks.
6. Pull the approved branch locally, build a signed WGT, and test it on the Samsung TV before moving to the next phase.

### Suggested first Codex task

"Read `docs/STREAMX-PERFORMANCE-PLAN.md` and inspect the current StreamX implementation. Do not change production app behavior yet. Complete Phase 0 only: add safe synthetic M3U test fixtures/generator and a reproducible benchmark/test procedure for 2k, 10k, and 50k entries. Never use or request the real private playlist URL. Add automated checks where practical, preserve Tizen 4.0 compatibility, run the checks, and report baseline limitations. Do not start Phase 1 until the Phase 0 results have been reviewed."

## 7. References

- Samsung Developer — [Web App (HTML5) Memory Optimization Guide](https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html): DOM/list virtualization, memory, image loading, JavaScript and media resource management.
- Samsung Developer — [Launch Time Optimization](https://developer.samsung.com/smarttv/develop/guides/application-performance-improvement/launch-time-optimization.html): minimize startup code and defer non-critical work.
- Samsung Developer — [Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html): inspect layout, memory, network, and JavaScript on a target TV.
- Samsung Developer — [Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): verify web API and engine support by Tizen version.

---
This plan is a proposal. Measure first, implement in phases, and validate on the actual Tizen 4.0 television.
