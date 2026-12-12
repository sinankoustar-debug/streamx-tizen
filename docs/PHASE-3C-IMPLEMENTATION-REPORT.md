# Phase 3C - Movies and Series

Issue: #42. Exact base and rollback point:
`e95b7d306f0127034e1d03981540e370a4359512` on
`feature/phase-2-3-integration`. Its remote tip was checked before creating
`feature/phase-3c-movies-series`; the reviewed Phase 2 ancestor was fetched
and verified despite the initial shallow checkout. The review PR records its
exact head SHA. No merge, signing, WGT build, deployment, installation or
Phase 3D work is authorized or performed.

## Implementation and preserved contracts

- Movies and Series have separate area/tab/category presentation and a bounded
  poster library: five columns at 1920x1080, four at 1280x720. CSS supplies the
  measured minimum tile width, row pitch and gutter; JS uses the actual content
  width to position physical rows/columns. Poster pitch is 440/300px, tile height
  424/288px, gutter 16/12px. Long names use two lines with a bounded overflow
  fallback. Focus outline, selected bar and current-playing badge remain
  independently combinable.
- The main virtualizer uses row/column coordinates for spacer height, scroll,
  pool windows and logical focus. Partial rows clamp vertical movement to an
  existing tile. Left/Right never wrap to another row; the left edge leads to
  groups, the right edge to the applicable pager or search. Up/Down preserve
  the column across automatic page reads. Reverse-read failure exposes the
  correct retry pager. Resize and reordered windows retain stable item focus.
  Main poster/live pool <=40; independent groups and playback-overlay pools
  retain their existing caps. Data pages remain <=100, groups <=50; Live rows
  remain 64/43px and hierarchy/overlay rows remain 52px.
- Only currently visible poster rectangles, including partially visible ones,
  may enqueue the existing image loader. Offscreen buffer tiles do not enqueue.
  The timer rechecks visibility, binding and context before requesting an image.
  Missing/failed covers retain a local initial-letter fallback. Detail only
  clones an already loaded cover, so opening it performs no image request.
- Series title covers are resolved from actual catalog records through bounded
  `getEntries` reads only when a cover exists. The derived index adds one
  nullable numeric cover reference per title, not an image URL, record copy,
  new image service or persisted index. Requests snapshot those references
  before async reads. Ordered title deduplication, progressive completeness,
  failure/retry, cancellation, full-index hierarchy gate, actual numeric
  seasons/episodes, direct unknown-metadata entries and saved-path restoration
  remain intact.
- Movie OK opens detail, not playback. Detail contains only the actual name,
  group and a short validated container label when present; no invented year,
  duration, synopsis or artwork. Explicit Play revalidates the current catalog
  record, then invokes the existing resume/restart and playback route. Back
  restores the original tile. Returning from playback focuses detail Play,
  not a hidden tile; another Back restores the library.
- Detail read ownership includes the published view, navigation revision,
  actual entry and focus. Area/term/catalog retirement closes detail and
  invalidates pending play intent without taking modal/Settings focus.
  Recoverable errors are visible; stale reads cannot play or publish a detail.
  The Phase 3B requested-versus-published page/group ownership, keyboard,
  cache, retry and stale-action fences are unchanged.
- No storage/schema/write-path, resume identity, source/transport, AVPlay
  lifecycle, manifest/version/privilege, icon, dependency or release allow-list
  changes. No preview, autoplay, EPG, network artwork service or per-title
  unbounded DOM. Existing selection persistence remains coalesced; geometry
  navigation does not add catalog scans.

## Review follow-up (PR #43)

- **Hidden-library geometry:** while `.detail-open` hides `.tv-layout`,
  `#items` has zero width. Resize, same-view publication and settings/playback
  returns now keep the last real poster geometry and mark it pending instead of
  falling back to one column. Back hides the detail, reveals the library,
  remeasures, resizes the virtual window and only then restores focus to the
  same logical tile. After paint, `confirmGeometry()` refits once if the
  vertical scrollbar narrowed `#items` (real Chrome: 1396 to 1381 px), so the
  last column no longer sits under the scrollbar.
- **Detail ownership:** a same-view republish creates new row objects. The
  detail now rebinds to the verified current movie row (same `stableId` and
  `catalogId`) and the new published view/revision. A pending Play read is
  fenced and the user is told to press Play again. If the title is gone, the
  detail is retired: Play is disabled, focus moves to Back and a visible message
  points back to the library. Stale or unverified Play never starts playback
  and no longer returns silently. Returning from playback with Play disabled
  focuses Back.
- **Visible-only images:** tiles that are hidden, in the hidden library or
  scrolled out of the viewport release queued cover work (`release`) when
  recycled. Their deferred timer re-checks visibility and retries after reveal.
  The loader's 3 active requests, 40-entry queue cap and text fallback are
  unchanged, and there is no queue expansion.
- **Series cover-read overhead** (`seriesCoverReads` in
  `scripts/benchmark-phase3c.js`): with covers, exactly one additional bounded
  `getEntries` call per non-empty title page read, with at most 100 sequences.
  Without covers there are none.

| Entries | Titles | Title page reads | `getEntries` without covers | `getEntries` with covers | Cover sequences read |
| --- | --- | --- | --- | --- | --- |
| 2,000 | 100 | 1 | 0 | 1 | 100 |
| 10,000 | 500 | 5 | 0 | 5 | 500 |
| 50,000 | 2,500 | 25 | 0 | 25 | 2,500 |

  These are counts only. The zero-latency host model cannot measure native
  IndexedDB latency on the TV, so no per-read time is claimed.
- **New regressions:** three model tests in `tests/phase3c-library.test.js`
  (hidden resize then Back remeasure, same-view rebind/fence/retire, hidden or
  scrolled cover release and retry) fail on the previous head. The new
  `scripts/check-detail-geometry.js` drives the real production app in
  sandboxed Chrome (CDP pipe, stubbed fictional playlist, no network). It opens
  detail, resizes 1080p to 720p, presses Back, and asserts columns, tile width,
  rect widths, column/row pitch, scroll position and focus on the same visible
  logical tile; it then repeats at 1080p. Evidence:
  `start 5 cols/263.4 px/pitch 440; back720 4 cols/219.75 px/pitch 300;
  back1080 5 cols/263.4 px/pitch 440`. It fails on the previous head and also
  when only the hidden-measurement deferral is removed. This is host Chrome
  evidence, not TV evidence.

## Files changed

Production: `app.js`, `index.html`, `styles.css`, `js/virtual-list.js`,
`js/series-browser.js`.

Validation: `.github/workflows/validate.yml`, `scripts/check-layout.js`,
`scripts/check-detail-geometry.js`,
`scripts/benchmark-phase3c.js`, `tests/phase3c-library.test.js`,
`tests/helpers/app-model.js`, `tests/app-data.test.js`,
`tests/navigation-paging.test.js`, `tests/phase2-b.test.js`,
`tests/phase2f-performance.test.js`, `tests/phase3b-live-search.test.js`,
`tests/playback-session.test.js`. Existing assertions were retained; only
intentional poster traversal/detail-Play steps changed. This report is the
directly related documentation change.

## Automated evidence

The focused integration run passed **217/217** before the final additional
reverse-page case. The final focused 3C file passes **9/9**, covering physical
coordinates, partial rows, 99/100/101 pages, held arrows, resize/window focus,
exact visible-only image scheduling, missing/failed covers, explicit detail
Play/Back/restart, pending-read retirement, catalog replacement, correct
reverse-page retry, real title-cover identity and hierarchy return.

After the PR #43 review follow-up, all 21 executable validation-workflow steps
pass locally (the two Chrome steps as a non-root user, sandboxed). The main
integration step passes **539/539**; the focused 3C file passes **12/12**. The
complete root suite passes **686/686**, with **0 failed/skipped/cancelled**.
(Before the follow-up: 536/536 integration, 9/9 focused, 683/683 complete.)
Separate workflow subsets: issue-28
**5/5**, AVPlay/session/Series **147/147**, resume races **6/6**, isolated
AVPlay lab **45/45**. Syntax/ES5, lab ES5/XML, offline structure/privacy,
release-source allow-list and Python project checks all pass.

All synthetic benchmarks pass: playlist, repository, Series index against
`a31336b382b76d81681028b1192015e4e7830327`, progressive Series against
`16763e1d39093d71160e6436fb23c2f99b4c85fe` (three repetitions), offline
startup, Phase 2F baseline/optimized and the new separate 3C model. Commands
are preserved in `.github/workflows/validate.yml`. The supplemental command
`node --expose-gc scripts/benchmark-phase2-release.js 2000 1` also passes;
its initial invocation without required arguments was explicitly rejected
and corrected, not treated as a successful run. The final integration rerun
and exact source SHA are recorded in the review PR. No device test is counted
as an automated PASS.

`runuser -u vscode -- node scripts/check-layout.js /usr/bin/google-chrome`
passes at both exact logical viewports using ordinary **sandboxed** Chrome
(no `--no-sandbox`). It retains all Phase 3A/3B layout assertions and adds:
five/four columns, measured gutters and pitch, partial final row, spacer
geometry, <=40 poster nodes, visible focus at 51/100, cover containment,
two-line title style, and reachable detail Play/Back with the underlying list
hidden. The optional third argument saves ten exact-size PNGs: Movies,
Series, seasons, episodes and detail at both resolutions. These use the real
item DOM structure and production CSS/virtualizer with fictional text and
local missing-cover fallbacks; they are synthetic host renders, not an
end-to-end TV capture or native performance evidence.

## Separate synthetic measurements

`node scripts/benchmark-phase3c.js`: three repetitions at each scale,
interleaved Series and asynchronous 250-record reads. All first pages contain
100 titles after one read; bounded poster DOM model contains 15 nodes.
Times below are median [min, max] in milliseconds from the captured host run.
The full index column measures **remaining** work after first results and
navigation, not total startup or total index time.

| Entries | First title callback | First poster pool model | 1000 geometric moves | Remaining full index |
| --- | --- | --- | --- | --- |
| 2,000 | 0.978 [0.493, 4.875] | 0.258 [0.023, 0.356] | 6.243 [4.824, 7.601] | 12.836 [11.106, 12.957] |
| 10,000 | 1.490 [0.695, 6.883] | 0.078 [0.027, 0.093] | 5.639 [2.746, 19.854] | 103.592 [71.902, 137.149] |
| 50,000 | 1.592 [0.655, 8.005] | 0.035 [0.021, 0.039] | 1.778 [1.189, 3.948] | 379.153 [375.321, 521.761] |
| 200,000 | 0.542 [0.539, 0.699] | 0.013 [0.013, 0.028] | 0.982 [0.944, 1.051] | 1216.827 [1209.837, 1678.062] |

These exclude browser paint, native IndexedDB, network/images, physical
remote input, native playback and the TV. They establish bounded model
behavior, not a first-list or real-TV latency target. The existing paired
Series and startup benchmarks remain separate gates.

## Compatibility, limitations and physical acceptance

ES5 only; no new dependencies. Flex longhands, literal colors, physical
position/width/height, `clientWidth`, `getComputedStyle` and `cloneNode` are
available at the project's Chromium-56/Tizen-4.0 floor. Geometry has literal
fallback measurements. `object-fit:contain` is Chromium-32-era; bounded
width/height and local text remain usable if image fitting fails.
`-webkit-line-clamp` has fixed line-height/max-height/overflow fallback.
Native video is never scaled or reparented by this phase.

**Figma unavailable:** the referenced design URL failed DNS resolution in
this environment. Implementation follows the approved documented variant C
tokens and Phase 3C specification; no inspection or visual-parity claim is
made. The Series/Movies distinction intentionally reuses one poster component
and the tested linear season/episode layout rather than inventing metadata
or a second unverified hierarchy.

Physical 2018 Samsung/Tizen 4.0 acceptance remains pending, consolidated at
the end of Phase 3: actual viewport/4K scaling and safe margins; poster density,
long-title and fallback legibility; held keys, partial rows and page edges;
movie detail/back/continue/restart; title/season/episode/back and saved startup
path; keyboard/search/index failure/retry and rapid area/catalog transitions;
no hidden focus or stale playback; Live audio while browsing and VOD
pause/return without reprepare. Signing/install require separate approval.

Risks: host Chrome is newer than the TV; real remote repeat cadence, image
fitting, native image-request retirement and TV readability are unverified.
Opening a complete hierarchy still waits for the full Series index by design.
Storage quota/reset uncertainty remains deferred under #24; no host metric
proves native capacity or flash reclamation.

Rollback: abandon this isolated branch before integration, or use a reviewed
forward revert of its eventual integration commit back to the exact source
base above. There is no data migration, catalog deletion or device downgrade.
