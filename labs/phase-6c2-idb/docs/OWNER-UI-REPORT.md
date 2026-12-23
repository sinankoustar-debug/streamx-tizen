# Separates Owner-UI-Experiment – Hostbericht 2026-12-22

## Nachtrag 2026-12-23: Schutz der Zielmetadaten

Reservierung, jeder Löschbatch, Abschluss sowie Übernahme/Freigabe einer
unterbrochenen Bereinigung prüfen Zielmetadaten und Zustand in der jeweiligen
Kontroll-/Katalogtransaktion. Fehlende, ungültige oder geänderte Metadaten bei
verbliebenen Datensätzen stoppen ohne neue Revision oder Löschung. Die
Metadatenzahl ist an Prüfpunkt, privaten Proof und Reservierung gebunden.
Ein atomar mit dem letzten Löschbatch gesetzter Marker erlaubt den tatsächlich
leeren Zielstore bei Abschluss oder Recovery. Ältere Prüfpunktdatensätze ohne
die neue Anzahl erfordern einen neuen expliziten Prüfpunkt; ältere unklare
Cleanup-Zwischenstände ohne diese Evidenz bleiben gesperrt. Ein unvollständig
geschriebener Kandidat ohne gültige Metadaten kann nicht bereinigt werden.
Keine automatische Reparatur, Migration oder Löschung.

Der native Chromium-Komponententest manipuliert synthetische Zielmetadaten
vor dem ersten und zwischen zwei Batches (fehlend, andere Generation,
ungültig und andere Anzahl). Er vergleicht dabei den vollständigen aktiven und
inaktiven Store sowie den Kontrollstore vor/nach den abgewiesenen Versuchen.
Auch die Reservierung, Abschluss und Recovery/Freigabe lehnen beschädigte
Ziele ab; der leere Zustand nach letztem Commit und der normale Abschluss
werden separat geprüft. Der UI-Test meldet fehlende Zielmetadaten als Fehler,
nicht als Erfolg.

Hostlauf mit echter Chromium-IndexedDB über die Labor-UI, ohne
Prozessneustart und ohne direkte Cleanup-API-Aufrufe des Tests:

| Schritt | Größe / Ergebnis | Hostdauer |
|---|---|---:|
| Ausgangsbestand A | 1 Fixture | – |
| B vorbereiten und voll geprüft publizieren | 50.000 Fixtures | 11.314 ms |
| Prüfpunkt 1 | gespeichert | 26 ms |
| Inaktives Ausgangs-A nach separatem OK bereinigen | 1 Fixture, 1 Batch | 3.312 ms |
| A vorbereiten und voll geprüft publizieren | 50.000 Fixtures | 9.892 ms |
| Prüfpunkt 2 | gespeichert | 26 ms |
| Inaktives B nach frischer aktiver Vollprüfung und separatem OK bereinigen | 50.000 Fixtures, 1.000 Batches | 28.585 ms |
| B erneut vorbereiten und voll geprüft publizieren | 50.000 Fixtures | 9.166 ms |

Alle drei Kandidaten durchliefen die Kandidatenprüfung; der vollständige
aktive A-Store wurde vor/nach der großen Bereinigung bytegleich verglichen.
Nach Reload und explizitem „Owner-Messläufe lesen“ waren die gespeicherten
Messwerte unverändert. Keine Aktion erreichte das 15-Minuten-Limit. Diese
einzelnen Hostzeiten sind keine TV-Messwerte und keine Leistungsfreigabe;
andere Browserprüfungen liefen teilweise parallel.

Ausgeführte Prüfungen (Node 24.22.1, Chromium, synthetisch):

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`: **120/120 PASS**.
- `find tests -type f -name '*.test.js' ! -name 'release-package.test.js' -print0 | xargs -0 node --expose-internals --test --test-concurrency=1`:
  **803/803 PASS**, historische Referenz `370c03b7ff53053d9ec2b7fea79923726c36b881`
  zuvor abgerufen.
- `node --expose-internals --test tests/release-package.test.js labs/phase-6c1-idb-ab/tests/*.test.js`:
  **46/46 PASS**.
- `node labs/phase-6c2-idb/tests/run-browser.js browser.html browser-empty.html browser-cancel.html browser-revision.html browser-ui-metrics.html browser-owner.html browser-owner-cancel.html browser-owner-ui.html browser-owner-lab-cleanup.html`:
  **9/9 PASS**, Remote-Enter PASS; `node labs/phase-6c2-idb/tests/run-browser.js browser-owner-large.html`:
  **PASS**, Ablauf und Zeiten oben. Der erste große Diagnoseversuch benötigte
  noch einen manuellen Refresh; obige Werte stammen aus der wiederholten,
  vollständig automatisierten Fassung.
- `node labs/phase-6c2-idb/tests/run-owner-process-restart.js`:
  **PASS**, 7+14 Assertions, zwei Chromium-Prozesse.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`,
  `node --expose-internals scripts/check-es5.js`,
  `node scripts/prepare-release.js --check`, `node scripts/validate-offline.js`
  und `python3 scripts/validate-project.py`: **PASS**.

Keine Installation, Signierung oder TV-Aktion. Tizen 4.0, physischer
Stromausfall, native Quota und echter TV-Neustart bleiben ungeprüft.
Rollbackpunkt: `d016294`.

## Nachtrag 2026-12-23: Bestätigte Laborbereinigung ohne Neustartnachweis

PR-Kommentar 7985796871 erlaubt diese Ausnahme ausschließlich für das
synthetische Owner-Labor; die älteren Angaben unten, dass die Owner-UI keine
Bereinigung anbietet, beschreiben den damaligen Stand. Auf ausdrücklichen
Befehl prüft die Aktion einen persistenten Prüfpunkt und scannt den aktiven
Bestand frisch vollständig. Danach zeigt sie den inaktiven Slot, dessen
Generations-ID und Wechsel-ID sowie die Warnung vor Verlust des
Rückfallkatalogs und unbestätigter Beständigkeit nach echtem Neustart. Ein
gesondertes OK reserviert erst dann den Löschvorgang. Zurück, Fokusverlust
und Reload verwerfen die lokale Bestätigung. Sie ist an Instanz, Revision,
beide Generationen und Wechsel gebunden und nicht wiederverwendbar. Die
transaktionalen Kontrollen schützen den aktiven Bestand und lehnen veraltete
Reservierungen ab. Der private Labor-Proof ist nicht mit dem strengen Proof
austauschbar; letzterer erhält hier keinen neuen Prozessnachweis.

Die Bereinigung läuft in 50er-Batches und verwendet den vorhandenen Abbruch
und das 15-Minuten-Zeitlimit. Schon committete Teilbatches können bestehen
bleiben; bei Fehler/Abbruch den Zustand prüfen und Recovery ausdrücklich
ausführen, ohne automatischen Retry. Bei vollen 64 Messplätzen wird die
Laborbereinigung nicht gestartet; Vollprüfung und Recovery bleiben wie zuvor
auch ohne gespeicherte Messung verfügbar. Pending-Läufe bleiben geschützt.
Kein Schnellstart oder Reopen allein autorisiert eine Löschung.

**Tatsächlich ausgeführte Hostprüfungen** (Node 24.22.1, Chromium, synthetisch):

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`:
  **120/120 PASS**.
- `find tests -type f -name '*.test.js' ! -name 'release-package.test.js' -print0 | xargs -0 node --expose-internals --test --test-concurrency=1`:
  **803/803 PASS**. Das historische Git-Objekt `370c03b7ff53053d9ec2b7fea79923726c36b881`
  wurde zuvor abgerufen; der unveränderte Vergleichstest besteht.
- `node --expose-internals --test tests/release-package.test.js labs/phase-6c1-idb-ab/tests/*.test.js`:
  **46/46 PASS**.
- `node labs/phase-6c2-idb/tests/run-browser.js`: **9/9 Seiten PASS**.
  Der neue UI-Test erreicht A→B→A ohne Prozessneustart und ohne direkte
  Cleanup-API-Aufrufe des Tests, vergleicht den gesamten aktiven Store vor
  und nach dem Löschen und prüft Zurück, Fokusverlust, Reload, beschädigten
  Inhalt und konkurrierenden Prüfpunktwechsel (14 Assertions). Die vorhandenen
  nativen Zwei-Kontext-, Messwert-, Kapazitäts- und Remote-Tests bestehen.
- `node labs/phase-6c2-idb/tests/run-owner-process-restart.js`:
  **PASS**, zwei Prozesse und gleiches temporäres Profil, 7+14 Assertions.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`,
  `node --expose-internals scripts/check-es5.js`,
  `node scripts/prepare-release.js --check`,
  `node scripts/validate-offline.js` und `python3 scripts/validate-project.py`:
  **PASS**. Quota, Abbruch und Timeout im neuen UI-Pfad wurden simuliert;
  kein nativer Quota-, Power-Loss- oder TV-Nachweis.

Rollbackpunkt: `e417ea1`. Keine Installation, Signierung, TV-Aktion oder
Zusammenführung. Für den Fernseher bleiben reale Prozess-/Stromausfälle,
Tizen-4.0-Remote-Verhalten und Belastung mit signiertem Paket ungeprüft; diese
Ausnahme ist kein Produktivverfahren und keine Leistungsaussage.

## Nachtrag 2026-12-23: Persistenter Prüfpunkt und Prozessneustart-Harness

Die Owner-Komponente speichert auf expliziten UI-Befehl `Neustart-Prüfpunkt
dauerhaft speichern` einen Kontrollrecord in derselben Labor-IDB wie
Kontrollzustand und beide Generationen. Der Prüfpunkt bindet die
Datenbankinstanz, Revision, aktiven/inaktiven Slot, beide eindeutigen
Generation- und Wechsel-IDs sowie eine frische Prüfpunkt-ID. Bei neu
reserviertem/recyceltem Slot werden Generation und Wechsel neu identifiziert.
Ein Altbestand ohne diese IDs, eine widersprüchliche Metadatenzeile oder ein
veralteter Prüfpunkt wird nicht nachträglich als gültig behandelt.
`verifyRestart()` liest Zustand, Prüfpunkt und beide Metadaten konsistent in
einer `readonly`-Transaktion und scannt danach den aktiven synthetischen
Bestand vollständig; erst bei passender Identität und unveränderter Revision
liefert es einen prozesslokalen Proof. Die aktive Generation wird nie zur
Bereinigung freigegeben.

**Tizen-Neustartevidenz bleibt unzureichend:** Die offiziellen Tizen-4.0-
Unterlagen beschreiben `contextId` als Kennung eines laufenden App-Kontexts,
garantieren aber weder Stabilität über Dokumentwechsel noch Nicht-Wiederverwendung
über Prozessneustarts. Der seit Tizen 4.0 dokumentierte Statuslistener meldet
Aktivierung/Deaktivierung, nicht dauerhaft nachlesbare Ereignisse oder eine
Prozessgeneration. Web-Storage-Persistenz ersetzt diesen fehlenden Beleg nicht.
Es wurden keine Berechtigungen ergänzt. Quellen:
[Application contextId](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/api/4.0/device_api/tv/tizen/application.html#L395-L424),
[App status listener](https://github.com/Samsung/tizen-docs/blob/master/docs/application/web/api/4.0/device_api/tv/tizen/application.html#L1226-L1278),
[Storage FAQ](https://developer.samsung.com/smarttv/develop/faq/data-and-file-handling.html).
Darum bleibt Cleanup im fernbedienbaren Owner-Experiment nicht verfügbar;
Prüfpunkt, Dokument-Reopen und Vollscan innerhalb der App sind kein
tatsächlicher TV-Prozessneustartnachweis. Ein bloßer UI-/API-Aufruf kann
Lifecycle-Evidenz nicht herstellen. Bestehende A/B-Laboraktionen wurden
nicht geändert.

Der neue Hostrunner `node labs/phase-6c2-idb/tests/run-owner-process-restart.js`
führt zwei getrennte Chromium-Prozesse auf derselben Origin mit demselben
temporären Profil aus. Er wartet auf den sauberen Exit des ersten Prozesses,
startet einen neuen PID, prüft die persistierte Kontroll-IDB und bindet die
Lifecycle-Beobachtung ausschließlich im Harness ein. Dort werden nach
Checkpoint und vollständigem aktiven Scan nur die inaktive synthetische
Generation bestätigt und stückweise bereinigt; Inhalt/Zeiger der aktiven
Generation werden davor/danach verglichen. Anschließend publiziert die echte
Owner-UI in den nun freien Slot und zeigt nach Dokument-Reopen die erste
Seite. Ein weiterer Owner-Cleanup-Control oder ein Cleanup-Bypass wurde der
Paket-UI nicht hinzugefügt. Dieser Host-Harness-Beleg gilt nicht für Tizen,
den Fernseher oder reale Katalogdaten.

Die UI-Prüfung deckt außerdem einen normalen Dokument-Reload mit vorhandenem
Prüfpunkt ab: Vollscan kann den aktiven Fixture-Bestand bestätigen, aber es
wird kein `reserveCleanup()` aus der UI aufgerufen. Persistente Prüfpunkt-
Messwerte sind ein separater Owner-Pfad und verdrängen keine A/B-Messwerte.

Host-Ergebnisse für diesen Nachtrag (Node 24.22.1 / Chromium 158, Linux,
synthetisch):

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`:
  **117/117 PASS**.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`:
  **PASS**, ES5 aller App-Dateien, Bytegleichheit und Isolation.
- `node labs/phase-6c2-idb/tests/run-browser.js`:
  **alle 8 Browserseiten PASS**, darunter nativer Owner-Komponententest und
  Owner-UI mit **80 Assertions**; vertrauenswürdiges Remote-Enter genau einmal,
  A/B-Messwerte unverändert.
- `node labs/phase-6c2-idb/tests/run-owner-process-restart.js`:
  **PASS**, Vorbereitung **7 Assertions**, Neustart-/A→B→A-Phase
  **14 Assertions**; zwei verschiedene, sequenziell beendete Chromium-PIDs,
  dasselbe temporäre Profil und dieselbe Origin.
- Repository/C1/C2-Gesamtsuite vor der abschließenden Owner-Härtung:
  **966 Tests, 965 PASS, 1 FAIL**. Die einzelne, unveränderte
  `tests/phase2-final-fixes.test.js`-Prüfung ruft
  `git show 370c03b7ff53053d9ec2b7fea79923726c36b881:js/catalog.js` auf;
  Git meldet, dass `js/catalog.js` an diesem Commit nicht existiert. Kein
  Bezug zu den Laboränderungen.

Rollbackpunkt für diesen Nachtrag: `e5eed38`. Host-Prozessbelege bleiben von
TV-Ergebnissen getrennt; keine Installations-, Signier- oder TV-Prüfung wurde
ausgeführt.

## Nachtrag 2026-12-23: Historie und Grenze des Folgewechsels

Der zuvor gemeldete Gesamt-Node-Fehler hatte seine Ursache im flachen Checkout:
Das unveränderte `tests/phase2-final-fixes.test.js` benötigt
`js/catalog.js` aus Commit `370c03b7ff53053d9ec2b7fea79923726c36b881`.
Nach Abruf der vollständigen verfügbaren Historie besteht die betroffene
Testdatei unverändert mit **37/37**. Die erfolgreiche Basis-CI
`50917397076` enthält ebenfalls einen Schritt zum Abruf dieser Referenz.

Die UI gibt keine Bereinigung frei: Ein Dokument- oder Connection-Reopen
beweist keinen echten Prozess- oder TV-Neustart. Nach der ersten Publikation
ist die Gegengeneration noch belegt; ein erneuter Vorbereitungsversuch muss
deshalb mit `TARGET_NOT_EMPTY` stoppen, ohne aktiven Bestand zu ändern.
Ein vollständiger A→B→A-UI-Durchlauf bleibt bis zu einem belastbaren
Neustartnachweis und einer gesondert bestätigten sicheren Bereinigung offen.
Die vorhandenen Zwei-Kontext-Komponententests sind kein TV-Neustartnachweis.

Die Stabilisierung ergänzt eine bestätigte Auswahl abgeschlossener Owner-
Messläufe mit transaktionalem Identitätsvergleich. Neue Datenbanken erhalten
eine Instanzkennung und eine fortlaufende Laufkennung; laufende und
unterbrochene Messungen bleiben geschützt. Bestehende Datenbanken ohne
Kennung bleiben lesbar und können bei freier Kapazität weiter messen, aber
ihre alten Läufe lassen sich nicht sicher freigeben. Eine ältere parallele
Instanz könnte sie unbemerkt identisch ersetzen. Es findet keine automatische
Migration oder Verdrängung statt. Bei vollem oder nicht verfügbarem
Messspeicher sind Vollprüfung und Recovery ohne persistierten Messwert
möglich und entsprechend gekennzeichnet.

Der neue Abbruch betrifft nur eigene Katalogtransaktionen und entwertet
verspätete Callbacks. Das 15-Minuten-Limit fordert ihn an; bei ungeklärter
IDB-Anfrage bleiben weitere Katalogaktionen gesperrt, während eine begrenzte
Navigation wieder verfügbar ist. Ein bereits bestätigter Zeigerwechsel wird
als solcher gemeldet. IDB-Öffnungsanfragen sind nicht selbst abbrechbar,
und die tatsächliche Ausführung eines Timers ist vom Eventloop abhängig.
Quota-Fehler sind bisher nur simuliert; Power-Loss und echter TV-/Prozess-
Neustart bleiben offen.

Hostprüfungen (Node 24 / Chromium; synthetisch, kein TV-Nachweis):

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`:
  **116/116** bestanden.
- `find tests -type f -name '*.test.js' ! -name 'release-package.test.js' -print0 | xargs -0 node --expose-internals --test --test-concurrency=1`:
  **803/803** bestanden.
- `node --expose-internals --test tests/release-package.test.js`:
  **5/5** bestanden; ausschließlich synthetische temporäre Fixtures.
- `node --expose-internals --test labs/phase-6c1-idb-ab/tests/*.test.js`:
  **41/41** bestanden.
- `node labs/phase-6c2-idb/tests/run-browser.js`: alle **8/8** Browserseiten
  bestanden, darunter Owner-UI **73 Assertions**, Abbruch **10 Assertions**
  und vertrauenswürdiges Enter. Dokument-Reopen ist kein Prozessneustart.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`,
  `node --expose-internals scripts/check-es5.js`,
  `node scripts/prepare-release.js --check`, `node scripts/validate-offline.js`
  und `python3 scripts/validate-project.py`: bestanden.

Der folgende Bericht beschreibt den Stand vom 22.12.2026.

Basis `e8365e9`. Ausschließlich `labs/phase-6c2-idb/`; keine Produkt-,
Workflow-, 6C.1-, Identitäts- oder Berechtigungsänderung. Keine Installation,
Signierung, TV-Aktion oder Integration. Uncommitteter Arbeitsstand.

## Änderung / Dateien

- `app/owner-ui.js`: getrennte explizite Vorbereitung, Dokument-Reload,
  begrenzter Schnellstart, Vollprüfung und doppelt bestätigte Recovery.
- `app/owner-metrics.js`: separate feste IDB mit maximal 64 feldvalidierten
  Laufrecords; atomare Platzreservierung, kein Evict/Idle und kein Überschreiben
  bestehender A/B-Messwerte.
- `app/fenced-idb.js`: unveränderte Paketkopie der kanonischen
  `owner/fenced-idb.js`; Bytegleichheit wird geprüft.
- `app/index.html`: paketinterne Skriptreihenfolge und fernbedienbare Oberfläche.
  `app/app.js`: nur gemeinsame Navigation und Ausschluss von Owner-Tasten aus
  A/B-Eingabeproben; bestehende A/B-Aktionspfade unverändert.
- `tests/browser-owner-ui.html`, `tests/browser-owner-ui.js`: echte App-iframe-
  Oberfläche auf frischer Origin, natives IndexedDB und reine Harness-
  Instrumentierung ohne neue Komponenten-Transaktions-/Raw-DB-API.
- `tests/run-browser.js`: dependency-freier Chromium/CDP-Runner für alle sieben
  Browserseiten, frischer Browserkontext je Test, normales IDB-Scheduling ohne
  Virtual-Time-Budget, vertrauenswürdige Enter-Eingabe.
- `tests/owner-ui.test.js`, `tests/owner-metrics.test.js`: neue Hostregressionen.
  `tests/ui.test.js`, `tests/validate.js`: Remote-/ES5-/Paket-/Isolationsprüfungen.
  `tests/browser-ui-metrics.js`: jede der bisherigen 110 A/B-Leerlaufeingaben
  fokussiert explizit einen A/B-Control, damit der neue Owner-Navigationsbereich
  nicht absichtlich als ausgeschlossene A/B-Probe mitgezählt wird. Kein Test
  entfernt oder auf weniger Stichproben reduziert.
- `README.md`, `docs/ADR-0003-fenced-idb-component.md`, dieser Bericht:
  Bedienung, aktuelle Grenzen und Nachweise.

## Exakte finale Ergebnisse

Node **v24.22.1**, Chromium **158.0.8127.0**, Linux-Host.

| Prüfung | Ergebnis |
| --- | --- |
| `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js` | **99/99 PASS**, 0 Fehler/Skip/Cancel |
| `node --expose-internals --test --test-concurrency=1 tests/*.test.js tests/tizen4-avplay-probe/host.test.js labs/phase-6c1-idb-ab/tests/*.test.js labs/phase-6c2-idb/tests/*.test.js` | **948 Tests: 947 PASS, 1 FAIL**, 0 Skip/Cancel |
| `node labs/phase-6c2-idb/tests/run-browser.js` | **7/7 Browserseiten PASS**, zusätzlich native Enter-Prüfung PASS |
| Neue Browserseite `browser-owner-ui.html` | **60 Assertions PASS** |
| `node --expose-internals labs/phase-6c2-idb/tests/validate.js` | PASS, inklusive Paketkopie, Reihenfolge, Allowlist und ES5 aller App-Dateien |
| `node --expose-internals scripts/check-es5.js` | PASS, Produktdateien und 21 Inline-Marker |
| `node scripts/prepare-release.js --check` | PASS, 22 öffentliche Dateien + lokaler Config-Slot, Labs ausgeschlossen |
| `node scripts/validate-offline.js` | PASS |
| `python3 scripts/validate-project.py` | PASS |
| XML-Parse `app/config.xml` | PASS |
| CodeQL JavaScript | **0 Alerts** |
| `git diff --check` | PASS |

Der einzige Gesamt-Node-Fehler stammt aus dem unveränderten
`tests/phase2-final-fixes.test.js:64`: „1.3.1 strict stored-record validation
stays equivalent to the published normalizing validator“. Sein
`git show 370c03b7ff53053d9ec2b7fea79923726c36b881:js/catalog.js` scheitert,
weil dieser historische Pfad im bereitgestellten Checkout nicht verfügbar ist.
Keine Historie/Testsemantik dafür geändert; Gesamtsuite ausdrücklich **nicht
grün**.

Der Browserrunner musste gegenüber seiner ersten Fassung korrigiert werden:
lokales relatives Scratch-Verzeichnis für Chromium-Sockets, vollständiges
Enter-Keydown inklusive Text, und ein 600-s-Testseitenlimit statt eines unter
paralleler Hostlast überschrittenen 180-s-Limits. Der abschließende Lauf ohne
konkurrierende große Hostsuite bestand sämtliche sieben Seiten. Diese
Runnergrenze ist **kein Timeout der Owner-App** und keine Leistungsangabe.

### Was der native neue Test tatsächlich belegt

- Start auf Origin ohne DB; kein Fenced-Open beim Laden. Schnellstart ohne
  Bestand scheitert ohne angelegte Katalogdatenbank.
- Ein echter A/B-UI-Lauf erzeugt vorher nichtleere persistente Messwerte.
  Owner-Vorbereitung schreibt über die tatsächliche UI 50.000 Fixtures,
  prüft vollständig und publiziert atomar. A/B-Messwerte bleiben bytegleich.
- Nach neuem iframe-Dokument: genau drei readonly-Katalogtransaktionen und
  **null** readwrite-Katalogtransaktionen; genau 50 beobachtete/validierte
  Records einschließlich Lookahead, 49 DOM-Zeilen. Nur
  `open/snapshot/readFirstPage`, kein Create/Inspect/Vollscan/Cleanup.
  Messwerte werden in der unabhängigen Metrik-IDB geschrieben.
- Öffnen, erste DOM-Liste und wieder bedienbare UI sind mit Lauf-ID,
  Variante/Phase/Pfad/Fehler/fehlenden Werten persistent; ein weiterer Reload
  zeigt exakt denselben abgeschlossenen Schnellstartrecord.
- Beschädigte erste Zeile/Metadaten sowie ein zwischen Snapshot und Seite
  von einem zweiten Dokument fortgeschalteter Token werden fail-closed
  verworfen. Der Harness verwendet zum Fortschalten eine explizit bestätigte
  Cleanup-Reservierung mit Vollprüfnachweis, **ohne Daten zu löschen**.
  Die UI erlangt daraus keine Cleanup-Autorität.
- Ein korrupter Key 80 bleibt außerhalb des Schnellchecks unentdeckt; der
  getrennte Vollscan findet ihn. Diese absichtliche Grenze wird nicht als
  vollständiger Inhaltsbeweis dargestellt.
- Recoverybestätigung kann per Zurück abgebrochen werden. Separate bestätigte
  Recovery fencet/freigibt die Reservierung und prüft aktiv vollständig.
  Kein Cleanup-Aufruf aus der UI.
- Zwei Dokumente konkurrieren um den letzten der 64 Metrikplätze: genau ein
  Gewinner, der andere `METRICS_CAPACITY`; kein früherer Lauf verdrängt.
  Voller Speicher stoppt die nächste Katalogaktion vor dem Open.
- Pfeile erreichen die neuen Tasten/Größenauswahl; vertrauenswürdiges natives
  Enter aktiviert genau die fokussierte Owner-Taste ohne A/B-Leerlaufprobe.

## Tizen, offene manuelle Prüfung und Risiken

Runtime bleibt dependency-freies ES5. Es werden nur schon im Labor benutzte
IDB-, DOM-, Timer- und monotone Zeit-APIs eingesetzt. Ohne monotone Uhr bleiben
Messwerte `null`. Die unveränderte Fencing-Komponente braucht bei Erstellung
`crypto.getRandomValues` und stoppt ohne diese Quelle fail-closed.
Dokumentierte Unterstützung von IndexedDB/Web Cryptography für den
Tizen-4.0-Zweig ist in ADR-0003 verlinkt; kein Test auf dem 2018-TV.

Nur nach separater Autorisierung noch manuell nötig: tatsächliche
Fernbedienung/Fokus/Scrollen, signiertes unabhängiges WGT-Paket,
Tizen-IDB-Scheduling und Speichergrenzen, Lifecycle/echter Prozessneustart,
Absturz-/Power-Loss-/Quota-Fälle. Kein Test hiervon ist hier PASS und keine
TV-/Installationsfreigabe wird beansprucht.

Vollscans bleiben bis zu 50.000 synthetische Records in einer Transaktion.
Keine automatische Zeitgrenze, kein öffentliches Cancel; Close/Unload sind
kein Transaktionsabbruch. Späte UI-Callbacks werden entwertet. Nicht
abgeschlossene Messläufe bleiben als Pending/fehlend gespeichert. Alle 64
Slots können dadurch belegt bleiben; diese UI entfernt keine Messläufe.
Auch Vollprüfung/Recovery starten dann nicht. Bestehende inaktive Records
bleiben geschützt und können einen erneuten Import mit `TARGET_NOT_EMPTY`
verhindern. Kein automatischer Reset/Cleanup.

Der Schnellcheck beweist ausschließlich eine begrenzte Fixture-Seite.
Dokument-/Connection-Reopen ist **kein echter Prozess-, Betriebssystem-
oder TV-Neustart**, keine Produktintegrität, keine reale TV-Performance
und keine Aussage über native Quota/Flash.

Rollbackpunkt: `e8365e9`; ausschließlich den Labordiff zurücknehmen.
Persistente Labordaten werden dabei weder automatisch gelöscht noch in
Produktdaten übernommen.
