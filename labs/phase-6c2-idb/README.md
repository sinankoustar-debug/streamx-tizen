# Phase 6C.2 – isoliertes IndexedDB-Prototyp-Labor

**UNVOLLSTÄNDIG – NICHT FÜR TV-VERSUCHS-/FREIGABEZWECKE**

Eigenständiges, offline lauffähiges Labor unter `labs/phase-6c2-idb/`.
Es verwendet eigene 6C.2-App-/Paket-ID, feste Allowlist und ausschließlich
deterministische synthetische Daten. Es ändert weder 6C.1 noch
Produktivcode, Produktivschema, Workflows, Signierung oder Release.

## Implementierter Kern

- 50.000er maximale Stufe, fest begrenzte Stufen 30/60/120/240/50.000,
  Batchprofile 50/100/250 und dieselbe 384-MiB-logische-Grenze aus 6C.1.
- Konservativ vorgewählter 30er-Lauf; 50.000 bleibt manuell auswählbar.
- Vollständige Kandidatenvalidierung vor Veröffentlichung, atomare
  Kontrollzeiger-Veröffentlichung, Quota-/Fehlerstopp, Neustartprüfung,
  bestätigte inaktive Bereinigung und Sperre bei Teillöschung.
- Eigene ES5-IDB-Core-/Storage-/UI-Module und feste Datenbanknamen.
- Kein Startlauf, kein Netzwerkzugriff, keine Provider-URL und keine AVPlay-
  Nutzung.

## Noch nicht abgeschlossen

- Die Messlaufverwaltung ist hostseitig getestet, aber noch nicht auf dem
  physischen TV geprüft. Keine Freigabe für TV-Versuche.
- Frühere 6C.1-Werte werden nicht als 6C.2-Ergebnisse ausgegeben.
- Teilstand Priorität 2: Ein optionaler `onWriteBatch`-Beobachter erhält beim
  Wechsel für Daten-, Metadaten- und Abschlussbatches Anforderungszeitpunkt,
  ersten erfolgreichen Request und Abschlusszustand/-zeitpunkt. Die Zeitbasis
  ist `performance.now()`; ohne diese API sind Zeiten `null`. Ein fehlender
  erster Erfolg bleibt ebenfalls `null`; unklare Abschlüsse sind kein Abort.
  Nach Abbruch oder Ende des Wechsels verwirft der Core verspätete Ereignisse.
  Nach dem ersten abgeschlossenen Datenbatch startet die UI einmalig sechs
  Lesepfade auf dem zuvor aktiven Bestand. Die Kontroll-DB muss diesen Bestand
  weiterhin als aktiv und den Kandidaten als verschieden ausweisen. Die Probe
  wartet nicht das Schreiben ab und verzögert weder Prüfung noch Umschalten.
  Zeitintervalle der erfolgreichen Requests werden konservativ gegenüber
  Schreibbatch-Ereignissen klassifiziert; eine Zeitüberschneidung belegt keine
  physische Parallelität, mögliches Warten belegt keine Ursache. Bei fehlender
  Zeitbasis, unvollständiger Probe oder spätem Callback bleibt die Evidenz offen.
  Die Ergebnisse werden je Lauf in der vorhandenen Messwertansicht gespeichert.
  Beim Wechsel wird zusätzlich die Verzögerung vom keydown-Handler bis zum
  Timer-Callback mit derselben monotonen Uhr erfasst, auf 128 Proben begrenzt
  und gegen abgeschlossene Schreibfenster verglichen. Dies misst die
  Ereignisschleife, nicht die gesamte Fernbedienungslatenz. Keine Eingabe,
  fehlende Uhr, ausstehende Timer und ein voller Puffer werden als fehlende
  Werte ausgewiesen. Abbruch und späte Timer liefern keinen neuen Laufwert.
  Separater Messaufwand bleibt offen.
- Der Quickcheck/Quarantäne-Prototyp wurde entfernt, weil Pointerprüfung und
  Sperre nicht atomar ohne TOCTOU waren. Kein schneller Start- oder
  Quarantäneversprechen bleibt bestehen.
- Teilstand für den zukünftigen Schnellstart: Neue Kontroll-DBs erhalten bei
  verfügbarer `crypto.getRandomValues`-API eine zufällige 128-Bit-Instanzkennung
  und einen Zähler. Zustandswechsel einschließlich Leerung und leerer
  Kandidatenwiederherstellung lesen Zustand und Revision und schreiben beides
  in derselben IDB-Transaktion; Messwerte ändern den Zähler nicht. Fehlen
  Zustand, Kennung oder Zufallsquelle, oder ist der Zähler ungültig bzw.
  ausgeschöpft, gibt es keine verwendbare Revision. Altbestände erhalten keine
  nachträgliche Kennung. Zufällige Instanzkennungen haben ein sehr kleines,
  aber nicht mathematisch ausgeschlossenes Kollisionsrisiko.
  **Noch keine Schnellstartaktion:** Ein Vergleich erwarteter Revisionen bei
  konkurrierenden Zustandswechseln und der lesende Vorher-/Nachher-Nachweis
  fehlen. Auch Katalogdaten und Kontroll-DB sind nicht gemeinsam atomar.
  Die Revision allein ist kein Integritäts- oder Neustartnachweis.
- Kein echter Tizen-TV-, native-Quota-, Dauerlauf-, A/B/A-Reihenfolgen- oder
  Abschluss-/Wiederanlauf-Nachweis.
- Der Tizen-CLI-Build ist nicht verfügbar.

## Messwertisolierung

`metrics.js` wird innerhalb der Paketwurzel geladen. Das Modul serialisiert
Einträge je Lauf und persistiert sie über asynchrone Adapter-Callbacks in der
eigenen Kontroll-DB. Der Schreib-Callback läuft erst nach `transaction.oncomplete`;
bei Abort oder Quota bleibt der vorherige gespeicherte Wert maßgeblich.
Leerlauf-, Schreib- und sonstige Stichproben haben getrennte, begrenzte Buckets.
Jeder Bucket hält höchstens 128 Werte; neuere Leerlaufwerte verdrängen keine
Schreibwerte. Zusammenfassungen zeigen Anzahl, Median, p95, Ausreißer, Fehler,
fehlende und verdrängte Stichproben. Acht Zeilen pro Seite sind über
Fernbedienungs-OK aufrufbare Zurück-/Weiter-Schaltflächen blätterbar.
Vorhandene alte Messwerte werden beim ersten neuen Schreiben als begrenzter
Legacy-Lauf übernommen. Die alte Darstellung wurde nicht mehr auf 100 globale
Zeilen gekürzt.

Die asynchrone Messwert-API stellt zusätzlich `getCapacity` bereit und
serialisiert Kapazitäts- und Zusammenfassungsabfragen hinter laufenden
Schreibvorgängen. Ein `clearRun` bestätigt die Freigabe erst nach dem
Transaktionsabschluss. Die UI zeigt freie Plätze und erlaubt die Auswahl eines
abgeschlossenen Laufs und dessen Freigabe nach zwei getrennten OK-Eingaben;
Zurück oder Auswahlwechsel bricht ab. Bei voller Kapazität werden Messaktionen
nicht gestartet, und die UI führt zur Lauf-Auswahl. Notwendige
Wiederherstellungsaktionen bleiben ohne Messwertspeicherung ausführbar und
weisen darauf hin. Leerlauf beansprucht nicht den letzten Platz, und nach einer
Freigabe anstehende ältere Eingabetimer werden verworfen. Es gibt keine
automatische Verdrängung. Die Abfrage ist
ein Snapshot dieser API-Instanz, keine Platzreservierung und keine Sperre gegen
parallele Browserkontexte.
Nach einem Schreibfehler bleibt die API gesperrt; `reload` liest den
gespeicherten Zustand erneut, bevor eine Wiederholung möglich ist. Bei unklarem
Commit kann die Freigabe bereits erfolgt sein; der neu gelesene Bestand ist
maßgeblich. Der zweite Callback-Wert meldet den vorherigen Fehler explizit,
bevor er für spätere `flush`-Aufrufe zurückgesetzt wird. Nach einem unklaren
Fehler zeigt die UI den Hinweis und liest den Bestand erneut; die Freigabe wird
nicht automatisch wiederholt.

Der Node-UI-Test führt die echte `app.js` mit dem Metrikmodul aus und prüft
110 Leerlaufwerte sowie erneutes Öffnen über einen persistenten Speicheradapter.
Der zusätzliche Browser-Test führt die echte App in einem iframe mit nativer
Chromium-IndexedDB aus und prüft Commit, Reload und Anzeige. Er verändert keine
Produktdatenbanken und löscht keine Laborbestände.

## Lokale Prüfungen

```sh
node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js
node --expose-internals labs/phase-6c2-idb/tests/validate.js
node scripts/prepare-release.js --check
python3 -c "import xml.etree.ElementTree as ET; ET.parse('labs/phase-6c2-idb/app/config.xml')"
```

Ergebnisse dieses Stands: **75/75 Node-Tests bestanden** und ES5-/
Isolationsvalidator bestanden (Node 24.22.1); Release-Allowlist und
Manifest-XML bestanden. Ein manueller Chromium-Hostlauf der echten UI mit
30 synthetischen Datensätzen zeigte nach Wechsel und Reload alle sechs
Pfadzeilen unter der Wechsel-Lauf-ID; eine Zeitüberschneidung wurde dabei
nicht belegt. Auf getrennten frischen Chromium-Origins bestätigte
`browser-cancel.html` erfolgreiche Batchereignisse und Abbruchregressionen,
`browser-ui-metrics.html` 110 gespeicherte Leerlaufwerte nach Reload.
`browser.html` bestand mit injiziertem nativem Quota-Fehler und erfasstem
Batch-Abort nach 1.300 geschriebenen Datensätzen, erhaltener aktiver
Generation, sechs zeitgestempelten Lesewegen auf dem alten Bestand, Ablehnung
einer Kandidatenprobe und vollständiger Indexprüfung zweier
50.000er-Kataloge. Dies sind keine TV-Nachweise.

### Echter Browser: UI- und Persistenzlauf

`tests/browser-revision.html` ist ein zusätzlicher Hosttest für ABA,
Transaktionsabbruch, messwertneutrale Revision, Leerung, Neuaufbau,
Altbestand und Überlauf. Er verweigert nichtleere Origins und löscht
innerhalb seiner frischen Test-Origin seine selbst erzeugte Kontroll-DB.
Nie in einer Origin mit benötigten Daten ausführen. Chromium/Playwright
bestanden; `browser-empty.html`, `browser-cancel.html` und
`browser-ui-metrics.html` bestanden ebenfalls auf getrennten frischen Origins.
Ein Chromium-Headless-Aufruf mit `--virtual-time-budget=30000` lief dagegen
in IDB-Zeitüberschreitungen; diese Methode ist kein erfolgreicher Nachweis.

Für einen frischen, isolierten Browserkontext (Node/Hostserver-Terminal):

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

In einem zweiten Terminal eine leere temporäre Chromium-Profilmappe verwenden:

```sh
profile="$(mktemp -d /tmp/phase-6c2-chromium.XXXXXX)"
chromium --user-data-dir="$profile" --no-first-run \
  http://127.0.0.1:8765/labs/phase-6c2-idb/tests/browser-ui-metrics.html
```

Der Chromium-Test verlangt eine verfügbare Datenbankinventur und bricht ab,
wenn die Origin bereits irgendeine IndexedDB-Datenbank enthält; sie führt
keine Löschung aus. Bei
`PASS real app UI + IndexedDB` sind 110 Leerlaufereignisse gespeichert, die
App wurde neu geladen und die Messwertansicht hat sie erneut angezeigt. Die
temporäre Profilmappe nach dem Beenden des Browsers außerhalb des Testlaufs
entfernen. Dieser Chromium-Lauf ist kein Tizen-/TV-Nachweis.

Tatsächlicher Playwright-Lauf in einer frischen Origin (`127.0.0.1:8768`):
`PASS real app UI + IndexedDB: 110 idle samples committed, page reloaded,
and the persisted summary reappeared.` Lauf-ID
`idle-boot-mxz44ic4-32ggr`; danach zeigte die wieder geöffnete UI Anzahl 110,
Median 22 ms, p95 30 ms, 0 Fehler und 0 fehlende Werte. Diese Hostwerte
demonstrieren nur Persistenz und Anzeige, nicht TV-Leistung.
Erneuter Playwright-Lauf nach der API-Änderung auf frischer Origin
`127.0.0.1:18768`: derselbe Persistenztest **PASS**, 110 Werte nach Reload
sichtbar. Die neue Kapazitäts-/Freigabe-API wurde dabei nicht in der UI getestet.
Nach dem API-Reload-Zusatz erneut **PASS** auf frischer Origin
`127.0.0.1:18769`; dieser Lauf testet nur die bestehende
110-Werte-Persistenz, nicht die noch fehlende Freigabeoberfläche.
Nach Integration der Freigabeoberfläche erneut **PASS** auf frischer Origin
`127.0.0.1:18770` für die 110-Werte-Persistenz und Reload. Die
Freigabe-Tastenfolge wurde in den Node-UI-Tests mit simuliertem Speicheradapter,
nicht in diesem Browserlauf geprüft.

### Chromium-Befund

Ein Playwright-Browserlauf von `tests/browser.html` meldete **PASS** für
den synthetischen 50.000+50.000-Datensatz-Lauf und die injizierte
Quota-Recovery. Eine Wiederholung im selben Browserprofil scheiterte mit
`LAB_RESTOCK_REQUIRED`, weil Laborbestand vom vorigen Lauf verblieb. Das ist
kein Nachweis für Tizen oder den physischen TV.

Ausgeführt wurde ein lokaler Server vom Repository-Hauptverzeichnis:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Die Seite `http://127.0.0.1:8765/labs/phase-6c2-idb/tests/browser.html`
wurde über das verfügbare Playwright-Browserwerkzeug geöffnet und das
Ergebnis aus `#result` gelesen. Ein eigenständiger Playwright-CLI-Befehl
oder ein reproduzierbares Skript für diesen Lauf liegt nicht vor.

Der folgende direkte Aufruf gab `RUNNING` aus, bevor der Test abgeschlossen
war; er ist kein bestandener Test:

```sh
timeout 300s /usr/bin/chromium --headless --no-sandbox --disable-gpu --dump-dom http://127.0.0.1:8765/labs/phase-6c2-idb/tests/browser.html 2>/dev/null | tail -n 8
```

Der folgende Virtual-Time-Aufruf führte zu `IDB_OPEN_TIMEOUT`; dieser
beschleunigte Zeitmodus belegt keinen nativen IDB-Fehler:

```sh
timeout 180s /usr/bin/chromium --headless --no-sandbox --disable-gpu --virtual-time-budget=180000 --dump-dom http://127.0.0.1:8765/labs/phase-6c2-idb/tests/browser.html 2>/dev/null | tail -n 8
```
