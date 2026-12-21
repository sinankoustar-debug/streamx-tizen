# StreamX Phase 3B — Live TV and search

Issue: #40. Base: `feature/phase-2-3-integration` at
`9f23d210a8d4a089e5167251465b536a2bff00b6` (PR #39 merge, Phase 3A). Working
branch `feature/phase-3b-live-search`. Host-only evidence; no signing,
packaging, TV installation or physical acceptance. Phase 3C is not started.

## Scope implemented
- **Three-column Live TV browser** (`index.html`, `styles.css`): new
  display-only `<aside id="live-info">` after the channel panel. With
  `#app.area-live`, measured host widths at 1920×1080 are groups 378, channels
  738, sender information 644 with two 16px margins (1792px content). At
  1280×720: 252 / 485 / 431, with the same proportions. Movies, Series and
  episode lists hide the panel and keep the Phase 3A two-column layout. It uses
  Flex and margins only: no Grid, `gap`, custom properties or transforms.
- **Sender information panel** (`app.js` `updateLiveInfo`): candidate card
  shows the focused row (label "Fokus"); when focus leaves the list it shows
  the logical selection ("Auswahl"). A separate "Aktuelle Wiedergabe" card
  shows `player.entry()` only while the player is valid. When candidate and
  playing entry are the same, the card shows "LÄUFT" and the text
  "Dieser Sender läuft gerade."; otherwise "Nicht die aktuelle Wiedergabe.".
  Hint text follows the existing OK contract (same entry: back to running
  playback, no reopen; other entry: play). Content uses `textContent` only;
  the logo is a clone of an already loaded row image, otherwise the initial
  letter. Cloning uses the already-loaded row image; the panel does not
  enqueue a logo-loader job, read or write the catalog, or tune the player.
  Only rows from the current published window can populate the candidate.
  Replacing a record refreshes its label and group even if the stable ID
  matches. The panel contains no focusable element.
- **Live row geometry** (`js/virtual-list.js`): new `setRowHeight()` /
  `rowHeight()` (and `stats().rowHeight`). `app.js` measures the hidden
  `#row-metric` via `getComputedStyle` (64px Live at 1080p, 43px at ≤1450px,
  52px otherwise; 52 fallback if unavailable or out of 24–128). Row geometry,
  spacer, scroll and focused logical row stay consistent. The default
  `rowHeight||52` and the playback overlay's separate 52px lists are unchanged.
  A window `resize` listener re-measures.
- **Search presentation** (`app.js` `setSearchStatus`, `snapshotListState`,
  `prepareLocalView`, `showViewReadError`):
  - Separate scope badge `#search-context` ("Area · „term“").
  - Distinct `search-pending/partial/complete/empty/error` status classes. The
    existing status texts are unchanged.
  - A new `#list-state` line in the channel panel.
  - The requested view is separate from the published page. A new term,
    uncached area or catalog generation retires the old rows, groups and
    pager anchors immediately. Focus moves off controls being retired before
    they are disabled; current keyboard, modal and player focus stays put.
  - A definitive "Keine Treffer" appears only for a `done` window. Unfinished
    windows say so, and no counts are fabricated.
  - A failed transition leaves the requested area visible with an empty,
    non-actionable results window and an explicit retry. Same-view paging
    can keep its coherent source page on a recoverable read failure;
    catalog invalidation discards both windows and their anchors.
  - Phase 2 cross-area search, indexing, cancellation and cache behavior are
    unchanged.
- The badge ID is `search-context`, not `search-scope`: the retired 1.3.3
  scope toggle ID stays forbidden by `tests/phase2-a.test.js`.

## Preserved
All existing DOM IDs, `#category-list`/`#items`/`#group-pages`/`#catalog-pages`,
group/content pagination, issue-28 search-result group marker, focus
restoration, logical selection, OK/Back/arrow contracts, AVPlay ownership,
storage safeguards, the approved icon, `config.xml` (IDs, version, profile,
`required_version="4.0"`, privileges) and the release allow-list. No dependency
was added.

## Tizen 4.0 compatibility
- ES5 only (`check-es5` passes).
- `classList.toggle(name, force)`, `getComputedStyle` and `cloneNode(false)`
  are Chromium-56-era APIs, and the row-height probe falls back to 52px.
- Two-line name clamp uses `-webkit-line-clamp` with `max-height`/`overflow`
  fallback.
- Error color `#ff8f8f`/`#ffb3b3` is a new presentation choice, not a plan
  token; the error state is also distinguished by text, not color alone.

## Unverified
- **Figma visual parity unverified:** figma.com is unreachable from the agent
  environment (DNS). Implementation follows the written spec in
  `PHASE-3-IMPLEMENTATION-PLAN.md` §3B/§4/§5.
- Real TV viewport, 4K scaling, `resize` events and line-clamp rendering on the
  2018 TV.

## Validation added
- `tests/phase3b-live-search.test.js` (host model, synthetic data):
  - Row geometry: 64px Live / 52px other areas, plus `setRowHeight` focus
    retention and pool bounds.
  - Held Down/Up across 49/50/51 and 99/100/101 with 64px geometry: focus
    stays visible; no autoplay; only read methods; no network requests.
  - Info panel: focus/selection/playing relation, with no retune on arrows.
  - Text-only long/markup names and a missing-logo fallback.
  - Distinct search states, including a held pending read with stale rows
    hidden and no false empty state.
  - Failed term and area transitions, disabled stale actions, retry/clear,
    first-load failure, and re-ordered replies across three areas without
    stealing keyboard focus.
  - Stale catalog paging behind Settings, and same-ID metadata refresh
    after catalog replacement without additional logo-loader requests.
  - Movies/Series reachability and ID inventory.
- `scripts/check-layout.js` (sandboxed Chrome, synthetic DOM, 1920×1080 and
  1280×720):
  - Live row 64/43 and pitch, with the logo inside the row; spacer = records ×
    row; DOM ≤40; focus at 51/99 visible.
  - Column widths 378/738/644 ±1 with 16px gaps, plus 720p proportion.
  - Info panel unclipped, no focusables, `LÄUFT` badge.
  - Five search states visible with scope and list state; the error retry
    fits and has a visible focus outline at both sizes.
  - Non-live areas at 52px without panel; overlay rows stay 52.
- CI (`validate.yml`) runs the new test file, and the layout step name now
  covers 3B.

## Remaining physical-TV checks (consolidated end-of-Phase-3 acceptance)
- Three-column legibility at viewing distance and 64px row comfort.
- Remote traversal across 49/50/51 and 99/100/101 in Live TV.
- Native keyboard search with pending/partial/empty/error states.
- Panel update latency while holding arrows.
- No retune on arrows while Live plays, and OK on the playing entry returns
  without reopen.
- AVPlay transparency behind the shell.

Rollback: revert the 3B merge commit on `feature/phase-2-3-integration` (base
`9f23d21`). No data, storage or manifest migration is involved.
