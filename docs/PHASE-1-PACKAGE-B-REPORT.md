# Phase 1 – Arbeitspaket B: IndexedDB-Repository

Stand: 08.12.2026. Umfang: Implementierungsschritte 3 und 6, aufbauend auf
Arbeitspaket A. Die Freigabe und die akzeptierten Einschränkungen aus Schritt 0
bleiben bestehen. Keine neuen Gerätetests wurden durchgeführt.

## Ergebnis und Abgrenzung

Das eigenständige ES5-Repository speichert neue Generationen in begrenzten
Transaktionen, validiert sämtliche gespeicherten Einträge und Gruppen und aktiviert
Katalog und Quell-URL gemeinsam. Vorherige aktive Daten werden für einen Import
weder überschrieben noch zur Speicherfreigabe gelöscht. Es gibt keine
localStorage-Katalogalternative und keine automatische Netzwerkoperation.

App-Start, Einstellungen, aktueller Downloadpfad, UI und Wiedergabe bleiben auf dem
Stand von Paket A. Die neuen Speichermodule sind noch nicht in `index.html` oder
`app.js` eingebunden. Erst C darf die App auf diesen Pfad umstellen. B allein macht
die bisherige App deshalb noch nicht offline-first. Keine Phase-2-Funktionen, kein
EPG, keine zusätzlichen Privilegien oder Abhängigkeiten wurden ergänzt.

## Vollständige Dateiliste dieses Pakets

| Datei | Änderung in B |
| --- | --- |
| `js/idb-store.js` | Neuer Callback-Adapter, Schema, Öffnungs-/Transaktionsfehler und Verbindungslebenszyklus. |
| `js/catalog-repository.js` | Neues Repository mit Staging, Validierung, Veröffentlichung, Abfragen, Konfiguration, Präferenzen und Bereinigung. |
| `js/catalog.js` | Additive, zustandslose Funktion `encodeRecord`; vorhandener Builder und Validierungsvertrag bleiben erhalten. |
| `tests/helpers/idb-model.js` | Neues, dependency-freies Host-Modell für alte IndexedDB-APIs und gezielte Fehler. |
| `tests/repository.test.js` | 58 neue automatisierte Repository-/Integrationstests einschließlich vier Größenklassen. |
| `scripts/benchmark-repository.js` | Neuer reproduzierbarer synthetischer Host-Modellbenchmark. |
| `scripts/check-es5.js` | Beide neuen Produktionsmodule in die ES5-Grammatikprüfung aufgenommen. |
| `scripts/validate-project.py` | Existenz der eigenständigen Repositorymodule geprüft; bisherige Startlogik bis C weiterhin erwartet. |
| `.github/workflows/validate.yml` | Syntax, ES5, gemeinsame Testsuite und Repository-Modellbenchmark ergänzt; bestehende Prüfungen erhalten. |
| `README.md` | Status, Prüfkommandos, Modellgrenzen und Bericht verlinkt. |
| `docs/PHASE-1-PACKAGE-B-BENCHMARK.json` | Tatsächliche Messwerte und SHA-256 der gemessenen Quellen. |
| `docs/PHASE-1-PACKAGE-B-REPORT.md` | Dieser Bericht mit API-Verträgen, Abnahme und offenen Grenzen. |

Die bereits vor B vorhandenen Änderungen wurden erhalten. SHA-256-Vergleich gegen
den Arbeitsstand zu Beginn bestätigt unverändert: `app.js`, `index.html`,
`config.xml`, `styles.css`, `js/m3u-parser.js`, beide bisherigen Testdateien,
Performance-Plan, Phase-1-Implementierungsplan sowie Berichte zu Schritt 0 und A.
Die Probe, ihr SDB-Helfer und private Konfigurationsdateien wurden nicht bearbeitet.
Die private Konfigurationsdatei und reale Playlistdaten wurden nicht gelesen.

## Architektur und Datenbankschema

Browser-Module: `StreamXIDBStore`, `StreamXRepository`; CommonJS-Exporte für Hosttests.
Die spätere Ladefolge lautet Parser, Katalog, IDB-Adapter, Repository, App.
Modulladen verursacht kein I/O. `create(options)` öffnet ebenfalls noch keine DB.

Datenbank: **`streamx-catalog-v1`**, Schema-Version **1**, Katalogformat **1**.
Der Name ist ausdrücklich verschieden von beiden isolierten Probe-Datenbanken.
Die bereits auf dem TV vorhandene Probe-Version 2 gehört zu einer anderen DB und
wird weder geöffnet noch migriert. Es gibt kein `deleteDatabase`, keinen Downgrade
und kein Löschen unbekannter Datenformate. Die erste Repository-Version legt ihr
Schema an; bestehende abweichende Schemas/neue Versionen führen zu einem Fehler.

| Object Store | Primärschlüssel | Indizes |
| --- | --- | --- |
| `catalogEntries` | `[catalogId, sequence]` | `byType`: `[catalogId, type, sequence]`; `byGroup`: `[catalogId, type, groupId, sequence]`; `byIdentity`: `[catalogId, stableId]`, eindeutig. |
| `catalogMeta` | `key` | `byGroupOrder`: `[catalogId, type, firstSequence]`, eindeutig; `byCatalog`: `catalogId`. |
| `appState` | `key` | Keine. |

`catalogMeta` enthält getrennte Datensatzarten:

- `['catalog', catalogId]`: Status, Format, bestätigte/erwartete Anzahl, Typ- und
  Gruppenzähler, Revision; nur nach Veröffentlichung Quell-URL und Sync-Zeit.
- `['group', catalogId, type, groupId]`: Gruppenname, Anzahl, erste Sequenznummer.
  Gruppen sind ohne Auslesen sämtlicher Sender abrufbar.

`appState` enthält getrennte kleine Datensätze:

- `active`: `catalogId`, `previousCatalogId`, `activePlaylistUrl`, Revision.
- `syncLease`: Token, Ablaufzeit und gegebenenfalls Kandidatengeneration.
- `bootstrap`: einmalige Kennzeichnung `attempted`.
- `preferences`: `lastLiveGroupId`, unabhängig vom aktiven Zeiger.

Einträge entsprechen exakt dem Vertrag von A, einschließlich deterministischer
`stableId`, `groupId`, kleingeschriebener Suchfelder und Sequenz. Der neue Encoder
behält keine Einträge im RAM. Duplikatnummern werden innerhalb der Schreibtransaktion
über den Identity-Index ermittelt; der eindeutige Index verhindert Kollisionen.
Identitäten enthalten Stream-Metadaten und können URLs enthalten: ebenso wie
Eintragsobjekte dürfen sie nicht in Diagnoselogs gelangen.

## Import, Validierung und atomare Aktivierung

1. Öffnen und validieren; eine Transaktions-Lease schließt konkurrierende Imports
   auch über mehrere Repositoryinstanzen aus. Die aktuelle Generation wird vollständig
   geprüft; gegebenenfalls wird das passende frühere Katalog-/URL-Paar wiederhergestellt.
2. Sichere Bereinigung älterer/inaktiver Generationen. Aktiver und referenzierter
   vorheriger Katalog bleiben geschützt. Ohne gültigen aktiven Katalog werden keine
   vollständigen verwaisten Kataloge entfernt. Nichtkritische automatische
   Bereinigungsfehler werden als Warnung geführt; Importfehler können trotzdem
   anschließend sicher abbrechen.
3. Kandidatenmetadaten mit `staging` anlegen. Die neue Playlist-Quell-URL bleibt
   ausschließlich im Arbeitsspeicher. Eintrags-Stream-URLs gehören dagegen zu den
   notwendigen Katalogdaten; das ist nicht die aktive Konfiguration.
4. Text vom Aufrufer übernehmen oder über dessen injizierte `load`-Funktion anfordern.
   Das Repository selbst verwendet weder `fetch` noch Netzwerk-APIs.
5. Den echten Parser aus A mit maximal 250 Einträgen pro Batch ausführen. Seine
   Zeichen-/Zeilen-/Zeitgrenzen bleiben aktiv und dürfen kleinere Batches liefern.
   Erst nach `transaction.oncomplete` wird der nächste Parserbatch bestätigt.
   Einträge, betroffene Gruppen und bestätigte Anzahl werden gemeinsam geschrieben.
6. Parserende und bestätigte Anzahl abgleichen, Metadaten auf `validating` setzen.
   Persistierte Einträge in Cursorabschnitten bis 250 vollständig prüfen: lückenlose
   Sequenzen, normalisierte Pflichtfelder, Format, abgeleitete Identitäten/Suchfelder,
   Duplikatnummern, Typzahlen. Alle Gruppen mit Indexzählung, erstem Eintrag,
   Gruppenschlüssel und Summen prüfen. Metadaten allein reichen nicht aus.
7. In **einer** finalen Read-Write-Transaktion über `catalogMeta` und `appState`
   Lease, ursprünglichen aktiven Zeiger und Kandidatenrevision erneut prüfen.
   Kandidat `complete`, dessen URL/Zeitpunkt und neuer aktiver Zeiger einschließlich
   URL/Previous-Verweis committen zusammen. Nur eine vorher validierte Generation
   wird als `previousCatalogId` verwendet.
8. Erst nach dem nativen `complete` den URL-Kompatibilitätsspiegel schreiben und
   Erfolg melden. Ein Spiegel- oder Lease-Freigabefehler danach ist eine Warnung,
   kein vorgetäuschtes Rollback eines bereits erfolgreichen Commits.

Zusätzlich zum Eingabetext sind nur Parserbatch, höchstens 250 betroffene
Gruppendeltas, Cursorzustand und kleine Zähler erforderlich. Der A-Builder und ein
zweites vollständiges Katalogarray werden nicht benutzt. Der M3U-Text selbst bleibt
weiterhin vollständig im Speicher; Streamingdownload ist keine Voraussetzung.
Schreib-/Validierungsabschnitte haben Transaktionszeitlimits. Alle Requests einer
Transaktion werden bei ihrer Erstellung oder innerhalb ihrer Requestcallbacks
angelegt, ohne Timer/Promise-/Netzwerklücken, die automatisches Commit auslösen könnten.

## API-Verträge für Arbeitspaket C

Alle asynchronen Methoden verwenden `callback(error, result)`. Fehler enthalten nur
feste `code`-/Message-Werte, keine Originalexceptions/URLs. `create` akzeptiert
`indexedDB`, `keyRange`, optional `mirror` mit `getItem/setItem`, sowie injizierbare
Uhr/Timer und Timeouts. Im Browser werden die alten globalen IDB-APIs verwendet.

| Schnittstelle | Vertrag |
| --- | --- |
| `init(cb)` | Öffnen/Schema prüfen; `{fresh, schemaVersion, formatVersion}`. Kein Download. `fresh` gilt nur bei Schemaanlage in dieser Öffnung. |
| `getActive(cb)` | Vollständige lokale Inhaltsprüfung, gegebenenfalls atomare Wiederherstellung; `null` ohne aktiven Zeiger oder `{catalog, recovered, warning}`. Keine Senderliste und keine URL im öffentlichen Summary. |
| `getMetadata(cb)` | `null` oder Summary. Nach erfolgreicher Validierung nur kleine Punktabfragen; bei abweichender Revision erneute Validierung. |
| `getGroups(options, cb)` | Medientyp erforderlich; paginierte Gruppen `{id,name,type,count,firstSequence}`. Keine vollständige Senderliste als Voraussetzung nach einmaliger Katalogvalidierung. |
| `query(options, cb)` | Medientyp, optional echte `groupId`, optional Suchtext; indexbasierte, begrenzte Eintragsseite. |
| `sync(input, cb)` | `{sourceUrl, text}` oder `{sourceUrl, load(done)}`, optional `onProgress`. `done(error,text)` nur einmal gültig. Liefert sofort Job mit `cancel()` und `progress()`. Erfolg `{catalog, warning}` erst nach Commit. |
| `getConfiguration(input, cb)` | `{seedUrl}` wird injiziert. Ergebnis `{activeUrl,seedUrl,source,warning}`; kanonische committed URL vor altem Spiegel vor Seed. Kein privates File-I/O. Nur diese explizite Konfigurations-API gibt Quell-URLs an den Aufrufer zurück. |
| `claimBootstrap(cb)` | Atomar einmalig `true` nur bei frisch erzeugter DB, ohne aktiven Katalog/bereits beanspruchten Bootstrap/laufende Lease. Markiert vor einem späteren Download. Wiederholungen und bestehende leere DB liefern `false`. Führt selbst keinen Import aus. |
| `setLiveGroup(groupId, cb)` | Prüft reale nichtleere Live-Gruppe im aktiven Katalog; schreibt nur Präferenz. Keine künstliche Gruppe „Alle“. |
| `getLiveGroup(cb)` | Gültige gespeicherte Live-Gruppe, sonst erste nichtleere Live-Gruppe nach Sequenz; `null`, wenn keine existiert. |
| `cleanup(cb)` | Exklusive Wartung, Rückgabe `{removedGenerations}`. Entfernt Einträge/Gruppen in Abschnitten bis 250, Katalogmetadaten zuletzt. Keine DB-Löschung und keine Löschung aktiver/Previous-Daten. |
| `close()` | Laufende Arbeit abbrechen, Verbindung schließen, Validierungscache verwerfen. Ein schon erfolgter nativer Veröffentlichungscommit bleibt maßgeblich. |

Summary: `{catalogId,formatVersion,count,counts,groupCounts,revision,syncedAt}`.
Typwerte sind `live`, `movies`, `series`.

Abfrageoptionen: `limit` 1–250, Standard 250; `afterSequence` initial -1;
`scanLimit` 1–1000, Standard 1000; optional `catalogId` zur Erkennung veralteter
Seitentokens. Antwort: `{catalogId,items,scanned,afterSequence,done}`. Bei Gruppen
bezieht sich `afterSequence` auf `firstSequence`, bei Sendern auf `sequence`.
Ein weiterer Aufruf muss denselben Typ/Gruppe/Suchtext und den zurückgegebenen
Generations-/Sequenzwert verwenden. Wechsel der Generation: `REPO_STALE_PAGE`.

Suche verwendet normalisierte Substrings von Name und Gruppe innerhalb des gewählten
Indexbereichs. Kein vorgetäuschter Volltextindex, keine globale Trefferzahl, kein
unbegrenztes Trefferarray. Eine Seite darf ohne Treffer enden und trotzdem
`done:false` liefern; C muss dann den Cursor fortsetzen und darf nicht „keine Treffer“
folgern. Ein einzelner nicht konsumierter Cursor-Vorgriff erkennt das Seitenende;
der verbleibende Indexbereich wird nicht pro Seite erneut gezählt. `scanned` zählt
ausgewertete Datensätze, zusätzlich ist höchstens diese eine Cursorposition nötig.
Indexzählungen werden bei der einmaligen Gruppen-/Duplikatvalidierung benötigt,
nicht für Seitenabfragen. Deren native Kosten sind geräteabhängig; besonders viele
identische Duplikate müssen auf dem Gerät gesondert beurteilt werden.

`onProgress` erhält ausschließlich `{phase,entries}` mit Phasen `downloading`,
`staging`, `validating`, `publishing`. `job.progress()` zeigt auch terminal
`complete`, `cancelled` oder `error`; der terminale Callback ist verbindlich.
Abbruch ist vor Veröffentlichung wirksam. Wenn der native Commit bereits erfolgte,
gewinnt dieser auch bei Abbruch vor Zustellung von `oncomplete`.

Das Repository behandelt einmal vollständig validierte veröffentlichte Generationen
als unveränderlich. Dadurch erfordern Seiten-/Gruppenabfragen keinen wiederholten
Vollscan. `getActive` prüft ausdrücklich erneut alle Inhalte. Externe Manipulation
an der DB während einer gecachten Sitzung wird nicht als laufender Integritätsdienst
überwacht; solche Zugriffe gehören nicht zum vorgesehenen Vertrag.

## Fehler, Abbruch und Wiederherstellung

| Situation | Verhalten |
| --- | --- |
| IndexedDB fehlt/Öffnung fehlerhaft | Fester Fehler, keine alternative Katalogspeicherung und kein Bootstrap-Fallback. |
| `onblocked`/Öffnungszeitlimit | Sofort sicher fehlschlagen. Ursprünglichen Open-Request nicht durch weitere Requests vervielfachen; `REPO_OPEN_PENDING` bis Auflösung. Späte Verbindungen schließen, späte Schemaänderung abbrechen. |
| Neuere DB-Version/unbekanntes Schema oder Format | Inkompatibilität melden, keine Löschung, kein Downgrade, keine automatische Erststartannahme. |
| `versionchange` | Verbindung schließen, Epochentoken ändern, laufenden Import abbrechen; bereits veröffentlichte Daten bleiben. |
| Quota/Requestfehler/Transaktionsabort | Laufende Transaktion aborten/Ergebnis abwarten; Kandidat niemals veröffentlichen, altes Katalog-/URL-Paar erhalten. Requestfehler werden auch vor Befüllung von `tx.error` erkannt. |
| Leere/ungültige Playlist, fehlender Datensatz, falsche Gruppen-/Metadaten | Veröffentlichung verweigern. Vorhandene Stagingreste bleiben inaktiv und später bereinigbar. |
| Doppelte Syncs/zweite Instanz | `REPO_SYNC_BUSY`; gespeicherte Lease mit Token schützt auch andere Verbindungen. |
| Lease abgelaufen/übernommen | Alten Schreiber durch Tokenprüfung in jeder folgenden Schreib-/Validierungstransaktion stoppen. Seine späten Callbacks können nicht veröffentlichen. |
| Abbruch/Downloadtimeout/später Loadercallback | Genau ein terminaler Callback, Timer/Parser stoppen; spätes Ergebnis ignorieren. Aktive Transaktion muss vor Abschluss des Fehlers abgebrochen/abgeschlossen sein. |
| Ungültige aktive Metadaten mit gültigem Previous-Paar | Vorherige Generation vollständig lesen und eigenes committed URL-Paar in einer Transaktion wiederherstellen. Kein Vermischen alter Daten mit neuer URL. |
| Vorübergehender Lese-/Transaktionsfehler bei der aktiven Prüfung | Kein Korruptionsnachweis: Fehler weitergeben, gesunden aktiven Zeiger nicht auf die vorherige Generation zurücksetzen. Nur belegte Inhalts-/Metadatenfehler erlauben Recovery. |
| Kein gültiges Paar | Wiederherstellbarer Fehler. Nur expliziter Sync kann Ersatz schaffen, ohne bestehende Datensätze zu löschen; kein automatischer Download. |
| Spiegel nach erfolgreichem Commit fehlerhaft | Erfolg mit `REPO_MIRROR_WRITE_FAILED`; `getConfiguration` repariert aus kanonischer IDB-URL. |

Standard: 15 s je Open/Transaktion, 60 s für den injizierten Loader, 120 s Lease.
Eine Lease wird bei Arbeit erneuert; eine nach einem abrupten Ende verbliebene Lease
kann bis zu ihrem Ablauf weitere Syncs blockieren. Uhrsprünge/Suspendierung können
einen sicheren Abbruch verursachen. Die neue Instanz darf eine noch gültige Lease
nicht blind löschen. Timeouts sind keine Behauptung über TV-Speicherleistung.
Bei voller Quota werden nur ohnehin veraltete Generationen bereinigt; aktiver und
referenzierter vorheriger Katalog bleiben geschützt. Reicht der Platz weiterhin
nicht, bricht der Import ab. Keine absichtliche Speichererschöpfung.

## Automatisierte Ergebnisse

Host: Windows x64, Node **v26.14.0**, PowerShell 5.1. Testdaten ausschließlich
synthetisch, reservierte `.invalid`-Adressen; keine Netzwerkrequests.

| Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| Gemeinsame Node-Suite, seriell | **144/144 PASS**, 0 Fehler/Abbrüche/übersprungene Tests, 22.119,7521 ms im abschließenden Lauf. Davon unveränderte 86 A-Tests und 58 neue Tests. |
| JavaScript-Syntax | **12/12 PASS**: App, vier Module, drei Prüf-/Benchmarkskripte, Modell und drei Testdateien. |
| Acorn `ecmaVersion:5` | **5/5 PASS**: App, Parser, Katalog und beide neuen Produktionsmodule. |
| Bestehender Parserbenchmark | Exit 0, sämtliche vier Größen einschließlich 100.000 und interne Assertions erfolgreich; historische A-Messdatei unverändert. |
| Repositorybenchmark | Exit 0, vier Größen, vollständige Reopen-Validierung und Abfragen erfolgreich; Messdatei mit aktuellen Quellhashes. |
| Struktur/Sicherheit mit Node und PowerShell XML | PASS: DOM-IDs, eindeutige IDs, bestehende Scriptreihenfolge, Manifest/XML/IDs/4.0, Ignorierregel, 11 erhaltene Dateihashes, Messprovenienz. Neue Module ohne Netzwerk, Logging, DOM, private Config-/Probe-Zugriffe, DB-Löschung oder moderne IDB-Hilfen; ausschließlich vorgesehener URL-Spiegelschlüssel. |
| `git diff --check` | Exit 0. Hinweis zu bestehender LF/CRLF-Konvertierung, kein Whitespacefehler. |
| `python scripts/validate-project.py` | **NICHT AUSFÜHRBAR**: lokal nur Windows-App-Alias, kein Python-Interpreter. Keine Installation. Ergänzende Node-/XML-Prüfungen ersetzen nicht die Ausführung dieses Validators. |
| GitHub Actions | Prüfdefinition erweitert; remote CI in diesem Auftrag nicht ausgeführt. |
| Native Browser-IDB/TV | In B nicht ausgeführt. Keine reale Crash-/Quota-/TV-Performanceaussage. |

Zusätzliche Tests umfassen Fehler an Eintrag 1/300/600, Seal und Publikation,
rohe Request-Quota vor `tx.error`, Abbruch in vier Phasen, Abbruch nach nativem Commit,
Mirrorreparatur, Schema-/Öffnungsfehler, Leaseübernahme/Versionchange, veränderten
Zeiger/Validierungsrevision, fehlende/manipulierte Einträge/Gruppen/Metadaten,
passende Previous-URL-Recovery, Duplikate über mehrere Batches, echte Seitenabfragen
während Staging, Preferences während Sync, Seitenfortsetzung/Suchgrenzen und Cleanup.
Sechs zusätzliche Fehlerszenarien prüfen den korrigierten Unterschied zwischen
transienten Lese-/Abort-/Quota-Fehlern und tatsächlich beschädigtem Katalog: weder
explizite aktive Prüfung noch Sync dürfen bei solchen Fehlern den gesunden aktiven
Zeiger auf eine ältere Generation zurücksetzen.
Die abschließende Paginierungsprüfung weist genaue letzte/noch nicht letzte/leere
Seiten und begrenzte Suchseiten ohne erneute Indexzählung nach.

Das Modell serialisiert Transaktionen konservativ, kopiert Datensätze und verwirft
abgebrochene Schreib-Overlays. Requests sind nur bei Erstellung/Requestcallbacks
erlaubt. Es simuliert gezielt Fehler und Commitgrenzen. Es bildet weder Chromium-
Scheduling noch Flash, Betriebssystem-Crash, Quota oder vollständige Browserkonformität ab.

## Reproduzierbare Host-Modellmessung

Kommando: `node --expose-gc scripts/benchmark-repository.js --output docs/PHASE-1-PACKAGE-B-BENCHMARK.json`.
Ein Lauf je Größe, kein statistischer TV-Leistungsnachweis. Ein vorheriger
10-Einträge-Katalog bleibt während des Imports erhalten. Nach Schließen und neuer
Repositoryinstanz wird die vollständige aktive Generation erneut geprüft.

| Einträge | Import inkl. Validierung (ms) | Reopen + Vollprüfung (ms) | Gruppen-Seite (ms) | Senderseite (ms) | Gruppensuche (ms) | Schreibbatches |
| --- | --- | --- | --- | --- | --- | --- |
| 2.000 | 191,374 | 20,719 | 0,748 | 1,345 | 0,387 | 10 |
| 10.000 | 912,199 | 87,402 | 0,397 | 0,498 | 0,504 | 47 |
| 50.000 | 4.450,528 | 455,962 | 0,500 | 0,942 | 0,665 | 234 |
| 100.000 | 9.475,004 | 1.024,990 | 0,434 | 0,522 | 0,541 | 467 |

Metadatenabruf nach Validierung: 0,282 / 0,087 / 0,070 / 0,069 ms.
Senderseiten und Suchseiten untersuchten hier jeweils 35 / 50 / 50 / 50 Einträge,
nicht alle Live-Einträge. In dieser Messreihe enthielt keine Schreibtransaktion
mehr als 215 Einträge; Obergrenze ist 250, zusätzliche Parsergrenzen können früher
yielden. Der Hosttest für 600 identische Duplikate überschreitet Batchgrenzen.

| Einträge | Logische JSON-Bytes inkl. Previous | Heap vor/nach Lauf (MiB) | Max. beobachteter Heap (MiB) | RSS danach (MiB) |
| --- | --- | --- | --- | --- |
| 2.000 | 1.294.907 | 7,096 / 14,156 | 19,535 | 70,684 |
| 10.000 | 6.362.181 | 14,210 / 52,645 | 60,316 | 154,945 |
| 50.000 | 32.098.302 | 66,185 / 133,360 | 181,604 | 265,273 |
| 100.000 | 64.268.335 | 86,467 / 221,420 | 293,072 | 398,574 |

JSON-Bytes sind summierte UTF-8-Datensatzgrößen im Modell: keine native DB-Größe,
keine Index-/Flashkosten oder Quota-Aussage. RAM umfasst das komplette In-Memory-
Testdatenbankmodell, Eingabetext und Node; Werte sind Prozess-Snapshots bzw.
beobachtete Stichproben, keine echten Peaks und kein isolierter Repository-/TV-RAM.
Die vier Größen laufen nacheinander, daher sind Baselines/GC kein TV-Vergleich.
Laufzeiten, zeitabhängige Parserbatchgrenzen und generierte Generationstokens können
zwischen Wiederholungen abweichen; damit auch Batchzahl und logische JSON-Größe.
Phasen-0/A-Parserzeiten sind nicht mit diesem Speicher-Modellimport gleichzusetzen.
Die bisherigen historischen Berichte/Messdateien wurden nicht überschrieben.

## Abnahmekriterien, Tizen 4.0 und Bereitschaft für C

Schritt 3 ist auf Implementierungs-/Hostebene erfüllt: separates Repository,
abgegrenzte Schemaanlage, Fehler-/Blocked-/Versionchange-Behandlung, Cursorabfragen,
Backpressure, validierte Generationen, atomare Veröffentlichung, vorheriges
Katalog-/URL-Paar, Quota-Rollback und geschützte Bereinigung sind implementiert und
automatisiert geprüft. Physische Ausfallsicherheit ist dadurch nicht bewiesen.

Schritt 6 ist im Repository erfüllt: aktive URL nur im finalen Commit, Kandidat
vorher nur im RAM, Spiegel erst nach Commit, Migrationspriorität und Reparatur.
Die noch vorhandenen direkten App-URL-Schreibpfade werden ausdrücklich erst mit C
ersetzt. Das Ende-zu-Ende-Abnahmekriterium für produktiven App-Start/Settings kann
deshalb noch nicht als bestanden gelten.

Produktionscode nutzt ES5 sowie callbackbasierte IndexedDB-1-Grundfunktionen:
`open`, Schemaanlage, zusammengesetzte Schlüssel/Indizes, `get/add/put/delete`,
`count`, `openCursor/continue`, KeyRanges und Transaktionsereignisse/`abort`.
Keine Voraussetzung für Promise, Worker, ReadableStream, `getAll`, explizites
`commit`, `continuePrimaryKey` oder Ressourcen-/Quota-APIs. Grundlage:
[W3C IndexedDB](https://www.w3.org/TR/IndexedDB-2/) und die
[Samsung Web-API-Referenz](https://developer.samsung.com/smarttv/develop/api-references/w3chtml5-api-references.html?device=htv).
Diese Referenzen ersetzen keine Geräteprüfung des neuen zusammengesetzten Schemas.
Die erfolgreiche isolierte Baseline ist in Schritt 0 dokumentiert; neue Datenbank
und produktiver Ablauf sind noch nicht auf dem TV geprüft.

**Bereit für Arbeitspaket C**, mit folgender Integrationsreihenfolge:

1. Module einbinden, Repository/Spiegel injizieren, `init → getActive → getConfiguration`
   ausführen; Konfigurationswerte nicht loggen. Auf gültigem lokalen Katalog niemals
   Netz anfordern. Metadaten-/Gruppenseiten nutzen statt vollständiger Senderkopie.
2. Nur bei tatsächlich frischer DB und vorhandener Seed-URL Bootstrap beanspruchen,
   dann denselben Syncpfad nutzen. Ohne URL nicht beanspruchen, später manuell laden.
   IDB-/Integritätsfehler nie als Erststart behandeln. Canonical URL vor Seed/Spiegel.
3. Manuelle Sync-UI an `sync/load/progress/cancel` anbinden. Bisherige direkte URL-
   Speicherung entfernen. UI-Zustand und spielendes Video während Sync unabhängig
   erhalten; vor Veröffentlichung benötigte UI-Vorbereitung muss sicher fehlschlagen
   können. Falls C dafür asynchrone Kandidatenansichten benötigt, ist eine interne
   Prepare-vor-Publish-Schnittstelle zu ergänzen; aktive Abfragen geben nie Staging aus.
4. Immer Live TV wählen, gültige letzte Gruppe wiederherstellen. Nach Commit aktuelle
   Benutzerauswahl anhand stabiler IDs abgleichen, ohne Video neu zu starten; leere
   Suchseiten fortsetzen. Fehler beim Spiegeln als Warnung getrennt anzeigen.
5. Geschützte Bereinigung nach erfolgreicher lokaler Validierung und nach Sync als
   Wartung anfordern; Busy-/Lease-Fehler sichtbar behandeln. Die automatische
   Vor-Import-Bereinigung schützt Active und Previous: direkt nach einem weiteren
   erfolgreichen Wechsel kann deshalb vorübergehend auch der nun ältere Katalog
   vorhanden sein. Erst die nächste Wartung entfernt ihn. Bei voller Quota werden
   keine geschützten Kataloge geopfert. Keine automatische Sync-Wiederholung.
6. Zusammengehörige C-Hosttests ergänzen und erst nach allen verfügbaren Prüfungen einen
   integrierten signierten Kandidaten für die geplante gemeinsame TV-Sitzung vorsehen.

Verbleibend: native Funktionsprüfung von neuem Schema, Batchkosten, normalem
Offline-Neustart/Update, Bootstrap/Sync, URL-Paar, Fernbedienung/Fokus und Wiedergabe.
Quota/Flashkapazität, echte Ressourcenwerte sowie harter Prozessabbruch und
Crash-Recovery bleiben unbekannt. UnlimitedStorage-Vergleich und Isolation nach
Deinstallation bleiben ausdrücklich übersprungen/nicht nachgewiesen. Die vorliegende
Arbeit ändert diese vom Projektinhaber akzeptierte Einstufung nicht.

Rückrollpunkt ist der unveränderte Arbeitsstand von A: C hat noch keine App-Anbindung
vorgenommen, B kann als separates Paket entfernt werden; die additive Encoderfunktion
und Toolingänderungen lassen sich gezielt zurücknehmen. Keine vorhandenen lokalen
Änderungen pauschal zurücksetzen. Es wurde keine TV-Datenbank angelegt, kein WGT
gebaut, nichts installiert, committet oder gepusht.
