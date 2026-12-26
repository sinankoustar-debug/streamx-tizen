# StreamX 1.4.2 TV correction plan

## Baseline and owner evidence

The owner installed 1.4.1 from `372a66ed13c5617876c08948330c72c6767140d5` (#58) on the Samsung GQ55Q8FNG, Tizen 4.0. The signed WGT was 149574 bytes with SHA256 `1ADB0E071A697EA27FDB2679A168DA0ED9DD2987FCB835CD6E96418526DD8AE7`. The owner reported A1–A14 OK and a 5-second start. Displayed counts matched 1.4.0 at 35,467 Live, 7,553 Movies and 31,779 raw Series entries. These counts do not verify every record. The original settings line was reported gone. A separate short mark was visible in movie detail.

Later photos exposed additional issues. The stale-page warning outlived the failed list, including while Live video was available. A settings frame showed overlapping controls. Photos alone cannot establish duration, native callback ordering, audio or a storage cause. Keep the existing installation and working catalog intact. Do not reproduce by resetting or synchronizing on that TV.

## Delivery

Target `feature/phase-2-3-integration` from the reviewed preceding work. One scoped draft PR per package. Read AGENTS.md and the repository workflow and performance plan. Tizen 4.0, ES5, no new dependencies. Preserve app identity, AVPlay-only, manual refresh, existing catalog and resume data. Synthetic fixtures only. No private URLs, storage schema/write changes, quota experiments, version bump, merge, signing, install or release. #24 remains separate. Report automated checks and pending TV checks separately.

Start with 5A. Review changes and CI on the latest commit before integrating each package. Base subsequent work on the integrated predecessor. Keep 1.4.1 as the comparison point throughout. No private TV captures in the repository.

### 5A — Fix stale Series reads and persistent REPO_STALE_PAGE warnings (#59)

The TV showed a failed Seasons view, then populated seasons and episodes while the same warning persisted in Search, Settings and Live. Reproduce with synthetic delayed reads. Inspect app.js renderLocal, viewIdentity, applySnapshot, failure/status ownership, js/series-browser.js serials, progressive publication and js/list-data.js cancellation. Establish which pathways can cause each symptom. Do not assume a quota failure.
- Test opening a title during progressive indexing, fast group/title changes, Back, search entry/exit, paging and late callbacks after a new selection. Include two titles with different season counts. Assert the current title, rows, page, focus and Back hierarchy stay consistent.
- Obsolete work must never blank a newer view or publish an unrelated error. Recover a current stale read with bounded work and explicit retry on persistent failure. Never publish an invalid generation or spin. Clear only the resolved view's warning. Preserve genuine sync, audit, storage and corruption errors.
- Prove with failing-before and passing-after regressions including a real failure control, no extra writes, sync, playback or unbounded reads. Document any unconfirmed TV trigger and exact retest steps.

### 5B — Make remote navigation follow visible rows and columns (#60)

Audit the D-pad routes in settings, search, pagers, movie actions, dialogs and player overlays. In particular settings currently traverses horizontally arranged controls with Up/Down.
- Left/Right moves between enabled neighbors in a row. Up/Down changes rows with nearest logical column. At the left edge of settings content return to the category rail. Preserve Back hierarchy, visible focus, disabled/hidden control exclusion, text editing/IME and held-key boundaries.
- Cover focus on every reachable action, including first/last rows, and single OK activation. Arrow movement never triggers playback, confirmation, reset or sync. Verify 720p and 1080p.

### 5C — Prevent overlapping settings panels and align category selection (#61)

A TV frame showed Xtream controls over Storage and Diagnostics. Another showed About focused while Storage remained visible. Distinguish the old OK-to-select behavior from the overlap.
- Up/Down on the rail immediately displays the corresponding panel while focus stays on its category. Right enters controls, Left at the first column returns. About must have a safe return path even without inputs. Preserve draft/cancel behavior, credential masking and operation locks.
- Exactly one panel visible and interactive. Test rapid and held category changes, late diagnostics, IME, open/close during loading, and return from playback. Check rendering after scroll, with no background scrollbars or stale text. Test synthetic confirmations without device writes.

### 5D — Put the search field before the Live TV, Filme and Serien filters (#62)

Show heading, full-width search row with clear action, then horizontal Live TV / Filme / Serien selectors, followed by results. Start on the field. OK opens the native editor. Down reaches filters and then results. Preserve the term across scope changes and restore the original selection on Back.
- Test Done/Cancel/Back, clearing, no results, partial and late results, stale requests, group context and retained query across all three scopes. Keep functional filters. Review whether a nonfunctional group rail can be omitted. Show accurate counts without a full scan. Preserve lazy loading, capped caches and explicit activation.

### 5E — Polish library, detail and playback layouts on TV (#63)

Check the partial bottom Live row, uneven pager heights, movie detail scrollbar remnant and cramped hierarchy footer. Keep intentionally scrollable content reachable. Fit full rows where practical and keep focused rows fully visible. Align pagers, improve spacing and missing-artwork fallbacks, preserve aspect ratios and selection markers.
- Validate real browser geometry, long strings, portrait/landscape and missing covers, ten complete cards in five columns at the two reference sizes, measured virtual-list geometry, resize, Back and held arrows. Keep fullscreen AVPlay and overlays intact.

### 5F — Clarify loading, counts and contextual status messages (#64)

During startup the TV showed an empty list message alongside catalog checking. Separate loading, empty, partial, ready, retry and genuine failure. Use local season and episode counts, avoid presenting raw catalog totals as a title count. Use concise German labels and one navigation hint per context, including Live search.
- Preserve the error ownership fixes from 5A and actionable diagnostics. Test slow boot, successful recovery, empty data, partial indexing, real errors, retries and rapid view changes. Never hide unresolved storage failures or expose secrets.

### 5G — Audit integration and prepare the 1.4.2 TV retest (#65)

Compare the integrated changes against 372a66e. Run the full host suite, workflow checks, both browser sizes, synthetic race and performance comparisons. Report exact commits, timings, bounded reads and unresolved risks. Validate no regression in AVPlay, privacy, version identity or stored settings.
- Prepare the owner checklist for matched startup runs against the reported 5 s, offline restart, catalog counts/resume, search IME, remote focus, fast settings transitions, series indexing and recovery, Live overlays, failed streams, VOD and a 60-minute session. Distinguish TV evidence and host results. Include a safe forward fix plan. Keep version preparation, signing and installation separate. #24 remains open.

## Decision after 5G

Record each case as passed, failed or untested. Keep the prior [Phase 4 acceptance matrix](PHASE-4-IMPLEMENTATION-PLAN.md) alongside these checks. Any later 1.4.2 version-only change needs a separate review, fresh CI and an in-place signed candidate with matching certificates. No uninstall or downgrade. Production and main stay blocked by #24.
