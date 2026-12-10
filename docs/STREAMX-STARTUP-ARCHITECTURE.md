# StreamX 1.3.2 – startup and integrity architecture

## Trust boundary

The local IndexedDB catalog remains authoritative and keeps its existing database
and record versions. Its complete metadata, active pointer, source URL, and
previous-generation pointer are published through the existing atomic protocol.
Those fields establish a consistent generation pair; they are not an independent
cryptographic integrity proof for every entry or group.

Consequently, 1.3.2 separates the inexpensive startup consistency check from the
complete content audit. No persisted flag is treated as proof that an arbitrary
stored record remains unchanged.

## Startup sequence

1. Open the existing IndexedDB stores and read the active state.
2. In one readonly transaction, verify active pointer/metadata/URL agreement,
   revision and format fields, complete catalog metadata, previous-generation
   metadata when present, total counts by type, and total group-metadata counts
   by type. The check does not scan every entry or validate every group record.
3. If this check succeeds, return a provisional generation summary so the app
   can resolve saved bounded navigation preferences and render the last valid
   area, group, title and series hierarchy without autoplay. Live TV remains the
   deterministic fallback. Consistency/integrity mismatches use the existing full
   validation and safe recovery behavior before displaying a catalog. Storage,
   transaction and other I/O errors surface directly rather than being hidden by
   a second full-scan attempt.
4. Every entry returned to the UI is still validated in the bounded data-read
   path. Startup also begins a complete audit after first render. It checks every
   persisted entry, duplicate identity ordinal, count, group record and its
   corresponding entries.
5. Each audit work transaction reads at most 50 entry and group objects combined.
   The group check counts both each group record and its representative entry
   record; the independent 250-record limits used by other repository work do
   not apply to the audit. Every transaction yields to the event loop, and the
   foreground gate is checked before work resumes. Navigation, fresh input,
   sync/reset and active playback take priority. Sync and reset advance the
   audit epoch so stale callbacks cannot publish state over a newer operation.
6. On success, the provisional in-memory capability is replaced by a fully
   verified capability. On a detected content-integrity error, the repository
   writes a generation-bound quarantine only if the active state still matches.
   The app drops that generation from its view, invalidates pending reads and
   playback intent, stops playback, and invokes the existing safe recovery path.
   If a recovered pair is available, a page reload waits until the player reports
   a safe stopped/error/suspended state; a blocked or unresolved native player
   prevents that reload.
   Temporary storage/I/O errors preserve the view and playback, leave the
   catalog provisional, and receive at most two delayed retries (three audit
   attempts total). Permanent storage unavailability is surfaced as a
   restricted provisional state without retry. Cancellation and a changed
   generation are reported as such, never as corruption. None of these outcomes
   switches automatically to an older generation or starts synchronization.

## Guarantees and limits

- No normal startup playlist download or autoplay is introduced.
- Manual synchronization still fully validates staged data before atomic publish.
- The prior catalog and source URL remain protected by the existing recovery
  contract; the active catalog is never deleted to make quota for a sync.
- Optional selection preference failures do not block catalog availability.
- A provisional catalog is not treated as fully audited before the background
  scan completes. An undetected corrupt record may exist until its own read or
  the audit reaches it; returned rows are independently validated.
- If the audit detects corruption, a missing/invalid recovery generation leaves
  the app without an active catalog until the user explicitly synchronizes.
- Logical storage-byte reporting is not native quota, disk use, or a guarantee
  that browser storage has been physically reclaimed.
- The existing `IDBObjectStore.getAll(range, limit)` optimization is bounded;
  unsupported or synchronously rejected calls use the IDB-1 cursor path. No
  unsupported API is required for the fallback.

This is a deliberate release-policy change from the 1.3.1 requirement to finish
the entire persisted-catalog scan before showing the first view. It improves
perceived startup at the cost of a bounded interval in which the full audit is
still running. Host tests establish modeled ordering and error handling, not
native IndexedDB behavior, TV responsiveness, AVPlay timing, or crash durability.

## Relevant implementation

- `js/catalog-repository.js`: startup consistency check, provisional proof,
  complete background validator, epoch cancellation and generation quarantine.
- `app.js`: first-view scheduling, foreground-priority callback, corruption
  invalidation, deliberate text-field activation and confirmed reset.
- `js/performance-metrics.js`: separate consistency, full validation, background
  audit and maintenance measurements.
- `tests/phase2-132.test.js`: synthetic consistency/audit, cancellation, search,
  reset and playback regressions.
