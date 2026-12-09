# Phase 2A – Korrektur der sieben Reviewbefunde

**Nachtrag 09.12.2026 – ausdrückliche Eigentümerentscheidung:** Der Projektinhaber
verzichtet auf das unten als nächsten Schritt empfohlene unabhängige Re-Review und
akzeptiert das verbleibende Risiko für den TV-Testkandidaten **1.2.1**. Er gibt die
Versions-/Releasevorbereitung, erneute Hostvalidierung sowie Commit und Push auf
`origin/ui-redesign` frei. Kein WGT, keine Geräteaktion und kein Beginn von 2B.
Die folgenden Ergebnisse und damaligen Stoppregeln beschreiben den abgeschlossenen
Korrekturauftrag; der [1.2.1-Releasebericht](PHASE-2A-RELEASE-1.2.1.md) dokumentiert
die neue Entscheidung. **Kein Re-Review wurde durchgeführt oder als PASS gewertet;
die Entscheidung ist eine Risikoakzeptanz, keine unabhängige GO-Bewertung.**

Stand: 09.12.2026. Branch `ui-redesign`, Vergleichs-/Rückrollpunkt
`2614eba6c76b5f6514583f28a5c3c1d43f68a017`. Dieser Bericht ergänzt den
[unabhängigen Reviewbericht](PHASE-2A-REVIEW.md); dessen historische NO-GO-Bewertung
und die ursprünglichen Implementierungsberichte wurden nicht überschrieben.

Die sieben Befunde wurden gezielt korrigiert, einschließlich des bereits am
Vergleichspunkt vorhandenen P1-Fokusfehlers R3. Die Änderungen bleiben lokal zur
erneuten **unabhängigen Überprüfung**. Kein WGT/Build, keine Geräteaktion,
Installation, Deinstallation, kein Commit oder Push. Phase 2B wurde nicht begonnen.
Die Manifestversion bleibt 1.2.0; 1.2.1 ist weiterhin nur ein später freizugebender
Kandidatenvorschlag. Kein Geräte-PASS und keine eigenständige Releasefreigabe.

## 1. Regressionen zuerst und Bestandsschutz

Vor der Produktivkorrektur wurden 18 permanente Regressionstests angelegt und
gegen den tatsächlich begutachteten Arbeitsstand ausgeführt: **0 PASS / 18 FAIL**,
0 Skips/Abbrüche, 5450.4235 ms. Sie reproduzierten R1–R6 und prüften die falschen
Titel aus R7. Zusätzliche zuerst fehlgeschlagene Fälle sicherten anschließend
mehrstufige Lookup-/Overlayantworten, Epocheninvalidierung, leere Overlays,
Headerfokus bei Refresh, erreichbaren Erstlade-Retry und die Gruppenpager-
Fokusrestauration ab. Die endgültige neue Testdatei enthält **27 Fälle**.

Die bisherigen **337 Tests bleiben erhalten**, einschließlich ihrer bisherigen
Assertions. Zwei Titel in `tests/navigation-paging.test.js` wurden auf ihren
tatsächlichen Umfang beschränkt; die Testkörper wurden dabei nicht geändert.
In drei vorhandenen `tests/app-data.test.js`-Fällen wird nach dem manuellen Import
der weiterhin offene Settingsdialog jetzt ausdrücklich mit Back geschlossen,
bevor eine Gruppe oder ein Sender angeklickt wird. Ein Hintergrundclick hinter
einem aktiven Modal ist gerade das zu unterbindende Verhalten. Alle bisherigen
Erwartungen bleiben bestehen; zusätzliche Assertions bestätigen den geschlossenen
Dialog, die tatsächlich ausgewählte Gruppe bzw. die wirklich laufende Wiedergabe.
Kein Test wurde gelöscht, deaktiviert, übersprungen oder durch schwächere
Erwartungen ersetzt. Zwischenzeitlich aufgedeckte Produktiv-Fokusregressionen
wurden korrigiert, statt Erwartungen abzusenken.
Ein zusätzlicher neuer Gruppen-Assert verwendete zunächst irrtümlich `groupId`
statt des bestehenden Metadatenfelds `id`. Er wurde auf die vor dem Klick
festgehaltene tatsächliche Gruppen-ID korrigiert; das Auswahlkriterium bleibt
unverändert. AST-Vergleich bestätigt alle **39 ursprünglichen Assertions** dieser
Datei plus fünf neue. Rücktausch ausschließlich der zwei neuen Testtitel ergibt
exakt den SHA256 des begutachteten `navigation-paging.test.js`: dessen Testkörper
sind unverändert.

Die UI-Szenarien verwenden die tatsächlichen App-/Remote-/DOM-Handler sowie
gezielt verzögerte bzw. fehlgeschlagene Modellantworten. Statisches Anordnen des
Startfokus und synthetischer Katalogimport ersetzen keine getesteten Pageraktionen.
Die Scheduler-Unitfälle prüfen zusätzlich die abstrakten Ressourcenverträge.
Das alles bleibt ein Hostmodell, keine native Smart-Remote-/IndexedDB-Abnahme.

## 2. Zuordnung R1–R7

Alle Testtitel unten stehen dauerhaft in `tests/phase2a-remediation.test.js`.

| Befund | Korrektur und betroffene Stellen | Reproduzierbare Regression / Soll |
| --- | --- | --- |
| **R1 / P1 – alte Overlaygeneration** | `js/playback-ui.js`: `refresh`, `clearEntries`, `clearGroups`, `read`, `activate`. Nach erfolgreichem Commit alte Zeilenbindungen sofort entfernen, auch während die neue Antwort noch aussteht. Terminale leere Seiten behalten Zeilen nur bei ausdrücklich angefordertem Paging desselben Katalog-/Gruppenkontexts. Ein veralteter Anker einer verkleinerten Gruppe wird einmal auf deren Anfang zurückgesetzt. Aktivierung benötigt eine aktuelle Zeilenbindung. | `R1: removed/shrunk/no-live catalog…`, `commit removes stale bindings before a delayed replacement overlay read completes`, `group overlay refresh…`. Entfernte Gruppe, verkleinerte Gruppe und vollständiges Verschwinden von Live-Daten; keine alten auswählbaren Sender/Gruppen. Katalog-/URL-Paar neu und konsistent; Videoquelle, src-Schreibzahl, load/play/pause und aktuelle Position bleiben unverändert. |
| **R2 / P1 – überholter Hauptlistenfokus** | `app.js`: `focusSnapshot`, `ownsFocus`, `restoreFocus`, `applySnapshot`, `renderLocal` und modale OK-Schranke. Datenkontext und tatsächlicher aktueller Fokusbesitz werden getrennt geprüft. Settings-/Fehlerdialog haben Vorrang. Alte automatische Fokusabsicht vor dem DOM-Rebinding verwerfen; Hintergrundaktivierung durch aktives Modal verhindern. | `R2: main page error/success after Settings opening…`, `R2/R7: delayed main page error preserves newer fullscreen/error-dialog…`; zusätzlich Rückkehr aus Settings in ein leeres Overlay. Erfolg/Fehler nach bewusstem Kontextwechsel dürfen kein sichtbares neueres OK-Ziel ersetzen und kein Video starten/retunen. |
| **R3 / P1 – vorhandener Overlay-Fokusfehler** | `js/playback-ui.js`: `focusClaim`, `read`, `openSenders`, `senders`, `openGroups`, `refresh`. Fokusbesitz über Lookup **und** folgende Fensterabfrage mitführen. Header-/Pager-/Modalfokus erhalten; automatischer Randfokus nur bei noch gültiger Zeilenabsicht. Entfernte/disabled Ziele bekommen einen erreichbaren Nachfolger. Erstladefehler bieten einen explizit erreichbaren Retry. | `R3: overlay error/success after header focus…`, `focus ownership spans the initial getById/getGroup lookup…`, `group-overlay commit preserves a newer header focus…`, `R1/R3: a failed first overlay window…`. Nach verspäteter Antwort bleibt Settings das bewusste OK-Ziel, ohne Playerneustart; bewusster Retry funktioniert auch ohne vorhandene Zeile. |
| **R4 / P2 – Rechts am Gruppenrand** | `app.js`: `moveFocus` und Gruppenpager-Fallback in `restoreFocus`. Rechts aus einer Gruppe führt immer zur Medienliste. Links am Fensterrand bzw. nach Fehler erreicht den Gruppenpager. Rückkehr vom deaktivierten Pager fokussiert eine logische Gruppenzeile statt des VirtualList-Spacers. | `R4: Right from confirmed group 49/50…` (nullbasierte Positionen 49/50 = 50./51. Gruppe), `Left reaches the group pager and returning…`. Fester Rechtsvertrag an beiden 50er-Fenstergrenzen, funktionierender separater Pagerpfad und echter Buttonfokus nach Rückwärtswechsel. |
| **R5 / P2 – unbeschränkte Queue / Gate-Bypass** | `js/list-data.js`: `budget`, `purge`, `invoke`, `clear`; `app.js`: `leavePlayback`, Prepare-Adapter und Positionsadapter; `js/playback-ui.js`: `readPosition`, `stopInfo`. Gemeinsames Gate höchstens zwei aktive plus vier wartende Jobs. Überholte Queuejobs vor Dispatch entfernen; Epochen-/Bedarfsschutz auch bei aktiver Antwort. Voller Scheduler meldet `REPO_READ_BUSY`. Info hat einen aktiven und höchstens einen neuesten Folgebedarf. Back-Lookup läuft ebenfalls durch das Gate. | `R5: scheduler hard-bounds waiting work…` (100 Jobs: 94 kontrolliert abgewiesen, alle 100 Callbacks), `held Info toggling…` (160 Rechts-Ereignisse), `Back lookup cannot bypass two occupied read slots`, `invalidated queued reads never start…`, `stale queued position work…`. Konstante aktive/queued Grenzen, keine stille Callbackverluste, kein alter Lookupinhalt und kein zusätzlicher direkter Repositoryread. |
| **R6 / P2 – Rückwärts-Retry auf falsche Position** | `app.js`: `navigatePage` erhält bei Retry einer fehlgeschlagenen automatischen Randbewegung deren Richtung und logische letzte-/erste-Zeilenabsicht. Allgemeiner manueller Seitensprung bleibt davon getrennt. | `R6: retry of a failed automatic reverse step restores 99 rather than the first page row`. Down bis Sequenz 100, Up-Read fehlschlagen lassen, Rechts zum Vorher-Pager, bewusstes OK: Sequenz 99; anschließendes Down ergibt wieder 100. |
| **R7 / P3 – überzogene Testtitel** | `tests/navigation-paging.test.js`: Titel auf `late successful main paging callback preserves an open Settings dialog` und `synchronization generation switch fences an unfinished prefetch and retains catalog/URL consistency` präzisiert. Fehlende Vollbild-/Fehler-/Playerkombinationen sind neue separate Fälle statt impliziter Behauptungen. | `R7: reviewed titles do not claim fullscreen or playback in settings-only and catalog-only cases`; tatsächliche Kombinationen zusätzlich in R1/R2/R3 mit Player-Spies. Kein alter Testkörper ersetzt. |

Ergebnis der oben zugeordneten Regressionen im abschließenden Lauf:

| Befund | Host-Ergebnis |
| --- | --- |
| R1 | **PASS** – keine aktivierbaren alten Bindungen, auch vor der neuen Antwort; unverändertes laufendes Video. |
| R2 | **PASS** – neuerer Settings-/Fehler-/Vollbildfokus bleibt erhalten, kein Hintergrundstart. |
| R3 | **PASS** – Headerfokus auch über Lookup und Read bzw. Refresh hinweg erhalten; bestehender P1 nachweislich korrigiert. |
| R4 | **PASS** – Rechts am Gruppenrand zur Medienliste, separater Links-Pagerpfad und gültiger Rückkehrfokus. |
| R5 | **PASS** – aktive und wartende Arbeit begrenzt, veraltete Bedarfe verworfen, Back ohne Gate-Bypass. |
| R6 | **PASS** – bewusster Rückwärts-Retry erreicht 99, folgende Vorwärtsbewegung 100. |
| R7 | **PASS** – präzise Titel und getrennte tatsächlich ausgeführte Kombinationsfälle. |

Dies sind Ergebnisse der **27 neuen Tests** innerhalb der Gesamtsuite, keine
sieben weiteren Fälle und keine unabhängige erneute Freigabe oder Geräteabnahme.

## 3. Architektur und unveränderte Grenzen

- Das Readgate begrenzt **UI-API-Aufträge** vor Repositoryaufruf. Es hält keine
  native Transaktion über Timer/Promises offen und behauptet keine globale
  Zwei-Transaktionen-Grenze für Import, Integritätsprüfung oder Wartung.
- Zwei aktive Aufträge bleiben bis zum echten Callback belegt. Kontextwechsel
  geben deren Slot nicht fiktiv frei. Vier Warteplätze sind eine harte Grenze;
  obsolete Epochen/Sync-/Info-Bedarfe werden verworfen. `queued`, `queueLimit` und
  `peakQueued` sind im bestehenden privaten Adapterzustand abfragbar, ohne URLs
  oder Datensätze zu protokollieren.
- Controller bündeln schnellen Repeat weiterhin auf ihren neuesten Bedarf.
  Positionsabfragen sind zusätzlich serialisiert. Cache/LRU und Prefetch bleiben
  begrenzt: drei 100er-Entryseiten und eine 50er-Gruppenseite im gemeinsamen
  Adapter, höchstens ein Prefetch. Keine neue Vollkatalogmaterialisierung.
- Normale Fenster bleiben 100 Einträge / 50 Gruppen; Scanlimit 1000. DOM-Pools
  bleiben 40/24 pro Liste, 80/48 für Hauptansicht und Overlay zusammen. Die zwei
  laufenden Ansichten plus Cache behalten die bestehenden Referenzbudgets.
  Temporäre Sync-Prepare-Daten und aktive native Reads sind gesonderte begrenzte
  Arbeit, keine behauptete Byte-/TV-RAM-Garantie.
- Beim Generationswechsel wird ausschließlich die auswählbare Overlayansicht
  invalidiert. Bereits laufendes Video und dessen Wiedergabedeskriptor werden
  nicht automatisch retunt. Ein Infooverlay wird bei Refresh geschlossen, ohne
  Videoquelle oder Playerlebenszyklus zu ändern. Kein neues Playerverhalten aus 2B.
- Manifest, HTML/CSS, Remotecontroller, Parser/Encoder, CatalogBrowser, IDB-Driver,
  Repository, Schema/Recordformat, Katalog-/URL-Commit, Bootstrap und vollständige
  Startvalidierung bleiben unverändert. Kein Schreibpfad oder API-/CSS-Feature
  hinzugefügt. Nur ES5 und vorhandene DOM-/Timerfunktionen; keine Abhängigkeiten,
  Privilegien oder Migration. Keine echte Playlist/Konfiguration gelesen.

## 4. Dateiliste dieses Korrekturauftrags

| Datei | Umfang |
| --- | --- |
| `app.js` | Fokus-/Modalbesitz, Retryziel, Gruppen-Rechts-/Pagerroute, gemeinsames UI-Readgate für Back und kontextgebundene Sync-Prepare-Reads. |
| `js/list-data.js` | Harte Queuegrenze, Invalidierung vor Dispatch und Antwort, Schedulerstatistik; bestehende Cache-/Prefetchverträge erhalten. |
| `js/playback-ui.js` | Generationssichere Overlaybindungen, durchgängiger Fokusbesitz, begrenzte Info-Reads, erreichbarer Leer-/Fehler-/Retryfokus. |
| `tests/phase2a-remediation.test.js` **neu** | 27 permanente, ausschließlich synthetische Reviewregressionen. |
| `tests/navigation-paging.test.js` | Ausschließlich zwei Testtitel gegenüber dem begutachteten Stand präzisiert. Bereits vorhandene unversionierte Datei erhalten. |
| `tests/app-data.test.js` | Drei gültige Dialog-/Aktivierungsvorbedingungen und ergänzende Assertions; sämtliche alten Assertions erhalten. |
| `.github/workflows/validate.yml` | Remediation-Testdatei zusätzlich in vollständiges Testkommando aufgenommen. |
| `README.md` | Gruppenpagerroute, Rückwärts-Retry, Generation-/Fokus-/Readgrenzen und Berichtverweis. |
| `docs/PHASE-2A-REMEDIATION-REPORT.md` **neu** | Dieser Korrektur- und Prüfbericht. |

Damit **neun Dateien dieses Auftrags**, davon zwei neu. Die komplette Arbeitskopie
enthält darüber hinaus frühere Phase-2A-Änderungen. Insbesondere
`js/virtual-list.js`, `tests/helpers/app-model.js` und
`docs/PHASE-2A-NAVIGATION-REPORT.md` wurden mit den vor dem unabhängigen Review
erfassten SHA256-Werten abgeglichen und durch die Korrektur nicht verändert.
`docs/PHASE-2A-REVIEW.md`, bestehende Pläne und die isolierte Probe bleiben erhalten.
`.vscode/` bleibt unangetastet und wurde nicht inhaltlich gelesen. Keine privaten
Konfigurationen, Playlistdaten, Zertifikate oder Signaturprofile gelesen.

## 5. Abschließende Validierung

Umgebung: Windows x64, PowerShell 5.1.26100.9818, Node **v26.14.0**, vorhandenes
Python **3.15.2**, installierter Edge **158.0.4370.61**. Keine Software installiert
oder Sicherheitsrichtlinie geändert. Alle Daten synthetisch mit reservierten
`.invalid`-URLs; keine private App-Konfiguration geladen.

| Prüfung | Ergebnis |
| --- | --- |
| Vollständige Suite, 337 bestehende + 27 neue Fälle | **364/364 PASS**, **0 FAIL / 0 SKIP / 0 CANCEL**, **164309.4126 ms**, endgültiger Quellstand inklusive zusätzlicher Testvorbedingungen. |
| Neue Reviewregressionen zusätzlich einzeln | **27/27 PASS**, 0 Fehler/Skips/Abbrüche, **6652.1808 ms**. |
| Vier bestehende Zusatzprüfungen | **4/4 PASS**, 0 Fehler/Skips/Abbrüche, **674.7495 ms**. Teilmenge der Suite, keine vier weiteren unterschiedlichen Tests. |
| JavaScript-Syntax | **34/34 PASS**, öffentliche Produktions-/Test-/Werkzeugdateien dieses Validierungssatzes; isolierte Probe unverändert. |
| Produktions-ES5-Grammatik | **12/12 PASS** mit vorhandenem Node-internem Acorn, kein npm-Paket installiert. |
| Offline-Struktur / Datenschutz / Modulreihenfolge | **PASS**, `node scripts/validate-offline.js`. Keine neue Netzwerkroute/URL-Protokollierung. |
| Python-Struktur | **PASS**, vorhandenes Python mit `-B scripts/validate-project.py`. |
| XML / Manifest / Speicheridentitäten | **PASS**, Manifest bytegleich gegen `2614eba`: Version **1.2.0**, App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget `http://streamx.local/streamx`, Profil `tv-samsung`, Tizen 4.0. DB `streamx-catalog-v1`, Schema/Recordformat 1 und Repository unverändert. Kein UnlimitedStorage/neues Privileg. |
| Release-Dateiliste | **PASS**, `node scripts/prepare-release.js --check`: 15 öffentliche Dateien plus unveränderter privater Konfigurationsslot; weiterhin 16 Quellen / 18 signierte Archivdateien erwartet. Kein Releaseverzeichnis erstellt, private Datei nicht gelesen. |
| Geschützte Quellen / Player | **PASS**, Manifest/HTML/CSS/Parser/Encoder/IDB/Repository/CatalogBrowser/Remote/Logos/Metrics/Releasehelfer unverändert gegen `2614eba`. AST-/Quellvergleich bestätigt unveränderte `initialize`, `startVideo`, `play`, `setPlaying`, `zap`, `back`, `seek`, `toggle`. Overlayaktivierung bekommt ausschließlich zusätzliche Bindungsprüfung. |
| Bestehende Tests erhalten | **PASS**, alle 39 alten `app-data`-Assertions AST-identisch vorhanden, fünf neue; `navigation-paging`-Review-SHA256 durch Rücktausch ausschließlich der zwei Titel exakt wiederhergestellt. |
| Shell / PowerShell | **PASS**, `bash -n scripts/build-wgt.sh` prüft nur Syntax, kein Build; vorhandener PowerShell-Parser prüft den unveränderten Probehelfer (eine Datei), keine Befehlsausführung am Gerät. |
| Hostlayouts | **PASS**, installierter Edge mit isolierter synthetischer Seite, **1920×1080** und **1280×720**; kein Bodyoverflow, Settings 9/9 Ziele sichtbar, Video bleibt im selben DOM-Elternknoten. Hauptlisten 22/22 bzw. 15/15 Zeilen, Hauptlisten plus Overlays 43/43 bzw. 30/30, innerhalb 80/48. |
| Drei bestehende Benchmarks | **3/3 PASS**, nacheinander ausgeführt, Assertions und öffentliche Quell-SHA256 überprüft; Tabellen unten. |
| Git / Arbeitsbaum | **PASS**, `git diff --check`; neuer Test/Bericht zusätzlich auf Whitespace, Schlussnewline und NUL-Zeichen geprüft. Bereits vorhandene CRLF-Hinweise sind keine Whitespacefehler. Keine fremden Dateien überschrieben, kein Staging/Commit/Push. |
| Workflow / Remote-CI | Neue Testdatei im bestehenden Workflowkommando, alle lokalen Workflow-Prüfkommandos ausgeführt. **Kein neuer Remote-CI-Lauf** ohne Commit/Push. Kein separater lokaler YAML-Schemaparser vorhanden; Workflowstruktur außer Testdateiliste unverändert. |

Vollständiges reproduzierbares Testkommando:

```powershell
node --test --test-reporter=tap --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js tests/navigation-paging.test.js tests/phase2a-remediation.test.js
```

Die bestehenden Maßstabstests für **2000 / 10000 / 50000 / 75000 / 100000 /
200000** synthetische Einträge und große Einzelgruppen bleiben enthalten. Die
zusätzlichen Reviewfälle prüfen bewusst Mischsituationen statt allein normaler
Seitenwechsel: neuer Fokus plus Erfolg/Fehler, Commit plus offenes Overlay,
mehrstufige Lookups und zwei belegte Readslots plus Back.

### Synthetische Hostbenchmarks

Die drei vorhandenen Skripte wurden unverändert mit `node --expose-gc` ausgeführt,
alle Größen eines Skripts nacheinander und die Skripte nacheinander. Keine
kontrollierte CPU-/I/O-Lastisolation; JIT, Timer, GC und Hostlast beeinflussen die
Werte. Alle Zeiten in **ms**. Ergebnisse sind keine TV-Latenzen, Paint-/Decoder-
Messungen oder Zusage einer Startupverbesserung. Parser/Encoder und Repository
wurden für diese Korrektur nicht verändert; Unterschiede zu alten Messungen
belegen hier keine Beschleunigung bzw. Regression.

`scripts/benchmark-playlist.js`: fünf synchrone Wiederholungen, ein Warmup je Größe,
alte/neue Reihenfolge alterniert, GC außerhalb der Zeiten. Asynchrone Pipeline
jeweils ein separater Lauf ohne IndexedDB.

| Einträge | Parser Median | Encoder/Validierung Median | Async-Pipeline Wall-Time |
| ---: | ---: | ---: | ---: |
| 2000 | 5.860 | 8.064 | 141.612 |
| 10000 | 23.232 | 27.817 | 669.957 |
| 50000 | 139.423 | 205.152 | 2971.150 |
| 100000 | 406.904 | 960.783 | 6937.294 |

`scripts/benchmark-repository.js`: ein Modelllauf je Größe, inklusive erhaltener
10er-Referenzgeneration. Kein nativer IDB-Store oder physischer Speicherwert.

| Einträge | Import + Validierung | Wiederöffnung + Vollprüfung | Gruppen-Seite | Schreibbatches |
| ---: | ---: | ---: | ---: | ---: |
| 2000 | 215.214 | 25.566 | 0.490 | 10 |
| 10000 | 1115.436 | 118.230 | 0.745 | 47 |
| 50000 | 5558.660 | 853.563 | 1.053 | 234 |
| 100000 | 9396.374 | 1059.856 | 1.032 | 468 |

Maximal 215 Records im beobachteten Schreibbatch, weiterhin ≤250. Gruppen- und
Gruppensuchseite scannen hier 35 bzw. 50 Records. Zeitgeschnittenes Parsing kann
unterschiedlich viele kleinere Batches ergeben; das ist kein neues Batchformat.
Die vollständige Startprüfung bleibt absichtlich linear und unangetastet.

`scripts/benchmark-offline-app.js`: ein Start je Größe nach synthetischem Seed,
Seedimport nicht in Startupzeit enthalten, GC davor. VM/Quellauswertung,
vollständige Prüfung und begrenzte erste Ansicht enthalten. Erster Senderknoten
im DOM-Modell bedeutet weder Paint noch tatsächliche TV-Bedienbereitschaft.

| Einträge | Lokaler Katalog bereit | Erster Senderknoten | Idle mit Wartung | Playlistrequests | Vollmaterialisierte State-Einträge |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2000 | 73.569 | 112.949 | 145.601 | 0 | 0 |
| 10000 | 133.809 | 136.822 | 160.098 | 0 | 0 |
| 50000 | 561.786 | 564.643 | 596.596 | 0 | 0 |
| 100000 | 1717.143 | 1721.616 | 1749.650 | 0 | 0 |

Jeweils 16 Sender- und 16 Gruppenbuttons im DOM-Modell. Node-Heap-Snapshots nach
Start: **13.487 / 49.519 / 123.663 / 221.361 MiB**. Sie enthalten den kompletten
synthetischen IDB-Modellbestand und Node/VM, sind keine echten Peaks, keine
Produktions-/TV-RAM-Werte und kein Nachweis nativer Speichergrenzen.

Lokale Rohresultate ausschließlich unter `$env:TEMP`: anfänglicher roter Lauf
`streamx-remediation-red.tap`, zusätzliche `streamx-remediation-*-red*.tap`,
abschließende Suite `streamx-remediation-verified.tap`, isolierte 27er-Suite
`streamx-remediation-targeted-verified.tap`, Zusatzprüfungen
`streamx-remediation-extra.tap`, Layout `streamx-remediation-layout.log` und
`streamx-remediation-{parser,repository,startup}-final.json`. Keine bestehenden
Repository-Messdateien überschrieben, keine privaten Diagnosen eingecheckt.

## 6. Grenzen, unabhängige Überprüfung und spätere TV-Abnahme

Hosttests beweisen keine native Readparallelität, Flashlatenz, Quota, Crash-Recovery,
Decoderleistung oder Samsung-Smart-Remote-Ereignisfolge. Das IDB-Modell serialisiert
Transaktionen konservativ; das DOM-Modell vereinfacht Fokus/Scrolltasks und
`video.play()`. Deshalb werden kritische Antworten zusätzlich absichtlich
verzögert, ohne dies als nativen Beweis zu bezeichnen. Edge-Layoutchecks bestätigen
nur den installierten Hostbrowser, nicht Chromium M56. Native RAM-/Speicherwerte
bleiben unbekannt; es wurde kein Speicher erschöpft.

Falls ein nativer UI-Read niemals zurückkehrt, bleibt dessen Slot korrekt belegt;
ein realer Abbruch solcher Requests bzw. ein neuer nativer Timeoutmechanismus ist
nicht Bestandteil dieser gezielten Korrektur. Ein voll belegtes Gate bietet
kontrollierte Fehler statt unbegrenzter Mehrarbeit. Die bestehende Remote-Grenze
bei technisch ununterscheidbaren neuen/alten OK-Ereignisfolgen bleibt dokumentiert.
Volle Xtream-/Session-Providerarrays behalten ihre bekannte RAM-Grenze. Bootstrap-
Speicherkonflikt, Startup-Ursache und die akzeptierten nativen Crash-/Quota-/Probe-
Lücken werden nicht durch diese UI-Tests geschlossen.

**Nächster Schritt: unabhängige Quell-/Regressionstestprüfung dieses Diffs.** Erst
danach eine gesondert freizugebende kontrollierte TV-Testvorbereitung; kein
automatisches GO oder Beginn von 2B. Die alte NO-GO-Bewertung ist ein historischer
Befund, den eine unabhängige erneute Bewertung ausdrücklich ersetzen muss.

Nach gesonderter Freigabe am echten Tizen-4.0-TV prüfen:

1. Update mit gleichen Identitäten ohne Deinstallation/Neuimport; vorhandenen
   74.799er-Katalog erhalten, Offline-Start in Live TV, keine automatische Sync.
2. Gruppen 50/51 und Einträge 99/100/101 in beide Richtungen, einzeln/gehalten;
   Rechts zur Medienliste, Links zum Gruppenpager, Rückwärts-Retry bei sicher
   reproduzierbarem Readfehler. Keine absichtliche Speichererschöpfung.
3. Während verzögerter Reads bewusst Settings/Fehlerdialog/Header wählen;
   Erfolg/Fehler dürfen das nächste sichtbare OK-Ziel nicht verändern. Auch
   Lookup plus Fensterread, Rückkehr aus Dialog und initialen Overlayfehler prüfen.
4. Bei weiterlaufendem Video eine Gruppe entfernen/verkleinern bzw. Live-Daten
   entfernen: kein alter Overlaybutton aktivierbar, Position/Quelle/Session
   unverändert, auch vor der neuen Antwort. Keine privaten Inhalte exportieren.
5. Info/Back/Listenwechsel mit schnellen Tasten und begrenzten Reads; konstante
   Queue-/Cache-/DOM-Grenzen, funktionsfähige bewusste Retry-/Schließaktionen.
   Filme/Serien/Xtream im tatsächlich verfügbaren Umfang separat prüfen.

Rückrollpunkt bleibt `2614eba6c76b5f6514583f28a5c3c1d43f68a017`; kein Reset oder
Rückrollbefehl ausgeführt. Historischer Checkpoint enthält den vorhandenen R3 und
ist daher keine pauschal fehlerfreie Version. Ein späterer TV-Forward-Rollback
benötigt eigene Freigabe, dieselben Identitäten/Autor, eine geeignete höhere
Paketversion und kompatible bestehende Daten; keine angenommene Downgradefähigkeit
und keine Datenbanklöschung.
