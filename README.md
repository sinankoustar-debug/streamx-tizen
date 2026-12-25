# StreamX – Samsung Tizen IPTV Player

A lightweight, dependency-free Samsung Smart TV web app for M3U/M3U Plus playlists and Xtream Codes-compatible APIs.

**Manual single-catalog import:**
`sync({singleCatalog: true, ...}, callback)` requires no active pointer and
empty catalog stores under the sync lease before staging or download. Otherwise
it returns `REPO_CATALOG_NOT_EMPTY`, including for partial candidates; it does
not clean them or retry automatically. Use the existing separately confirmed
reset first, then explicitly import; startup never imports automatically. These are separate operations: another
controller can act between them, and an uncertain reset must be reconciled.
Reset can itself fail under quota pressure, including on state writes or clear;
there is no guarantee of physical storage reclamation. No automatic quota reset
or workaround is implied. Reset avoids rewriting an already identical source or
an already claimed bootstrap marker; a changed source or unclaimed marker still
requires a write. Lease checking, both clears, pointer deletion and empty
verification remain in one transaction. Model fault injection does not establish
native quota behaviour, successful reset on a full TV, or physical reclamation.
The reset transaction has a provisional 120-second deadline, independent of
the normal transaction deadline. Timeout requests an abort; only a native
terminal event establishes the transaction outcome. The in-session storage
diagnostic reports the observed reset terminal event, elapsed time and whether
the timeout fired; pending means no terminal event has been observed. These
limits are not tuned or validated on the TV. The pinned RC1 source predates
this change and does not include it.
UI tests no longer expect a successful replacement while an old catalog plays:
that operation is refused without download; a confirmed reset stops playback
before a separate manual import.

**Open TV-acceptance limits:** F13: Xtream provider lists remain session-only
and materialized in RAM; they do not use the persistent M3U catalog. F14:
storage information can be slow on large catalogs. Its figures are logical
serialized-size estimates, not native quota, physical usage or flash recovery.
Both require further physical-TV assessment; neither is addressed by F15.
The pinned internal 1.4.4 RC1 build instructions, CI blocker and TV checklist
are in [the RC1 preparation record](docs/STREAMX-1.4.4-RC1.md).

**StreamX 1.4.0 — owner-approved consolidated TV acceptance candidate.**
Phase 2 and Phase 3 development and host validation are complete at `fb872147`.
The version bump requires fresh CI. No signed 1.4.0 package or TV acceptance
exists yet. See the [integration audit](docs/PHASE-3E-INTEGRATION-REPORT.md)
and [TV checklist](docs/PHASE-3-TV-ACCEPTANCE-CHECKLIST.md). Storage remains
deferred under issue #24; no release or main merge is authorized.
The planned local package uses the existing signing identity, an empty seed,
23 application files and two signature files. Install only after separate
owner approval, in place without uninstall, sync or reset.

**Historical candidate: StreamX 1.3.4 storage stability, native Samsung AVPlay
only; independent implementation review and host validation passed.
Physical-TV acceptance is required before merging PR #11.**
See the [1.3.4 release candidate record](docs/STREAMX-1.3.4-RELEASE.md)
for validation, limitations, safe upgrade checks and local signed-WGT build
instructions. No 1.3.4 package has been built or tested on the TV here.
It retains the Tizen 4.0 identity, catalog schema and 1.3.2 startup integrity
checks. Confirmed search prepares bounded first pages across Live TV, Movies
and Series. The full in-memory series index is still required before complete
series-title results, so no progressive-series or TV-latency claim is made.
Catalog deletion remains explicit and AVPlay-safe; it retains the source,
settings and independent resume history and never starts an automatic
re-import. See the
[1.3.3 implementation report](docs/STREAMX-1.3.3-IMPLEMENTATION-REPORT.md),
[paired host benchmark](docs/STREAMX-1.3.3-BENCHMARK-REPORT.md),
[search architecture](docs/STREAMX-SEARCH-ARCHITECTURE.md),
[1.3.3 release record](docs/STREAMX-1.3.3-RELEASE.md),
[reported 1.3.3 TV observations](docs/STREAMX-1.3.3-TV-ACCEPTANCE.md),
[1.3.2 implementation report](docs/STREAMX-1.3.2-IMPLEMENTATION-REPORT.md) and
[startup architecture](docs/STREAMX-STARTUP-ARCHITECTURE.md). Host tests and
benchmarks are not TV evidence. For current branches, review and release gates,
see the [repository workflow](docs/STREAMX-REPOSITORY-WORKFLOW.md).

Historical 1.3.1 state:
The owner reported **61/62** combined TV form points passed for 1.3.0 plus a
series-search issue in the notes. See [actual device results](docs/PHASE-2-TV-ACCEPTANCE-1.3.0.md)
and the [1.3.1 implementation report](docs/STREAMX-1.3.1-IMPLEMENTATION-REPORT.md).
Startup now restores the last valid area/group/title/series hierarchy without
autoplay; Live TV is the fallback. Full cold-start integrity remains mandatory.
Manual-sync preflight may retire an older rollback generation only after fully
validating the active one; it never deletes the active catalogue for space.
The owner has authorized release preparation, commit/push and signing after
successful remote CI. The 1.3.1 release record is
[StreamX 1.3.1](docs/STREAMX-1.3.1-RELEASE.md). Startup/overlay targets and native
quota still need measurements in one combined TV acceptance; no TV installation
is part of release preparation.

Historical 1.3.0 release preparation:
The owner now requires one combined Phase-2 TV acceptance, including performance
and stability, instead of further intermediate releases or separate 1.2.3 testing.
Startup validation retains every integrity check; optional bounded bulk reads have
an IDB-1 cursor fallback. See [performance](docs/PHASE-2F-PERFORMANCE-REPORT.md),
[integration](docs/PHASE-2G-INTEGRATION-REPORT.md),
[device acceptance plan](docs/PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md) and
[1.3.0 readiness](docs/STREAMX-1.3.0-RELEASE-READINESS.md).
The owner has approved release preparation after that report: commit, push,
successful remote CI, then a signed package. See the [actual release record](docs/STREAMX-1.3.0-RELEASE.md).
TV installation and the combined acceptance remain a separate owner action.
The previously authorized local 1.2.3 WGT exists; it has no reported TV acceptance.
The reported 30-second startup cause remains unknown; host timings are not TV data.

Historical 1.2.3 scope and release preparation:
Phase 2C/2D/2E adds an independent playback session, a return-to-playback button,
live audio in the library, VOD menu pause respecting manual pause, compact transport
controls, ±15-second coalesced Seek, and bounded optional resume history with hashed
identities. See the [combined implementation report](docs/PHASE-2CDE-IMPLEMENTATION-REPORT.md).
The owner reports **1.2.2 AVPlay TV acceptance: 18/19 passed**. See the
[device report](docs/PHASE-2B-TV-ACCEPTANCE-1.2.2.md). Local M3U series resolution
and the unexplained 30-second startup are separate follow-ups. This 1.2.3 candidate
adds derived series/season/episode browsing and extended local startup diagnostics.
On 10 December 2026 the owner authorized release preparation, validation, commit
and push to `origin/ui-redesign`. Earlier local-only restrictions describe the
implementation tasks. No 1.2.3 WGT build or TV installation is authorized here;
the new features still require device acceptance. The 30-second startup cause
will be investigated only from device measurements, without further tuning now.
The owner approved this strategy after five public AVPlay HLS/MP4 controls with
video and audio on the GQ55Q8FNG/Tizen 4.0. No HTML5 fallback, automatic engine
selection or new player dependency. HEVC/4K, provider live streams, lifecycle and
long-run stability remain for integrated TV acceptance; host models do not prove
them. The existing offline catalog/schema and manual sync are unchanged.
See [integration report](docs/PHASE-2B-AVPLAY-INTEGRATION-REPORT.md) and
[reported device results](docs/PHASE-2B-AVPLAY-PROBE-RESULTS.md).
The system `$WEBAPIS/webapis/webapis.js` is loaded from the TV; it is not copied
into the package. The release list now contains 22 source files (including the
private config slot), or 24 files after two signatures. The release record contains
the actual 1.3.0 package status; the earlier local 1.2.3 package is historical.

## Features
- M3U and M3U Plus parsing, Live TV categories, search, VOD and series catalogue
- Xtream Codes-compatible API support
- TV-first 1080p interface with large remote-control focus targets
- Playlist URL can be stored on the TV or supplied privately at build time
- Native Samsung AVPlay playback only, with bounded reconnect and serialized channel changes; no HTML5 fallback
- No EPG

## Private playlist URL included in a local build

To have StreamX start with your playlist immediately after installation:

1. In the project folder, copy `playlist-config.example.js` to `playlist-config.js`.
2. Open `playlist-config.js` and set `playlistUrl` to your full M3U URL.
3. Prepare the isolated release project as described below, then build that folder in the Samsung Tizen TV extension.
4. Install that WGT on your TV.

The existing local configuration runs before startup and seeds the legacy URL key only if absent. The committed IndexedDB catalog/URL pair takes precedence. Only a genuinely new catalog database with a configured URL permits one automatic initial import; later launches use local data and refresh only through **Synchronisieren**. The URL is not committed to Git: `playlist-config.js` is listed in `.gitignore`. Do not remove that ignore rule or force-add the file.

**Security:** the local file stays out of the Git repository, but the URL is included in the generated WGT package. Anyone who can obtain and inspect that package may be able to recover the URL and its credentials. Use a provider URL/account that you are comfortable embedding in a private installation package, and do not publish or share the WGT.

## Build and validation

The project targets Samsung Tizen 4.0. Build only an isolated release folder, rather than the repository root: the repository also contains tests, probe projects and development files. GitHub Actions validates syntax, tests and structure; signing and real-TV playback still require the Samsung Tizen SDK, the existing signing certificate and the physical TV.

Check the public release sources without accessing local playlist configuration:

```text
node scripts/prepare-release.js --check
```

For a later, explicitly authorized build, prepare a **new absolute path outside this repository**. In PowerShell, for example:

```powershell
$releaseProject = Join-Path $env:TEMP ('streamx-release-' + [guid]::NewGuid().ToString('N'))
node scripts/prepare-release.js --stage $releaseProject --include-local-config
```

Open that folder in VS Code and use **Tizen TV: Build Signed Package** with the existing StreamX signing profile. The optional `--include-local-config` copies an existing local config as opaque bytes; omit it to generate an empty seed file while preserving settings already on the TV. Staging never signs, builds, installs or modifies certificates. The folder and any later WGT containing an embedded seed are private; do not upload them or attach them to CI artifacts.

The Bash build helper uses the same allow-list in a fresh external staging folder and retains the existing `TIZEN_CERT_PROFILE` selection. Its pre-package verification fails if the SDK output has unexpected files or changes public sources; investigate any SDK-specific difference before releasing. The authorized 1.3.0 build must contain twenty-two application source files plus two signatures. Verification through `--verify ABSOLUTE_EXTRACTED_DIRECTORY --signed` checks filenames and public bytes, not signature validity. Independent digest and signature results are recorded in the release document.

Historical TV candidate **1.2.1** contained the Phase-2A navigation/paging fixes and all seven review corrections on top of installed 1.2.0. The owner waived another independent re-review and reported **13/13 TV acceptance points passed**. See the [historical release preparation](docs/PHASE-2A-RELEASE-1.2.1.md) and [TV acceptance](docs/PHASE-2A-TV-ACCEPTANCE.md). The signed [1.2.2 candidate](docs/PHASE-2B-RELEASE-1.2.2.md) integrates AVPlay and has received the owner-reported AVPlay acceptance (18/19); 1.2.3 has no device results.

All application identities and schema/record version 1 remain unchanged. Update the installed application with the same author certificate and existing profile, **without uninstalling**. A lower-version reinstall is not a guaranteed rollback. Retain the previous signed package and source checkpoint privately; if a downgrade is refused, prepare a separately approved forward rollback with a higher version, the same identities/certificate, and no catalog deletion or schema downgrade. Current source rollback point is `da17289` (StreamX 1.2.3, no new device acceptance); the previously accepted AVPlay baseline is `00f37f6` (1.2.2). The earlier `95170dc` remains the historical 1.2.1/lab checkpoint without product AVPlay. Older historical checkpoints `2614eba` and `5e60efe` retain the limitations documented in their reports. No private configuration or certificate is changed by this task.

## Known limitations
- Playlist and Xtream API downloads still use browser requests and are subject to CORS/provider limits. Native media playback is a separate AVPlay transport, without URL/header rewrites or TLS bypasses.
- Playback depends on codecs and stream formats supported by the TV's Tizen version.
- No EPG, favorites, parental controls, multi-profile management, or catch-up playback.

Use only playlists and streams you are authorized to access. Avoid sharing provider credentials in chat or public repositories.

## Phase 1, package A: parser and catalog

Package A introduced ES5 modules with timer-sliced parsing, validated records and
indexed type/group queries. That checkpoint preserved the old startup download policy.
Package B added the IndexedDB repository; package C now connects offline startup and
manual synchronization while retaining UI, playback and Xtream behavior.
No Phase-2 virtualization or overlay redesign is included.

Local checks use Node built-ins and synthetic data only; no package installation:

```text
node --test tests/parser-catalog.test.js tests/app-data.test.js
node --expose-internals scripts/check-es5.js
node --expose-gc scripts/benchmark-playlist.js
python scripts/validate-project.py
```

The ES5 grammar check reuses Node's bundled Acorn through an internal host-tool path
and fails explicitly if unavailable. It is not a TV dependency. Python 3 is required
for the existing structural validator. CI runs these checks; a local result does not
claim an executed CI run or real-TV validation.

See [package-A architecture, results and repository contract](docs/PHASE-1-PACKAGE-A-REPORT.md)
and [recorded host benchmark](docs/PHASE-1-PACKAGE-A-BENCHMARK.json).

## Phase 1, package B: standalone local repository

`js/idb-store.js` and `js/catalog-repository.js` provide callback-based ES5 storage
in the separate `streamx-catalog-v1` database. Imports stage bounded batches, validate
all persisted records/groups, and publish the complete generation and source URL in
one transaction. The old active generation remains readable. A failed post-commit
URL mirror update is a warning; IndexedDB remains authoritative.

At completion of package B these modules were standalone. Package C now connects
them to app startup and settings with playback, focus and navigation preservation.
Creating or loading the repository module alone
does not download anything or open a database. Private configuration is injected by
the future caller; repository code never reads the private config file.

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js
node --expose-internals scripts/check-es5.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-playlist.js
python scripts/validate-project.py
```

Repository tests and measurements use a dependency-free **host IndexedDB API model**,
not native browser storage. Simulated aborts, quota errors and connection loss do not
prove physical crash recovery or TV performance. Logical JSON sizes exclude native
index/flash overhead; model-process RAM includes test storage and the source text.
No new package, privilege, build or device action is required for these checks.

See [package-B schema, complete API contracts, checks and C integration risks](docs/PHASE-1-PACKAGE-B-REPORT.md)
and [reproducible host-model measurements](docs/PHASE-1-PACKAGE-B-BENCHMARK.json).

## Phase 1, package C: offline startup and manual synchronization

Since 1.3.1 StreamX opens the validated local M3U catalog at the last valid area,
group, title and series hierarchy, without autoplay. Live TV and its legacy group
are the fallback without saved navigation. Missing targets fall back deterministically. Startup does not download
the playlist once a catalog exists. A failed initial import, existing empty/corrupt
database or storage error requires an explicit retry through **PLAYLIST → Synchronisieren**.

Settings accept either the current address or a replacement. A candidate address
becomes active only with the complete catalog commit. Progress is also visible in
the library; **Abbrechen** in settings and **Synchronisierung abbrechen** in the
library cancel pre-commit work. Back closes settings while the operation continues.
Network cancellation is logical: a pending legacy Fetch request may finish later,
but its stale result is ignored. No unverified AbortController support is required.

At the C checkpoint, cards and the “Alle” selector remained. Phase 2 package A now
replaces that presentation with the compact virtual lists described below. A sparse
search can still require **Weiter** before finding matches. Xtream and episode
playback remain session-based; the offline catalog concerns M3U.

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js
node --expose-internals scripts/check-es5.js
node scripts/validate-offline.js
node --expose-gc scripts/benchmark-offline-app.js
python scripts/validate-project.py
```

See [package-C architecture, results, risks and D checklist](docs/PHASE-1-PACKAGE-C-REPORT.md)
and [offline-startup host-model measurements](docs/PHASE-1-PACKAGE-C-BENCHMARK.json).
Model event sequences and first-node timings are not Samsung remote or TV-paint evidence.

## Phase 2, package A: compact virtual library

Horizontal Live TV / Filme / Serien tabs sit above vertical groups and compact media
rows. There is no aggregate “Alle” group or permanent video preview. Startup restores
the last valid selection, with Live TV as fallback since 1.3.1. The search control
**Bereich durchsuchen** searches across groups of the current media type using bounded
reads; switch it to **Gruppe durchsuchen** to limit the scope. It creates no synthetic
group and does not request the playlist.

Arrows move through recycled rows and continue across bounded data windows; focus
alone never plays a stream. OK starts the selected item in full-viewport playback.
Back returns without reloading the video. The complete remote controller, logo
scheduler and playback overlays are implemented in package B below.

Sender pools are capped at 40 rows, group pools at 24. Data pages contain at most
100 entries / 50 groups, with an LRU of at most 300 entries / 150 group records.
Reverse index cursors keep older content reachable without an unbounded page history.
The saved catalog, database/schema/record identities, bootstrap policy, complete
startup validation and atomic catalog/URL transaction remain intact. The known
bootstrap conflict and 15+-second TV startup cause are not fixed or explained by A.

Open **PLAYLIST → Messwerte** for numeric in-memory timings: app initialization,
database open, full validation, queries, DOM work, layout probe and readiness.
The last two are timer/geometry proxies, not actual paint measurements. No content,
URLs, identities, searches or credentials are recorded. The raw ring holds at most
256 events. No telemetry is sent or saved.

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js
node --expose-internals scripts/check-es5.js
node scripts/validate-offline.js
node scripts/prepare-release.js --check
python scripts/validate-project.py
```

An optional installed Chromium/Edge host layout check uses a fresh temporary profile
and synthetic DOM only, never the app or private configuration:

```powershell
node scripts/check-layout.js 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
```

Pass the actual installed browser path; no browser is downloaded. Host layout/model
results do not prove Tizen behavior, decoder operation or TV memory. The release
allow-list has 15 public files plus the local-config slot (16 source files;
18 expected files after adding the two signatures). No WGT was built for A or B.
See the [package-A implementation and results](docs/PHASE-2-PACKAGE-A-REPORT.md).

## Phase 2, package B: remote, logos and playback overlays

The single ES5 remote controller gives dialogs and native text/IME editing priority,
then overlays, fullscreen playback and the library. Recycled rows retain semantic
identity. One OK gesture activates one captured target; repeats and trailing native
clicks are suppressed even after focus changes. A quiet gap of 1200 ms recovers a
missing keyup. Pointer clicks within that ambiguity window are conservatively
suppressed too; identical old/new TV event sequences cannot be perfectly separated.
Arrow repeats remain enabled. Home, Power and volume stay with the system.

| Context | Controls |
| --- | --- |
| Live fullscreen | Up previous / Down next in the actual group, no wrap. OK sender list; Left groups; Right info; Back overview. |
| Sender overlay | Up/Down focus only, OK explicit retune, Left groups, Back fullscreen. Playing sender is marked. |
| Group overlay | Up/Down focus, OK opens the chosen group's senders without retune; Back restores the previous overlay. |
| Overlay header | Up beyond the first group/sender reaches Back; Right reaches Playlist; Down returns to rows. |
| Movies/episodes fullscreen | Left/Right seek 15 seconds only inside native `seekable` ranges; OK Play/Pause; Up/Down information; Back previous list. |
| Settings/error dialog | Explicit modal focus; Up/Down controls, Back closes the top dialog. Left/Right/Enter/Backspace remain native in text fields; active IME composition is untouched. |

Channel/media keys and legacy color shortcuts are optional: only successful
`getSupportedKeys`/`registerKey` results are used. A Smart Remote needs no optional
key: Live OK → sender list → Up to header → Right → Playlist opens settings while
the video continues. After selecting a different overlay group, a channel must be
confirmed before zapping can resume. A missing/stale anchor opens a bounded list,
never secretly starts the first channel or moves to another group.

The video element stays in its original parent. Overlay, focus, group and sync
actions do not change its source, seek position or Play/Pause state. A brief banner
follows explicit retunes. Right opens four-second information with exact indexed
relative position if available; dimensions come only from the actual video.
Unavailable information stays unknown. No EPG, invented HD labels or new decoder.

`logo-loader.js` schedules mounted viewport/buffer rows after 40/100 ms, at most
3 owned Image jobs, 40 queued URLs and 64 combined positive/negative LRU entries.
Sources share jobs, obsolete queues/subscribers are removed and recycled bindings
reject late images. Eight-second timeouts keep their slots occupied until a real
load/error event: three hung jobs stop further starts. Destroy detaches callbacks,
but is not a proven network abort. Browser caching/revalidation and image byte/RAM
costs remain outside these count bounds; decoded clones are limited by row pools.
The initial UI does not wait for logos.

The existing 40/24 pools are reused as components in overlays; the global ceiling
is 80 sender/media and 48 group rows, with 100/50-record windows. Only one overlay
list read and one latest pending intent are kept. Zapping has one request plus one
latest direction. Repository `getPosition` adds a read-only indexed count; schema,
record identities, full startup validation and atomic catalog/URL publication are
unchanged. Xtream keeps its existing full in-memory provider data; its indexed
windows do not turn it into a streaming importer.

Messwerte additionally exposes numeric logo queue/cache counts, remote handler
duration, overlay query+binding duration, neighbor query and source-dispatch timing.
These are not network/image decode/first-video-frame or TV responsiveness measures.
See [package-B architecture, acceptance results and remaining TV checks](docs/PHASE-2-PACKAGE-B-REPORT.md).

## Phase 2, C.1: reviewed release candidate 1.2.0

The optional **PLAYLIST → Performance / Messwerte** view needs no Inspector, CDP
or PowerShell helper. Open it with OK, scroll using arrows, refresh using OK and
close the view using Back; another Back closes settings. Focus stays visible.
In the library, Search → Up reaches the group/global search-scope button while
Left/Right remain native text editing. Local search is debounced by 180 ms.

The performance view preserves the first startup values separately from later
sync/navigation activity. It shows JS-start-to-ready, IndexedDB opening, full
catalog validation, first group lookup/query and sender query, DOM work, layout
and readiness proxies, latest group/remote/overlay/channel phases, records,
current DOM/list counts, logo budgets and the app's playlist-download-start counter.
Normal restored startup has zero app playlist starts. This counter measures app
dispatches, not every browser packet or redirect. Nothing is sent or persisted.

The TV launch time before the public JS marker, actual paint/video-first-frame,
RAM and free storage remain explicitly **unknown**. Measure total TV launch time
with an external stopwatch and compare it with these phases; overlapping spans
must not be added as an invented total. The known bootstrap conflict and reported
15+-second startup are not declared solved. Catalog integrity checks remain intact.

C.1 regression corrections preserve overlay-selected Live preferences during
sync, logical focus during scroll recycling, parent series context on episode
return, first-entry reverse boundaries after earlier records of another media
type, and safe logo/overlay cleanup. Global mounted pools stay capped at 80 media
and 48 group rows; the existing transient prepare view adds at most 40/24 detached
buttons and is released on apply. No full local catalog array is created.

Before a later authorized signed build, run the complete local/CI validation.
The release allow-list remains 15 public sources plus the private configuration
slot, with 18 archive entries including signatures. Keep tests, probes, fixtures,
benchmarks, docs, Debug and editor files outside the package. Do not change the
signing profile or uninstall the existing app to address an installation failure.
The report contains one combined TV session covering update/data retention,
five starts, layouts, Smart Remote, playback/overlays, all media and manual sync.
Previously skipped isolated crash/quota/UnlimitedStorage experiments are excluded.

## Phase 2A (09.12.2026): navigation and paging correction

This is the navigation-only follow-up to the installed 1.2.0, distinct from the
historical P2-A/B/C packages. Up/Down crosses the 100-entry and 50-group windows
directly through the paging action. It no longer emits a synthetic pager click
that the existing OK/native-click guard can reject. That guard remains unchanged.
Rows keep logical focus while a page is loading; repeated arrows at a pending
boundary coalesce into one transition. Trailing native OK clicks remain subject
to the existing guard and cannot bypass it through automatic paging.

Near either page edge, a single speculative read can warm the next window. Main
lists, playback lists and the synchronization preview share a two-read gate.
The shared LRU keeps at most 300 entry references and one 50-record group page;
the two mounted 50-group windows keep resident group metadata bounded to 150
outside the separately bounded transient synchronization preview. No schema,
catalog validation, URL publication or video-source lifecycle changes are needed.
Session/Xtream data still uses its existing in-memory indexes, without extra
speculative copies. Those full provider arrays retain their earlier RAM limitation.

On a page error, the previous rows, focus, scroll and anchors remain usable.
For media rows, **Right** reaches the relevant pager; for groups, **Left** at the
window edge or after an error reaches it. **Right** from any group always enters
the media list. **OK** retries deliberately, preserving a failed automatic step's
direction and position. The pager fallback always focuses a button, not a spacer.
From an empty search section, **Search → Down → Next → OK** continues the bounded
search. Automatic navigation across empty sections yields between scans and keeps
the previous matching row at the terminal boundary. Left/right between lists
restores their logical positions. Pager buttons remain as a fallback.

Run the complete command from `.github/workflows/validate.yml`, now including
`tests/navigation-paging.test.js`. The added cases use the actual application
Remote handlers, including OK before paging, held keys, delayed reads, failures,
search/context/catalog changes, overlays and optional asynchronous scroll events.
These are host models, not Samsung TV evidence.

See [the Phase-2A cause, tests and device review checklist](docs/PHASE-2A-NAVIGATION-REPORT.md).
The [remediation report](docs/PHASE-2A-REMEDIATION-REPORT.md) maps all seven review
findings to permanent regression tests. Refresh invalidates old overlay bindings
immediately, while the current video remains untouched. Empty and shortened
groups cannot offer entries from the previous catalog. Async responses retain
the latest modal/header focus, including across lookup and window-query stages;
background controls cannot activate through an open dialog.

All UI catalog reads now use the same gate: at most two active and four waiting
requests. Saturation returns a fixed retryable error instead of growing the queue.
Invalidated queued jobs are discarded; active jobs retain their slot until their
callback returns. Position queries have one active and one latest pending need;
closed/superseded Info requests are removed before repository dispatch. Cache and
DOM limits above are unchanged. `tests/phase2a-remediation.test.js` is part of CI.

The source manifest is now **1.2.1**, explicitly authorized as the Phase-2A TV test
candidate. The owner waived the further independent re-review and accepted its
remaining risk; the earlier review and remediation reports retain their original
evidence. Source preparation, targeted commit and push to `origin/ui-redesign` are
authorized; no WGT/build or installation is included. The next playback-engine
phase 2B has not been started. Remote CI must be checked for the actual new commit
and reported separately from local results.
