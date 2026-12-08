# Phase 1 – Arbeitspaket D.1: gemeinsames Review und Release-Vorbereitung

Stand: 08.12.2026. Ziel: Samsung GQ55Q8FNG (2018), Tizen 4.0 / Chromium M56.

D.1 prüft die tatsächliche gemeinsame Implementierung von A/B/C, korrigiert
nachgewiesene Integrationsfehler und bereitet einen integrierten Kandidaten vor.
Dieser Bericht ist **keine Geräte- oder Auslieferungsfreigabe**. Es wurden weder
WGTs gebaut noch SDK-/TV-/SDB-Befehle, Installationen, Commits oder Pushes ausgeführt.
Vorhandene Änderungen einschließlich unversionierter A/B/C-Dateien wurden erhalten.
Private Konfiguration, echte Playlists, Zertifikate und VS-Code-Signatureinstellungen
wurden nicht gelesen oder verändert. Test-Staging verwendet ausschließlich öffentliche
Dateien und ausdrücklich synthetische Konfigurationsattrappen.

## 1. Review-Umfang und Befunde

Vollständig berücksichtigt: AGENTS.md, Performance- und Implementierungsplan sowie
Berichte von Schritt 0 und A/B/C. Geprüft wurden `app.js`, `index.html`, `styles.css`,
die fünf Produktionsmodule unter `js/`, deren Datenverträge und Transaktionsabläufe,
Testmodelle, Integrationsprüfungen, synthetische Benchmarks, Struktur-/ES5-/Privacy-
Validatoren, Workflow und Build-Helfer. Historische Berichte ersetzen dabei keinen
Code-Nachweis. Die Dateiinventur umfasst die vorhandenen öffentlichen Änderungen
und unversionierten Test-/Probe-/Dokumentationsdateien; private Dateien wurden
ausgenommen. Probe-Code und frühere Planungs-/Ergebnisdokumente bleiben unverändert.

P1 bezeichnet einen vor dem Kandidaten zu behebenden Funktions-, Kompatibilitäts-
oder Paketierungsfehler; P2 eine begrenztere Bedienungs-/Prüflücke. Keine dieser
Einstufungen behauptet, dass der Fehler auf dem TV bereits beobachtet wurde.

| Priorität | Nachweis am Ausgangscode | Gezielte Korrektur / Regression |
| --- | --- | --- |
| P1 | Build aus dem Repository-Root hat keine belastbare Positivliste für neue Tests, Probe, Dokumente und Werkzeuge. | Externes, frisches Staging mit genau neun öffentlichen Quellen und einem privaten Config-Slot; Dateimenge und öffentliche Inhalte vor Paketierung prüfen. Fünf neue Paketierungstests. Kein tatsächlicher SDK-Build. |
| P1 | Während `prepare` neu gewählter Sender kann durch alten `selectedMatch` überschrieben werden; Video bleibt beim neuen Sender, Auswahl und Wiedergabe widersprechen sich. | Aktuelle Auswahlidentität in Vorbereitungs-/Commit-Abgleich aufnehmen; alten Treffer nur bei weiterhin identischer Auswahl übernehmen. Videoquelle bleibt unberührt. |
| P1/P2 | Fokusbewegung während `prepare` ändert die Navigationsrevision nicht; vorbereitete Seite kann auf der inzwischen falschen Zeile beruhen. | Logische Fokusidentität ebenfalls vergleichen und bei Änderung neu vorbereiten bzw. nach Commit abgleichen. Nach Generationswechsel alte Seitenhistorie verwerfen, Rückkehr zur ersten Seite ermöglichen. |
| P1 | Xtream verwendet den Record-Konstruktor `new URLSearchParams({...})`, dessen Unterstützung erst nach M56 beginnt. Moderner Node-Host verschleiert das. | Leeren Konstruktor und einzelne `set`-Aufrufe verwenden. Regression simuliert das Fehlen des Record-Overloads. |
| P1/P2 | Zwei Episodenabfragen derselben Serienansicht können in umgekehrter Reihenfolge eintreffen; alte Serie überschreibt neuere Auswahl. | Separate Episoden-Anfragegeneration und Invalidierung bei Bereichswechsel; verspätete Erfolge/Fehler ignorieren. |
| P1/P2 | `inset` und `place-items` sowie alleinige generische Grid-Abstände sind für den alten Motor nicht ausreichend abgesichert. | Physische vier Positionskanten, getrennte Ausrichtungsangaben und `grid-gap` ergänzen. Bestehende Flex-Marginalabstände bleiben erhalten; kein Layout-Neuentwurf. |
| P2 | Mehrfache Seitenaktivierung vor Abschluss derselben Abfrage legt doppelte Rücksprungpunkte an. | Sender-/Gruppen-Pager während laufender Ansichtsabfrage logisch sperren; neue Suche/Bereichswahl darf diese Abfrage weiterhin überholen. |
| P2 | Wiederholtes Öffnen der Einstellungen merkt sich ein bereits im Dialog liegendes Element als Rückkehrziel. | Bereits offenen Dialog nicht erneut öffnen; nur sichtbare Ziele wiederverwenden, sonst logischen Fokus wiederherstellen. |
| P2 | Registrierte Smart-Remote-Taste `MediaPlayPause` hat keinen Handler; Backspace kann bei fehlendem Fokus dereferenzieren. | Play/Pause-Umschaltung ohne Quellenwechsel und Nullprüfung für Back. |
| P2 | Sehr frühe Bereichswahl während lokaler Initialisierung kann einen aktiven Movies-Knopf neben der anschließend geladenen Live-Ansicht zurücklassen. | Beim lokalen Live-Start auch die aktive Navigationsmarkierung angleichen. |
| Prüflücke | IDB-Modell gestattet Stores außerhalb des Transaktionsumfangs und ungültige Key-Ranges; terminale Ereignisse waren synchron. | Scope-/DataError-Prüfungen und asynchrone Terminalereignisse ergänzen; komplette bisherige Suite erneut ausführen. |

Die ersten neun gezielten Reviewtests wurden vor den entsprechenden Korrekturen
ausgeführt: **acht Fehler, ein erfolgreicher Stale-Query-Test**. Damit wurden reale
Code-/Modelllücken reproduziert, statt nur Implementierungsdetails nachzutesten.
Weitere gezielte Tests prüfen Einstellungen, Medienremote, fehlenden Fokus,
frühe Startnavigation, komplette Pagination mit identischen Duplikaten, mehr als
250 Gruppen und Abbruch nach erfolgtem Modell-Commit. Dies sind Host-Nachweise.

## 2. Paketübergreifende Verträge und Transaktionsprüfung

- Parser und Encoder liefern normalisierte Live-/Movies-/Series-Einträge in
  kanonischer Sequenz. Stabile Identität und Auftretensnummer trennen Duplikate;
  Neuordnung sowie identische Wiederholungen sind durch die bestehenden und neuen
  Tests abgedeckt. Eine Provider-ID allein wird nicht als global eindeutig behandelt.
- Repository verwendet dieselben Format-/Identitäts-/Gruppenverträge. Datenbank
  `streamx-catalog-v1`, IDB-Version 1 und Katalogformat 1 bleiben unverändert.
  `catalogEntries` enthält Generation/Sequenz und Indizes `byType`, `byGroup`,
  `byIdentity`; `catalogMeta` trennt Generations- und Gruppenmetadaten mit
  `byGroupOrder`/`byCatalog`; `appState` enthält aktive Paarung, Bootstrap und
  getrennte Präferenzen. Keine Probe-Identitäten oder Speicherzugriffe.
- Import verwendet Parser-Backpressure: nächste begrenzte Schreibportion erst nach
  Abschluss der vorigen Transaktion, Obergrenze 250 Einträge. Persistierte Inhalte
  und Counts werden vor Veröffentlichung vollständig, aber cursor-/abschnittsweise
  validiert. Ein vollständiger Senderarray ist für Gruppenabfragen nicht erforderlich.
- Kandidaten-URL bleibt bis zur Publikation im Arbeitsspeicher. In derselben
  abschließenden Transaktion wechseln vollständige Metadaten, aktive Generation,
  zugehörige URL und Vorgängerverweis. Requests werden innerhalb zulässiger
  Transaktions-/Request-Callbacks verkettet; kein Timer-/Download-Loch hält eine
  vermeintlich offene Transaktion künstlich aktiv. Erfolg erst bei `oncomplete`.
- Abbruch vor dem Commit erhält das alte Paar. Nach einem tatsächlich erfolgten
  Commit kann ein verspäteter Abbruch dieses Ergebnis nicht zurücknehmen; neuer
  Regressionstest beobachtet den Modell-Commit vor dem Complete-Callback und prüft
  anschließend das neue, zusammenpassende Katalog-/URL-Paar und Erfolgsanzeige.
- Vor-Commit-Download-, Parser-, Quota-, Request-, Validierungs-, Vorbereitungs-
  und Publikationsfehler, doppelte Starts, Zeitlimits und verspätete Antworten sind
  abgedeckt. Cleanup schützt aktive und zurückbehaltene vorherige Generation.
  Er ist keine Speicherfreigabe durch Löschen des aktiven Katalogs.
- Wiederherstellung validiert die vorherige vollständige Generation mit ihrer
  eigenen URL. Kein gültiges Paar bedeutet Fehler und ausdrückliche Benutzeraktion,
  niemals automatischen Nachladeversuch. Nachträgliche Mirrorfehler verändern den
  erfolgreichen IDB-Commit nicht; spätere Initialisierung repariert den Spiegel.
- Regulärer lokaler Start hat **null Playlist-Netzwerkanfragen**, öffnet Live TV und
  stellt eine gültige letzte Live-Gruppe oder deterministischen Fallback her.
  Nur frische, erfolgreich geöffnete Datenbank plus konfigurierte Seed-URL und vor
  dem Download bestätigter einmaliger Bootstrap-Marker erlauben den Initialimport.
  Existierende leere/defekte/gesperrte Datenbank und fehlgeschlagener Bootstrap
  dürfen keinen automatischen Retry auslösen.
- Ansichtslader begrenzt Sender- und Gruppenmengen. Such-Cursor plus Fortsetzung
  unterscheiden leeren Suchabschnitt von Suchende. Verzögerte Abfragen sind durch
  Anfragegenerationen getrennt. Zusätzliche Traversierungen lesen 355 Einträge mit
  fünf identischen Zusatzduplikaten bzw. 300 Gruppen über mehrere Seiten vollständig
  und ohne doppelte IDs. Bestehende Tests prüfen schnelle Suche/Gruppenwechsel.
- Während Sync bleiben Videoquelle, Position, neu gewählte Sender und Navigation
  eigenständig. Vorbereitung und nachträglicher Abgleich folgen aktueller
  Benutzerabsicht. Movies, M3U-Serieneinträge sowie bisheriger Xtream-/Episodenpfad
  werden weiterhin getestet. Keine Phase-2-Virtualisierung oder Overlays ergänzt.
- Zentrale OK-/Click-Sperre erhält Wiederholschutz nach Fokuswechsel, native
  Eingaben/IME und Pfeiltastenwiederholung. Testmodell deckt zusätzliche Clicks,
  gehaltenes OK und fehlendes keyup ab. Ein sehr verspätetes keyup und synthetische
  Clicks bleiben auf echter Remote zeitabhängig; identische Ereignisfolgen sind
  nicht immer eindeutig von absichtlicher neuer Betätigung zu unterscheiden.

### Grenzen des Host-IDB-Modells

Das Modell kopiert Datensätze, isoliert abgebrochene Änderungen, sperrt Requests
außerhalb aktiver Erzeugungs-/Request-Callbacks und simuliert Fehler an
Transaktionsgrenzen. D.1 verschärft Scope, Key-Ranges und asynchrone Terminalereignisse.
Es serialisiert jedoch Transaktionen konservativer als native IDB, verwendet
Microtasks statt der vollständigen Browser-Task-/Event-Semantik und bildet
Upgrade-Blockierung, Fehlerbubbling, abbrechende offene Requests und echte
Transaktionsparallelität nicht vollständig ab. Counts/Indizes sind im Modell zum
Teil gecacht. Das kann Kosten wiederholter Identitätsabfragen auf dem TV verdecken.
JSON-Bytes sind keine native Index-/Flashgröße. Injizierter Quota-/Abortfehler ist
kein Speichergrenzen-, Prozessabbruch- oder Stromausfallnachweis.

## 3. Automatisierte Abnahme

Umgebung: Windows x64, PowerShell 5.1, Node v26.14.0. Ausschließlich erfundene
Offline-Testdaten. Der vorhandene Python-Interpreter wurde über
`uv --no-cache python list --only-installed --offline` gefunden und direkt verwendet:
`C:\Users\Ipek.HOUSEIN\AppData\Roaming\uv\python\cpython-3.15.2-windows-x86_64-none\python.exe`.
Keine Installation, Downloads, PATH- oder Sicherheitsrichtlinienänderungen.
Der bisher offene lokale Python-Strukturcheck ist damit erledigt.

Die ursprünglichen vier Testdateien liefen vor D-Korrekturen separat:
**191/191 PASS**, null Fehler/Skip/Cancel, 72.334,7804 ms. Ein anschließender
gemeinsamer Lauf einschließlich der ersten 20 D-Tests bestand mit **211/211 PASS**
(74.038,9167 ms). Die abschließende Suite ergänzt die frühe Startnavigation.

Abschließende Einzelresultate und genaue Befehle stehen im Abschnitt
„Schlussprüfung“ am Ende dieses Berichts.

### Wiederholung der Workflow-Benchmarks

Alle drei vorhandenen Workflow-Befehle erfolgreich ausgeführt, ohne historische
A/B/C-Ergebnisdateien zu überschreiben:

```text
node --expose-gc scripts/benchmark-playlist.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-offline-app.js
```

Parser: fünf synchrone Wiederholungen, ein Warm-up je Größe, alternierende alte/neue
Reihenfolge, GC außerhalb der Messung; asynchroner Lauf einmal. Repository/Start:
ein Lauf je Größe, rein speicherbasiertes Modell, kein nativer Browser. Zeiten in ms.
Keine gleichzeitige zweite Benchmarkreihe; allgemeine Host-/GC-Streuung bleibt.

| Synthetische Einträge | Parser Median | Encoder/Validierung Median | Async-Pipeline | Repository Import inkl. Validierung | Wiederöffnen + Vollvalidierung | Offline erster Senderknoten |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2.000 | 8,512 | 12,036 | 130,470 | 310,416 | 29,898 | 124,367 |
| 10.000 | 37,728 | 52,527 | 608,755 | 1.241,232 | 132,830 | 169,928 |
| 50.000 | 184,346 | 248,439 | 3.061,906 | 5.296,857 | 862,417 | 869,178 |
| 100.000 | 356,122 | 558,307 | 6.614,762 | 14.019,365 | 1.352,772 | 1.493,352 |

Jeder Offline-Start: **0 Playlist-Anfragen**, **0 `state.entries`-Einträge**;
35/100/100/100 Senderknoten, jeweils 41 Gruppenknöpfe im synthetischen Startbild.
Das ist DOM-Anfügen im Modell, keine Paint- oder TV-Startzeit. Repository-Seiten
lasen 35/50/50/50 Datensätze; größter tatsächlicher Schreibbatch in diesen Fixtures
215 bei erlaubtem Limit 250. Die Batchgröße hängt zusätzlich von Parser-Zeichenlimits ab.

Repository-Modell: logische JSON-Daten einschließlich zehn vorheriger Referenzeinträge
1.294.888 / 6.362.200 / 32.098.283 / 64.268.316 Bytes. Beobachtete Heap-Stichprobenmaxima
17,829 / 60,330 / 211,012 / 293,785 MiB enthalten den gesamten IDB-Modellbestand,
Eingabetext und Node, sind **kein Peak und kein TV-/Repository-RAM-Verbrauch**.
Beim Start betrugen die entsprechenden Stichproben 17,109 / 46,805 / 123,753 / 223,494
MiB. Keine Aussage über echte Quota oder freie TV-Kapazität.

Die 100k-Parser-Pipeline zeigte eine maximale gemessene Portion inklusive Indexierung
von 55,833 ms und einen maximalen Heartbeat-Abstand von 64,006 ms. Daher keine
Behauptung garantierter 16-ms-Verarbeitung oder bewiesener TV-Reaktionszeit.
Frühere A/Phase-0-Vergleiche bleiben historisch; diese D-Wiederholung bestätigt die
Assertions auf dem aktuellen Host, keinen belastbaren neuen TV-Speedup.

### CI-Abgrenzung

Workflow überprüft: Checkout/Node-20-/Python-Setup, read-only Contents-Berechtigung,
Branchfilter `ui-redesign`/`tv-redesign`, Modul-Syntax, ES5, gemeinsame sechs
Testdateien, Offline-/Privacy-Validator, neue Release-Positivliste, alle drei
Benchmarks und Python-Strukturvalidator. Die enthaltenen lokalen Prüfbefehle wurden
ausgeführt; für Python wurde der oben gefundene Interpreter statt des Windows-Store-
Alias verwendet. Syntaxprüfung umfasst zusätzlich alle öffentlichen Host-JS-Dateien.

**Offen:** tatsächlicher GitHub-Actions-Lauf auf Ubuntu/Node 20 und GitHubs Workflow-
Schema-/YAML-Auswertung. YAML wurde manuell mit seinen Run-Befehlen geprüft; ein
separater vollständiger YAML-Parser ist lokal nicht verfügbar (`yaml`-Pythonmodul
fehlt), nichts wurde nachinstalliert. Lokaler Node-26-Erfolg beweist weder diesen
CI-Lauf noch die Verfügbarkeit des internen Acorn-Zugangs auf jedem Node-Build.

## 4. Dateien dieser D.1-Korrektur

| Datei | D.1-Änderung |
| --- | --- |
| `app.js` | Aktuelle Auswahl/Fokus bei Sync, Pager-Sperre, Episoden-Fencing, M56-Queryparameter, sichtbare Dialogfokusrückkehr, PlayPause/Back, konsistente Live-Startmarkierung. |
| `styles.css` | Physische Positionierung, getrennte Grid-Ausrichtung, Grid-Abstands-Fallbacks. |
| `config.xml` | Ausschließlich App-Version 1.0.0 → 1.1.0; zusätzlich abschließender Zeilenumbruch. |
| `scripts/prepare-release.js` (neu) | Öffentliche Positivliste, externes Staging, expliziter späterer Config-Opt-in, Quellen-/Dateimengenprüfung ohne Öffnen privater Config-/Signaturinhalte. |
| `scripts/build-wgt.sh` | Künftige Builds aus isoliertem Staging und Prüfung vor Paketierung; bisherige Profilauswahl beibehalten. Nur mit `bash -n` geprüft, nicht ausgeführt. |
| `scripts/validate-project.py` | Widget-ID und neue Release-Version zusätzlich prüfen. |
| `scripts/validate-offline.js` | Version 1.1.0 erwarten, übrigen Manifestinhalt gegen unveränderte Identität prüfen; Zeilenenden normalisieren. |
| `tests/helpers/idb-model.js` | Asynchrone Complete-/Abort-Ereignisse, Store-Scope und ungültige Key-Ranges prüfen. |
| `tests/release-review.test.js` (neu) | 16 gezielte Review-/Integrationsregressionen. |
| `tests/release-package.test.js` (neu) | Fünf Positivlisten-/Staging-/Manipulationstests, nur synthetische Config. Temporäre Testordner werden erst nach Prüfung von absolutem Temp-Elternpfad und Testpräfix entfernt. |
| `.github/workflows/validate.yml` | Neue Helfer-Syntax, Releasecheck und beide neuen Tests in gemeinsame Suite aufnehmen. |
| `README.md` | Isolierter Windows-/Bash-Releaseablauf, private Staging-Hinweise, Version, Update-/Rollbackgrenzen. |
| `docs/PHASE-1-PACKAGE-D-REPORT.md` (neu) | Dieser Bericht. |

Produktionsmodule aus A/B/C, deren Schema und synthetische Datenformate wurden für
D.1 nicht umgebaut. Bereits vorliegende Änderungen an `index.html`, Performanceplan,
A/B/C-Dokumenten, Test-/Benchmarkdateien und weiteren Modulen bleiben erhalten.
Keine privaten oder fremden lokalen Änderungen wurden pauschal zurückgesetzt.

## 5. Release-Version, Inhalt und Update

Vorgeschlagen und im Manifest vorbereitet: **1.1.0**, ausgehend von der bisherigen
Produktionsversion 1.0.0. Der neue lokale Katalog mit anderem Start-/Syncverhalten
rechtfertigt eine Minor-Version; Datenbankformat und App-Identität bleiben erhalten.
Die separate Probe-Version 1.1.2 bestimmt die StreamX-Version nicht.

Unverändert: Package `StrmX2026A`, Application `StrmX2026A.StreamX`, Widget
`http://streamx.local/streamx`, Profil `tv-samsung`, `required_version="4.0"`,
bisherige Internet-/Display-/Inputdevice-Privilegien. Kein UnlimitedStorage, kein
neues Zertifikat und keine Änderung der bisherigen Signaturprofilauswahl.

Erwartete Quellmenge im isolierten Projekt und späteren WGT:

```text
config.xml
index.html
styles.css
app.js
js/m3u-parser.js
js/catalog.js
js/idb-store.js
js/catalog-repository.js
js/catalog-browser.js
playlist-config.js
```

Damit zehn Quelldateien; für ein später signiertes WGT zusätzlich
`author-signature.xml` und `signature1.xml`, also erwartete zwölf Archivdateien.
Das ist ein **Soll-Inhalt**, kein bereits gebautes/geprüftes WGT. Keine Tests,
Probes, Benchmarks, README/docs, Beispiele, `.git`, `.vscode`, SDK-Debugordner oder
Entwicklungswerkzeuge. Alle fünf neuen Produktionsmodule sind ausdrücklich enthalten.

`prepare-release --check` greift nicht auf die lokale Privatdatei zu. Staging ohne
Config-Opt-in erzeugt einen leeren Seed-Slot; bereits auf dem TV gespeicherte URL
und das kanonische IDB-Paar bleiben maßgeblich. Nur ein später ausdrücklich
gestarteter Build mit `--include-local-config` kopiert eine vorhandene lokale
Datei als opake Bytes. Keine Inhalte in Ausgaben. Solche Ordner/WGTs sind privat
und dürfen nicht zu CI-Artefakten oder öffentlichen Uploads werden.

Staging verweigert vorhandene Ziele, Pfade innerhalb/über dem Repository und
Symlink-Quellen. Der Build-Helfer benutzt eine frische externe Quelle, behält die
Profilauswahl bei und bricht vor Paketierung bei abweichenden `.buildResult`-Dateien
ab. Bei SDK-bedingten zusätzlichen Dateien oder Transformationen zunächst Ursache
prüfen, keine automatische Aufweichung. VS Code muss **den isolierten Ordner**
öffnen, nicht den Repository-Root. Der Parser aller Signaturdateien bzw. eine
kryptografische Prüfung ist nicht implementiert: `--verify ... --signed` prüft
Dateinamen und öffentliche Quellen einer separat extrahierten Paketkopie.

### Sicherer späterer Update-/Rollbackablauf

1. Den freigegebenen Quellstand und bisheriges signiertes Paket privat aufbewahren.
   In diesem Arbeitsstand sind A/B/C noch lokale Änderungen; ein Git-Reset wäre
   kein geeigneter Rückrollpunkt. Bestehendes Autoren-Zertifikat/Profil verwenden,
   ohne Schlüssel zu exportieren oder zu wechseln.
2. Nach gesonderter Buildfreigabe genau einen integrierten Kandidaten signieren,
   Paketinhalt/IDs/Version/Signaturprofil prüfen, dann bestehende StreamX-App
   **ohne vorherige Deinstallation** aktualisieren. Keine App-Daten zurücksetzen.
3. Datenkompatibilität: IDB-Version/Format bleiben 1; D ändert keine Stores oder
   Schlüssel. Private Seed-/Legacy-URL und Präferenzen bleiben erhalten. Bereits
   vollständig gespeicherte A/B/C-Kataloge bleiben lesbar. Bei der bisherigen
   1.0.0 ohne Produktivkatalog gilt nur der einmalige neue Bootstrap.
4. Bei Problemen zunächst Sync abbrechen und mit vorhandenem Katalog starten;
   keine Datenbanklöschung oder Neuinstallation als Reparatur. Wenn Programmrollback
   nötig ist, nur bekannten Quell-/Paketstand mit gleicher Identität und demselben
   Autor verwenden. Ein TV kann ein Versionsdowngrade ablehnen; dann separat
   freigegebenen Forward-Rollback mit höherer Versionsnummer vorbereiten. Version
   und Validatoren gemeinsam anpassen, Schema nicht downgraden/löschen.
5. Alter Vor-Phase-1-Code liest den IDB-Katalog nicht und würde sein früheres
   Start-/Netzwerkverhalten wieder aufnehmen. Das ist keine gleichwertige Offline-
   Lösung und kein automatisches Datenexport-/Migrationsverfahren. Wiederherstellung
   nach Deinstallation oder nach echtem Speicherschaden ist hier nicht zugesichert.

Die tatsächliche Update-/Downgradeakzeptanz und Verfügbarkeit eines passenden alten
signierten Pakets wurden nicht untersucht; Zertifikate wurden ausdrücklich nicht
gelesen. Samsung/Tizen verlangt für Updates denselben Autorenschlüssel, siehe Quellen.

## 6. Zusammenhängende Geräteabnahme für einen Kandidaten

Noch auszuführen nach gesonderter Build-/Installationsfreigabe, auf Samsung
GQ55Q8FNG / Firmware T-KTM2DEUC-1360.0 / Tizen 4.0. Keine Probe-Deinstallation,
Quota-Erschöpfung oder harte Prozessabbrüche Teil dieses Ablaufs.

| Reihenfolge | Prüfung und zu notierender Nachweis |
| --- | --- |
| 1. Vorher/Update | Bisherige App/URL-Verfügbarkeit und normale Wiedergabe manuell bestätigen, ohne private Werte abzuschreiben. Kandidat mit unveränderten Identitäten/Autor über bestehende App aktualisieren. Installationsresultat, angezeigte Version und Erhalt der Einstellungen notieren. |
| 2. Initialimport, falls nötig | Bei noch fehlendem Produktivkatalog plus bereits konfigurierter URL einmaligen Bootstrap beobachten: Fortschritt, Eintrags-/Gruppenzahl, abschließender Erfolg. Falls bereits ein gültiger Katalog existiert: ausdrücklich KEIN erneuter Bootstrap. Für eine zweite Neu-DB-Variante nichts auf dem TV löschen; diese Variante bleibt dann nur hostgeprüft. |
| 3. Neustart und Offline | Reale Live-Gruppe wählen, Movies/Series öffnen, App vollständig schließen und wieder starten: Live TV + gemerkte Live-Gruppe, keine Playlist-Anfrage. Danach App bei getrenntem Netzwerk starten: gleicher lokaler Katalog bedienbar, kein automatischer Sync. Streams/Logos können offline nicht geladen werden. Zeiten Start→erste Senderauswahl und Start→bedienbar mit festgelegter Start-/Enddefinition notieren. |
| 4. Sync während Nutzung | Netzwerk wiederherstellen, Live-Wiedergabe starten und nur ausdrücklich synchronisieren. Während Fortschritt Sender/Gruppe/Bereich/Suche/Fokus ändern und weiter bedienen. Wiedergabe darf durch Sync selbst keine neue Quelle erhalten oder neu starten. Nach Erfolg aktuelle Absicht, Anzahl und passende aktive URL manuell bestätigen, ohne URL zu protokollieren. |
| 5. Kontrollierte Fehler | Einen freigegebenen synthetischen unerreichbaren bzw. ungültigen Import auswählen oder Verbindung während des Downloads trennen; zusätzlich bewussten Abbruch prüfen. Alter Katalog, URL, Navigation und Wiedergabe müssen erhalten bleiben. Fehlgeschlagene Kandidaten-URL darf nach Neustart nicht aktiv sein. Kein absichtlich voller Speicher. |
| 6. Gruppen/Seiten/Remote | Vor-/Zurückseiten, schnelle Gruppen- und Suchwechsel ohne verlorene/doppelte Sender; letzte Gruppe nach Neustart, Fallback bei weggefallener Gruppe. Smart Remote: Pfeile wiederholt, einzelnes/gehaltenes OK, neuer OK nach Fokuswechsel, Zurück, Dialog öffnen/schließen, Texteingabe/IME und PlayPause. Keine Mehrfach-Syncs, keine versteckten Fokusziele. |
| 7. Medienregression/Abschluss | Live-TV sowie bekannte funktionierende Film-/M3U-Serieneinträge prüfen. Bisherige Xtream-/Episodenfunktionen nur manuell mit berechtigter Konfiguration prüfen, ohne Zugangsdaten zu erfassen. Start-/Bedienzeiten, sichtbare Fehlercodes, Counts und Fokusverhalten notieren; Netzwerkbeobachtung nur als Anfragezahl, keine privaten Requests/Antworten exportieren. |

Abnahme besteht erst mit dokumentierten realen Ergebnissen dieses integrierten
Kandidaten. Ein Offline-Start und ein normaler Neustart sind kein harter Crashnachweis.

## 7. Verbleibende Risiken und Build-Bereitschaft

- Vollständiger M3U-Antworttext verbleibt beim Download im RAM; kein Streaming-
  Download versprochen. Vollvalidierung beim Start ist O(n), aber abschnittsweise
  und ohne kompletten Senderarray. Native Laufzeit muss gemessen werden.
- Der vorhandene Xtream-Sessionpfad materialisiert Anbieterlisten und rendert sie
  weiter im Speicher. D behebt dessen M56-/Antwortreihenfolgefehler, ersetzt ihn
  nicht durch einen neuen Import-/Virtualisierungspfad. Phase 2 bleibt getrennt.
- Native Identitätsindexkosten bei vielen identischen Duplikaten, JSON-/Indexgröße,
  maximale TV-Quota, Flashkosten und echte RAM-Spitzen sind unbekannt. Sicherer
  Quota-Abbruch schützt den aktiven Bestand, garantiert aber keinen Import bei
  knappem Platz. Verwaiste Einträge ohne Metadaten werden nicht spekulativ gelöscht.
- Ständige Navigation kann Kandidatenvorbereitung bis zum sicheren Timeout
  verzögern. OK-/Click-Timing und ältere Grid-/Videodarstellung brauchen reale
  Remote-/TV-Abnahme. CSS-Fallbacks sind keine Screenshot- oder Decoderprüfung.
- SDK-Transformation, tatsächliche Paketdateiliste und Signatur/Updateverhalten
  sind offen, weil kein Build oder Zertifikatszugriff autorisiert ist.
- Tatsächlicher GitHub-CI-Lauf und integrierte Geräteabnahme bleiben vor einer
  Auslieferung erforderlich. Es bestehen nach den lokalen Korrekturen keine
  bekannten offenen P1-Codefehler; diese Aussage garantiert keine Fehlerfreiheit.

Die vom Projektinhaber akzeptierten Schritt-0-Auslassungen bleiben unverändert:
**harter Prozessabbruch/Crash-Recovery, echte Ressourcen-/Maximalquota-Nachweise,
UnlimitedStorage-Vergleich und Isolation nach Probe-Deinstallation nicht nachgewiesen
bzw. übersprungen**. Die erfolgreich getestete isolierte Baseline ist kein
vollständiger Produktions-Durabilitätsnachweis. Diese Auslassungen werden weder als
PASS umetikettiert noch erneut zum Probe-Gate gemacht.

**Bewertung:** Quellen für einen gemeinsamen isolierten Release-Kandidaten
vorbereitet; kein Zwischenbuild pro Arbeitspaket nötig. Nach grüner Schlussprüfung
und gesonderter Freigabe kann als nächster Schritt ein einzelner signierter
Kandidat erstellt, dessen tatsächlicher Inhalt geprüft und die obige TV-Sitzung
durchgeführt werden. D.1 erlaubt selbst keinen Build; Schritt 7/Produktabnahme
bleibt wegen CI-/TV-Nachweisen offen.

## 8. Kompatibilitäts- und Releasequellen

- [Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): Tizen 4.0/2018 zu M56, unterstützte Web-APIs und Grid Level 1. Samsung dokumentiert Grid auf Tizen 4.0; daher kein pauschaler Flex-Neuentwurf nur aus der Chrome-Versionsnummer.
- [MDN Browser Compatibility Data: URLSearchParams](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/URLSearchParams.json): Basis Chrome 49, Record-Konstruktor Chrome 61. Die bisherige Prüfung nur des API-Namens war unzureichend.
- [MDN Browser Compatibility Data: inset](https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/properties/inset.json): Chrome 87; D verwendet die älteren physischen Eigenschaften.
- [Tizen CLI](https://docs.stg.tizen.org/application/tizen-studio/common-tools/command-line-interface/): Build-/Package-Ablauf und Standardausschlüsse. Diese Ausschlüsse sind keine projektspezifische Release-Positivliste für tests/docs/scripts.
- [Samsung/Tizen: Signing certificates](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/guides/concepts/signing-certificates.md): Autorensignatur und erforderliche Beibehaltung für Updates.

## Schlussprüfung

Der letzte Gesamtlauf nach allen Produktivkorrekturen bestand mit **212/212 PASS**,
null Fehler, null übersprungene/abgebrochene Tests, Dauer **66.651,481 ms**.
Enthalten sind die ursprünglichen 191 und 21 neue D-Tests (16 Review, fünf Release).

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js
```

| Prüfung | Tatsächliches Resultat |
| --- | --- |
| JavaScript-Syntax `node --check` | PASS, 22 öffentliche Produktions-/Host-/Testdateien; bestehende isolierte Probe nicht verändert und nicht mitausgeführt. Alle zwölf Syntaxbefehle des Workflows enthalten. |
| `node --expose-internals scripts/check-es5.js` | PASS, sechs Produktionsdateien: app sowie Parser, Katalog, IDB-Adapter, Repository und Ansichtslader. |
| `node scripts/validate-offline.js` | PASS: Modulreihenfolge, DOM-IDs, Start-/Sync-Anbindung, öffentliche Privacy-/Speicherisolationsregeln und Manifestgleichheit außer freigegebener Version/Zeilenenden. |
| Python `scripts/validate-project.py` | PASS mit vorhandenem Python 3.15.2: Struktur, native XML-Auswertung, Widget/App/Package, Version, Tizen 4.0, Offline-Start und TV-Hooks. Kein privater Config-Zugriff. |
| `node scripts/prepare-release.js --check` | PASS: neun öffentliche Quellen plus Config-Slot, kein Zugriff auf lokale Privatdatei. |
| Drei Workflow-Benchmarks | Je PASS für 2k/10k/50k/100k; Messergebnisse und Grenzen oben. Historische JSON-Dateien nicht überschrieben. |
| Bash `-n scripts/build-wgt.sh` | PASS mit vorhandenem Git-Bash; reine Syntaxprüfung, keine Skriptausführung und kein SDK-Aufruf. |
| `git diff --check` | PASS, keine Whitespacefehler. Vorhandener Hinweis zur künftigen LF→CRLF-Normalisierung von `benchmark-playlist.js` ist kein Fehler und wurde nicht durch eine Git-Konfigurationsänderung unterdrückt. |
| CI-Definition | Run-Befehle lokal geprüft; tatsächlicher GitHub-Lauf/Node 20 und vollständige Workflow-Schemaauswertung bleiben ausdrücklich offen. |

Node-Testprozesse bzw. Bash-Syntaxprüfung brauchten wegen lokaler Sandbox-
Prozessbeschränkungen eine genehmigte Ausführung außerhalb der Prozesssandbox;
Aufgabe und Datenumfang blieben unverändert. Kein Paket wurde installiert, kein
echtes WGT erzeugt, keine TV-Aktion oder Playlist-Netzwerkanfrage ausgeführt. Nur synthetische
temporäre Quellenordner wurden in den Release-Tests erzeugt und wieder bereinigt.
