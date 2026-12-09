# Unabhängiges Review Phase 2A — Navigation und Paging

Stand: 09.12.2026. **Empfehlung: NO-GO für den aktuellen TV-Testkandidaten.**

Die ursprüngliche 100er-Blockade ist im Hostmodell korrigiert, und die vorhandene
Suite besteht erneut mit **337/337 Tests**. Zusätzliche, getrennt entworfene
Review-Szenarien weisen trotzdem **drei P1-, drei P2- und einen P3-Befund** nach.
Zwei der P1-Probleme sind Regressionen gegenüber dem Rückrollpunkt. Die grünen
337 Tests decken die entscheidenden Fehlerkombinationen nicht ab.

Keine Produktivkorrektur in diesem Auftrag. Im Repository wurde ausschließlich
dieser Reviewbericht neu angelegt. Kein Build/WGT, Commit, Push, TV-Befehl oder
Beginn von Phase 2B. Die Empfehlung betrifft den geprüften lokalen Quellstand,
nicht die bereits installierte Version oder einen nachgebesserten Kandidaten.

## 1. Umfang und unabhängige Vorgehensweise

Gelesen: `AGENTS.md`, Performance-Plan, vollständiger Phase-2-Implementierungsplan
einschließlich Ergänzung 09.12.2026 und vollständiger Phase-2A-Navigationsbericht.
Vergleichspunkt und unveränderter HEAD:
`2614eba6c76b5f6514583f28a5c3c1d43f68a017`, Branch `ui-redesign`.

Tatsächliche lokale Änderungen gegenüber diesem Commit:

| Datei | Reviewumfang |
| --- | --- |
| `app.js` | Gesamter Diff; Paging-/Fokus-/Fehlerzustände, Sessionpfad, Sync-Prepare/Commit und Playeradapter im Zusammenhang geprüft. |
| `js/list-data.js` | Gesamter Diff und Adapter: Budget, Queue, Cache, Epochen, geteilte Antworten, Prefetch. |
| `js/virtual-list.js` | Gesamter Diff und Pool-/Scroll-/Fokusmechanik. |
| `js/playback-ui.js` | Gesamter Diff mit Overlayzustand, Reads, Ziel-/Generationswechseln und Wiedergabeaktionen. |
| `tests/helpers/app-model.js` | Idle-Hook, optionales Scrollmodell, Event-/Fokus-/Videosemantik. |
| `tests/navigation-paging.test.js` | Vollständige neue, bislang unversionierte Testdatei, insgesamt 41 Fälle. |
| `.github/workflows/validate.yml` | Änderung des Testkommandos; übrige Workflowstruktur unverändert. |
| `README.md` | Gesamter Diff einschließlich Bedien- und Ressourcenversprechen. |
| `docs/PHASE-2A-NAVIGATION-REPORT.md` | Vollständiger bislang unversionierter Implementierungsbericht; Angaben mit Code und neuen Läufen abgeglichen. |

Die neun Dateien wurden vor/nach diesem Review per SHA256 verglichen. Vorhandenes
unversioniertes `.vscode/` bleibt außerhalb der Produktivänderung und wurde nicht
inhaltlich gelesen. Private Konfiguration, echte Playlists, URLs/Zugangsdaten,
Zertifikate und Signaturprofile wurden nicht geöffnet.

Die 337 Tests wurden in einem neuen Prozess erneut ausgeführt. Daneben wurden
sieben neue Verhaltensszenarien am aktuellen Stand und an den vier UI-Modulen aus
`git show 2614eba:<datei>` ausgeführt. Die alten Module wurden ausschließlich im
Arbeitsspeicher in das bestehende Hostmodell geladen, ohne Arbeitsbaumänderung.
Für dessen neuen Idle-Hook erhielt die alte App nur eine Reviewvariable
`pagingTimer=null`; keine Navigation wurde darin verändert. Ein achtes Szenario
prüfte zusätzlich einen Zugriff außerhalb des neuen Readgates.

Diese Zusatzprüfungen verwenden synthetische Kataloge, echte App-/Remote-/DOM-Handler
und gezielt verzögerte bzw. fehlgeschlagene Modellantworten. Keine direkten
`release`-/Pagingfunktionsaufrufe ersetzen die Navigation. Startfokus wird wie in
den vorhandenen Tests gesetzt. Die kritischen Fokuswechsel wurden zusätzlich
ausschließlich mit Steuerkreuz/OK reproduziert. Das ist eine neue Prüfung der
Softwareabläufe, **kein unabhängiger Browser-/TV- oder nativer IDB-Nachweis**.

## 2. Prioritäten und Ergebnisübersicht

P0: unmittelbar kritischer Datenverlust/Sicherheitsfehler oder breiter Totalausfall.
P1: wesentlicher Funktions-/Zustandsfehler, vor Kandidatenfreigabe beheben.
P2: begrenzter Funktionsfehler oder relevantes Last-/Robustheitsrisiko.
P3: geringe Auswirkung, insbesondere Test-/Dokumentationspräzision.

| ID | Priorität | Befund | Einordnung gegenüber 2614eba |
| --- | --- | --- | --- |
| R1 | **P1** | Nach erfolgreichem Sync bleiben entfernte Sender im Overlay aktivierbar. | Neue Regression. |
| R2 | **P1** | Verspäteter Seitenfehler zieht Fokus aus offenen Settings; nächstes OK startet einen Sender. | Neue Regression. |
| R3 | **P1** | Erfolgreiche Overlayantwort überschreibt inzwischen gewählten Headerfokus; nächstes OK retunt. | Bereits vorhanden, im bearbeiteten 2A-Pagingpfad nicht behoben. |
| R4 | **P2** | Rechts auf erster/letzter Gruppe eines Fensters führt zum Pager statt zur Senderliste. | Neue Regression. |
| R5 | **P2** | Neue Readqueue unbeschränkt; ein UI-Lookup umgeht zusätzlich das Gate. | Neues Gate begrenzt aktive Slots, löst alte Lastprobleme aber nicht vollständig. |
| R6 | **P2** | Retry einer fehlgeschlagenen Rückwärtsbewegung springt auf Sequenz 0 statt 99. | Neuer Verlust der ursprünglichen Fokusabsicht. |
| R7 | **P3** | Einzelne Testtitel behaupten mehr Kombinationsabdeckung als tatsächlich geprüft. | Neue Test-/Dokumentationsunschärfe. |

**Kein P0 nachgewiesen.** Keine neue Schemaänderung, Datenbanklöschung,
Katalog-/URL-Commitkorruption oder Zugangsdatenoffenlegung festgestellt. Das ist
keine Garantie für nicht ausgeführte native Crash-/Quota-/Gerätetests.

## 3. P1-Befunde

### R1 — Alte Overlaygeneration wird nach Entfernen einer Gruppe weiter angezeigt

**Stellen:** `js/playback-ui.js:29`, `:36`, `:99`; Aufruf nach Commit
`app.js:193–198`, neue generationsgebundene Abfrage `app.js:366–368`.

Die neue Leerfensterbehandlung greift für *jeden* terminalen leeren Read, sobald
alte Rows/Groups vorhanden sind. Sie unterscheidet einen Randread derselben Liste
nicht von `senders()`/`refresh()` nach einem Katalogwechsel. Bei leerem Ergebnis
werden alte Rows und deren DOM-Bindungen nicht ersetzt.

Reproduktion: 134 synthetische Live-Einträge in Gruppe A importieren; Sender
spielen, Senderoverlay öffnen. Manuell einen erfolgreichen Katalog mit zehn
Einträgen ausschließlich in Gruppe B synchronisieren. Die neue Abfrage von A
liefert korrekt leer/`done:true`. **Erwartet:** keine alten A-Sender im Overlay;
definierter leerer Zustand oder neue gültige Gruppenauswahl, bei weiterlaufendem
bereits gewähltem Video. **Tatsächlich:** 100 alte Overlayrecords behalten,
davon 16 sichtbare Buttons mit alter `catalogId`; die neue Generation ist bereits
aktiv. Die Buttons bleiben aktivierbar. Bei 2614eba: null alte Rows/Buttons.

Das kanonische Katalog-/URL-Paar war in beiden Läufen korrekt, und Video-`playCalls`
blieb 1. Der Fehler ist ein **UI-Generationsfehler**, keine nachgewiesene
Beschädigung von IndexedDB. Den einzelnen bereits spielenden Deskriptor zu erhalten
rechtfertigt keine weiter auswählbare komplette alte Senderseite.

**Korrekturrichtung:** Aufbewahrung terminaler Leerfenster ausschließlich für einen
ausdrücklichen Randread desselben vollständigen Kontextes zulassen. Generation,
Medientyp, Gruppe und Öffnungs-/Refreshabsicht abgleichen. Nach Refresh fehlende
Gruppe/ungültigen Anker kontrolliert behandeln, alte Bindungen entfernen.

**Abnahme:** Gruppe entfernen, Gruppe stark verkleinern und kompletten Medientyp
entfernen, jeweils mit offenem Sender-/Gruppenoverlay. Kein auswählbarer alter
Datensatz nach Commit; kanonisches Paar korrekt; laufendes Video wird nicht durch
UI-Reconciliation neu gestartet. Alle Fälle über tatsächliche Handler prüfen.

### R2 — Fehlerantwort stellt einen überholten Fokus hinter dem Dialog wieder her

**Stellen:** `app.js:127`, `app.js:54–65` (insbesondere `:57`);
Folgeaktivierung über `app.js:382` und unveränderten Remotecontroller.

Im Fehlerzweig wird `restoreFocus(failed.focus)` mit dem Fokus beim Readstart
ausgeführt. Anders als beim Erfolgsabschluss wird die inzwischen übergeordnete
Dialogansicht nicht berücksichtigt. `restoreFocus` prüft zuerst die *gespeicherte*
Zeile, statt den nun aktuellen Dialogfokus zu schützen.

Reproduktion: am hundertsten Eintrag Weiter-Read verzögern. Mit Rechts zum Pager,
Rechts zur Suche, Oben zum Suchbereich, Rechts zu PLAYLIST, OK die Einstellungen
öffnen. Erst danach den Read mit festem `REPO_READ_FAILED` beantworten.
**Erwartet:** Fokus bleibt `playlist-url`. **Tatsächlich:** Dialog weiterhin offen,
Fokus zurück auf Senderzeile; ein anschließendes bewusstes OK startet diese
Wiedergabe (`playCalls` 0→1), obwohl der Benutzer im Dialog arbeitet.
Bei 2614eba blieb Fokus im Eingabefeld und `playCalls` bei 0.

**Korrekturrichtung:** Fehlerabschluss muss aktuelle Modal-/Fokuspriorität beachten.
Alte Zeilenposition nur bei unverändertem Fokusbesitz restaurieren. Zusätzlich
keine Bestätigung eines Controls hinter dem aktiven Modal zulassen. Kein Ändern
der Speicherseite oder des Player-Lebenszyklus erforderlich.

**Abnahme:** Erfolg **und** Fehler nach Settingsöffnung bzw. bewusstem Verlassen
der Liste; nächstes OK darf keinen Hintergrundsender aktivieren. Dasselbe mit
Error-Dialog und aktiver Vollbildansicht prüfen. Aktueller Dialog gewinnt vor
gespeicherter Zeilenabsicht.

### R3 — Erfolgreicher Overlayread stiehlt Headerfokus und verändert das OK-Ziel

**Stellen:** `js/playback-ui.js:30–33`, Headernavigation `:84–85`, Paging `:74–76`.

Die Antwort prüft `foreground()` gegen offene Modals, aber nicht, ob der Benutzer
innerhalb des Overlays inzwischen bewusst Header-/Pagercontrols fokussiert hat.
Bei Erfolg wird die erste/letzte Zeile ungeachtet dieser neuen Fokusabsicht
fokussiert. Ein Kontext-/Revisionstoken allein erkennt diese Bewegung nicht.

Reproduktion: Live-Sender abspielen, Senderoverlay bis zur Grenze 100 navigieren,
Weiter-Read verzögern. Rechts zum Overlaypager, Unten auf Schließen, Rechts zu
`overlay-settings`. Antwort zustellen. **Erwartet:** Einstellungenbutton bleibt
fokussiert. **Tatsächlich:** Fokus auf neue Senderzeile. Nächstes OK öffnet keine
Settings, sondern spielt den neuen Sender (`playCalls` 1→2).

Auch an 2614eba reproduzierbar; dort stand Fokus bei Readbeginn bereits auf
Schließen, von wo Rechts ebenfalls zu Settings führte. Dies ist **keine neu
eingeführte Regression**, aber ein offener Fehler des ausdrücklich bearbeiteten
asynchronen Navigationspfades und des Schutzes laufender Wiedergabe.

**Korrekturrichtung:** Fokusbesitz/-revision unabhängig vom Datenkontext führen.
Rows dürfen aktualisiert werden, ein inzwischen fokussiertes gültiges Control
muss aber erhalten bleiben. Automatischer Randfokus nur bei noch gültiger
Zeilenabsicht; keine Header-/Dialogaktion implizit durch Retune ersetzen.

**Abnahme:** verzögerter Erfolg/Fehler mit Fokuswechsel zu Schließen, Settings,
Vor/Zurück; nächstes OK aktiviert genau das sichtbare bewusst gewählte Control.
Video-Spies müssen unbeabsichtigtes `src/load/play/pause` ausschließen.

## 4. P2-/P3-Befunde

### R4 — Gruppenrand überschreibt die Rechts-zur-Senderliste-Regel (P2)

**Stelle:** `app.js:331–332`.

Die generische Rand-/Fallbackregel gilt auch für `kind==='group'`. Bei 51 Gruppen
zur 51. Gruppe navigieren und bestätigen; sie liegt als Index 0 im zweiten Fenster.
Rechts fokussiert nun `groups-prev`, weil dieser aktiviert ist. Erwartet ist gemäß
Remotevertrag die aktuelle Senderliste. An 2614eba führt dieselbe Aktion zum Item.
Die letzte Gruppe eines nichtterminalen Fensters ist entsprechend betroffen.

**Korrektur/Abnahme:** Fallbackpager erreichbar halten, ohne die feste Bedeutung
von Rechts in der Gruppenliste zu überschreiben. Erste/letzte Gruppe beider
Fenster, vor und nach OK sowie nach einem Fehler, mit ausschließlich Core-Tasten
prüfen. Ein klar dokumentierter, konsistenter separater Pagerpfad ist nötig.

### R5 — Aktive Readslots sind begrenzt, Warteschlange und Zugriffswege nicht (P2)

**Stellen:** `js/list-data.js:5–7`, `:13`, `:31`; `js/playback-ui.js:62–70`,
`:81`, `:90`; `app.js:379` und direkter Lookup `app.js:163`.

`queue.push()` besitzt weder Kapazitätsgrenze noch Kontextabbruch oder Ersetzung
überholter Requests. Der Infopfad kann wiederholt `getPosition` anfordern; dessen
späte Antworten werden zwar visuell verworfen, queued Jobs bleiben bestehen.
Bei zwei verzögerten Positionsantworten erzeugen 80 gehaltene Rechts-Ereignisse
(Info öffnen/schließen) **2 gestartete Requests + 38 Queuejobs**. Mehr Ereignisse
können die Queue weiter wachsen lassen. Die vorhandenen Bounds-Assertions prüfen
`active/peak<=2`, nicht diesen Rückstau. Tatsächlicher TV-RAM-Verbrauch unbekannt.

An 2614eba wurden 40 Positionsrequests ohne dieses Gate gestartet. Die aktive
Parallelität wurde also verbessert; das alte Überlastproblem wurde nur teilweise
gelöst und in eine neue unbeschränkte Warteschlange verschoben.

Zusätzlich nutzt `leavePlayback` weiterhin direkt `repository.getById`. Ein
weiteres Remote-Szenario spielte Sequenz 100 außerhalb des Hauptfensters ab,
hielt einen Info- und einen Overlayread offen und ging zweimal zurück. Dabei
startete **ein weiterer UI-Lookup bei zwei bereits belegten Gate-Slots**, am Gate
vorbei. `stats().reads.active<=2` beweist deshalb keine globale Höchstzahl.
Das misst API-Anforderungen, keine gleichzeitig aktiven nativen IDB-Transaktionen.

**Korrektur/Abnahme:** sämtliche relevanten UI-Lookups durch denselben Scheduler;
begrenzte, kontextgebundene Queue mit Ersetzung/Verwerfen überholter Bedürfnisse.
Info-/Positionsreads serialisieren oder deduplizieren. Viele gehaltene Tasten,
Kontextwechsel und ausbleibende Antworten prüfen; Anzahl aktiver **und wartender**
Requests muss konstant begrenzt bleiben. Back/Settings/Sync dürfen nicht hinter
beliebig vielen überholten Infojobs warten.

### R6 — Rückwärts-Retry verliert die letzte Zeilenposition (P2)

**Stellen:** `app.js:127`, `:285–288`, `:293–305`, `:321`; Fallback
`app.js:60–64`, neue Fensterposition `js/virtual-list.js:27–32`.

Reproduktion: 134 Einträge, nach Sequenz 100 navigieren; den automatischen Up-Read
mit `REPO_READ_FAILED` beantworten. Fokus bleibt zunächst korrekt bei 100. Rechts
erreicht `page-prev`, dann erfolgreiches OK-Retry. **Erwartet:** Sequenz 99, wie
beim ursprünglichen automatischen Schritt. **Tatsächlich:** Sequenz 0.

Der Fehlerzweig löscht `pendingFocus`; der manuelle Pagerhandler rekonstruiert die
ursprüngliche letzte-Zeile-Absicht nicht. Der nun deaktivierte Vorher-Button führt
über generische Fokusrestauration zum ersten neuen Button. Im Overlay funktioniert
der vorhandene reverse Retry dagegen. Am Checkpoint blieb die alte Randabsicht
erhalten; nach erzwungenem Fokus auf den damals per Remote nicht erreichten
Vorher-Button landete dessen Retry auf 99. Diese Baseline-Fokussetzung ist kein
Nachweis einer damals funktionierenden natürlichen Remote-Retryroute.

**Korrektur/Abnahme:** Retry der gescheiterten Randbewegung von einem allgemeinen
manuellen Seitensprung unterscheiden. Richtung und logisches Ziel erhalten;
99↔100 mit Fehler/Retry sowie größere Mehrseitenfälle ohne 100er-Fokussprung prüfen.

### R7 — Testnamen überschätzen die geprüfte Kombination (P3)

**Stellen:** `tests/navigation-paging.test.js:81–91`.

Der Testtitel „settings or fullscreen“ führt nur den erfolgreichen Settingsfall
aus, weder Vollbild noch die Fehlerantwort aus R2. Der Testtitel zu „retains
playback/URL pair“ startet in diesem Fall keine Wiedergabe; er prüft Katalog/URL
und Prefetch, keine Player-Spies. Andere bestehende Tests decken allgemeine
Vollbild-/Syncfälle ab, aber nicht automatisch diese verzögerten Kombinationen.

**Abnahme:** Titel auf tatsächlichen Umfang korrigieren oder die versprochenen
Zweige ausdrücklich ergänzen. Kriterien als Kombination aus Datenkontext,
aktuellem Fokusbesitz, Fehler/Erfolg und Playerzustand festhalten. Keine bisherigen
337 Tests abschwächen oder umdefinieren, um neue Regressionsfälle grün zu machen.

## 5. Abgleich aller zwölf Reviewbereiche

| Bereich | Bewertung |
| --- | --- |
| 1. Fehlerursache/Aktionsroute | Im Modell unabhängig bestätigt: Gruppen-OK plus schnelle 100 Schritte ergibt lokal Sequenz 100, am Checkpoint 99. Direkte `navigatePage`-Route umgeht den internen Clickkonflikt; Clickguard selbst unverändert. Genaue TV-Ereignisfolge weiterhin nicht bewiesen. |
| 2. 100 Einträge/50 Gruppen | Übliche Grenzen und lange Durchläufe grün. R4 verletzt die anschließende Gruppen-Rechts-Regel. |
| 3. Vorwärts/Rückwärts | Inhalte/Identitäten in den normalen neuen Tests erhalten; Sparse-Scans und Gegenrichtung abgedeckt. R6 betrifft Rückwärts-Retry, nicht eine IDB-Datenlücke. |
| 4. Races/späte Callbacks | Owner-/Revisions-/Epochenprüfung und Envelope-Trennung sind sinnvoll. Sie lösen nicht R1s Aufbewahrung alter Daten oder R2/R3s Fokusbesitz. |
| 5. Fokus/schnelle Remote | Guard schützt gegen unterscheidbare OK-Wiederholungen. Neue bewusste OKs nach verschobenem Fokus treffen durch R2/R3 trotzdem das falsche Ziel; R4/R6 zusätzliche Navigationseffekte. |
| 6. Speicher/DOM/Prefetch | Poollimits 40/24 pro Liste, 80/48 gemountet, Cache 300 Entries/50 Gruppen und ein Prefetch im gemeinsamen Adapter im Code nachvollziehbar. Kein lokaler Gesamtkatalogarray beim Start. R5 verhindert eine globale Aussage über alle Readressourcen. Native RAM-/Bildcachegröße nicht bewiesen; volle Sessionarrays bleiben bekannte Grenze. |
| 7. Fehler/Retry | Daten bleiben bei Readfehler im üblichen Seitenfall erhalten; expliziter Retry vorhanden. R2: überholter Fehlerfokus, R6: falsche Retryposition. |
| 8. Laufende Wiedergabe | Keine neue Engine oder allgemeines Neuladen durch Paging. Der erste Sync-Repro ließ laufendes Video unverändert. R2/R3 können durch falsch gerichtetes folgendes OK dennoch eine ungewollte Wiedergabe starten/wechseln. |
| 9. IDB/Katalogwechsel | Schema, Driver, Repository und atomarer URL-Commit unverändert; kanonisches Paar in R1 korrekt. UI-Generationswechsel bleibt durch R1 unzureichend. Keine native Crash-/Quota-Garantie aus Hosttests. |
| 10. Tizen 4.0/ES5 | Alle 12 Produktionsmodule ES5-grün; keine neue moderne CSS-/Browser-API, Abhängigkeit oder Berechtigung. Manifest/IDs unverändert. Node/Edge beweisen M56-Event-, Medien- oder Flashverhalten nicht. |
| 11. Aussagekraft 337 Tests | Erneut vollständig grün, sinnvoller breiter Regressionsschutz. Die zusätzlich reproduzierten Mängel widerlegen Vollständigkeit; insbesondere Mischfälle und Queuewachstum fehlen. R7 präzisiert irreführende Titel. |
| 12. Regressionen | R1, R2, R4 neu gegenüber 2614eba; R6 neue Fokusabsichtsregression mit oben erklärter Baselineeinschränkung. R3 und das Lastproblem hinter R5 bereits vorhanden. Backend-/Parser-/Startverträge unverändert, Phase 2B nicht vorgezogen. |

## 6. Tatsächlich erneut ausgeführte Prüfungen

Umgebung: Windows/PowerShell 5.1, vorhandenes Node v26.14.0, Python 3.15.2 und
installierter Edge. Keine Installation oder Änderung von Sicherheitsrichtlinien.

| Prüfung | Unabhängiges Ergebnis |
| --- | --- |
| Gesamtsuite, zehn Testdateien | **337/337 PASS**, 0 Fehler/Skips/Abbrüche, **186759.0893 ms**. |
| Vier bisherige Zusatzprüfungen | **4/4 PASS**, 707.6368 ms; keine vier zusätzlichen unterschiedlichen Fälle zur 337er-Zählung. |
| Sieben neue Differenzszenarien | Aktueller Stand: eine positive Ursachenkontrolle, sechs Soll/Ist-Abweichungen. Jeweils zusätzlich gegen alte UI-Module geprüft; wiederholt reproduziert. |
| Achter Zusatzfall Readgate-Bypass | Bei zwei belegten Slots ein Lookup außerhalb des Gates gestartet. |
| JavaScript-Syntax | **33/33 PASS** im öffentlichen Validierungssatz. |
| Produktions-ES5-Grammatik | **12/12 PASS**. |
| XML/Manifest | PASS: Version 1.2.0, `StrmX2026A.StreamX`, `StrmX2026A`, Widget `http://streamx.local/streamx`, Tizen 4.0 unverändert. |
| Offline-Struktur/Datenschutz/Modulfolge | PASS (`node scripts/validate-offline.js`). |
| Python-Struktur | PASS (`scripts/validate-project.py` mit vorhandenem Python). |
| Release-Positivliste | PASS (`node scripts/prepare-release.js --check`): 15 öffentliche Dateien + privater Slot; keine privaten Daten gelesen, kein Releaseverzeichnis erstellt. |
| Drei bestehende Benchmarks | Parser, Repository und Offline-App jeweils PASS, nacheinander wiederholt. Assertions grün, keine neue native Performancebehauptung. |
| Isolierte Hostlayouts | PASS bei 1920×1080 und 1280×720. Kein Bodyoverflow, Settings 9/9 sichtbar, globale Zeilenpools 43/43 bzw. 30/30. |
| Git-/Dateiprüfung | `git diff --check` PASS; bereits vorhandene Zeilenendenhinweise sind keine Whitespacefehler. Vorhandene neun Reviewdateien per SHA256 unverändert. |
| GitHub Actions | Kommando enthält neue Testdatei. Keine neue Remote-CI ausgeführt, weil kein Commit/Push. Kein lokaler YAML-Schemaparser; Änderung auf Testdateiliste begrenzt. |

Gesamtkommando:

```powershell
node --test --test-reporter=tap --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js tests/navigation-paging.test.js
```

Weitere Kommandos: `node --expose-internals scripts/check-es5.js`, `node --check`
für öffentliche JS-Dateien, die oben genannten Validatoren, die drei bestehenden
`node --expose-gc scripts/benchmark-*.js` sowie
`node scripts/check-layout.js '<vorhandener Edge-Pfad>'`. Letzteres lädt eine
synthetische Layoutseite und keinen privaten App-/Playlistkonfigurationsinhalt.

### Beweismittel der zusätzlichen Szenarien

Die folgenden Ergebnisse stammen aus dem letzten zusätzlich vollständig über
Steuerkreuz/OK geführten Fokus-Reproduktionslauf. Sequenzen sind nullbasiert.
Alle Namen und URLs der Fixtures sind erfunden und nutzen die reservierte
`.invalid`-Domain; keine realen Sender oder privaten Daten.

| Szenario | Lokal | 2614eba |
| --- | --- | --- |
| `guarded-boundary` | Nach OK/Pfeilen Sequenz **100** | **99** |
| `error-after-settings` | Vorher `playlist-url`, nach Fehler Item; nächstes OK **1 playCall** | Fokus `playlist-url`, **0 playCalls** |
| `overlay-removed-group-sync` | Neue Generation/Paar korrekt, **100 alte Overlayrecords / 16 sichtbare alte Buttons**, Video 1 playCall | **0 alte Overlayrecords / Buttons**, Video 1 playCall |
| `group-right-at-page-edge` | **groups-prev** statt Item | Item |
| `overlay-header-focus-during-read` | Settingsfokus → Item; nächstes OK **2 playCalls**, kein Settingsdialog | Dasselbe, also vorhandener Fehler |
| `info-read-queue` | 80 Rechtsereignisse: **2 gestartet + 38 wartend** | 40 gestartet, kein gemeinsames Gate |
| `main-reverse-error-retry` | Vorher-Pager erreicht; Ergebnis **0 statt 99** | Normalroute führt zur Suche; nach expliziter Pager-Fokussetzung Ergebnis 99 |

Die Ergebnisse wurden zuerst als neue Szenarien entworfen, nicht aus vorhandenen
Implementierungs-Assertions abgeleitet. Reproduktion lokal über das temporäre
Skript `$env:TEMP\streamx-2a-review-cases.js` aus dem Repository-CWD:

```powershell
node (Join-Path $env:TEMP 'streamx-2a-review-cases.js')
```

Ausgaben: `$env:TEMP\streamx-2a-review-cases-remote.jsonl`; vorherige Wiederholungen
unter `streamx-2a-review-cases*.jsonl`. Das Skript ist temporäre Reviewhilfe, kein
neues Repository-/Releasewerkzeug. Die Schritte und Sollwerte stehen je Befund
oben und müssen bei einer Korrektur als dauerhafte Regressionstests ergänzt
werden; die temporäre Datei allein ist kein dauerhaft verfügbares CI-Artefakt.
Weitere lokale Artefakte: `streamx-2a-independent-review.tap`,
`streamx-2a-review-extra.tap`, `streamx-2a-review-layout.log`,
`streamx-2a-review-benchmark-*.json` unter `$env:TEMP`.

### Grenzen der Testaussagen

Das IDB-Modell serialisiert Transaktionen konservativ über eine globale Queue,
klont Records und simuliert Auto-Commit/Abort. Es bildet keine echte native
Readonly-Parallelität, Flashlatenz, Quota, Crash-Recovery oder TV-Prozesslebensdauer
ab. Deshalb wurden Antworten für diese UI-Reviews absichtlich separat verzögert.

Das DOM-Modell fokussiert programmatisch, prüft keine vollständige CSS-Sichtbarkeit
und besitzt keine echte Browser-Fokus-/IME-/Smart-Remote-Implementierung. Sein
optionales Scrollmodell nutzt Microtasks; native Scrolltasks/Autoscroll/Rendering
können anders verlaufen. `video.play()` ist ein erfolgreicher Modellaufruf, kein
Decoder- oder Medienstart. Die zusätzlichen Befunde sind konkrete Code-/Modell-
Reproduktionen; das genaue Eintreten auf dem tatsächlichen TV bleibt ungetestet.
Bereits auf dem Host nachweisbare Zustands-/Fokusfehler müssen trotzdem vor einer
teuren gemeinsamen Geräteabnahme behoben werden.

## 7. Freigabebedingungen und weitere Vorgehensweise

**NO-GO für den vorliegenden TV-Testkandidaten.** Mindestens R1–R3 müssen vor
Freigabe beseitigt und durch gezielte neue Tests abgesichert werden. R4–R6 sollten
in derselben begrenzten 2A-Korrektur behoben werden, weil sie unmittelbar die
verbindlichen Navigation-/Ressourcen-/Retrykriterien betreffen. R7 präzisieren.
Danach gesamte Suite, Zusatzfälle und statische Prüfungen erneut durchführen und
den konkreten Diff erneut prüfen. Keine alten Tests entfernen oder Erwartungen
zugunsten des fehlerhaften Verhaltens ändern. Dies ist eine Empfehlung für einen
gesonderten Korrekturauftrag, keine hier ausgeführte Implementierung.

Ein späteres GO gilt nur für einen **kontrollierten TV-Test**, nicht als Release-
oder abgeschlossene Geräteabnahme. Dann auf dem tatsächlichen Tizen-4.0-TV:
Update ohne Deinstallation/Neuimport, lokaler Offline-Start und unveränderte Daten;
134er-Gruppe und 99→100→101 samt Rückweg; 50→51 Gruppen samt Rechts/OK; gehaltene
Tasten, Fokus bei verspätetem Erfolg/Fehler und Modalwechsel; manueller Sync mit
offenen Overlays, entfernter/verkleinerter Gruppe und weiterlaufendem Video;
begrenzte Ressourcen und lange Navigation. Private Daten nicht exportieren,
Speicher nicht absichtlich erschöpfen. Fehler-/Recoveryfälle, die nicht real
ausgeführt werden können, bleiben ausdrücklich unbewiesen.

Tizen-4.0-/ES5-Basis, vorhandener Katalog und alle Phase-1-Verträge bleiben auch
bei Korrekturen verbindlich. Version 1.2.0 ist der aktuelle Quellstand; ein späterer
Kandidat wie vorgeschlagen 1.2.1 benötigt gesonderte Vorbereitung/Freigabe. Keine
Playbackengine-, VOD- oder Vollbildrandarbeit aus Phase 2B–2F in diese Korrektur
hineinziehen. Bereits akzeptierte native Crash-/Quota-/Ressourcenlücken werden
durch dieses Review weder bestanden noch neu als Probe-Pflicht eingeführt.

Rückroll-/Vergleichspunkt bleibt `2614eba`. Alle vorhandenen lokalen Änderungen
sind erhalten; kein Reset oder anderer Rückrollbefehl. Ein späterer TV-Rollback
braucht gleiche Identitäten/Autor, kompatible Daten und gegebenenfalls eine höhere
Version; kein angenommener WGT-Downgrade und keine Datenbanklöschung.
