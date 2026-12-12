# StreamX Performance & Architecture Plan

## Owner priority decision – 2026-12-12

Park storage architecture and hotfix investigation until the owner reopens
it. Prioritize safe functional Phase 2 and non-storage Phase 3 work on the
functioning app. This changes development priority, not the storage-dependent
acceptance criteria or the release block. Historical phase restrictions and
the storage-first development sequence below describe earlier decisions.

**Development baseline:** reviewed `main` at
`a7639109b4200877fd49b7601d0f489e5057f849` (1.3.3). Start future focused
functional work from this baseline or its reviewed successors, not an
investigation branch. It is not the installed 1.3.4 candidate and is not
proof that refresh or reset is safe: its `resetCatalog` cancels an active
repository operation. Do not exercise reset or sync on the TV as a shortcut
or claim that this baseline meets the no-cancel reset contract. Keep the
tested candidate `16763e1d39093d71160e6436fb23c2f99b4c85fe` and all other
branches and evidence intact; do not merge the hotfix into functional work.

**Audit and next work:** Phase 2 already has virtualized lists, bounded group
and content queries, remote routing, playback overlays and startup timing.
Content pages currently request 100 rows; group pages request 50. Series
titles still wait for the full derived index, read in batches of 250. Query
size is not a DOM-row count, and the 250-record index read is not the
50-record startup-audit limit. Phase 2's remote, focus, layout, playback and
performance device gates remain open where not explicitly passed. Phase 3's
bootstrap, storage, sync and recovery hardening remain deferred, not passed.

As separate, reviewed functional changes, first measure and implement the
proposed bounded 50-content-row UI window with paging, search, restore,
overlay and focus regressions; it must not cap the catalog. Separately assess
series first-title responsiveness with complete ordering, deduplication and
search semantics; stop for review if a schema change is needed. Non-storage
timing and synthetic UI measurements are also candidates. Do not modify
storage architecture, schema, sync/reset paths, privileges or migration in
these tasks. Each change needs focused tests, existing validation, independent
review and separate physical-TV acceptance; no signing or TV operation is
authorized by this checkpoint.

**Preserved evidence:** [PR #11 TV results](https://github.com/sinankoustar-debug/streamx-tizen/pull/11#issuecomment-7648306318)
report working catalog/playback but failed sync and uncertain reset timeout;
release remains blocked. [PR #16 isolated TV results](https://github.com/sinankoustar-debug/streamx-tizen/pull/16#issuecomment-7650202061)
include two 2k generations in both variants and a 10k generation in the
unlimited variant, with approximately 39 s reset for that 10k run. No
privilege benefit or physical quota was demonstrated. Keep
[architecture #17](https://github.com/sinankoustar-debug/streamx-tizen/pull/17),
[privacy #18](https://github.com/sinankoustar-debug/streamx-tizen/pull/18),
[test strategy #19](https://github.com/sinankoustar-debug/streamx-tizen/pull/19),
[model #21](https://github.com/sinankoustar-debug/streamx-tizen/pull/21)
and [native lab #23](https://github.com/sinankoustar-debug/streamx-tizen/pull/23)
separate. Model commit `a71d58b4428a2aaa49a164825ba07a2b7e269fe1` had
[successful CI](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48965794736);
native lab `13caf9c5f327e68c8018acd422b262d2dbe3fc3a` had
`action_required` with no jobs, and final native repetitions and
uncertain-outcome evidence are missing. The approximately 55.6% model saving
and preliminary 26.9% native serialized-value estimate use different
accounting; neither measures physical TV capacity. Issues
[#12](https://github.com/sinankoustar-debug/streamx-tizen/issues/12),
[#13](https://github.com/sinankoustar-debug/streamx-tizen/issues/13),
[#14](https://github.com/sinankoustar-debug/streamx-tizen/issues/14),
[#15](https://github.com/sinankoustar-debug/streamx-tizen/issues/15),
[#20](https://github.com/sinankoustar-debug/streamx-tizen/issues/20) and
[#22](https://github.com/sinankoustar-debug/streamx-tizen/issues/22) retain
the investigation history. Performance analysis
[#8](https://github.com/sinankoustar-debug/streamx-tizen/pull/8), security
audit [#9](https://github.com/sinankoustar-debug/streamx-tizen/pull/9) and CI
maintenance [#10](https://github.com/sinankoustar-debug/streamx-tizen/pull/10)
remain separate.

# Verbindlicher lokaler Nachtrag – StreamX 1.3.3

Der lokale 1.3.3-Kandidat ergänzt die bestätigte globale Suche über Live TV,
Filme und Serien, eine generationgebundene Wiederverwendung begrenzter
Suchansichten, sowie einen kataloggebundenen Serienindex mit verzögerter
Staffel-/Episodensortierung. Suchauswertungen laufen in begrenzten Abfragen mit
Yield zwischen leeren Suchabschnitten; eine neue Suche verwirft verspätete
Antworten und ein nicht bestätigter Eingabetext ändert die Ansicht nicht.
Bereichswechsel dürfen weiterhin weder Sync noch Playback auslösen.

Der manuelle Katalogreset bleibt an die explizite Bestätigung und einen
sicheren AVPlay-Stopp gebunden. Er löscht ausschließlich Katalogstores und
prüft die Löschung innerhalb der Transaktion. Playlistquelle, Einstellungen,
Navigation und die unabhängig gespeicherte Resume-History bleiben erhalten;
der Bootstrap-Marker verhindert einen automatischen Neuimport. Sichtbare
Operationsmeldungen zeigen Stopp, Löschung und Verifikation.

Unverändert bleiben Schema/Recordformat, Katalog-/URL-Atomarität,
Startup-Fast-Path und vollständiger Hintergrund-Audit aus 1.3.2, mit
maximal 50 Datensätzen je Auditabschnitt. Der Kandidat bleibt ES5- und
Tizen-4.0-kompatibel und dependency-frei. Messungen mit Hostmodellen belegen
weder reale TV-Performance noch Geräteabnahme.

Nur lokale Umsetzung und Prüfung: kein Commit, Push, WGT-Build oder
TV-/SDB-Zugriff; Phase 3 nicht beginnen. Siehe
[1.3.3-Implementierungsbericht](STREAMX-1.3.3-IMPLEMENTATION-REPORT.md) und
[gepaarten Host-Benchmark](STREAMX-1.3.3-BENCHMARK-REPORT.md).

# Verbindlicher lokaler Nachtrag – StreamX 1.3.2

Für den lokalen 1.3.2-Kandidaten bleibt die Prüfung aller Katalogdaten erhalten,
wird aber zeitlich geteilt: eine begrenzte Konsistenzprüfung des aktiven
Katalog-/URL-Paares und seiner Complete-Metadaten vor der ersten Ansicht, danach
ein vollständiger, abbrechbarer Audit mit maximal 50 Einträgen pro
Hintergrundtransaktion. Das schnelle Vorabresultat ist ausdrücklich vorläufig,
kein Integritätssiegel. Jede gelieferte Eintragszeile wird beim Lesen geprüft.
Ein Auditfehler quarantänisiert den betroffenen aktiven Stand, räumt ihn aus der
Ansicht, stoppt Wiedergabe und versucht ausschließlich den bestehenden sicheren
Recoverypfad. Speicher- und I/O-Fehler begründen keine Rückschaltung auf eine
ältere Generation.
Ein Speicher-/Transaktionsfehler während der Konsistenzprüfung wird direkt
gemeldet und nicht durch einen zweiten Vollscan als Erfolg maskiert.

Der Audit gibt bei Navigation, frischer Eingabe, Sync, Reset oder Playerarbeit
der Vordergrundarbeit Vorrang. Synchronisierung und bestätigter Reset entwerten
laufende Audit-Epochen; alte Antworten dürfen keinen neueren Katalog überschreiben.
Keine Persistenzmarke ersetzt den Inhaltsaudit, kein Schema- oder
Recordformatwechsel und kein automatischer Katalogreset. Ein bestätigter
manueller Reset wartet auf einen sicheren AVPlay-Stopp und entfernt ausschließlich
Katalogstores. URL, App-Einstellungen, Resume-History und lokale Präferenzen
bleiben bestehen. Größenangaben der Diagnose sind logische JSON-Schätzungen,
keine nativen IndexedDB-/Flash-/Quota-Messungen.

Diese Ergänzung aktualisiert den lokalen Startup-Ansatz aus 1.3.1; historische
Messungen und Entscheidungen bleiben darunter unverändert dokumentiert. Siehe
[Architektur](STREAMX-STARTUP-ARCHITECTURE.md) und
[1.3.2-Bericht](STREAMX-1.3.2-IMPLEMENTATION-REPORT.md). Keine reale
TV-Performance oder Geräteabnahme aus Hostmessungen ableiten.

# StreamX 1.3.3 local candidate – current performance limits

Confirmed search prepares first-result pages for Live TV, Movies, and Series
after the active area renders. The search cache is bounded to one normalized
term, up to three areas, three pages per area, and 100 rows per page. This is
synthetic/host behavior; the local candidate still requires a complete
catalog-derived series index before exposing a complete series-title result
set. A saved-Series restore can also enter that index path. Do not claim that
series search, first interactive list, or that restore is progressive.

The paired 1.3.2/1.3.3 host benchmark now uses the actual 1.3.2 commit and three
paired runs at 2k, 10k, 50k, 75k, 100k, and 200k synthetic series entries.
It measures index plus first series search and hierarchy calls only, not
startup, browser paint, IndexedDB, or the 2018 Samsung TV. Current 250-entry
series-index reads are distinct from the 50-object startup-audit sections and
other repository operations. Results and query counts are in
[STREAMX-1.3.3-BENCHMARK-REPORT.md](STREAMX-1.3.3-BENCHMARK-REPORT.md).

The owner-reported 4–5 second startup, approximately 20-second Series search,
intermittent group marker, reset/source visibility, and keyboard observations
are recorded in [PHASE-2-TV-ACCEPTANCE-1.3.2.md](PHASE-2-TV-ACCEPTANCE-1.3.2.md).
They are not revalidated measurements or proof of the local candidate's
physical-TV behavior. No Phase 3 work or TV action is implied.

## Verbindlicher Korrekturauftrag 10.12.2026 – StreamX 1.3.1

Gemeldete gemeinsame TV-Abnahme 1.3.0: **61/62 Formularpunkte bestanden**,
zusätzlich Seriensuche in den Anmerkungen als fehlerhaft gemeldet. Die
[Gerätebefunde](PHASE-2-TV-ACCEPTANCE-1.3.0.md) sind keine Abnahme der neuen
Korrekturen. Startprüfung ca. 15 s, anschließendes Laden ca. 1 s; native Leseroute
und Speicherquote unbekannt. Manuelle Sync scheitert mit Speichermeldung.

Der Eigentümer beauftragt gemeinsam sichere Speicherpflege/Quota-Analyse,
unverändert vollständige Startintegrität mit gezielter Optimierung, korrekte
Serientitelsuche und Wiederherstellung der letzten Auswahl. **Die bisherige
Live-TV-Startpflicht ist ersetzt:** letzten Bereich, Gruppe, Titel und ggf.
Staffel/Episode datensparsam wiederherstellen, niemals automatisch abspielen.
Live TV bleibt Fallback ohne gültige Auswahl. [Implementierung](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md).
Keine Markierung als alleiniger Integritätsbeweis, keine Schemaänderung,
Privilegfreigabe, Datenbanklöschung oder Löschung aktiver Daten für einen Import.
Vor einem manuellen Import darf eine ältere Recoverygeneration erst nach voller
Prüfung der aktuellen aktiven Generation atomar abgetrennt und dann gelöscht
werden. Aktiver Katalog und URL bleiben bei Fehlern erhalten; fehlgeschlagene
Stagingdaten werden begrenzt bereinigt, nicht nur bis zum nächsten Import gehalten.

Nur lokale Implementierung und Gesamtprüfung: **kein Commit, Push, WGT oder
TV-Zugriff**, keine Zwischenabnahmen, **Phase 3 nicht beginnen**. Nachfolgende
Freigaben/Live-Startregeln bleiben als historische Stände erkennbar.

## Verbindlicher Auftrag 10.12.2026 – Phase 2 lokal mit 1.3.0 integrieren

Der Eigentümer bündelt **2F Performance/Stabilität und 2G Integration** auf Basis
`da17289` zu **einem Kandidaten 1.3.0** und einer gemeinsamen Geräteabnahme aller
Phase-2-Funktionen. Keine weiteren Zwischenreleases oder Einzelabnahmen; 1.2.3
wird nicht separat am TV installiert. Der davor bereits lokal erstellte signierte
1.2.3-Build bleibt ein historischer Paketnachweis, kein Geräteergebnis.

Vollständige Startintegrität erhalten, optional in begrenzten Bulk-Lesebatches
mit Cursorfallback prüfen. Keine Migration, Datenlöschung oder erzwungene Sync.
AVPlay bleibt einzige Engine, ihre Sicherheits-/Sessionregeln bleiben geschützt.
Die 30-s-Startursache ist nicht nachgewiesen; Hardwareanteile und Ziele 2–5 s
Start, <300 ms Gruppen, <200 ms Senderoverlay sowie ungefähr 2 s Senderwechsel
erst am TV bewerten. Host- und TV-Ergebnisse ausdrücklich trennen.

Aktuelle [Roadmap](PHASE-2-IMPLEMENTATION-PLAN.md),
[Performancebericht](PHASE-2F-PERFORMANCE-REPORT.md),
[Integration](PHASE-2G-INTEGRATION-REPORT.md),
[Geräteplan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md) und
[Releasebereitschaft](STREAMX-1.3.0-RELEASE-READINESS.md).
Nur lokale Umsetzung und Prüfungen; **kein Commit/Push/Build/TV-Zugriff** vor dem
Bericht. **Phase 3 nicht beginnen.** Historische Entscheidungen bleiben erhalten.

## Freigabe 10.12.2026 – Releasevorbereitung 1.2.3

Der Projektinhaber beauftragt abschließende Prüfung, vollständige lokale
Validierung, Commit und Push des abgeschlossenen Arbeitsstands ausschließlich
auf `origin/ui-redesign`. Frühere Commit-/Push-Sperren bleiben als historische
Auftragsgrenzen erhalten. [Release-Prüfung](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Keine neuen Funktionen, Optimierung, Migration, WGT-Builds oder TV-Installation.
Die neuen 1.2.3-Funktionen brauchen weiterhin Geräteabnahme. Die Ursache des
30-Sekunden-Starts wird erst aus den realen Geräte-Messwerten untersucht;
Integritätsprüfungen, Katalogdaten und private Konfiguration bleiben unverändert.

## Verbindlicher Nachtrag 10.12.2026 – TV-Abnahme 1.2.2, Serien/Startdiagnose 1.2.3

Der Projektinhaber meldet **18/19 bestanden** auf GQ55Q8FNG/Tizen 4.0;
**AVPlay produktiv erfolgreich abgenommen**. [Tatsächliche Gerätebefunde](PHASE-2B-TV-ACCEPTANCE-1.2.2.md):
auch zuvor problematische 4K-/Senderquellen nun Bild und Ton, kein Cyanrahmen,
ca. 2 s Wechsel, 15 Minuten störungsfrei. Keine pauschale Codec-/Recoveryzusage.
Offen sind lokale M3U-Serienauflösung und zuletzt **30 s App-Start** ohne bewiesene
Ursache. Die nachfolgenden „Abnahme noch offen“-Aussagen sind historische Stände.

Der laufende **lokale 1.2.3-Auftrag** erhält zwei Zusatzaufgaben: abgeleitete
Serien-/Staffel-/Episodenansichten mit bestehendem Schema und tatsächlichen URLs;
vollständiger beobachtender Startup-Zeitpfad bis erster verarbeiteter Eingabe.
Alle Session-/VOD-/2A-Funktionen erhalten; keine erzwungene Sync, Migration oder
Abschwächung der Katalogprüfung. Details und neue Grenzen im
[Implementierungsbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Kein Commit/Push/WGT/TV-Zugriff. 2F-Tuning und großes Redesign bleiben zurückgestellt.

## Verbindlicher Nachtrag 09.12.2026 – lokale Umsetzung 2C/2D/2E / 1.2.3

Der neue Auftrag erlaubt Sessionentkopplung, kompakte VOD-Steuerung/Resume sowie
Video-/Overlayfokus auf Basis des veröffentlichten AVPlay 1.2.2. Einzelheiten in
der [Roadmap](PHASE-2-IMPLEMENTATION-PLAN.md) und im
[Implementierungsbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Die parallele TV-Abnahme von **1.2.2 ist noch offen**; **1.2.3 ist lokal und
releasegesperrt**, bis deren Befunde ausgewertet sind. Kein Commit, Push, WGT oder
TV-Aufruf. **2F/Startupoptimierung und Phase-3-Redesign nicht beginnen.**
IndexedDB, private Konfiguration, Katalog-/URL-Wechsel und sämtliche 2A-Korrekturen
bleiben geschützt. Optionaler begrenzter Resume-Slot ist unabhängig vom Katalog.
Nachfolgende historische Aussagen zum Verlassen der Wiedergabe werden durch die
neue Sessionregel konkretisiert: interner Menüwechsel hält Live am Leben und
pausiert VOD; tatsächlicher App-Hintergrund fordert weiterhin sichere Freigabe an.

## Verbindlicher Nachtrag 09.12.2026 – produktives AVPlay / 1.2.2

Der Projektinhaber hat nach fünf mit Bild und Ton bestandenen öffentlichen
AVPlay-HLS-/MP4-Kontrollen auf Samsung GQ55Q8FNG/Tizen 4.0 entschieden:
**AVPlay wird die einzige produktive Wiedergabe-Engine.** Kein HTML5-Fallback,
keine Hybridwahl, Sender-Enginepräferenzen oder neue Playerbibliotheken.
Die [aktualisierte Phase-2-Roadmap](PHASE-2-IMPLEMENTATION-PLAN.md) und der
[AVPlay-Integrationsbericht](PHASE-2B-AVPLAY-INTEGRATION-REPORT.md) führen den
jetzigen Implementierungsumfang für **1.2.2**, Basis `95170dc`, auf.
Historische Phasenpläne/Probeberichte bleiben erhalten und gelten nicht als neue
Geräteabnahme. [Probe-Ergebnisse](PHASE-2B-AVPLAY-PROBE-RESULTS.md): nur Grundmachbarkeit;
HEVC/4K/echtes Live-TV/Lifecycle/Recovery/Langlauf bewusst zur produktiven Abnahme
verschoben. Der begonnene lokale Source Selector wird nicht weiterverfolgt.
Keine weitere Forschungs-/Vergleichsphase als Voraussetzung.

IndexedDB, atomarer Katalog-/URL-Wechsel, manuelle Synchronisierung, Live-Start,
Identitäten und Phase-2A-Korrekturen bleiben verbindlicher Bestandsschutz.
Die 23-s-Startbeobachtung bleibt ungeklärt; weder Bootstrap noch Validierung werden
für die Engineintegration geändert. Vor Berichtsprüfung keine Veröffentlichung,
kein WGT-Build und keine TV-Aktion. Die nachfolgenden ursprünglichen Abschnitte
bleiben als historische Entscheidungen und Messergebnisse erhalten.

Status (2026-12-08): **Phase 1 / StreamX 1.1.0 closed by explicit owner decision with documented limitations; Phase 2 planned.** This revision changes documentation only. Phase-2 implementation, builds and device actions are not performed or implicitly authorized here.
Target device: Samsung GQ55Q8FNG (2018), Tizen 4.0, Samsung TV Web Runtime.
Repository branch at planning time: `ui-redesign`.
Primary goal: make large M3U/M3U Plus playlists responsive and usable on the target TV without sacrificing remote-control navigation or existing playback.

## 0. Current decision and authoritative phase mapping

The project owner has explicitly closed Phase 1 despite the remaining limitations. The [final report](PHASE-1-FINAL-REPORT.md) is authoritative for the current closure status; the [Phase-1 implementation plan](PHASE-1-IMPLEMENTATION-PLAN.md) and A/B/C/D reports remain historical contracts/checkpoints. The [Phase-2 implementation plan](PHASE-2-IMPLEMENTATION-PLAN.md) defines the next UI work, API contracts, instrumentation, tests and one combined device acceptance session.

StreamX **1.1.0** device results supplied by the owner: update without uninstallation succeeded; installation error **118012** cleared after a TV restart and another installation of the **same WGT**, with exact cause unknown. Automatic initial import **failed with a reported storage conflict**. Manual import of **74,799 real entries**, application data validation and catalog activation succeeded. Persistence after app restart and startup without Internet are confirmed. No private records, URLs or configuration were inspected for this documentation.

Startup takes **15 seconds and longer**; its cause has **not been conclusively established**. Detailed measurements, failure/recovery cases and other unreported device checks remain open, not PASS. Offline usability is not a native network trace proving exactly zero attempted requests. The owner accepts these limitations and defers the bootstrap correction and remaining startup/performance investigation. **Do not implement an isolated Phase-1 version 1.1.1.** UI optimization and separate measurements come first; later bootstrap/storage tuning needs its own task. Closing Phase 1 does not mean all original exit criteria were met.

Source checkpoint: `5e60efe82212c27f600cb486bce90403af429ec0`, branch `ui-redesign`, release 1.1.0. D.2 completed local **212/212** tests and the actual [GitHub validation run #21](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48121508298) also passed **212/212**, syntax/ES5, privacy/structure, release sources and synthetic benchmarks. These are host/CI results, not TV timings or crash proof. The installed WGT was not independently fingerprinted in this documentation task.

The earlier isolated gate remains closed: the [step-0 report](PHASE-1-STEP-0-REPORT.md) records the original **9/9** Baseline tests, complete validation of **2,000 + 10,000 + 50,000 = 62,000 synthetic records**, persistence, retained data across app updates, transaction rollback, and successful `onblocked` on **Baseline 1.1.2**. Those results are separate from the real 74,799-entry StreamX catalog and do not certify every production path.

Hard process termination and crash recovery remain **not established**; further isolated tests are explicitly skipped. Resource measurement, UnlimitedStorage comparison and manual StreamX isolation after probe uninstallation are also **skipped / not established**. The owner accepts these limitations; they no longer block implementation. No omitted test is PASS, no maximum quota is known, and no new privilege is planned. The probe and SDB experiments are not continued as a prerequisite.

This phase mapping supersedes the older optional-cache/later-storage ordering: **Phase 1 delivered the required offline catalog and startup/sync integration as well as parser/indexing**, with the exceptions above. Phase 2 delivers compact group-based virtual UI, central remote/focus handling, playback overlays and separated measurements. Phase 3 is the later, separately assigned storage/startup/bootstrap investigation and hardening; Phase 4 performs final regression/release. No completed checkpoint or accepted gap is silently rewritten as new device evidence.

## 1. Historical baseline and current UI findings

The Phase-0 implementation was a single-page, dependency-free HTML/CSS/JavaScript app. The following findings describe that historical source before A/B/C, not the current extracted parser or bounded IndexedDB views:

1. `loadPlaylist()` downloads the entire response as one text value, then calls `parseM3U()` synchronously. Parsing uses `split(/\\r?\\n/)` and `forEach`, so a large playlist can block the UI thread.
2. `render()` filters the active catalogue, rebuilds category controls, filters again for the visible result, clears the list, and creates a DOM card for every matching entry.
3. Category collection uses `groups.indexOf()` for every entry. This repeatedly scans the growing category array and is avoidable.
4. Every card is created with its logo image immediately. A large catalogue can therefore create many DOM nodes and trigger many image requests even though only a small portion is visible.
5. The search `input` event calls `render()` for every keystroke, repeating the full filtering and DOM rebuild.
6. The loading UI reports a generic loading message but does not show download/parse/render stages or useful progress.
7. The existing app targets Tizen 4.0. Modern APIs, CSS features, build tooling, or worker assumptions must not be introduced without verifying compatibility with the actual 2018 TV.

The historical measured host baseline remains in [Phase 0](PHASE-0-REPORT.md). Current source has timer-sliced parsing, generation-based IndexedDB storage and bounded pages, but not viewport virtualization. The remaining UI uses a vertical sidebar, a three-column main grid, horizontal groups, large two-column cards, whole-page DOM replacement, eager page logos and geometry-based arrow focus. Xtream/session rendering still creates all matched rows. The [Phase-2 source analysis](PHASE-2-IMPLEMENTATION-PLAN.md) distinguishes these proven structural facts from hypotheses about the faulty TV layout. CSS viewport/breakpoints, sizing/overflow, spacing and native video controls require real measurements; do not assume Grid is wholly unsupported or claim one proven layout/startup cause.

## 2. Product and compatibility principles

- Keep the current lightweight, dependency-free web-app approach unless measurements prove a library or larger rewrite is necessary.
- Treat Tizen 4.0 / the 2018 TV as the compatibility floor. Avoid assuming current Chromium behavior.
- Keep the UI thread responsive during download, parsing, indexing, filtering, and rendering.
- Keep only the visible list window plus a small buffer in the DOM.
- Preserve Samsung remote navigation, focus visibility, Back behavior, and video playback.
- Keep the classic compact TV interface; remove the synthetic aggregate group “Alle” in Phase 2 and navigate actual content groups instead.
- Restore the last valid area/group/title and series hierarchy without autoplay; Live TV is the fallback without valid saved navigation (1.3.1 owner decision).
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
- Retain the legacy Live-group preference and a bounded last-selection preference. Persist hashes and numeric references, no URL-bearing identities; remap selection during atomic publication. Restore the last area/title without autoplay; missing targets use deterministic fallbacks.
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

**Closed by owner decision with limitations, not full technical acceptance.** The following remain the implemented requirements and original acceptance targets. Manual 74,799-entry import/validation/activation, persistence and offline start are confirmed; automatic bootstrap failed, 15+ second startup is unresolved, and unreported device/error/recovery checks remain open. See [final report](PHASE-1-FINAL-REPORT.md). No isolated 1.1.1 patch is scheduled.

- Refactor parsing into a testable module without changing supported M3U/M3U Plus fields.
- Implement bounded parsing batches with progress updates and cancellation/reload safety.
- Build category and view indexes in one pass.
- Add unit tests for metadata, quoted attributes, commas in names, CRLF/LF, BOM, EXTGRP, empty/malformed lines, and classification.
- Keep the old catalog/URL usable through download, parsing, persisted validation and final commit; a successful parse alone must never replace it.
- Implement the steps 1–7 in the Phase-1 plan: versioned IndexedDB staging, persisted-content validation, atomic catalog/URL publication, previous-pair recovery and safe quota/write-error handling. Never delete the active catalog to make room.
- Replace automatic startup downloads with local catalog startup in Live TV and restoration of the last valid Live group. Only the guarded one-time initial bootstrap may download automatically; mark the attempt before the request and do not retry silently after failure.
- Provide manual **Synchronisieren**, keeping playback, selection, group, current navigation and focus usable during work. No automatic playlist synchronization after successful initial loading, on later launches, on timers or view changes.
- Preserve existing app/package/profile/required-version values and private configuration behavior. No new dependency, no UnlimitedStorage standard and no EPG.

**Original exit criteria / actual disposition:** parser/index/repository/startup/sync and fault-injection checks pass on host/CI. Ordinary integrated TV checks were intended to confirm local startup, manual sync, URL integrity, group restoration and existing remote/playback behavior; only the supplied subset is confirmed, with remaining checks open or deferred under the owner's explicit exception. Parsing is bounded and tested with synthetic 2k/10k/50k/100k data. Host models do not prove physical crash recovery. The administrative closure does not fabricate the missing results.

### Phase 2 — Group navigation, virtual lists and compact playback UI

Authoritative detail: [Phase-2 implementation plan](PHASE-2-IMPLEMENTATION-PLAN.md). Three source packages, then one combined device acceptance: **P2-A** measurement/data-window/virtual-library foundation; **P2-B** bounded logos, central remote, full-screen group playback and overlays; **P2-C** integrated regression, measurement evaluation and candidate preparation. No build/install per module or package.

- Use a **horizontal main navigation** for Live TV / Movies / Series above a **vertical group list and compact single-column channel/media list**. Preserve visible focus, settings and explicit synchronization in a classic compact TV layout.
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

- Preserve the existing local catalog, schema/record versions, stable identities, active/previous catalog-URL pairs, preferences and all Phase-1 API contracts. Add only compatible read/window APIs where needed; no deletion, reimport requirement, new privileges or automatic sync. Restore the last selection without autoplay; Live TV is the fallback since 1.3.1. ES5/Tizen 4.0 remain mandatory.
- Introduce **separate timing spans** for database opening, catalog validation, repository queries, DOM rendering, layout observation and input readiness; track logo/cleanup follow-up separately. Distinguish frame/layout proxies from actual paint and JS start from TV launch. Use only supported/feature-checked clocks with fallback, bounded in-memory counts/timings and no private data. Evaluate after UI optimization before attributing the 15+ second delay; do not reduce validation or patch bootstrap as a measurement shortcut.

**Exit criteria:** horizontal primary navigation and compact vertical lists work on the target TV; no synthetic “Alle” selector; every entry remains reachable through a content group. DOM, data caches, logo jobs and image cache have explicit tested bounds. Group navigation/search are responsive, focus survives virtualization, one distinguishable OK gesture produces one intended activation, overlays preserve the existing video, and channel switching stays within the selected group with defined boundaries. Existing 212 host regressions are retained/adapted for intentional UI changes, extended and run in actual CI; real remote/layout/playback acceptance is separate. Instrumentation must separate the stages; unknown startup causes and accepted Phase-1 gaps remain unknown, not an implied full performance fix.

### Phase 3 — Integrated performance and storage hardening

- Deferred backlog from the explicit Phase-1 closure: reproduce and correct the bootstrap storage conflict in a separate task, and investigate remaining startup costs using post-UI separated timing evidence. Do not equate reported storage conflict with proven QuotaExceededError, or error 118012 with a known signing/code cause. No isolated Phase-1 1.1.1 is implemented now.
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

- After fully validating the local catalogue, restore the last valid **Live TV, Movies or Series** area, group, focused title and series hierarchy. No autoplay; VOD still requires an explicit selection and any resume decision.
- Resolve hashed entry/group identities through bounded generation/sequence references and verified native indexes. Remap references during publication; no extra full catalogue scan just for navigation restoration.
- With no valid saved area use Live TV and the valid legacy Live group. Missing titles retain their group; missing groups choose the first real nonempty group in canonical order, or the compact empty state. Invalid preferences/storage errors must not block startup. No virtual “Alle”.
- If no local catalogue exists yet, guide the user through the initial playlist load; after a successful load, open Live TV.
- If the local catalogue is available but empty or invalid, show a clear recoverable state rather than attempting an automatic network refresh.

**Acceptance criteria:** normal launch restores the last valid selection, including beyond paging boundaries and within Series, with no automatic playlist/media request. Missing/invalid state falls back safely; preference failure does not block the app. Updates preserve catalogue data and identities.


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

## 6. GitHub Copilot implementation workflow

Follow [AGENTS.md](../AGENTS.md) and the
[repository workflow](STREAMX-REPOSITORY-WORKFLOW.md). Branch from the reviewed
`main` baseline and submit small, single-scope pull requests for independent
review. Earlier branch names, assignments and release permissions in this plan
describe historical checkpoints, not current authorization.

1. Inspect current code and preserve Tizen 4.0 / ES5 compatibility, existing
   behavior and catalog/source atomicity. Keep dependencies out unless justified.
2. Update focused tests and GitHub Actions validation as needed. Use synthetic
   fixtures, run the available checks, and report changes, results, risks and
   manual tests still required.
3. Separate host/CI evidence from physical-TV acceptance. Plan signed WGT and
   device sessions only with separate authorization; preserve the existing
   catalog by using an ordinary update rather than uninstallation.
4. Follow the 2026-12-12 priority decision above: functional development
   may proceed independently of the parked
   [1.3.4 storage hotfix](STREAMX-1.3.4-STORAGE-HOTFIX-PLAN.md).
   The [1.3.5 performance plan](STREAMX-1.3.5-CATALOG-PERFORMANCE-PLAN.md)
   remains a proposal, and its storage-dependent release gates remain open.

## 7. References

- Samsung Developer — [Web App (HTML5) Memory Optimization Guide](https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html): DOM/list virtualization, memory, image loading, JavaScript and media resource management.
- Samsung Developer — [Launch Time Optimization](https://developer.samsung.com/smarttv/develop/guides/application-performance-improvement/launch-time-optimization.html): minimize startup code and defer non-critical work.
- Samsung Developer — [Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html): inspect layout, memory, network, and JavaScript on a target TV.
- Samsung Developer — [Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): verify web API and engine support by Tizen version.

---
This plan records the owner's Phase-1 closure with known limitations and the Phase-2 preparation. Historical results, unverified device cases and deferred bootstrap/startup work remain distinct. The documentation revision changes no application behavior and performs no build, device action, commit or push.
