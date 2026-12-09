# Phase 2A — Navigation und Paging

Stand: 09.12.2026. Ausschließlich die neue Teilphase **2A** der Ergänzung vom
09.12.2026, nicht das historische Paket P2-A. Quell-/Rückrollcheckpoint:
`2614eba6c76b5f6514583f28a5c3c1d43f68a017`, Branch `ui-redesign`.
Änderungen bleiben lokal zur gemeinsamen Prüfung. Keine Geräteaktion, kein Build,
kein WGT, Commit oder Push. Phase 2B wurde nicht begonnen.

## 1. Befund und reproduzierte Ursache

Der Eigentümer meldete unter StreamX 1.2.0 eine Gruppe mit 134 Einträgen, deren
Navigation bei Eintrag 100 endet; die Pager waren nicht erreichbar. Eine native
Ereignisaufzeichnung dieses Ablaufs liegt nicht vor. Die folgenden Codebefunde
sind deshalb von der genauen, weiterhin unbestätigten TV-Ereignisfolge getrennt.

Am Checkpoint führt `app.js:267` (`moveFocus`, insbesondere Zeile 271) beim
Überschreiten des Datenfensters `pager.click()` aus. Die vier Pager-Handler
(`app.js:263–266`) besitzen die eigentliche Paging-Aktion. Die dokumentweite
Capture-Route in `js/remote-controller.js` unterdrückt nach OK zusätzliche Clicks:
1200 ms ab keydown, 500 ms ab keyup. Der interne Click aus einer Pfeilnavigation
besitzt keine Ausnahme. So kann er als nachlaufender nativer OK-Click verworfen
werden. `pendingFocus` bleibt gesetzt, aber kein Seitenread startet.

Vor der Produktivkorrektur wurde ein Regressionstest angelegt und ausgeführt:
echtes Gruppen-OK → keyup → Rechts zur Liste → schnelle/gehaltene Down-Ereignisse
bis zum Fensterwechsel. Ergebnis **FAIL, tatsächliche Sequenz 99 statt erwarteter
100**. Sequenz 99 ist der hundertste Eintrag. Der Test läuft über die tatsächlichen
App-/Remote-/DOM-Handler, nicht durch direkten Aufruf einer Pagingfunktion.

Dies belegt einen konkreten Implementierungsfehler und einen reproduzierbaren
100er-Stopp im Hostmodell. Es beweist **nicht**, dass der TV genau innerhalb dieses
Click-Zeitfensters lag oder dass dies dessen einzige Ursache war. Native
Fokus-/Scroll-/Keyup-Unterschiede bleiben Gegenstand der gemeinsamen Geräteabnahme.

Weitere nachgewiesene Schwächen des alten Kontrollflusses:

- Am unteren Listenrand wird erneut ein künstlicher Click versucht; Rechts aus
  der Senderliste führt zur Suche. Die sichtbaren Pager haben keine verlässliche
  eingehende Remote-Route als Fallback.
- Die alten langen Pfeiltests fokussierten die Liste direkt und armierten zuvor
  keinen OK-Clickguard. Manuelle `.click()`-Pagertests erfassten den Konflikt ebenso
  wenig. Das DOM-Modell simulierte Scrollereignisse/Clamping nicht automatisch.
- Seitenanker wurden vor einem Read verändert; bei Fehler fehlte deren Rücknahme
  und ein expliziter Retry-Zustand. Fokusabsichten konnten nach Kontextwechsel
  fortwirken. Umgekehrte Leserichtungen blieben nach erfolgreichem Render gesetzt.
- Overlay-Paging fokussierte vor dem Lesen den Schließen-Button. Ankommende
  Pfeilwiederholungen betrafen dadurch vorübergehend die Kopfzeile statt die Liste.
- Es gab keine gemeinsame Begrenzung für das neu geforderte Vorladen. Alte
  Cacheantworten konnten nach `clear()` wieder in den Cache gelangen.

## 2. Korrektur und Datenverträge

`navigatePage(kind,delta,automatic)` ist jetzt die gemeinsame semantische Aktion
für Pfeilnavigation und die bestehenden vier Pager-Clickhandler. Automatisches
Paging erzeugt keinen DOM-Click; der unveränderte Remote-Clickguard schützt
weiterhin vor mehrfacher Aktivierung. Zielrichtung, Kontextrevision und der alte
Fokus/Ankerzustand werden beim Start festgehalten. Ein laufender Randübergang
bündelt Repeat-Ereignisse; es entsteht keine Warteschlange pro Tastendruck und
kein Wrap. Eine neue Gegenrichtung nimmt die alte Übergangsabsicht zurück und
bewegt den Fokus im noch vorhandenen Fenster. Der laufende Read darf fertig werden,
seine Antwort verschiebt den Fokus anschließend nicht. Dies gilt für Bibliothek
und Overlay; Yield-Timer werden gegebenenfalls entfernt. Nach erfolgreicher
Übergabe werden Richtungsflags zurückgesetzt.

Fehler lassen die bisherige Ansicht, logische Identität und Scrollposition stehen
und stellen die alten Anker wieder her. Wiederholte gehaltene Pfeile starten nach
einem Demand-Fehler keine automatische Retry-Schleife. Rechts führt zum passenden
Vorwärts-/Rückwärtspager; OK ist eine neue ausdrückliche Wiederholung. Pager sind
weiter sichtbar. Leere Listen lassen Suche, Gruppen und Hauptnavigation erreichbar.

Gruppen-, Suchbereich-, Suchtext-, Medien- und Episodenwechsel invalidieren alte
Pagingabsichten/Timer und Cacheantworten. Die bestehenden Revisions-/Generation-
Prüfungen verwerfen alte Antworten. Cache-Epochen verhindern zusätzlich deren
erneute Speicherung. Einstellungen/aktive Wiedergabe behalten bei verspätetem
Bibliotheksrender den Fokus. Die VirtualList bewahrt die logische Position und
Scrolllage bei unverändertem Fenster; Seitenwechsel fokussieren den nächsten bzw.
vorherigen Eintrag statt einen beliebigen wiederverwendeten Button.

Auch ein erfolgreicher Katalogcommit invalidiert sämtliche alten Pagingabsichten,
einschließlich einer während des Reads zurückgenommenen Übergangsabsicht. Sonst
könnte diese die neue Reconcile-Antwort irrtümlich unterdrücken. Der kombinierte
Regressionstest (Gegenrichtung im Publishing-Fortschritt, anschließend verspätete
alte Antwort) schlug vor dieser Ergänzung fehl und besteht nach der Korrektur.
Der Reset liegt ausschließlich nach dem erfolgreichen Commit in der UI; die
Transaktion und das Katalog-/URL-Paar werden nicht verändert.

Die letzten/ersten acht Zeilen erlauben ein Vorladen der angrenzenden Seite.
Ein identischer Demand übernimmt den laufenden Prefetch statt einen zweiten
Cursorlauf zu starten. Globale Budgetinstanz: höchstens zwei gestartete UI-Reads,
einschließlich Haupt-/Overlaylisten, ihrer Lookup-/Metadatenreads und der
Prepare-Ansicht während Synchronisierung. Jeder Controller bleibt seriell mit
höchstens einem neuesten Bedarf; der gemeinsame Cache erlaubt nur einen Prefetch
zugleich. Wartung, Validierung und Sync-Schreibtransaktionen sind keine UI-Reads
und werden dadurch weder umgebaut noch fälschlich als ausgeschlossen gezählt.

Die Rückwärtsnormalisierung im CatalogBrowser verändert Antwortfelder wie `done`.
Der Adapter hält deshalb für Cache und jeden Abnehmer getrennte kleine
Antwort-Envelopes; die unveränderten begrenzten Datensatzarrays werden geteilt.
So kann ein Abnehmer keine Richtungs-/Endmarkierung eines anderen Abnehmers oder
eines späteren Cachehits überschreiben. Ein gezielter Regressionstest prüft dies.

Cache: maximal drei Entry-Seiten à 100, eine Gruppen-Seite à 50, jeweils gemeinsam
für Bibliothek und Overlays. Mit den zwei aktuellen 100er-Ansichten bleiben die
gehaltenen Entry-Fenster unter 600 Referenzen; die zwei 50er-Gruppenansichten plus
Cache unter 150 Metadatensätzen. Ein laufender Request/Transaktionsbuffer und die
getrennte temporäre Sync-Prepare-Ansicht sind zusätzlich begrenzt, keine behauptete
Byte-/RAM-Garantie. Die Prepare-Ansicht behält ihre eigene Kandidaten-Metadaten-
Capability; ihre Reads laufen ebenfalls durch das Budget, ohne Active/Kandidat
zu vermischen. Der doppelte Cache-Reset nach Commit entfällt, damit bereits
gestartete gültige Reads der neuen Overlaygeneration nicht invalidiert werden.

Normale Fenster bleiben bei 100 Einträgen/50 Gruppen, Scans bei höchstens 1000
Records je Request. Sparse Suchabschnitte bedeuten bei `done:false` nicht das
Suchende. Beim automatischen Randübergang werden leere Abschnitte mit Timer-Yield
weitergelesen, ohne die bisherige Trefferzeile zwischenzeitlich zu entfernen.
Bei terminalem Leerabschnitt bleibt der letzte Treffer fokussiert. Neue Suche
kann diesen Ablauf überholen. Initiale leere Suchabschnitte behalten den bisherigen
expliziten Weiter-Vertrag: Suche → Down → Weiter → OK. Keine erfundene Trefferzahl.
Sehr sparse Suche kann insgesamt viele begrenzte Scans benötigen; normale
Gruppennavigation führt keinen Vollkatalogscan je Taste aus.

Session-/Xtream-/Episodenlisten nutzen dieselbe Pagingroute und ihre vorhandenen
einmaligen Indizes. Ihre vorhandenen vollständigen Providerarrays bleiben eine
bekannte RAM-Grenze; kein neuer Sessionimport und keine zusätzliche Vollkopie.
Overlay-Paging bleibt von Retune/Video-Lebenszyklus getrennt und hält den Zeilenfokus
während Reads. Fehler bieten den passenden Pager auch für rückwärtige Requests.

Unverändert: IndexedDB-Schema/Stores/Indizes/Version, Parser, Katalogencoder,
vollständige Startprüfung, atomarer Katalog-/URL-Wechsel, Bootstrap und manuelle
Synchronisierung, gespeicherte Daten/Präferenzen sowie HTML/CSS und Playerengine.
Keine neue API, Abhängigkeit, Berechtigung, Datenmigration oder Kataloglöschung.
Die neuen Pfade verwenden nur ES5, bestehende DOM- und Timerfunktionen. Der
Readgate reiht Methodenaufrufe vor der Transaktionseröffnung ein; er hält keine
native IndexedDB-Transaktion durch Timer/Promises künstlich offen. ES5-Grammatik
und bestehende Transaktionsprüfungen bleiben verpflichtend; moderne Hostbrowser
beweisen den nativen M56-Betrieb nicht.
Version bleibt für diese Quellprüfung **1.2.0**. Der Planvorschlag **1.2.1** wird erst
bei Freigabe eines späteren Kandidaten konkretisiert; es wurde kein Paket erzeugt.

## 3. Vollständige Dateiliste

| Datei | Änderung |
| --- | --- |
| `app.js` | Semantisches Paging, Fokus-/Fehler-/Ankerzustand, bounded Prefetch, Sparse-Yield, Kontextinvalidierung, gemeinsames Readbudget einschließlich Preview/Overlayadapter. |
| `js/list-data.js` | Geteiltes Zwei-Read-Budget, semantisch normalisierte Cachekeys, Zusammenführung gleicher Reads, Epochenschutz, begrenzter Prefetch/LRU, rein lesende Lookup-Weiterleitung und Preview-Metadaten. |
| `js/virtual-list.js` | Logische Position/Scrolllage bei gleichem Datenfenster erhalten, weiterhin begrenzte Pools. |
| `js/playback-ui.js` | Ausschließlich Listenpaging: Fokus während Read halten, Fehler/Retry/Richtung, Randprefetch, terminale Leerfenster. Keine neue Playbackengine. |
| `tests/helpers/app-model.js` | Neue Yield-Timer in Idle-Erkennung; optional asynchrones Scrollen mit Clamping für zusätzliche Modellabdeckung. Bestehende Standardsemantik bleibt erhalten. |
| `tests/navigation-paging.test.js` (neu) | Remote-/Paging-/Cache-/Fehler-/Integrationsregressionen mit ausschließlich synthetischen Daten. |
| `.github/workflows/validate.yml` | Neue Testdatei in vollständiger Suite. |
| `README.md` | Bedien-/Retry-Vertrag, Budgets, Scope und Verweis auf Bericht. |
| `docs/PHASE-2A-NAVIGATION-REPORT.md` (neu) | Dieser Bericht, Prüfungen und Geräteabnahme. |

Vorhandene `.vscode/` bleibt unangetastet und außerhalb des Auftrags. Private
Konfiguration, reale Playlists, Zertifikate und Signaturprofile wurden nicht
gelesen. Bestehende Planungsdokumente und frühere Berichte bleiben erhalten.

## 4. Automatisierte Abnahme

Ausgangssuite vor Produktivänderung: **296/296 PASS**, keine Skips/Fehler,
140725,6119 ms. Roter gezielter Ursachentest anschließend wie oben dokumentiert.
Zwischenstände wurden erneut geprüft; insbesondere gefundene Preview-Metadaten-
und Overlay-Kopffokusregressionen wurden korrigiert, statt Erwartungen abzusenken.
Kein bestehender Test wurde gelöscht, abgeschwächt oder übersprungen.

Abschließende Gesamtsuite auf dem endgültigen Produktivstand: **337/337 PASS**
(296 bestehende + 41 neue Tests), **0 FAIL, 0 SKIP, 0 CANCEL**, 170906,0164 ms.
Die vier bisherigen gezielten Zusatzprüfungen wurden zusätzlich ausgeführt:
**4/4 PASS**, 989,6919 ms. Zwischenstände sind nicht als zusätzliche unterschiedliche
Abnahmefälle gezählt. Laufzeiten sind Host-Wall-Time, keine TV-Performance.

| Lokale Prüfung | Ergebnis |
| --- | --- |
| JavaScript-Syntax (`node --check`) | PASS, alle 33 öffentlichen Produktions-/Test-/Werkzeugdateien dieses Validierungssatzes; isolierte Probe separat unverändert. |
| Produktions-ES5 (`node --expose-internals scripts/check-es5.js`) | PASS, alle 12 Module. |
| Offline-Struktur/Modulreihenfolge/Datenschutz (`node scripts/validate-offline.js`) | PASS. |
| Python-Struktur (`python -B scripts/validate-project.py`) | PASS mit vorhandenem Python 3.15.2; keine Installation. |
| XML/App-Identitäten | PASS, Version 1.2.0, Package `StrmX2026A`, App `StrmX2026A.StreamX`, Widget `http://streamx.local/streamx`, Tizen 4.0 unverändert. |
| Release-Positivliste (`node scripts/prepare-release.js --check`) | PASS, 15 öffentliche Dateien + privater Konfigurationsslot, weiterhin 16 Quelldateien / 18 signierte Archivdateien erwartet; kein Releaseverzeichnis erstellt, private Datei nicht gelesen. |
| Whitespace (`git diff --check`) | PASS; CRLF-Hinweise sind Git-Zeilenendenhinweise, keine gemeldeten Whitespacefehler. |
| Bestehender Storage-/Remote-/Playback-Code | Byteinhalt nach Zeilenendennormalisierung gegen HEAD verglichen: Manifest/HTML/CSS, Remotecontroller, Parser/Encoder/IDB/Repository/Logoloader unverändert. `initialize`, `startVideo`, `play` sowie `back`, `activate`, `setPlaying`, `zap`, `info`, `seek`, `toggle` unverändert. |
| Native Hostlayouts mit installiertem Edge | PASS bei 1920×1080 und 1280×720, keine Bodyüberläufe, alle 9 Settings-Fokusziele sichtbar, globale Pools unter 80/48. |
| GitHub Actions | Testkommando um die neue Datei ergänzt. Lokale Workflow-Kommandos geprüft; **kein neuer Remote-CI-Lauf** ohne Commit/Push. Kein separater lokaler YAML-Schemaparser verfügbar; bestehende Workflowstruktur bis auf die Testdateiliste unverändert. |

Edge-Geometrie nach letzter VirtualList-Korrektur: 1920×1080 Hauptlisten 22/22,
mit Overlays 43 Sender-/43 Gruppenzeilen; 1280×720 Hauptlisten 15/15, mit Overlays
30/30. Dies sind tatsächliche Hostbrowser-Layoutmessungen der isolierten synthetischen
Layoutseite, nicht der privaten App-Konfiguration oder des Fernsehers.

Neue Prüfungsmatrix über tatsächliche Remote-Handler:

- 0/1/99/100/101/134/971/1000/10000 Einträge vollständig vor/zurück, erste/letzte
  Position, kein Wrap, Auslassen, Duplikat oder unbeabsichtigter Wiedergabestart.
- 49/50/51 Gruppen, zusätzliche tiefe Gruppenposition/Scrollrestauration und
  Gruppe 50→51 im Vollbildoverlay; Gruppenfokus allein ändert keine Auswahl.
- OK vor Paging, gehaltene Pfeile/OK, fehlendes keyup und nachlaufende Clicks bei
  verändertem Fokus; erneute bewusste Aktivierung bleibt möglich.
- Vorladen ab Randnähe, identischer Demand nur ein Read, 1000 Repeat-Ereignisse
  während verzögertem Read ohne Requestflut; zwei globale Readslots und Cachegrenzen.
- Gegenrichtung während ausstehendem Randread: sofortige Bewegung im alten Fenster,
  kein später Fokuswechsel auf eine inzwischen unerwünschte Folgeseite; beide
  gezielten Tests vor der Korrektur FAIL (99 statt 98), danach 2/2 PASS.
- Fehler vor/zurück, Anker-/Fokus-/Scrollerhalt und ausdrücklicher Remote-Retry;
  späte Daten nach Gruppen-/Such-/Generationswechsel, Sync und Modalgrenzen.
- Sparse Suchfenster, kooperative Fortsetzung und Abbruch durch neue Suche,
  bestehende Treffer am terminalen Rand; lokale Medien, Session/Xtream/Episoden.
- Modell mit optionalen asynchronen Scrollereignissen zusätzlich zum bestehenden
  Standardmodell. Kein Ersatz für tatsächliches Chromium-M56-Scrollverhalten.

Gesamtkommando:

```powershell
node --test --test-reporter=tap --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js tests/navigation-paging.test.js
```

Die bisherigen Maßstabstests mit 2000/10000/50000/75000/100000/200000 synthetischen
Einträgen bleiben enthalten. Modellzeiten, Node-Heap und rein geometrische
Edge-Hostlayouts sind keine native IndexedDB-, Flash-, TV-RAM-, Decoder-, Paint-
oder Smart-Remote-Messung. Keine neue Behauptung über 5–15 s TV-Startverzögerung.
Die UI-Optimierung schwächt keine Integritätsprüfung ab.

### Synthetische Hostbenchmarks

Windows x64, Node **v26.14.0**, `--expose-gc`, ausschließlich bestehender
synthetischer Generator und abhängigkeitfreie API-/DOM-Modelle. Parser und
Repositoryquellen sind gegenüber dem Checkpoint unverändert. Benchmarks liefen
nacheinander, nicht gleichzeitig miteinander. Keine reproduzierbar isolierte
CPU-/I/O-Umgebung; Zeiten hängen unter anderem von JIT, GC und Hostlast ab.
Kein direkter Beweis einer TV-Beschleunigung oder unveränderter nativer Latenz.

`node --expose-gc scripts/benchmark-playlist.js`: PASS, fünf Wiederholungen mit
einem Warmup je Größe, alternierte alte/neue Reihenfolge, GC außerhalb der Zeiten.
Die asynchrone Parser-/Encoderpipeline ist jeweils ein separater Lauf ohne IDB.
Alle Tabellenzeiten in **ms**, Dezimalpunkt.

| Einträge | Parser Median | Encoder/Validierung Median | Asynchrone Pipeline, Wall-Time |
| ---: | ---: | ---: | ---: |
| 2000 | 7.796 | 9.482 | 180.909 |
| 10000 | 31.869 | 49.631 | 666.313 |
| 50000 | 189.860 | 261.074 | 3417.727 |
| 100000 | 341.138 | 536.365 | 6669.928 |

`node --expose-gc scripts/benchmark-repository.js`: PASS, ein Lauf je Größe,
einschließlich einer bestätigten 10er-Referenzgeneration. Kein nativer IDB-Store.

| Einträge | Import + Validierung | Wiederöffnen + vollständige Prüfung | Gruppen-Seite | Schreibbatches |
| ---: | ---: | ---: | ---: | ---: |
| 2000 | 439.026 | 71.989 | 2.164 | 10 |
| 10000 | 1897.439 | 173.649 | 1.008 | 47 |
| 50000 | 8927.585 | 806.001 | 0.750 | 235 |
| 100000 | 13191.145 | 1807.570 | 1.063 | 467 |

Maximal 215 Records je tatsächlich beobachtetem Schreibbatch, weiterhin ≤250.
Gruppen- und Gruppensuchseite lasen hier 35 bzw. 50 Records, keine ganze Generation.
Vollständige Startprüfung bleibt absichtlich linear. Bei normaler Tastennavigation
innerhalb des vorhandenen Fensters bestätigen die alten 50000er- und neuen
Prefetchtests: vor der Randnähe keine zusätzlichen Cursorreads, danach ein
begrenzt vorgezogener Read, identischer Demand ohne zweiten Cursorlauf. Daraus
folgt keine Garantie für native Cursor-/Flashzeiten oder fremde Playlistinhalte.

Rohresultate dieser lokalen Ausführung liegen ausschließlich unter
`$env:TEMP\streamx-2a-parser.json`, `$env:TEMP\streamx-2a-repository.json` sowie dem
separaten Startup-Modellresultat; keine bestehenden Messdateien wurden überschrieben
oder private Daten kopiert. Reproduzierbar über die genannten Skripte und Generatoren.

`node --expose-gc scripts/benchmark-offline-app.js`: PASS, auf dem endgültigen
Quellstand erneut ausgeführt, Quell-SHA256 gegen die aktuellen öffentlichen Dateien
geprüft. Ein Lauf je Größe nach synthetischem Seed, GC außerhalb der Messung,
einschließlich VM-Auswertung, voller Startprüfung und begrenzter Ansicht.
Der erste Senderknoten ist kein Nachweis von Paint/TV-Bedienbereitschaft.

| Einträge | Lokaler Katalog bereit | Erster Senderknoten | Idle einschließlich Wartung | Playlistrequests | Vollmaterialisierte State-Einträge |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2000 | 86.107 | 280.019 | 306.991 | 0 | 0 |
| 10000 | 190.516 | 194.645 | 226.564 | 0 | 0 |
| 50000 | 826.931 | 832.238 | 862.017 | 0 | 0 |
| 100000 | 1478.224 | 1483.651 | 1516.656 | 0 | 0 |

Jeweils 16 Sender- und 16 Gruppenbuttons im DOM-Modell. Heap-Snapshots nach Start:
19.497 / 49.223 / 123.129 / 222.199 MiB; sie enthalten den vollständigen synthetischen
IDB-Modellbestand und Node/VM, sind weder echte Spitzenwerte noch Produktions-/TV-RAM.
Resultat: `$env:TEMP\streamx-2a-startup-final.json`. Kein nativer Quota-/Flashnachweis.
Die absolute Testlaufzeit vor/nach Änderung ist wegen unterschiedlicher Fallzahl
und Hostlast kein zulässiger Geschwindigkeitsvergleich. Die Navigationskorrektur
wird durch Inhalte, Identitäten, Request-/DOM-/Cachegrenzen und Fehlerverhalten
abgenommen; ein reales Latenz-/Startzeitversprechen wird daraus nicht abgeleitet.

## 5. Gemeinsame Prüfung und spätere TV-Abnahme

Vor 2B stoppen. Zunächst Quelländerungen, Budgets und Testergebnisse gemeinsam
prüfen. Ein signiertes Update/WGT und jede Geräteaktion brauchen einen späteren
eigenständigen Auftrag. Keine Deinstallation, Datenlöschung oder erzwungene Sync.

Nach gesonderter Freigabe auf Samsung GQ55Q8FNG/Tizen 4.0 mit vorhandenen Daten:

1. Update mit gleichen App-/Package-/Widget-/DB-Identitäten; gespeicherter Katalog
   bleibt vorhanden. Offline in Live TV starten, kein Playlistdownload.
2. Bekannte 134er-Gruppe bewusst per OK wählen. Ohne weiteres OK: Rechts zur Liste,
   einzeln und gehalten Down über **99 → 100 → 101 → 134**, wieder zurück.
   Ersten/letzten Eintrag prüfen, kein Wrap, keine Lücke/Duplikate oder verlorener
   Fokus. Schnelle und langsame Wiederholung, sofort sowie mit Abstand nach OK.
3. Weiter/Zurück-Fallback am Rand fokussieren und bewusst mit OK bedienen; weder
   gehaltenes OK noch nachlaufender Click darf einen Sender unabsichtlich starten.
4. Falls vorhanden >50 echte Gruppen: 49 → 50 → 51 und zurück; Gruppe bestätigen,
   lange Senderliste nutzen, Links zur selben Gruppenposition zurückkehren.
5. Filme, Serien/angebotene Episoden, Suche einschließlich leerer Suchabschnitte
   und Xtream nur im tatsächlich verfügbaren Umfang prüfen, keine privaten Daten
   exportieren. Keine künstliche Sammelgruppe erzeugen.
6. Laufende Wiedergabe: Listen-/Gruppenoverlays über Fenstergrenzen durchlaufen;
   allein Paging darf Quelle und Wiedergabe nicht neu starten. Bestehende, separat
   bekannte Video-/Back-/4K-Probleme nicht als durch 2A behoben bewerten.
7. Schnell Gruppe/Suche/Bereich wechseln, während Daten nachgeladen werden;
   ausschließlich neueste Absicht sichtbar. Settings während Nachladen öffnen:
   Fokus bleibt im Dialog. Wenn ein sicher reproduzierbarer Readfehler verfügbar
   ist, alten Fokus/Retry prüfen; keinen Speicher absichtlich erschöpfen.
8. Lange Navigation mit Messansicht begleiten: begrenzte DOM-/Logo-/Abfragebudgets,
   kein stetiges Wachstum. Reale Latenzen/abweichende Ereignisse getrennt erfassen;
   private Namen/URLs/IDs nicht protokollieren.

Offen bleiben insbesondere native Eventfolge/Fokus/Scrollen und Latenz auf dem TV,
nativer Ressourcenverbrauch sowie die bereits akzeptierten Quota-/Crash-Nachweise.
Die hier erfolgreichen Hostmodelle sind kein Geräte-PASS. Phase 2B–2F, Bootstrap-
Korrektur, Codec-/Enginewechsel, VOD-Steuerung und Vollbildrand bleiben unbegonnen.

Rückrollpunkt ist der genannte Quellcommit vor dieser Änderung. Nur zusammengehörige
UI-Quelländerungen zurücknehmen, Persistenz unangetastet lassen; jetzt keinerlei
Git-Rückrollaktion. Ein späterer TV-Forward-Rollback benötigt gesonderte Freigabe,
gleiche Identitäten/Autor und eine geeignete höhere Paketversion statt angenommener
Downgrade-Unterstützung.
