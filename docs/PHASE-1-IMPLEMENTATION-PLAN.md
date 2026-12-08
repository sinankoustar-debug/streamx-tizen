# StreamX Phase 1 — Offline-first catalog and parser plan

Status (2026-12-08): **Phase 1 implementation, steps 1–7, authorized by the project owner. Step 0 closed with explicitly accepted evidence gaps.** This revision changes documentation only; implementation and integrated product acceptance are still pending.
Target: Samsung 2018 TV, Tizen 4.0 / Chromium M56.
Scope: preserve M3U/M3U Plus, Live TV / Movies / Series behavior, playback, remote navigation, current app/package IDs, and the private playlist configuration. No EPG and no new dependency.

## 0. Authorization and scope boundary

The owner has ended the isolated probe phase. [Step-0 report](PHASE-1-STEP-0-REPORT.md) records the original **9/9** Baseline tests, complete validation of **2,000 + 10,000 + 50,000 = 62,000 synthetic records**, persistence, retained data across app updates, explicit transaction rollback, and the successful `onblocked` test on **Baseline 1.1.2**. Additional timings were not supplied. These are probe results, not StreamX integration results.

Hard external process termination and crash recovery are **not established**; further isolated tests are explicitly skipped. Resource measurements, UnlimitedStorage comparison and manual StreamX isolation after probe uninstallation are also **skipped / not established**. The owner accepts these limitations and authorizes implementation despite them. They are no longer prerequisites for steps 1–7; do not mark them PASS or silently reinstate a probe gate. Baseline remains without UnlimitedStorage. No further probe work or SDB tooling work is required for this implementation.

Phase 1 delivers the offline catalog, parser/indexing, startup and explicit sync. Remembering the last valid Live-TV group belongs to its startup/preferences integration. Removal of “Alle”, fully group-based UI, virtualization, lazy logos, central remote routing, full-screen group channel switching and compact channel/group overlays are assigned to **Phase 2** of the [performance plan](STREAMX-PERFORMANCE-PLAN.md). Prepare their data contracts now; do not turn Phase 1 into a playback/UI rewrite. Keep the existing classic compact interface functional in the meantime.

## 1. Current implementation and configuration

- `app.js` owns the parser, view filtering, rendering, playlist download, settings, and startup. `loadPlaylist()` currently downloads the full body, parses it synchronously, swaps `state.entries`, and saves `streamx_playlist_url` in `localStorage`.
- At the bottom of `app.js`, any saved URL triggers `loadPlaylist(true)`. This is the automatic download that must be removed for normal launches.
- `playlist-config.js` is loaded before `app.js`. The private file seeds `streamx_playlist_url` only when there is no previously saved URL. `.gitignore` excludes it. Preserve both that order and the existing key/seed behavior.
- `config.xml` currently has Internet, TV display, and TV input privileges. It does not declare `http://tizen.org/privilege/unlimitedstorage`.
- `parseM3U()` currently handles BOM, CRLF/LF, quoted/single-quoted/unquoted M3U Plus attributes, commas in names, `#EXTGRP`, comments and blank lines, and group-name classification into live, movies, and series. Preserve these behaviors.
- The repository has Phase 0 synthetic data/benchmark scripts and a Python structural validator. The validator currently expects the old automatic startup call and must be revised when the implementation changes.

## 2. Tizen 4.0 storage/API assessment

Samsung identifies the 2018 TV web engine as Chromium M56. The original documentation assessment found partial/ambiguous IndexedDB support, including limitations listed for `IDBVersionChangeEvent.oldVersion` / `newVersion`, and a reference to `http://tizen.org/privilege/unlimitedstorage`. The Baseline device results now verify the tested IndexedDB subset without that privilege; see section 0 and the report for the exact limits. They do not establish every IndexedDB API or all durability/resource behavior.

Samsung documents Web Storage as limited to 5 MB per app. It is synchronous and is not suitable for the catalog. No documented, dependable IndexedDB byte quota for this TV was found; do not rely on `navigator.storage.estimate()`, quota persistence, or a particular maximum. Handle quota/write failures from IndexedDB requests and transactions. The successful Baseline tests establish the tested operations without UnlimitedStorage; the privilege comparison has been explicitly skipped. Neither a maximum capacity nor a privilege benefit is known.

IndexedDB read/write transactions provide the intended atomic boundary for publication: requests within a transaction commit together or abort together. The catalog body must be staged in separate committed batches; only a final transaction may mark the staged catalog complete and change the active pointer and URL. Explicit rollback is device-tested; hard-process/power-loss durability is not. Preserve the architectural old-or-new invariant and test restart states with fault injection, without presenting these models as physical crash-recovery proof. The accepted omissions in section 0 apply.

Compatibility implementation constraints:

- Use IndexedDB request/cursor/transaction callbacks and ES5-compatible syntax. Avoid depending on `getAll()`, newer convenience APIs, or unverified transaction behavior; use cursors where compatibility is uncertain.
- Avoid relying on `IDBVersionChangeEvent.oldVersion` / `newVersion`. Schema setup should inspect `db.objectStoreNames` during `onupgradeneeded` and create missing stores/indexes.
- Do not use `ReadableStream`, `Worker`, or `SharedWorker`. The app can continue using supported `fetch()` plus `response.text()`, while parsing is sliced with `setTimeout()` so remote/UI events can run between batches.
- Do not use `localStorage` for catalog records or make it a fallback catalog store. A 5 MB limit and synchronous serialization would make large-playlist writes fragile and block the UI. If IndexedDB cannot be opened, show a recoverable storage error and keep any currently loaded in-memory catalog; do not publish volatile sync data as an offline catalog.

References: [Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html), [Samsung W3C/HTML5 API References](https://developer.samsung.com/smarttv/develop/api-references/w3chtml5-api-references.html?device=htv), [Using Web Storage](https://developer.samsung.com/smarttv/develop/guides/data-handling/using-web-storage.html), [Samsung Memory Optimization Guide](https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html).

## 3. Proposed catalog and storage architecture

Use a small dependency-free catalog repository around one IndexedDB database with three logical stores:

| Store | Contents | Purpose |
| --- | --- | --- |
| `catalogMeta` | `catalogId`, `status`, format version, expected/committed entry count, successful sync timestamp; `committedPlaylistUrl` only after publication | Distinguishes staging from complete catalogs and retains the matching URL for each completed generation, including recovery of the previous catalog/URL pair. Staging metadata never contains the candidate source URL. |
| `catalogEntries` | One normalized entry per key `(catalogId, sequence)` | Keeps catalog generations separate and supports cursor reads for one catalog. |
| `appState` | Active pointer/URL record, bootstrap marker, and separate small preferences record with `lastLiveGroupId` | Publishes the active catalog/URL pair, references `previousCatalogId`, and controls one-time initial load. Separate preference writes cannot overwrite publication or an in-progress user's group changes. |

The source URL is already persisted by the current app and can contain provider credentials. Keep it only in app storage on the TV; never log it, include it in errors, fixtures, CI output, or repository files. Hold a newly entered candidate URL only in memory through download, parse, validation, and staged writes. The final transaction writes `activeCatalogId`, `activePlaylistUrl`, and complete-catalog metadata together. Thus a failed sync leaves both the previous active catalog and its active URL untouched. Keep `streamx_playlist_url` as a compatibility/configuration mirror: update it only after the final transaction completes, and repair it from committed `activePlaylistUrl` on startup if the app terminated before the mirror write. The private config script remains the initial seed only and must never override an existing saved or committed URL.

The repository uses a dedicated StreamX database identity, explicitly different from both probe databases/namespaces. It does not import, inspect or delete probe data. Specify its schema and catalog-format versions in step 3; handle newer/unknown versions as recoverable incompatibility, with no downgrade, automatic deletion or fresh-install inference. Existing production app/package/profile/required-version values remain unchanged. The private config need not be opened to implement these contracts; use synthetic injected configuration for tests.

Within each generation, sequence keys preserve ordering. Across generations, a separate deterministic entry identity must match unchanged entries for selection restoration, distinguish duplicate names/TVG IDs, and avoid using sequence alone when a playlist is reordered. Group keys likewise remain deterministic. Entries without a group receive an explicit fallback content group; “Alle” is never a persisted last-group preference. If the stored Live group is missing or empty, choose the first nonempty Live group in canonical order, or the compact empty state if none exists. Persist actual user group selection as a small setting; never persist current Movies/Series as the startup destination. A failed preference write must not damage the catalog/URL pair.

### Staging and publication

1. Open IndexedDB and inspect `appState` and the pointed-to catalog metadata. Load only a catalog whose metadata says `complete` and whose cursor yields the recorded number of valid entries. Build the in-memory view/category indexes while reading it.
2. If the active catalog is valid, publish it to the UI in the `live` view and restore its last valid Live group as described above. Do not make a playlist request during this normal startup path.
3. If there is no catalog in a database newly initialized in this open operation and `bootstrapAttempted` is false, persist that flag before making the one-time first-run request from the configured/saved URL. If the request fails, show settings with an explicit sync retry action; subsequent launches do not silently repeat it. No URL means no request; entering one later uses explicit sync. An existing empty database is not fresh merely because the flag is false/missing. If the database cannot be opened, do not infer that this is a fresh install and do not auto-download.
4. Before starting a sync, read and validate the currently active pointer and catalog. Do not delete, overwrite, or reuse any active-catalog records. If no valid pair can be recovered, manual sync may create a replacement candidate while retaining existing records; this is never an automatic startup fetch. Only a validated completed pair may become `previousCatalogId`. Keep the candidate URL only in memory. Create a unique `catalogId` with metadata `status: staging` and no candidate source URL.
5. Download with `fetch()` / `response.text()`. Do not show the source URL in errors. Validate the response and reject empty/no-entry playlists before publication.
6. Parse the body in bounded timer-sliced work. Preserve pending `EXTINF` state across slices. Normalize each parsed entry, build per-view and category indexes in one pass, and pass each completed entry batch to the repository. Persist batches in separate read/write transactions into the staging `catalogId`; update its committed count in the same transaction. This avoids one enormous transaction and avoids retaining a second full parsed catalog solely to write it. During all these steps, do not mutate the active catalog, `state.selected`, `state.view`, `state.category`, search text, focus/navigation state, or the video element/source.
7. After parsing, validate count, required fields/types, URL presence for playable records, unique sequence keys, and supported category/type values. Cursor-read the persisted candidate to validate actual records/count against parser and committed counts; metadata counts alone are insufficient. Prepare the validated UI data/indexes before publication, release response text when no longer needed, and fail before commit if preparation fails. Empty or malformed-only results fail. Any persistence error aborts the current batch and prevents publication.
8. In one final read/write transaction spanning `catalogMeta` and `appState`, re-read staging metadata and the active pointer, verify status/count and that the starting active generation is still current, set the candidate to `complete`, store its `committedPlaylistUrl`, set `previousCatalogId` to the old active ID, set `activeCatalogId` to the new ID, and write `activePlaylistUrl`. These updates commit or abort together. Schedule all final requests within transaction callbacks with no timer/network/Promise gap that could cause automatic commit. Only after `complete` may UI publication/reporting succeed. Candidate source URL persistence begins in this transaction, never in staging metadata or the old URL mirror.
9. After commit, mirror the committed URL into the existing `localStorage` key. If that mirror write fails or the app terminates first, IndexedDB remains authoritative and startup repairs the mirror. This is a post-commit mirror warning, not a failed sync that falsely promises the old pair remains active. Before commit, no code writes the candidate URL to `localStorage` or `activePlaylistUrl`.
10. Remove stale `staging` generations on the next startup or by best-effort cleanup after an error. Never delete or overwrite the active catalog before a sync. A quota/write failure at any batch aborts publication and leaves the active catalog and URL intact. Retain the active catalog and at most one previous completed generation; any pre-sync cleanup may remove only stale staging or older inactive generations after validating the active catalog.

An incomplete candidate is never selectable: catalog reads follow only `activeCatalogId`, and a candidate is not assigned there until the final transaction completes. The in-memory `state.entries` changes only after the new catalog has passed persistence and publication. While sync is pending, the UI continues to use the old catalog and its indexes; no pending batch is rendered. The current view, group/category, search text, focus target, selected channel, video source, and playback position are not reset. After a successful commit, reconcile selection by stable entry identity where possible; do not pause/reload the video merely because the catalog generation changed. If the selected item no longer exists in the new generation, leave the playing video untouched and apply a documented selection fallback only after commit.

Use a single sync state machine (`idle → downloading → parsing/staging → validating → publishing → idle/error`) and a unique operation token. Reject duplicate starts, including repeated remote OK/native clicks; ignore stale callbacks after cancellation/timeout. Wait for active transactions to settle before cleanup or a replacement sync. Apply backpressure: start the next parser/write batch only after the prior transaction completes; **250 records per write batch** is the device-tested starting value, with bounded parser work between yields. Keep playback's current descriptor independent from catalog object lifetime so cleanup cannot restart it. User navigation changes made during sync are the current state to reconcile after commit; do not restore an outdated start-of-sync snapshot.

### Startup states

| Local state | Startup behavior |
| --- | --- |
| Valid active catalog | Load locally, set Live TV, restore last valid Live group (deterministic fallback if absent), no playlist request. |
| New database, no catalog, first bootstrap not attempted, configured URL present | Mark attempt, then perform the one-time initial download/parse/store. On failure, leave no active catalog and open recovery/settings. |
| No catalog and no configured URL | Show the existing compact empty state/settings; user can enter a URL and explicitly synchronize. |
| Invalid pointer/catalog, IndexedDB error, or prior bootstrap already attempted | Do not auto-download. Show a recoverable error and offer manual synchronization. |
| Synchronization in progress | Keep the old catalog and playback usable; show stage and processed-entry count, not an invented percentage. |

“Normal launch” means an app with a valid active catalog. Its only catalog read is local. The one-time initial bootstrap is the explicit first-install exception in requirement 1; it is never used as a fallback for an invalid existing catalog or an IndexedDB open failure.

## 4. Failure and recovery behavior

| Failure | Required result |
| --- | --- |
| HTTP/network/CORS failure or rejected response | Discard/leave staging for cleanup; active pointer, old catalog, saved URL, and playback remain unchanged. Show a URL-free message that the previous catalog is still available. |
| Parser error, cancellation, invalid/empty result | Do not mark complete or switch pointers. Ignore later callbacks from the cancelled generation. Keep old catalog usable. |
| IndexedDB open/upgrade blocked or unavailable | Keep the in-memory/previous catalog if already loaded; do not switch to a volatile result. On first run, explain that local storage is unavailable and provide retry/recovery. |
| Batch transaction abort, quota exceeded, storage full | Stop parsing/writes; do not enter the publication transaction. Active and previous IDs remain unchanged. Best-effort delete the candidate; cleanup failure is harmless and retried at startup. Show that sync failed and old catalog remains. |
| App process terminated during download or parsing | No committed candidate is active. On next start, load the old active catalog; remove stale staging generations. If first-run had no active catalog, show recovery instead of an unbounded automatic retry. |
| App terminated between batch transactions | Same as above; only a partial staging catalog exists and is hidden. |
| App terminated during final publish transaction | Required architecture: old committed pair (aborted) or new complete catalog/URL pair (committed), never partial/mixed. Inject both outcomes in host tests. Physical hard-crash/power-loss proof remains explicitly not established and accepted under section 0. |
| App terminated after transaction completion but before UI/URL mirror update | Load the new complete catalog by its active pointer. Reconcile the URL mirror from committed metadata and show the normal ready state. |
| Active catalog is missing, count-mismatched, or invalid at startup | Do not render it. If `previousCatalogId` references a completed, count/content-valid generation with its `committedPlaylistUrl`, restore that pointer AND matching URL in one transaction, then repair the mirror. Never combine previous records with the newer URL. Otherwise show a recoverable error and wait for user action. |

Do not delete the current catalog at the beginning of a sync. IndexedDB does not provide a dependable documented quota estimate for this target, so capacity cannot be guaranteed by a preflight estimate. Stage writes while preserving the active generation; if storage fills at any point, stop, leave the active pointer and URL unchanged, and clean up only the candidate on a best-effort basis. If a second full generation cannot fit, synchronization fails safely rather than deleting or shrinking the active catalog.

## 5. Implementation steps for the authorized coding work

0. **Closed: isolated Baseline probe, with owner-approved exceptions.** Original 9/9 tests plus full 62,000-record validation, update data retention and successful Baseline-1.1.2 `onblocked` are recorded in the report. Hard process/crash, resources, UnlimitedStorage comparison and post-uninstallation isolation remain skipped/not established; the owner explicitly accepts this and releases steps 1–7. The probe retains its separate app/package/widget/database/storage identities and must never access any StreamX databases, `localStorage` or app data, nor overwrite/impair StreamX during installation, launch or uninstallation. These isolation constraints remain; no further probe execution is required or authorized by this document revision.
1. **Extract and test the parser.** Move parser/normalization code to a small ES5-compatible module without changing supported fields. Implement bounded, cancellable timer-sliced parsing with processed-entry callbacks. Preserve names with commas and all Phase 0 documented M3U/M3U Plus behavior.
2. **Add catalogue indexing.** Build live/movie/series collections and category-to-entry lists in one pass; keep canonical ordering/sequence keys and separate cross-generation selection identities. Expose ordered group APIs for Phase 2, including missing-group fallback and deterministic last-group restoration. Add validation separate from parsing so a parse result is not automatically publishable.
3. **Implement and test the IndexedDB repository.** Add schema migration, open/blocked/error handling, cursor-based reads, per-batch staging transactions, count checks, atomic complete+pointer+active-URL publication, previous generation recovery, quota failure handling, and best-effort stale-stage cleanup. Do not use large localStorage writes or remove the active generation to create space.
4. **Change startup orchestration.** Remove the unconditional `loadPlaylist(true)`. Wait for repository readiness, load local active catalog, always select Live TV, restore the last valid Live group, and avoid network on normal launches. Implement only the guarded first-run bootstrap described above. Preferences never cause an automatic sync or a return to the last Movies/Series view.
5. **Add explicit sync flow without resetting current use.** Reuse the current playlist settings and saved link. Change the existing load action to **Synchronisieren** (or equivalent compact label), and show sync stage, last successful sync time, and URL-free failure/success states. Keep the old catalog, active URL, playback, selection, group/category, current view, search, focus, and navigation usable without sync-induced resets while staging. On any pre-commit failure preserve the current use and old pair. On success switch only after commit; post-commit mirror warnings do not reverse publication or restart playback.
6. **Preserve private config and URL commit semantics.** Leave `playlist-config.js` ignored and its non-overwrite behavior intact. A newly entered URL stays in memory during sync; write it to the canonical active URL only in the same final transaction that publishes the complete catalog, then update the `localStorage` compatibility mirror. On pre-commit failure both the previous active catalog and previous saved URL remain; after commit the canonical new pair is authoritative even if mirroring needs repair. Update project validation because its `loadPlaylist(true)` expectation will no longer apply.
7. **Verify with CI and device tests throughout steps 1–6.** Add dependency-free automated parser/index/repository/orchestration tests and update GitHub Actions. Run syntax checks and the structural validator. Bundle physical functional verification in one integrated signed candidate after host checks, using section 7's current required subset and retaining the accepted omissions. No separate build/install per implementation step and no claim that host models prove real crashes. This documentation task does not execute any build/install.

### Abnahmekriterien je Implementierungsschritt

| Schritt | Abnahmekriterien |
| --- | --- |
| 0. Tizen-4.0-Probe | **Abgeschlossen mit ausdrücklicher Risikofreigabe**, nicht alle ursprünglichen Kriterien PASS: eigene Identitäten und Installation bestätigt; ursprüngliche 9/9 sowie vollständige Bestandsvalidierung, Updates und `onblocked` bestätigt. Die im Bericht genannten nicht nachgewiesenen/übersprungenen Tests bleiben so gekennzeichnet. Kein weiterer Probe-Freigabeblocker vor Schritten 1–7. Das Verbot jeglichen StreamX-Datenzugriffs und einer Beeinträchtigung durch die Probe bleibt bestehen; Deinstallationsisolation ist damit nicht als getestet behauptet. |
| 1. Parser | Alle Parserregressionen bestehen; Batchgrenzen, Fortschritt und Abbruch sind deterministisch getestet; bestehende M3U/M3U-Plus-Felder bleiben erhalten; Produktionsparser verwendet keine nicht unterstützte Syntax. |
| 2. Indizes/Validierung | Indizes stimmen mit Referenzfiltern überein; Reihenfolge, eindeutige Sequenzen und stabile Identitäten über Neuordnung/Duplikate sind getestet. Fehlende/verschwundene Live-Gruppe hat deterministischen Fallback; „Alle“ wird nicht als letzte Gruppe gespeichert. Leere/ungültige Kataloge und inkonsistente Counts werden abgewiesen. |
| 3. Repository | Staging ist nie aktiv; persistierte Einträge werden vor Veröffentlichung vollständig validiert. Metadaten, zugehörige URL und Zeiger wechseln atomar. Injizierte Open-/Schreib-/Quota-/Abortfehler vor Commit erhalten aktiven Katalog und URL. Vorherige Generation wird nur mit ihrer eigenen URL wiederhergestellt. Cleanup löscht niemals aktive Daten. Höhere/inkompatible Versionen führen weder zu Downgrade noch Löschung. |
| 4. Startpfad | Gültiger lokaler Katalog startet offline in Live-TV mit letzter gültiger Live-Gruppe und null Playlist-Anfragen, auch nach zuvor geöffneten Movies/Series. Nur eine neue, erfolgreich geöffnete Datenbank kann den einmaligen Bootstrap auslösen; Marker wird vor Download committed. Nach Fehlschlag, fehlender URL, ungültigem/gesperrtem Speicher kein stiller Wiederholungsdownload. |
| 5. Sync/UI | Während eines verzögerten Syncs werden Videoquelle/-position, Auswahl, Gruppe/Kategorie, View, Suche, Fokus und Navigation nicht zurückgesetzt und bleiben bedienbar; bewusste Benutzeränderungen währenddessen bleiben gültig. Vor-Commit-Fehler ändern weder aktiven Katalog noch aktive URL. Erfolg schaltet erst nach Commit um und startet die Wiedergabe nicht neu; spätere Spiegelprobleme sind getrennte Warnungen. |
| 6. URL/Privatsphäre | URL einer fehlgeschlagenen Synchronisierung steht weder im aktiven IDB-Zustand noch im localStorage-Spiegel; bei Erfolg wird sie erst nach atomarem Commit aktiv. Bestehende gespeicherte URL und private Config bleiben erhalten; keine URL/Anmeldedaten in Logs, Fixtures oder CI. |
| 7. CI/physischer Regressionstest | Syntax-/ES5-, Parser-/Index-/Repository-/Start-/Syncprüfungen, Strukturprüfung und GitHub Actions bestehen bzw. werden bis zur Ausführung als offen geführt. Ein integrierter signierter Kandidat besteht die erforderlichen Funktionsprüfungen in Abschnitt 7. Akzeptierte Auslassungen bleiben sichtbar; kein Host-Test wird zum TV-/Crashnachweis. |

Expected files for the future implementation task (not changed by this revision): `app.js`, `index.html` for module wiring/compact sync status, parser/catalog/repository modules, dependency-free test scripts, GitHub Actions workflow and `scripts/validate-project.py`. No manifest/privilege change is planned; no private config edit, UI redesign or playback rewrite. `scripts/benchmark-playlist.js` extracts the present parser source: adapt its harness to the extracted module while preserving the original Phase-0 numbers as history. Confirm the production build includes the new modules before the single integrated WGT is prepared.

### Dependency review and bundled implementation order

| Package | Steps implemented together | Dependencies and reviewable result | Verification before any TV build |
| --- | --- | --- | --- |
| A: data contracts | **1 + 2**, tests from **7** | Parser callback/batch/abort contract, normalized records, format version, ordering, cross-generation identity, group/index queries and validation. No storage/startup switch yet. | M3U/M3U-Plus regressions, slice boundaries, cancellation/backpressure, duplicate/reorder/group fallbacks, synthetic 2k/10k/50k reference comparisons. |
| B: persistence and URL integrity | **3 + 6**, tests from **7**; requires A | Repository, complete old/new catalog-URL pairs, staging, cursor validation, final transaction, previous-pair recovery, URL mirror, cleanup. URL semantics must not be postponed until after startup integration. | Injected open/blocked/write/quota/abort failures, concurrent/stale callbacks, first/middle/final batch failures, publication abort, restart before/after commit and mirror failure. No private config is needed. |
| C: complete app integration | **4 + 5**, remaining **6** wiring and **7**; requires A+B | One guarded bootstrap/sync pipeline; offline Live startup, remembered group, compact manual sync/status, duplicate-start lock, preserved current playback/navigation and committed-URL authority. Revise old structural startup expectation in the same change. | Fetch spy, video/focus/preferences model, first run without URL, failed bootstrap and retry, repeated local starts, all sync failure states, successful switch and mirror repair; syntax/ES5, validator and CI definitions. |
| D: combined acceptance | Finish **7** after A–C host checks | One integrated signed StreamX candidate for ordinary device functional regression, not another probe. | All executable local checks first; then one planned TV session for upgrade/data retention, local restart, bootstrap/manual sync, errors, group restoration, remote and playback. Accepted crash/resource/privilege/uninstallation gaps are not prerequisites. |

These are small source-review/test packages, not four installation milestones. Step 7 starts with A; do not defer tests/CI until the end. Default is **one integrated WGT/device installation after A–C**, with another only if an actual integration defect requires correction. Separate logical code changes remain reviewable without commits in this documentation task. No automatic probe deinstallation or StreamX data reset is part of the rollout. Phase-2 UI/remote work follows on these contracts instead of being bundled into the storage migration.

## 6. Automated test plan

Use Node's built-in test/assert facilities where suitable; add no package dependency. Tests must contain only synthetic `.invalid` URLs and no real playlist data.

### Parser and normalization

- M3U metadata, quoted/single-quoted/unquoted attributes, commas in display names.
- CRLF and LF; UTF-8 BOM; `#EXTGRP`; blank/comment/malformed lines; missing URL; orphan URL; consecutive `EXTINF` lines.
- Live/movie/series classification and unknown group fallback.
- A valid movies/series-only catalog still starts in the empty Live view without another download; absence of Live entries alone does not invalidate the entire catalog.
- Async batch boundaries preserve a pending entry when `EXTINF` and URL land in separate slices.
- Progress counts are monotonic and exact; cancellation prevents later batches and publication.

### Indexes and validation

- Mixed synthetic live/movie/series fixtures produce correct view/category memberships and preserve stable ordering.
- Duplicate display names or TVG IDs do not overwrite entries; sequence IDs remain unique.
- Reordered unchanged entries retain cross-generation selection identity; modified/disappeared entries use the documented fallback without restarting current playback. Missing group, duplicate group labels and a missing/empty stored Live group are covered. Group preferences are actual content groups, never “Alle”.
- Empty catalog, missing playable URL, invalid type/record, and inconsistent count fail validation.

### Repository transaction/fault tests

- A write to a staging catalog never changes `activeCatalogId`.
- Complete staging with matching count publishes metadata and active pointer together.
- Missing entries/count mismatch refuses publication.
- Fault injection for open, put, transaction abort, quota exceeded, and final-commit abort leaves the previous pointer/data unchanged.
- A newly entered source URL exists only in memory during download/parse/batch writes; no source-URL field exists in staging metadata. It is absent from the canonical active URL and `streamx_playlist_url` until the final transaction commits. Network, parser, batch-write, validation, or final-commit failure preserves the previous active URL in both places. Playable stream/logo URLs inside normalized records are a separate part of the catalog, not a settings-source-URL mirror.
- Successful final publication changes catalog pointer and `activePlaylistUrl` in one transaction; the localStorage mirror changes only afterward. Simulated termination between commit and mirror update is repaired from the committed IndexedDB URL on restart.
- Before sync, the active catalog is verified and retained. Simulated insufficient space/quota at the first batch and after several batches aborts safely and never deletes active records.
- Stale staging cleanup cannot delete active or previous catalog.
- Startup rejects staging/incomplete metadata and recovers a valid previous generation if the active generation fails validation.
- Recovery restores the previous generation's `committedPlaylistUrl` and pointer together, then repairs the mirror. No matching URL means no silent recovery to a mixed pair.
- Persisted entries are cursor-validated before commit; a lying metadata count or corrupt record refuses publication. Preparation errors occur before the active pair changes.
- Test transaction auto-commit hazards: no asynchronous parsing/timer gap in final publication callbacks; requests and `complete`/`abort` are distinct from request-level success.
- Version incompatibility, timeout, cancellation, duplicate sync starts and stale callbacks cannot publish or delete active/previous data. Preference writes during sync cannot be overwritten by stale state objects.
- Failure of the URL mirror after a successful final commit reports a mirror warning, keeps the new canonical pair, and repairs on next start; it is not misreported as a failed pre-commit sync.

Repository unit tests need a dependency-free injectable storage adapter. They verify application logic and simulated failures, but they do not prove browser IndexedDB durability. Browser/TV integration remains necessary.

### App startup/sync flow

- With a valid active synthetic catalog, startup loads from IDB, selects Live TV, and a fetch spy observes zero playlist requests.
- Restore last valid Live group across restart and normal app update, even after Movies/Series was used; absent/empty groups choose the deterministic fallback, and no Live groups shows the compact empty state. A group preference write failure leaves the catalog/URL intact.
- First fresh database plus configured synthetic URL performs one bootstrap and stores a complete catalog.
- Subsequent restart does not fetch.
- A failed bootstrap is not repeated automatically; no URL, invalid existing data, unknown schema and open/blocked errors do not fall through to automatic fetch. An existing empty database with no attempt marker is not a new database. Explicit sync can recover from invalid/no catalog without deleting existing data. A configured seed never overwrites the committed URL.
- Explicit sync is the only post-bootstrap path that invokes playlist fetch.
- During delayed sync the old catalog remains available; playback continues naturally without sync-induced source changes, seeking or reset. Sender selection, group/category, current view, search, focus and navigation stay usable; deliberate user changes are preserved rather than restoring a frozen snapshot.
- Network, parser, validation, quota, and storage failure keep old catalog, old active URL, and playback/navigation state available and show a recoverable message without URL/credentials.
- Successful final commit alone changes active catalog and active URL; the localStorage URL mirror is written afterward. The switch does not pause or reload the current video and preserves navigation/selection when corresponding stable entries exist.
- Repeated OK/native clicks cannot start two syncs. Arrow navigation remains usable. Navigation changes made by the user during delayed sync survive; tests do not merely assert a frozen snapshot. Verify cancel/timeout followed by late fetch/transaction callbacks, and a second deliberate sync after cleanup.

## 7. Physical Tizen 4.0 verification checklist

Desktop models cannot certify the target runtime. This is the **current** acceptance matrix; it replaces the previous unconditional probe/interruption gate. No device action is performed by this planning revision.

| Check | Current disposition |
| --- | --- |
| Isolated open/schema/index/cursor, batch commit/explicit rollback, marker persistence, full 62k validation, app updates, Baseline-1.1.2 `onblocked` | Recorded in the step-0 report; no prerequisite to repeat the probe. Exact scope and missing additional timings remain visible. |
| Hard process termination, physical crash recovery / power-loss durability | **Not established; further isolated tests skipped and limitation accepted.** Host restart/fault models remain required for implementation logic, with no physical-crash claim. Not a renewed gate to implementation or an implied physical PASS. |
| Resource metrics, actual maximum quota, UnlimitedStorage comparison, isolation after probe uninstallation | Resource/privilege/uninstallation tests **skipped / not established**; maximum quota remains unknown and deliberate exhaustion is prohibited. No extra privilege or probe deinstallation is required. |
| Integrated first bootstrap, success/failure/retry, no configured URL | Required functional device check after host tests; manual retry after failure, never an automatic repeated bootstrap. |
| Integrated ordinary offline cold start and normal app update | Required: complete local catalog loads, Live TV opens with last valid group, no playlist request, saved URL survives. Use synthetic device fixtures and no private data in captures. |
| Manual sync success and controlled network/invalid-input failure | Required: old catalog/URL and playback/navigation stay usable while pending; switch only after commit, no video restart. Existing documented CORS limitations must not trigger unsafe workarounds. |
| Repository open/blocked/quota/write/final-commit failures and restart boundaries | Deterministic host injection required. Use only nondestructive safe device checks where feasible; unavailable real quota/abrupt termination outcomes stay unverified. No storage exhaustion and no fabricated device PASS. |
| URL/config/mirror and previous-pair recovery | Host tests plus integrated ordinary restart/update checks: candidate URL activates only with committed catalog, mirror repaired afterward; previous catalog is paired with its own URL. No private config contents/logs. |
| Existing compact UI, Back/focus, Live TV / Movies / Series, search and playback | Required integrated functional regression; user can navigate during sync and current actions are preserved. Quantitative resource/latency measurements remain unknown unless separately measured. |

The single integrated TV candidate in step 7 covers the required functional rows. This does not claim that the unimplemented Phase-2 virtual lists or overlays have passed. Document each actual device outcome separately; accepted omissions never become successful tests by implication.

Web Inspector starts after application launch and may miss initialization. Capture post-start storage and timeline observations as well as manual cold-start/network checks.

## 8. Risks and decisions

- **IndexedDB subset:** the successful Baseline tests support the selected callback/cursor/transaction subset. Broader compatibility remains unknown; preserve ES5 and do not infer support for convenience APIs. The isolated early gate is closed with exceptions, not reopened by this risk.
- **Storage privilege and quota:** the API reference links IndexedDB to `unlimitedstorage`, but shared flash remains finite. The new catalog and old catalog must coexist during sync. A capacity failure must leave the active generation untouched.
- **Memory peak:** `response.text()` retains full text; preparing candidate indexes while the old catalog is available adds memory. Apply backpressure and release text/intermediate records promptly. No measured peak or safe 50k production limit is known; do not require a fictitious preflight estimate or claim resource measurements. Unrecoverable out-of-memory/process failure cannot be promised catchable in JavaScript; preservation relies on the staging design and the explicitly qualified durability assumptions. Functional testing may expose failures, but omitted quantitative resource measurements remain accepted gaps.
- **Crash durability:** final atomic publication and logical restart validation remain mandatory design/model tests. Hard-process and power-loss behavior remains physically not established under the owner's accepted exception; no new SDB experiment is a prerequisite.
- **Private URL duplication:** the active URL record, complete-generation URL metadata and existing LocalStorage mirror contain an already locally stored credential-bearing string. Retention is bounded to active/previous completed generations; staging never stores a candidate source-URL field. Keep committed URLs in app-private storage only, never emit them, and test recovery/mirroring with synthetic values. Do not read private configuration or create fixtures from real provider data.
- **One-time bootstrap:** only a successfully opened, newly initialized database may trigger the first automatic download, and only once. Invalid/existing catalog states and storage failures must never fall through to automatic fetch.
- **Recovery completeness:** each completed generation needs its matching committed source URL. Pointer-only rollback would create a mixed pair; test recovery and mirror repair together with storage, not as a later URL patch.
- **Concurrency and navigation:** one sync at a time; no publication from stale callbacks, no active deletion by cleanup, no stale preference overwrite, no reset to start-of-sync navigation. Automatic key repeat must not trigger duplicate starts. The full central remote/UI state machine is Phase 2.
- **Integration dependencies:** module load order, packaging inclusion, old parser-extraction benchmark and old structural startup expectation must be updated with integration. A host validator unavailable locally is reported as not run and executed in CI where available; do not silently omit it or install a dependency in this documentation task.

## 9. Exit criteria

- All parser and index tests pass; existing documented M3U/M3U Plus behavior remains covered.
- Step 0 is closed by the documented device evidence and explicit owner acceptance of the remaining gaps; no further isolated tests block implementation.
- Repository fault tests prove staging is invisible, pre-commit failures cannot move the active pointer or active URL, and quota failure cannot delete or replace the active catalog. A post-commit mirror warning retains the new canonical pair and is not classified as a failed publication.
- Startup-flow tests prove zero playlist fetches with a valid local catalog, Live TV with the last valid Live group, and only one guarded first-run bootstrap.
- Sync tests prove playback, selection, group/category and navigation remain usable during sync, and pre-commit failure preserves the previous URL and catalog.
- Structural/syntax checks and GitHub Actions pass.
- Required integrated Tizen 4.0 functional checks in section 7 cover ordinary local restart/update, bootstrap/manual sync, URL integrity, playback and navigation. Actual outcomes, unavailable checks and accepted crash/resource/privilege/uninstallation omissions are listed separately. Implementation authorization is not a declaration of product release or physical crash durability.
