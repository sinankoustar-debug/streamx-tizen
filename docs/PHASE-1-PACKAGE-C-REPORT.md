# Phase 1 – Arbeitspaket C: Offline-Start und manuelle Synchronisierung

Stand: 08.12.2026. Schritte 4 und 5 einschließlich verbleibender URL-Anbindung aus
Schritt 6 und begleitender Hostprüfungen aus Schritt 7. Grundlage sind die vollständig
gelesenen Projektvorgaben, der Implementierungsplan sowie Berichte zu Schritt 0, A und B.
Keine neue Geräteabnahme; die akzeptierten Auslassungen aus Schritt 0 bleiben bestehen.

## Ergebnis

Die App lädt einen gültigen M3U-Katalog lokal aus IndexedDB und startet in Live TV
mit der zuletzt gewählten gültigen Live-Gruppe. Normale Starts lösen **keine
Playlist-Anfrage** aus. Nur eine in dieser Öffnung tatsächlich neu erzeugte DB mit
konfigurierter URL und vorab committed Bootstrap-Markierung darf einmal automatisch
importieren. Fehler, bestehende leere/ungültige DBs und fehlende URL führen zu
verständlicher manueller Einrichtung, nie zu automatischen Wiederholungsschleifen.

Manuelle Synchronisierung und URL-Wechsel verwenden denselben Parser-/Repositorypfad.
Die alte Ansicht und Wiedergabe bleiben währenddessen bedienbar. Vor Veröffentlichung
werden eine begrenzte Kandidatenseite und ihre DOM-Elemente getrennt vorbereitet.
Erst der atomare Commit macht die neue Generation und URL aktiv. Ein laufendes Video
wird dabei weder pausiert, neu geladen, zurückgesetzt noch automatisch neu gestartet.
Fehlt sein Eintrag im neuen Katalog, bleibt der bisherige Wiedergabedeskriptor erhalten;
Navigation und Fokus erhalten einen gültigen Ersatz, ohne einen anderen Sender abzuspielen.

## Vollständige Dateiliste dieses Pakets

| Datei | Änderung in C |
| --- | --- |
| `app.js` | Lokaler Start, Bootstrap, manueller Sync/Abbruch, URL-Autorität, Status, begrenzte Ansichten, Gruppenpräferenz und Fokus-/Wiedergabeerhalt; bisherige automatische M3U-Startfunktion entfernt. |
| `index.html` | Repository/View-Module in Abhängigkeitsreihenfolge, Status/letzter Sync, Abbruch in Dialog und Bibliothek, explizite Seitenaktionen. |
| `styles.css` | Kleine Status-/Seitenabstände und Disabled-Darstellung; bisheriges Layout erhalten. |
| `js/catalog-repository.js` | Optionale validierte Prepare-vor-Publish-Schnittstelle, temporäre Lese-Capability, gezielte Gruppen-/Identitätsabfragen, Parsingstatus und Bereinigung mit bestehendem Validierungscache. |
| `js/catalog-browser.js` | Neues ES5-Modul für begrenzte generationskonsistente Ansichten, Gruppenersatz und Auswahl-/Fokusreconciliation. Kein DOM, Netzwerk oder Vollkatalogspeicher. |
| `tests/helpers/app-model.js` | Neues dependency-freies DOM-/Ereignismodell mit tatsächlichen App-Handlern und bestehendem IDB-Modell; liest ausschließlich öffentliche Quelldateien. |
| `tests/helpers/idb-model.js` | Korrektur des Host-Modells: vor Beginn abgebrochene Transaktionen aus der Warteschlange entfernen, ohne die aktive Transaktion freizugeben. |
| `tests/app-data.test.js` | Alle neun bisherigen Fälle auf den neuen Start-/Repositoryvertrag migriert, gemeinsame Harness extrahiert; keine übersprungenen Tests. |
| `tests/offline-app.test.js` | 47 zusätzliche Start-/Sync-/Fehler-/Prepare-/Remote-/Paging-/Eingabe-/Größentests. |
| `scripts/check-es5.js` | Neues View-Modul in die ES5-Grammatikprüfung aufgenommen. |
| `scripts/validate-project.py` | Alten automatischen Download als Fehler behandeln; neuen Modul-/Offline-/UI-Vertrag prüfen. |
| `scripts/validate-offline.js` | Neue ergänzende lokale Struktur-/Datenschutzprüfung ohne Python oder Zusatzpakete. |
| `scripts/benchmark-offline-app.js` | Neuer reproduzierbarer Start-/Ansichts-/Abfrage-/Speicherbenchmark im Host-Modell. |
| `.github/workflows/validate.yml` | Neue Syntax-/Strukturprüfungen, Integrationstests und Startup-Modellbenchmark ergänzt. |
| `README.md` | Aktuelles Offline-Verhalten, manuelle Bedienung, Seitengrenzen, Testkommandos und Modellgrenzen dokumentiert. |
| `docs/PHASE-1-PACKAGE-C-BENCHMARK.json` | Tatsächliche Startmessungen und Quellhashes. |
| `docs/PHASE-1-PACKAGE-C-REPORT.md` | Dieser Bericht. |

Vorhandene Änderungen aus A/B und anderen Aufgaben wurden nicht zurückgesetzt.
Parser, Katalogformat/-encoder, IDB-Adapter/Schema, Manifest, Probe und deren SDB-Helfer,
private Konfiguration und historische Plan-/Berichts-/Benchmarkdateien bleiben erhalten.
Die bisherigen Parser-/Katalogtests und Repositorytests wurden nicht umgeschrieben.
Die neun Appfälle mussten ihre alten Annahmen anpassen: kein Vollkatalogobjekt und
kein automatischer erneuter Startdownload; ein zweiter Import ersetzt nicht mehr
ungefragt einen laufenden Import, sondern benötigt vorher einen bewussten Abbruch.

## Architektur und Startablauf

Ladefolge: vorhandenes privates Seed-Skript, Parser, Katalog, IDB-Adapter, Repository,
begrenzter CatalogBrowser, App. Private Konfigurationsdateien wurden bei der Arbeit
weder gelesen noch verändert. Der Browser führt das vorhandene Seed-Skript weiterhin
aus; das Repository erhält nur den vorhandenen URL-Spiegelschlüssel. Die committed
IDB-URL hat Vorrang und repariert den Spiegel nach erfolgreicher lokaler Prüfung.

Startfolge:

1. Appzustand initial `live`, Status „Lokaler Katalog wird geprüft“; IDB öffnen.
2. `getActive` prüft alle persistierten Inhalte in begrenzten Cursortransaktionen;
   gegebenenfalls wird das eigene vorherige Katalog-/URL-Paar wiederhergestellt.
   Kein Download-Fallback bei Speicher-/Integritätsfehlern.
3. `getConfiguration` bestimmt die kanonische URL oder den noch nicht aktiven Seed.
4. Bei gültigem Katalog `getLiveGroup`, gezielte Gruppenabfrage, maximal 50 reale
   Gruppen und maximal 100 Sender der benötigten Seite laden. Kein A-Builder und
   kein vollständiger Live-/Katalogarray. Fehlende Live-Gruppe fällt auf die erste
   nichtleere reale Gruppe zurück; ohne Live-Inhalt bleibt die Live-Ansicht leer.
5. Nur ohne Katalog, bei `init.fresh` und vorhandener Seed-URL `claimBootstrap`
   aufrufen. Erst nach bestätigter Markierung denselben Syncpfad starten. Fehler
   und spätere Starts benötigen ausdrückliche manuelle Synchronisierung.
6. Nach erster Ansicht sichere Speicherpflege als separate Arbeit anfordern.
   Bereits validierte unveränderliche Generationen benötigen dafür keinen zweiten
   Vollscan. Busy-/Fehlerfälle ändern keinen Katalog und lösen keinen Download aus.

Der erste vollständige lokale Inhaltscheck bleibt absichtlich linear zur Kataloggröße.
Er validiert, materialisiert aber keinen Vollkatalog im Appzustand. Normale weitere
Seiten-/Gruppen-/Konfigurationsabfragen nutzen Index-/Punktabfragen und den bisherigen
Validierungscache. Ein unbekanntes neueres Schema wird nicht gelöscht oder herabgestuft.

## Synchronisierungszustände und Datenverträge

`initializing → downloading → parsing → staging → validating → preparing → publishing → complete/error/cancelled`.
Die Anzeigen geben Phase und bestätigte Eintragsmenge an, keine erfundenen Prozente.
Der letzte erfolgreiche Zeitpunkt kommt aus committed Katalogmetadaten.

- Ein App-Operationstoken und Repository-Lease verhindern parallele M3U-Imports.
  Xtream-Verbindungsaufbau und M3U-Sync werden ebenfalls nicht gleichzeitig gestartet.
- Kandidaten-URL nur im RAM. Parser mit seinen bestehenden Grenzen, maximal 250
  Einträge pro Schreibbatch; nächste Batchbestätigung erst nach Transaktionsabschluss.
- `prepare(preview, done)` ist optional für B-Kompatibilität. Aufruf erst nach
  vollständiger persistierter Validierung. Die temporäre Capability bietet Summary,
  `getGroups/query/getGroup/getById`, keine Schreibfunktion und keine Quell-URL.
  Normale Repositoryabfragen liefern währenddessen weiterhin ausschließlich Active.
- Jede Preview-Abfrage prüft Status `validating`, Revision und Lease. Nach Abschluss,
  Abbruch oder Veröffentlichung ist die Capability geschlossen. Zeitlimit: bestehendes
  Transaktionslimit, standardmäßig 15 s. Fehler verhindern den Commit; späte/doppelte
  `done`-Aufrufe aktivieren nichts. Ein Payload enthält nur die vorbereitete kleine Ansicht.
- Neue öffentliche `getGroup({type,groupId,catalogId},cb)` und
  `getById({stableId,catalogId},cb)` nutzen vorhandene Indizes, ohne Schemawechsel.
  Sämtliche Teilabfragen einer Ansicht sind an dieselbe Generation gebunden.
- Navigation erhält eine Revision. Ändert der Benutzer Ansicht/Gruppe/Suche/Seite
  während Prepare, wird die Vorbereitung für die aktuelle Auswahl wiederholt.
  Ändert sie sich erst während des finalen Commits, wird nach Commit die aktuelle
  Ansicht erneut begrenzt gelesen; kein alter Start-of-Sync-Snapshot wird zurückgespielt.
- Detached DOM-Aufbau kann vor Commit fehlschlagen. Logoquellen werden erst beim
  Einfügen einer committed Seite gesetzt; danach normales bisheriges Logo-Verhalten,
  keine Phase-2-Lazy-Loading-Implementierung.
- Nach nativem Commit neue Metadaten/aktive URL übernehmen. Auswahl anhand stabiler
  Identität abgleichen; spielenden Deskriptor beim Wegfall behalten. Live-Präferenz erst
  nach erfolgreicher aktueller Ansicht speichern. Aktive Wiedergabe bleibt unabhängig.
- Spiegelprobleme sind getrennte Nach-Commit-Warnungen. Ein späterer Darstellungsfehler
  wird als „Katalog gespeichert; Ansicht erneut öffnen“ gemeldet, nicht als Rollback.
- Abbruch stoppt Parser und zukünftige Schreib-/Aktivierungsschritte. Bestehendes Fetch
  wird mangels vorausgesetztem AbortController nur logisch verworfen; ein späterer
  Netzwerkabschluss darf nicht mehr publizieren. Ein bereits nativer Commit gewinnt.

Schema bleibt `streamx-catalog-v1`, Version 1, Format 1. Generationen, aktive/Previous-
Daten und kanonische URL behalten die Schutzregeln aus B. Staging wird nie gerendert.
Speicherpflege entfernt nur erlaubte alte/unvollständige Generationen, niemals Active
oder referenziertes Previous, um für einen Import Platz zu schaffen. Kann die neue
Generation nicht zusätzlich gespeichert werden, bricht sie ab.

## UI, Seiten und Fernbedienung

Das vorhandene klassische Layout, Karten, Videoelement und Xtream-/Episodenpfad bleiben.
Explizite Seiten ersetzen je maximal 100 Sender; Gruppenseiten enthalten maximal
50 reale Gruppen plus den bisherigen „Alle“-Schalter. Ein kleiner Verlauf enthält
nur Sequenzgrenzen, keine früheren Senderseiten. Sparse Suchabschnitte ohne Treffer
können mit „Weiter“ fortgesetzt werden und gelten nicht voreilig als Suchende.

Einstellungen enthalten „Synchronisieren“ und währenddessen „Abbrechen“; die Bibliothek
zeigt Status, letzten Erfolg und einen ebenfalls erreichbaren Abbruch. Back schließt
zuerst Einstellungen und lässt den Sync/Player weiterlaufen. Pfeiltasten unterstützen
Keycodes 37–40 sowie vorhandene Keynamen, OK den Keycode 13. Modalnavigation bleibt im
Dialog. Deaktivierte oder ersetzte Controls erhalten einen kontrollierten Fokusnachfolger.
Such-/Settingsfokus wird beim Sync-Wechsel nicht überschrieben; ersetzte Eintrags-/
Gruppenbuttons werden anhand ihrer internen Identität wiedergefunden.

Der bestehende OK-Handler erfasst sein Ziel, unterdrückt Wiederholungen und verhindert
Standardaktivierung. Seine programmgesteuerte einzelne Aktivierung umgeht einen
kurzen globalen Click-Schutz; zusätzliche native Clicks werden auch nach Fokuswechsel
verworfen. Nach Keyup gilt 500 ms Schutz. Ohne Keyup erlaubt erst eine 1200-ms-Ruhephase
eine neue Betätigung; erkannte Repeat-Ereignisse werden weiterhin ignoriert. Pfeilrepeat
bleibt erlaubt. Maus-/Pointerklicks funktionieren außerhalb dieses Schutzfensters.

Bewusste neue Pointeraktionen unmittelbar nach OK sind technisch nicht zuverlässig
von Remote-generierten Mausfolgen unterscheidbar und werden deshalb kurz ebenfalls
unterdrückt. Ereignisse nach Ablauf des Fensters bzw. fehlende/verspätete Releases mit
uneindeutigen Repeatdaten sind nicht sicher einer alten Geste zuzuordnen. Das muss am
TV geprüft werden; Hostereignisse beweisen keine Samsung-Remote-Sequenz. Die vollständige
zentrale Fernbedienungs-/Fokusarchitektur bleibt Phase 2, ebenso Virtualisierung,
Entfernen von „Alle“, Logooptimierung, Vollbild-Gruppenwechsel und Wiedergabe-Overlays.

## Tests und statische Prüfung

Vor Änderungen: alle ursprünglichen **144/144** Tests bestanden, 23.088,7114 ms.
Abschließend **191/191 PASS**, 0 Fehler/Abbrüche/übersprungene Tests,
45.492,3162 ms: 77 unveränderte Parser-/Katalogtests, 58 unveränderte Repositorytests,
neun migrierte Appfälle und 47 neue Integrationstests.

| Prüfung | Tatsächlicher Stand |
| --- | --- |
| JavaScript-Syntax | 19/19 öffentliche Produktions-/Host-/Fixturedateien bestanden; letzter App-Guard zusätzlich erneut geprüft. |
| ES5-Grammatik | 6/6 bestanden: App, Parser, Katalog, IDB-Adapter, Repository und CatalogBrowser. |
| Offline-Struktur/Datenschutz | `node scripts/validate-offline.js` bestanden: Modulreihenfolge, eindeutige DOM-IDs, neue Actions, kein Altstart/Vollbuilder/direkter URL-Write, keine Inhalts-/Fehlerlogs oder Probezugriffe. |
| Manifest/XML | Native PowerShell-XML-Prüfung bestanden, Manifest bytegleich zum Anfangsstand; IDs, 4.0, Profil und Privilegien unverändert. |
| Erhalt vorhandener Arbeit | 11 Dateihashes für Manifest, unveränderte Module/Tests und bisherige Pläne/Berichte bestätigt. |
| Whitespace | `git diff --check` Exit 0; lediglich bestehender LF/CRLF-Hinweis. |
| Python-Strukturvalidator | Nicht ausführbar: Windows-App-Alias statt Python-Interpreter. Ergänzende Node-/XML-Prüfungen sind separat, kein behaupteter Python-PASS. |
| Remote-CI | Definition ergänzt, kein tatsächlicher GitHub-Actions-Lauf in diesem Auftrag. |
| Bestehende Benchmarks | Parser- und Repository-Modellbenchmark mit 2.000/10.000/50.000/100.000 erneut Exit 0; historische Messdateien unverändert. |
| Native Browser-/TV-Tests | Nicht ausgeführt; keine Builds/Installationen. |

Die 47 zusätzlichen Integrationsfälle decken frische/leere/beschädigte Datenbanken,
Bootstrap vor Request, fehlgeschlagenen Bootstrap ohne Retry, Offline-Neustart nach
Movies, Live-Gruppen/Fallback, reine Filmkataloge, Open/Blocked/Versionfehler,
Previous-URL-Recovery, manuelle URL-Wechsel, Netzwerk/HTTP/Leer-/Parserfehler, Quota
im späteren Batch, Abbruch in sechs Phasen, doppelte OK-/native Maus-/Clickfolgen,
fehlenden Keyup, echte Pointer außerhalb des Schutzfensters, Back, Bedienung/Video
während Sync, entfernte spielende Sender, Gruppenauswahl während Sync, Spiegelwarnung
und Neustartreparatur, Prepare-Fehler/Timeout/Capabilityablauf, Navigation in Prepare
und Commit, DOM-Vorbereitungsfehler, Sender-/Gruppen-/Sparse-Suchseiten,
Präferenzfehler, Downloadtimeout, nicht unterdrückte Enter-/Backspace-Defaults in
Eingabefeldern und die vier Größen bis 100.000 ab. Das ist kein nativer IME-Nachweis.

Der zuerst fehlgeschlagene sehr frühe Abbruch zeigte eine Warteschlangenabweichung
im Host-IDB-Modell: eine noch nicht gestartete abgebrochene Transaktion blieb in
der Queue und blockierte spätere Requests. Das Modell wurde gezielt korrigiert und
die Fälle wiederholt. Das ist keine Aussage über einen nativen Chromium-Fehler.
Ein zwischenzeitlicher Klammerfehler im neuen Test wurde vor weiteren Läufen korrigiert.
Der Node-Runner benötigt lokal freigegebene Kindprozesse; im Standardsandboxlauf
tritt ansonsten `spawn EPERM` auf. Keine zusätzlichen Abhängigkeiten installiert.

## Reproduzierbare Startmessung

`node --expose-gc scripts/benchmark-offline-app.js --output docs/PHASE-1-PACKAGE-C-BENCHMARK.json`

Windows x64, Node v26.14.0, ein Lauf je Größe, explizite GC außerhalb der Messzeit.
Synthetischer Import vorab, nicht in der Startmessung enthalten. Neue VM/Appinstanz
über demselben IDB-Modell; Fetch-Spy verbietet Playlistrequests. „Katalog bereit“
endet beim Live-Gruppenabruf nach lokalem Inhaltscheck. „Erster Sender“ bedeutet erster
angehängter Senderknoten im DOM-Modell, keine gemessene Browser-Zeichnung. „Idle“ schließt
Wartung und Host-Warteauflösung ein. Keine Startzeit-/Speicherbehauptung zum echten TV.

| Einträge | Katalog bereit (ms) | Erster Senderknoten (ms) | Idle inkl. Wartung (ms) | Sichtbare Sender | Playlistrequests |
| --- | --- | --- | --- | --- | --- |
| 2.000 | 379,716 | 455,753 | 484,070 | 35 | 0 |
| 10.000 | 181,284 | 191,964 | 205,901 | 100 | 0 |
| 50.000 | 637,130 | 642,913 | 658,960 | 100 | 0 |
| 100.000 | 1.455,873 | 1.460,581 | 1.481,680 | 100 | 0 |

Bis zur ersten Ansicht jeweils **sieben öffentliche Repositoryaufrufe**: `init`,
`getActive`, `getConfiguration`, `getLiveGroup`, `getGroup`, `getGroups`, `query`.
Danach ein `cleanup`. Dies zählt API-Aufrufe, nicht konstante native I/O-Kosten:
einschließlich Wartung 31 / 63 / 223 / 423 Modelltransaktionen, 2.475 / 10.540 /
50.540 / 100.540 Modellrequests und 2.317 / 10.383 / 50.383 / 100.383 Cursorpositionen.
Die Vollvalidierung erklärt den linearen Anteil. Der Appzustand hält **0** vollständig
materialisierte Katalogeinträge, die aktuelle Ansicht die oben gezeigten Sender und
jeweils 41 Gruppenbuttons (40 reale Gruppen plus „Alle“).

| Einträge | Logische JSON-Bytes | Heap vor/nach Start (MiB) | Max. beobachtet (MiB) | RSS danach (MiB) |
| --- | --- | --- | --- | --- |
| 2.000 | 1.287.730 | 9,644 / 13,329 | 16,943 | 75,102 |
| 10.000 | 6.344.780 | 24,513 / 28,733 | 46,533 | 148,816 |
| 50.000 | 32.091.106 | 97,811 / 103,017 | 125,339 | 224,203 |
| 100.000 | 64.261.158 | 213,503 / 223,299 | 223,299 | 390,367 |

Die Messdatei enthält SHA-256-Provenienz sämtlicher gemessener Quellen.
Hostlast, Timerauflösung, GC und aufeinanderfolgende Größen
beeinflussen die Einzelergebnisse; es gibt keine belastbare Beschleunigungsquote
gegenüber dem alten Downloadstart. Die historische A-/B-Messung wird nicht überschrieben.

RAM umfasst komplette synthetische Testdatenbank, DOM-Modell, VM, Eingaben/Runtime und
verbliebene Allokationen. Stichproben sind keine echten Peaks und kein isolierter
Produktions-RAM. Logische JSON-Bytes schließen native Index-/Flashkosten aus und sind
keine Quota-Aussage. Modell-Restart, Rollback und Fehlergrenzen sind kein Prozessabbruch-
oder physischer Crash-Recovery-Nachweis.

## Tizen 4.0, Risiken und Rückrollpunkt

Produktionssyntax ES5; unveränderte IDs, Tizen-Profil, required_version 4.0 und Privilegien.
Callback-/Cursor-IDB-Grundfunktionen aus B, ES5-Arrays/Strings, bestehende DOM-/Timer-
Funktionen. Neue Styles verwenden nur einfache Abstände, Schriftgrößen und Disabled-
Darstellung. Fetch/Promises wurden schon verwendet und sind für M56 dokumentiert;
kein Worker, Stream, getAll, explizites IDB-Commit, AbortController oder Ressourcen-API.
Quelle: [Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html),
insbesondere 2018/M56 und Fetch/Promise-Support. Das ersetzt keine native Funktionsprüfung.

Verbleibende Risiken: voller Antworttext beim Import; lange Identitäten/Indexkosten;
unbekannte TV-Quota und Speicher-/Schedulingkosten; Vorbereitungsabbruch bei ständigen
Navigationsänderungen innerhalb des sicheren Zeitlimits; zeitabhängige Remote-Gesten.
Ungewöhnlich fehlende Katalogmetadaten können verwaiste Einträge hinterlassen, die die
konservative metadatenbasierte Bereinigung nicht spekulativ löscht. Ein bereits aktiver
Katalog bleibt geschützt; aus knapper Kapazität folgt ein sicherer Sync-Fehler.

Rückrollpunkt ist der vor C unveränderte Arbeitsstand von A/B. Neue App-Anbindung,
View-Modul und HTML-Referenzen gemeinsam zurücknehmen, gezielte Repository-API-/Tooling-
Ergänzungen prüfen; vorhandene fremde Änderungen nicht pauschal zurücksetzen. Kein
Schemawechsel, keine TV-Datenbank angelegt, keine private Konfiguration verändert.

## Offene Phase-1-Abnahmekriterien und Bereitschaft für D

| Schritt | Hoststand / verbleibende Abnahme |
| --- | --- |
| 0 | Mit dokumentierten Ausnahmen abgeschlossen. Kein erneuter Probe-/SDB-Gate. |
| 1 Parser | Bestehende Regressionen/Batchgrenzen/Kompatibilität erneut geprüft. Tatsächliche TV-Latenz und Verhalten unter Wiedergabe noch unbekannt. |
| 2 Indizes | Bestehende Identitäts-/Gruppen-/Validierungsregressionen sowie neue begrenzte Ansichten geprüft. Native Abfragekosten offen. |
| 3 Repository | Bestehende Fehler-/Atomaritätsprüfungen und C-Integration geprüft; neues Schema und Alltagspersistenz müssen in StreamX auf dem TV bestätigt werden. Physische Crash-Durabilität bleibt akzeptiert nicht nachgewiesen. |
| 4 Start | Lokaler Start, Live-Ziel, Gruppe, Bootstrap und null Playlistrequests im Modell geprüft. Reeller Offline-Kaltstart, Neustart und App-Update offen. |
| 5 Sync/UI | Modell prüft aktuelle Navigation, Fokus, Video, Abbruch, Fehler und Commit. Reale Fernbedienung/Back, laufende Wiedergabe und kontrollierte Syncfehler auf dem TV offen. |
| 6 URL | Kanonisches Paar, Seedpriorität, Fehlererhalt, Mirrorwarnung und Reparatur modellgeprüft. Tatsächlicher URL-/Konfigurationserhalt beim StreamX-Update/Neustart offen. Keine private Datei gelesen. |
| 7 Prüfungen | Lokale ausführbare Ergebnisse separat dokumentiert. Python-Validator lokal mangels Interpreter nicht ausgeführt; Remote-CI und integrierter signierter TV-Kandidat offen. |

**Bereit für Arbeitspaket D als nächste Abnahmephase**, keine Produktfreigabe.
D sollte ohne Zwischeninstallation pro Einzelschritt vorgehen:

1. Python-Strukturvalidator in verfügbarer Python-3-Umgebung und tatsächliche CI prüfen;
   alle lokalen Syntax-/ES5-/Integrations-/Datenschutzprüfungen müssen grün bleiben.
2. Erst im dafür freigegebenen Auftrag einen integrierten signierten Kandidaten bauen;
   Paket enthält alle öffentlichen Module, unveränderte Identitäten/Privilegien und
   die bestehende private Konfiguration ohne öffentliche Artefakte/Zugangsdaten.
3. Auf dem Samsung GQ55Q8FNG/Tizen 4.0 mit synthetischen Daten prüfen: einmaliger
   Bootstrap inklusive Fehler/manuellem Retry und fehlender URL; normale Offline-
   Kaltstarts und Updates ohne Playlist-Anfrage; dauerhafte gültige Live-Gruppe nach Movies/Series.
4. Manuelle Synchronisierung und URL-Wechsel bei weiterlaufendem Video testen:
   Änderungen von Gruppe/Bereich/Suche/Fokus währenddessen, Abbruch, kontrollierte
   Netzwerk-/Parserfehler und erfolgreicher atomarer Wechsel ohne Video-Neustart.
   Erhaltene/entfernte Sender, Mirrorreparatur und gültigen Gruppenfallback überprüfen.
5. Reale Pfeil-/OK-/Back-Sequenzen, gehaltenes OK, zusätzliche Clicks, Text-/IME-
   Eingaben, kontrollierte Fokuswechsel und Paging/Suche abnehmen; bisherige Live-,
   Film-, Serien-/Xtream-Episodenwiedergabe regressionsprüfen. Keine Phase-2-Funktionen erwarten.

Harter Prozessabbruch/Crash-Recovery, reale Ressourcen-/Maximalquota-Messung,
UnlimitedStorage-Vergleich und Isolation nach Probe-Deinstallation bleiben ausdrücklich
übersprungen bzw. nicht nachgewiesen. Sie werden weder PASS noch erneut Voraussetzung
für C/D. Keine absichtliche Erschöpfung des TV-Speichers. In diesem Auftrag keine WGT-
Builds, Installationen, Geräte-/SDB-Aktionen, Commits oder Pushes.
