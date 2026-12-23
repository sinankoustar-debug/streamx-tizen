# Separates Owner-UI-Experiment – Hostbericht 2026-12-22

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
