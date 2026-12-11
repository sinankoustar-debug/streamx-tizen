# StreamX 1.3.3 – Search and series-index architecture

This describes the local 1.3.3 candidate. Search operates on the active local
catalog through the existing repository APIs; it does not fetch a playlist or
make an automatic network request.

## Confirming and searching

- Typing edits a draft. The native search input is activated only after an
  explicit OK action; focus alone does not open the keyboard.
- A confirmed term searches the current media area first. The query searches
  across groups of that area, with 100 visible records and a bounded scan of
  up to 1,000 records per repository query. Empty nonterminal windows continue
  in later bounded reads.
- Once the current area's first view is rendered, background preparation
  considers the other media areas. It skips areas with an already cached first
  page, yields while the foreground is reading/rendering/paging or the user is
  active, and uses the existing shared read gate. Preparation pauses without
  issuing follow-up queries while native playback is active or the app is in
  the background, then resumes when playback stops or the app returns to the
  foreground. Replacement search terms, catalog changes, sync, and reset
  invalidate stale preparation.
- The status distinguishes an in-progress search, first results with more
  navigation available, a completed area with matches, no matches in the
  current area, and a repository error. Completing background preparation says
  only that the other areas have been prepared; it does not claim that every
  result page is loaded.
- Search results are cached for one normalized term and catalog. The cache
  holds at most three media areas, three pages per area, and 100 rows per page
  (at most 900 result references); the first page is retained while older
  non-first pages are evicted. The shared list-data LRU separately holds up to
  three entry pages and one group page. These are bounded UI caches, not a
  complete catalog copy.
- Focusing a result visually marks its group when that group button is loaded
  and shows the group's label separately. It does not activate the group,
  filter results, issue another query, or change playback.

## Series aggregation and hierarchy

M3U series entries are grouped by normalized parsed title and group, using
recognized `SxxExx` / `NxNN` episode markers. The index is derived in memory,
catalog-scoped, cancellable, and discarded on reset/catalog change. It is not
persisted and does not change catalog schema or stable identities. Direct or
unrecognized series entries remain individually playable.

The index reads no more than 250 entries per repository query and yields
between reads. These 250-record series-index operations are distinct from the
startup integrity audit's 50-object background sections and from other
repository bulk writes/reads. The index retains numeric episode/sequence pairs,
not URL copies. Its logical estimate doubles the JSON-character lengths of
series metadata stubs and season stubs, then adds twice the textual lengths of
each episode/sequence pair and separators. This is not JavaScript heap, TV RAM,
IndexedDB use, or native quota.

Series titles are exposed only after the full derived index is built. That
avoids presenting an incomplete title set as complete and preserves stable
hierarchy, deduplication, and restoration offsets. Consequently, the first
series search and a saved-Series startup restoration can wait for a full
catalog pass; series search on the reported TV was approximately 20 seconds.
No progressive partial-title UX or physical-TV timing improvement is claimed.
The current index limits remain 250,000 source records and 25,000 derived
series; if exceeded, entries fall back to individually playable records.

## Evidence and remaining checks

`tests/phase2-132.test.js` covers confirmed sparse search in all three areas,
cache reuse and bounds, marker behavior without filter/query changes, and
visible repository errors. The series-index and startup tests cover
catalog-scoped aggregation, cancellation, ordering, and saved hierarchy.
Automated host results do not prove Tizen 4.0 IME behavior, TV responsiveness,
or physical AVPlay behavior. See
[reported 1.3.2 TV observations](PHASE-2-TV-ACCEPTANCE-1.3.2.md) and the
[1.3.3 implementation report](STREAMX-1.3.3-IMPLEMENTATION-REPORT.md).
