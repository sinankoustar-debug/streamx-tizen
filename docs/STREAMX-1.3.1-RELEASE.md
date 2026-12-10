# StreamX 1.3.1 — Releasevorbereitung

Stand: **10.12.2026**. Der Projektinhaber hat Commit, Push, Remote-CI und das
signierte gemeinsame TV-Testpaket ausdrücklich freigegeben. Diese Freigabe ersetzt
die Stop-Anweisung des abgeschlossenen lokalen Implementierungsauftrags; die
bisherigen Planungsstände und Berichte bleiben als Historie erhalten.

**Releasevorbereitung abgeschlossen, Geräteabnahme von 1.3.1 noch offen.**
Keine Installation/Deinstallation oder sonstige TV-Aktion in diesem Auftrag.
Keine Zwischenreleases, keine Phase 3. Phase 2 bleibt bis zur gemeinsamen
gezielten TV-Abnahme offen. Ergebnisse von 1.3.0 gelten nicht als Nachweis für
die neuen Korrekturen.

## Quellenstand und tatsächliche Remote-CI

| Merkmal | Wert |
| --- | --- |
| Repository / Branch | `sinankoustar-debug/streamx-tizen` / `ui-redesign` |
| Vorheriges Release | `370c03b7ff53053d9ec2b7fea79923726c36b881` / 1.3.0 |
| Vorheriger Dokumentationsstand | `bda412a7fd3b654401a266da061097d14e0fd5ab` |
| Release-Commit | `107dc24a0555ca4caa1d26e1618f3c59885fbd59` |
| Commit-Nachricht | `Release StreamX 1.3.1 with safe catalog cleanup and restored navigation` |
| Commitumfang | 24 geprüfte Auftragsdateien, gezieltes Staging |
| Tatsächlicher CI-Lauf | [StreamX validation #31](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48605893822) |
| Workflow-ID / Job-ID | `444633797` / `149364595305` |
| CI-Ergebnis | `completed / success`, sämtliche Jobschritte erfolgreich |

Das WGT wurde **erst nach erfolgreichem Lauf #31** aus dem Release-Commit gebaut.
Dieser Bericht folgt in einem ausdrücklich freigegebenen separaten
Dokumentationscommit auf demselben Branch. Dessen tatsächlicher CI-Lauf und SHA
werden im Abschlussbericht genannt; die Paketquellen bleiben auf dem obigen
Release-Commit fixiert. Kein Merge in `main`, kein Release-Tag.

Vollständige Dateiliste und Implementierungsnachweise:
[Implementierungsbericht](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md),
[Quota-Analyse](PHASE-2-QUOTA-ANALYSIS.md),
[Startup-Bericht](PHASE-2-STARTUP-OPTIMIZATION.md),
[tatsächliche TV-Abnahme 1.3.0](PHASE-2-TV-ACCEPTANCE-1.3.0.md).
Bei der Releasevorbereitung wurde von den 24 Auftragsdateien nur der README-Hinweis
von lokaler Implementierung auf die jetzt erteilte Releasefreigabe aktualisiert.
Keine zusätzliche funktionale Änderung und kein Refactoring.

## Gezielte Releaseprüfung

**Kein kritischer Fehler in der gezielten Prüfung festgestellt.** Dies ist keine
neue Geräteabnahme und keine Garantie gegen alle nativen Fehlerfälle.

- Bereinigung prüft aktive, vorige und lease-geschützte Generationen vor jedem
  begrenzten Löschbatch. Aktive Daten werden niemals zur Platzgewinnung entfernt.
  Fehlendes oder unbekanntes Metadatenformat wird nicht blind gelöscht.
  Verwaiste Einträge sind auch ohne Generationsmetadaten auffindbar.
- Vor manuellem Import darf die ältere Recoverygeneration erst nach vollständiger
  Prüfung des aktiven Katalogs und atomarer Prüfung von Lease/aktivem Paar/Revision
  abgetrennt werden. Diese **bewusste Freigabe des älteren Rückfallschnappschusses**
  ist Teil der Speicherstrategie. Bei ungültigem aktivem Bestand bleibt die
  Recoveryreserve geschützt. Nach Freigabe und späterem Importfehler bleibt der
  bisher aktive Katalog erhalten; die ältere Reserve ist dann gegebenenfalls
  bereits entfernt. Nach erfolgreicher Publikation wird der vorher aktive
  Katalog wieder zur vorigen Generation.
- Fehlgeschlagene eigene Stagingdaten werden begrenzt vor dem Fehlercallback
  bereinigt, soweit Lease und Speicherzugriff das zulassen. Fehlgeschlagene
  Bereinigung wird ausgewiesen und kann später fortgesetzt werden. Download-,
  Parser-, Abbruch- und Quota-Fehler publizieren weder neue URL noch neuen Katalog.
  Der lokale URL-Spiegel bleibt nachrangig gegenüber dem atomaren IDB-Paar.
- Seriensuche filtert aggregierte Serientitel im gewählten Gruppen-/Bereichsscope.
  Zugehörige Staffeln und Episoden bleiben auch jenseits der ersten Seite
  erhalten. Ein Scopeindex wird wiederverwendet; veraltete Antworten werden
  durch bestehende Anfrage-/UI-Kontexte abgegrenzt.
- Kleine gehashte/numerische Auswahlreferenzen werden im bestehenden `appState`
  gespeichert und bei Publikation atomar neu zugeordnet. Live TV, Filme und Serien
  einschließlich Serienpfad werden ohne Autoplay wiederhergestellt. Live TV ist
  Fallback ohne gültige Auswahl. Optionale Präferenzfehler blockieren den Start
  nicht; entfernte Ziele fallen kontrolliert zurück.
- Normale Starts mit vorhandenem Katalog erzeugen keine Playlistanfrage und keine
  Playeröffnung. Guarded Bootstrap und manuelle Synchronisierungsarchitektur
  bleiben erhalten; keine erzwungene Synchronisierung oder Datenmigration.
- AVPlay bleibt die einzige produktive Engine. Native Player-, Session-, Resume-,
  VOD-, Remote- und Playback-UI-Module sind gegenüber 1.3.0 bytegleich.
  Wiedergabelebenszyklus und bestehende Ressourcenbudgets bleiben erhalten.
- Datenbank `streamx-catalog-v1`, Schemaversion **1** und Recordformat **1** bleiben
  unverändert. Eine zusätzliche Präferenzzeile benötigt kein Schema-Upgrade.
  Eintrags-/Gruppenverträge, stabile Identitäten und atomare Katalog-/URL-Publikation
  bleiben kompatibel. `js/idb-store.js` und Parser sind unverändert.

## Vollständige Kaltstartvalidierung und Kompatibilität

Ein persistierter Prüfmarker ersetzt **keine** Integritätsprüfung. Jeder Record
und die Gruppen-/Zähl-/Identitätszusammenhänge werden beim kalten Start weiterhin
vollständig geprüft. Die optimierte Stored-Record-Prüfung wurde gegen den
veröffentlichten 1.3.0-Validator einschließlich fehlerhafter Werte verglichen.
Reduzierte Zwischenallokationen und wiederverwendete Duplikatpräfixzählung
entfernen keine Prüfung.

Der begrenzte Bulk-Read-Pfad liest maximal **250** Records; der geprüfte
IDB1-Cursor-Fallback bleibt bestehen. Asynchrone I/O-/Quota-/Abort-Fehler werden
nicht als fehlende Bulk-Unterstützung verschluckt. Der RAM-Prüfnachweis gilt nur
innerhalb des aktuellen Prozesses nach Vollprüfung; warme Reads prüfen das
aktive Paar erneut. Er ist kein prozessübergreifender Kaltstart-Fast-Path.

Produktivsyntax bleibt ES5/Tizen 4.0/Chromium M56. Keine neuen Abhängigkeiten,
APIs oder Privilegien; kein `unlimitedstorage`. Verfügbarkeitsgeprüfte optionale
Bulk-APIs benötigen auf dem TV weiterhin die Messung der tatsächlich gewählten
Route. Host-ES5-/Layouttests belegen keine native TV-Laufzeit.

## Tatsächlich ausgeführte automatisierte Prüfungen

| Prüfung | Lokaler Abschlusslauf | Remote #31 |
| --- | --- | --- |
| Produkttests gesamt | **554/554 PASS** | **439 + 115 = 554 PASS** |
| Isolierte Player-Lab-Hosttests | **45/45 PASS** | **45/45 PASS** |
| Gesamt | **599/599**, 0 Fehler/Abbrüche/übersprungene Tests | **599/599**, 0 Fehler/Abbrüche/übersprungene Tests |
| JS-Syntax | 58 öffentliche JS-Dateien PASS | Workflow-Syntaxliste PASS |
| Produktions-ES5 | 18 Module + 21 Inline-Marker PASS | PASS |
| Lab-ES5 / Manifest / Isolation | 5 Laufzeitdateien PASS | PASS |
| Struktur / Datenschutz / Modulreihenfolge | Node und vorhandenes Python PASS | Node und Python PASS |
| XML | 4 Manifeste PASS | Produktmanifest und Labmanifest PASS |
| Release-Positivliste | 21 öffentliche Dateien + privater Slot PASS | PASS ohne Zugriff auf private Konfiguration |
| Hostlayouts | Produkt und Lab jeweils 1920×1080 sowie 1280×720 PASS | Kein zusätzlicher nativer Layout-/TV-Nachweis |
| Helfersyntax | PowerShell 5.1 und beide Bash-Helfer PASS | Keine TV-/SDB-Ausführung |
| Git-/Dateisicherheit | `git diff --cached --check`, exakte 24-Datei-Liste, Geheimnismusterprüfung PASS | Öffentliche Struktur-/Datenschutzprüfung PASS |

Lokaler neuer Produktlauf: **317613.0904 ms**, Lab **2706.6796 ms**. Dies sind
Host-Suite-Laufzeiten. Lokal Node 26.14.0/Windows; Remote Node 20/Ubuntu.
Die anfängliche Bash-Sandbox-Signalpipe-Sperre wurde durch Wiederholung der reinen
Syntaxprüfung mit freigegebenem Prozesszugriff aufgelöst; beide Prüfungen PASS.

Alle vorhandenen Benchmarkprogramme sind mit den aktuellen öffentlichen
Quellenfingerabdrücken geprüft und in Remote #31 erfolgreich neu ausgeführt:
Parser, Repository, Offline-App sowie gepaarter Phase-2F-Vergleich (Baseline und
aktuell). Synthetische Größen bis **200.000**; sechs Vergleichsgrößen
2k/10k/50k/75k/100k/200k. Die vollständigen lokalen Messwerte stehen im
Implementierungsbericht. Der Vergleich benutzt `da17289`/1.2.3 als historische
Repositoryreferenz und beweist keine pauschale Beschleunigung gegenüber dem
gesamten 1.3.0-Produkt. Langsame Ausreißer bleiben dokumentiert. Keine private
Playlist oder echte Zugangsdaten in Tests, Logs oder CI-Artefakten.

## Signiertes Paket und tatsächliche Prüfung

| Merkmal | Ergebnis |
| --- | --- |
| WGT | `C:\Users\Ipek.HOUSEIN\AppData\Local\Temp\StreamX-1.3.1-aCi2ZZ\project\StreamX-1.3.1.wgt` |
| Größe | **99.171 Bytes** |
| SHA256 | `5087FA3EA5C3557953CADA83F81410F280F30C422399A24C386FAC18F521503E` |
| Quellen / Archivdateien | **22 / 24**, exakt Positivliste, keine Verzeichniseinträge |
| Version / App / Package | **1.3.1** / `StrmX2026A.StreamX` / `StrmX2026A` |
| Widget / Tizen / Profil | `http://streamx.local/streamx` / **4.0** / `tv-samsung` |
| Signierprofil | Bestehendes `StreamX-Samsung` |
| Private Konfiguration | Opaque bytegleich kopiert, vor/nach Build unverändert; kein Inhalt ausgegeben |
| Signierkonfiguration | Profil, Schlüssel- und Passwortdateien vor/nach Build unverändert |
| Quelldateien | Alle Archivquellen bytegleich zum isolierten Staging; öffentliche Quellen zum Release-Commit abgeglichen |
| ZIP | Alle **24/24 CRCs** geprüft, unabhängig zusätzlich Python `zipfile.testzip()` PASS |
| Autor | **22 Dateireferenzdigests + Eigenschaftsdigest PASS**, RSA-SHA256 **PASS** |
| Distributor | **23 Dateireferenzdigests + Eigenschaftsdigest PASS**, RSA-SHA256 **PASS** |
| Manifest / Privilegien | Alle erwarteten Werte und unveränderte drei Privilegien PASS |

XML-Referenzen und kanonische SignedInfo-Bytes wurden kryptografisch geprüft.
Je Signatur zwei eingebettete Zertifikate, ein verifizierter Zertifikatskettenlink
und gültiges Signierzertifikatsdatum am 10.12.2026. Die Wurzel ist nicht vollständig
eingebettet; keine Behauptung einer vollständigen Truststore-/Online-Sperrprüfung
oder der Installierbarkeit auf dem TV allein aus diesem lokalen Signaturtest.
Keine Zertifikate neu erstellt oder verändert.

Exakter Archivinhalt:

```text
app.js
author-signature.xml
config.xml
index.html
js/catalog-browser.js
js/catalog-repository.js
js/catalog.js
js/idb-store.js
js/list-data.js
js/logo-loader.js
js/m3u-parser.js
js/performance-metrics.js
js/playback-session.js
js/playback-ui.js
js/player-avplay.js
js/remote-controller.js
js/resume-store.js
js/series-browser.js
js/startup-trace.js
js/virtual-list.js
js/vod-controls.js
playlist-config.js
signature1.xml
styles.css
```

Keine Tests, Dokumentation, Benchmarks, Player-Lab-/Source-Selector-Dateien,
Entwicklungswerkzeuge, lokalen VS-Code-Daten, Debugverzeichnisse, alten WGTs,
Zertifikatdateien oder Signierprofile im Archiv. Eingebettete öffentliche
Signaturzertifikate in den zwei Signatur-XMLs sind Bestandteil der Signaturen.
Das Paket enthält die private Konfiguration und bleibt deshalb außerhalb von Git
und öffentlichen CI-Artefakten. Vorhandene unversionierte `.vscode/` und `tools/`
wurden unverändert vom Commit und Paket ausgeschlossen, nicht gelöscht.

## Bekannte Einschränkungen und gemeinsamer TV-Abnahmeplan

Die physische Quote, freie Flashkapazität und RAM-Werte bleiben **unbekannt**.
Nach Bereinigung müssen weiterhin aktiver und neuer Katalog gleichzeitig in die
native Quote passen; native Index-/Journaloverheads sind keine Modell-JSON-Bytes.
Bestätigte Löschtransaktionen beweisen keine sofortige physische Kompaktierung.
Es gibt keinen blinden automatischen Wiederholungsdownload nach Quota.
Ein frischer Sync-Lease nach Prozessverlust kann bis zum Ablauf von **120 s**
blockieren. Echter harter Prozessabbruch/Crash-Recovery, UnlimitedStorage-Vorteil
und absichtliche Quota-Erschöpfung sind weiterhin nicht nachgewiesen.

1.3.0: vom Eigentümer gemeldete **61/62** Formularpunkte plus Serien-Suchbefund;
Kalt-/Warmstart ca. 15 s, Overlay ca. 500 ms, Gruppenwechsel ca. 200 ms.
**1.3.1-TV-Performance noch nicht nachgewiesen**: 2–5-s-Startup und Overlay <200 ms
bleiben Messziele. Ein großer Serienbereich benötigt bei Wiederherstellung seinen
begrenzten Scopeindex und kann den Start zusätzlich belasten. Bestehende Grenzen
250.000 Serienrecords/25.000 Serien und kontrollierter direkter Fallback bleiben;
keine garantierte exakte Hierarchiewiederherstellung jenseits dieser Grenzen.

Eine gemeinsame gezielte Sitzung auf dem Samsung GQ55Q8FNG/Tizen 4.0:

1. Gewöhnliches Update ohne Deinstallation; Katalog/Privatkonfiguration erhalten,
   keine erzwungene Migration oder Synchronisierung. Offline-Kaltstart mit voller
   Integritätsprüfung, anschließend Warmstart; getrennte Diagnosespannen für
   DB/Validierung/Abfragen/DOM/Bedienbarkeit und Bulk-/Cursorroute erfassen.
2. Letzte Auswahl für Live TV, Filme und Serien, über 100 Titel/50 Gruppen hinaus,
   Serien-/Staffel-/Episodenebene; Neustart ohne Autoplay oder Playlistrequest.
   Fehlende Titel/Gruppen und frühe Remoteeingaben sicher behandeln.
3. Seriennamensuche in Gruppe und gesamtem Bereich, mehrere Staffeln und Episoden
   über Seitengrenzen, Back und schnelle Such-/Gruppenwechsel; keine verlorenen
   Episoden oder veralteten Fokus-/Wiedergabeaktionen.
4. Manuelle Sync mit realem Bestand bei laufender Wiedergabe; aktiven Katalog und
   URL vor Commit erhalten, neuen Katalog erst vollständig validiert publizieren.
   Sichere Download-/Parser-/Abbruchfehler testen, verfügbare Cleanup-Codes prüfen;
   keinen Speicher absichtlich erschöpfen. Bei Quota alten Bestand weiter nutzen.
5. AVPlay SD/HD/FHD/4K, Live-Gruppenwechsel/Overlay, Playback Session/Rückkehr,
   VOD Pause/Seek/Resume, Episodenresume, Netzwerkfehler und Remote-Key-Repeat.
   Bestehende 1.3.0-Abnahmepunkte gemeinsam gezielt auf Regression prüfen.

Keine dieser 1.3.1-Geräteprüfungen wird hier als bestanden markiert.

## Rückrollmöglichkeiten

Quellrückrollpunkt **370c03b7ff53053d9ec2b7fea79923726c36b881 / 1.3.0**;
ergänzende Ausgangsdokumentation **bda412a7fd3b654401a266da061097d14e0fd5ab**.
Bekanntes signiertes 1.3.0-WGT und dieses 1.3.1-Paket privat aufbewahren. Gleiche
App-/Package-/Widget-/Datenbankidentität und unverändertes Schema erleichtern einen
datenerhaltenden Updatepfad; bereits bereinigte ältere Recoverygenerationen werden
durch einen Quellrollback nicht wiederhergestellt. Ein Versionsdowngrade ist auf
dem TV nicht garantiert. Falls nötig gesondert freigegebener höher versionierter
Forward-Rollback mit vorhandener Signatur; keine Deinstallation, Datenbanklöschung,
Git-Resets oder Force-Pushes als Bestandteil dieser Vorbereitung.
