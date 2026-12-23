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

## Neu: separates Owner-Schnellstart-Experiment

`app/owner-ui.js` bindet die bestehende Fencing-Komponente als **separate**
Fernbedienungsaktionen ein. `app/fenced-idb.js` ist eine byte-identische
Paketkopie von `owner/fenced-idb.js`; der Validator erzwingt Gleichheit,
Ladereihenfolge und ausschließlich paketinterne Assets. A/B-Controlflow und
Messwertformat bleiben erhalten; nur die gemeinsame Navigation kennt die
neuen Controls. Owner-Tasten erzeugen keine A/B-Leerlauf-/Schreibproben.
Keine Fenced-Datenbank wird beim Laden geöffnet oder geprüft.

1. Explizit Größe 30/60/120/240/50.000 wählen und **Testkatalog vorbereiten**:
   vorhandene DB öffnen oder ausschließlich bei Nichtvorhandensein erzeugen,
   inaktives leeres Ziel reservieren, in 50er-Batches schreiben, vollständig
   prüfen und per `switchPointer` mit erneutem Vollscan atomar publizieren.
   Der minimale initiale aktive Fixture-Bestand bleibt erhalten.
2. **Neues Dokument laden**, danach **Schnellstart**: ausschließlich vorhandene
   DB öffnen, Kontrollsnapshot und `readFirstPage(snapshot, 49)` lesen. Drei
   readonly-Katalogtransaktionen, maximal 49 angezeigte Records plus ein
   validierter Lookahead, also **höchstens 50 Records**, zusätzlich
   Kontroll-/Generationsmetadaten. Kein `inspect`, Vollscan, Schreiben,
   automatisches Erzeugen oder Cleanup-Proof. Nach Vorbereitung im selben
   Dokument bleibt die Schnelltaste bis zum Reload gesperrt.
3. **Neustart-Prüfpunkt speichern** ist ein separater, fernbedienbarer
   Kontrollrecord. Er bindet Instanz, Revision, beide Slot-/Generations-IDs
   und die eindeutige Wechsel-ID. **Er ist ausdrücklich kein Prozess- oder
   TV-Neustartnachweis.** Der getrennte Vollscan nach einem Dokument-Reopen
   vergleicht den Prüfpunkt und prüft alle aktiven Fixtures vollständig;
   weder Reload noch Vollscan allein geben eine Bereinigung frei.
4. Fehler verwerfen die gesamte Seite; keine automatische Reparatur oder
   Löschung.
   **Separate Recovery** braucht zwei Bestätigungen; Zurück oder Fokusverlust
   hebt die Bestätigung auf. Sie fencet/übernimmt eine unterbrochene
   Reservierung, gibt sie frei und prüft dann den aktiven Bestand vollständig.
   Kandidatendaten bleiben liegen.
5. **Laborbereinigung ohne Neustartnachweis** ist eine ausdrücklich
   freigegebene Ausnahme nur für dieses synthetische Owner-Labor (PR-Kommentar
   7985796871), keine Produktionsfreigabe. Bei vorhandenem Prüfpunkt prüft die
   Aktion den aktiven Bestand frisch vollständig und zeigt vor einem separaten
   OK inaktive Generation und Wechsel sowie den Verlust des Rückfallkatalogs
   und die nach echtem Neustart unbestätigte Beständigkeit. Zurück, Fokusverlust
   oder Reload verwerfen die Bestätigung. Jede 50er-Löschtransaktion prüft
   weiterhin Zustand, Revision, Eigentümer und Ziel atomar; bereits bestätigte
   Teilbatches bleiben bei Abbruch/Fehler bestehen. Aktive Daten bleiben
   geschützt. Prüfpunkt erneut anlegen und Zustand/Recovery bei Fehler manuell
   prüfen; keine automatische Wiederholung.

**Grenzen:** Der bounded read ist kein vollständiger Inhaltsbeweis; ein Fehler
bei Key 80 bleibt außerhalb der Seite unentdeckt und wird erst im separaten
Vollscan gefunden. Bestehende Kandidaten/Altgenerationen werden nie
automatisch geleert. Erneutes Vorbereiten kann deshalb `TARGET_NOT_EMPTY`
melden; die separate Laborbereinigung erfordert die genannten Voraussetzungen.
Recovery gibt nur die Reservierung frei, nicht die belegten Records. Ein Reopen ist ein neuer
Dokument-/Connection-Kontext, **kein Browserprozess-, Betriebssystem- oder
TV-Neustart**.

Die Aktionsfolge ist manuell und auf maximal 1.000 Schreibbatches begrenzt,
mit Timer-Yield zwischen den Batches. Die vorhandenen vollständigen
Komponenten-Scans laufen jeweils in einer Transaktion bis 50.000 Records.
Der Owner-Versuch hat eine eigene 15-Minuten-Zeitgrenze und einen Abbruchknopf.
Er bricht nur eigene Transaktionen ab und entwertet späte Callbacks. Ein
bereits bestätigter Zeigerwechsel wird nicht zurückgenommen. Auf ausstehende,
nicht abbrechbare IDB-Öffnungsanfragen oder Messwertreservierungen muss
gewartet werden; ein Timer garantiert keine rechtzeitige Browserausführung.
Ein unterbrochener Messlauf kann offen bleiben.

`owner-metrics.js` besitzt eine weitere feste Datenbank
`StreamX-Phase6C2-Owner-Metrics-v1`, getrennt von Katalog und bisherigen
A/B-Messläufen. Maximal **64 validierte, feldbegrenzte Laufrecords**,
atomare Platzprüfung/Reservierung auch über Kontexte hinweg. Bei voller
Kapazität laufen ausschließlich Vollprüfung und Recovery ohne persistierten
Messwert weiter; dieser Umstand wird sichtbar angezeigt. Abgeschlossene
Owner-Läufe lassen sich gezielt mit zweimaliger Bestätigung entfernen;
laufende und unterbrochene Pending-Läufe bleiben geschützt. Es gibt keine
automatische Verdrängung oder Leerlaufsamples. Jeder
Record enthält Lauf-ID, Variante, Phase, Pfad, Öffnungszeit, erste DOM-Liste,
Zeit bis wieder bedienbarer UI, Fehler und fehlende Werte. Der Abschluss
gilt erst nach IDB-Commit; bei Fehler bleibt der gespeicherte Pending-Record
maßgeblich. Öffnungsfehler behalten `openMs: null`; ohne `performance.now`
bleiben alle Zeiten offen. Fehlerläufe haben keine nutzbare Liste, auch wenn
die Fehler-UI wieder bedienbar ist. Keine Paint-, TV- oder native-Quota-Messung.
Alle bisherigen A/B-Messwerte bleiben unangetastet.

Für neue Owner-Messdatenbanken verhindert eine dauerhaft fortgeschriebene
Kennung die Verwechslung eines entfernten und identisch neu angelegten
Messlaufs. Altbestände ohne diese Kennung bleiben lesbar, können aber nicht
sicher über die neue Freigabe entfernt werden: ältere Dokumente könnten
unbemerkt denselben Datensatz ersetzen. Keine automatische Migration oder
Löschung; die Kapazitätsfreigabe für diese Altbestände bleibt offen.

### Reproduzierbare Hostprüfung

```sh
node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js
node --expose-internals labs/phase-6c2-idb/tests/validate.js
node labs/phase-6c2-idb/tests/run-browser.js
node labs/phase-6c2-idb/tests/run-owner-process-restart.js
node scripts/prepare-release.js --check
```

Der neue dependency-freie Browserrunner benötigt Node 22+ (`WebSocket`) und
installiertes Chromium (`CHROMIUM` optional). Er startet einen lokalen
HTTP-Server und je Browserseite einen frischen Browserkontext, wartet auf
echtes IDB ohne Virtual-Time-Budget und entfernt sein ausschließlich unter
dem Testverzeichnis erzeugtes Profil. Der separate Lifecycle-Runner wartet auf
den Prozess-Exit, nutzt denselben temporären Profilpfad und dieselbe Origin
für zwei Chromium-Prozesse und entfernt das Profil danach. `browser-owner-ui.html` startet auf einer
Origin ohne Datenbank, bereitet 50.000 Fixtures **über die echte App-UI**
vor, lädt das iframe neu, prüft 50 beobachtete Records / null
Katalog-Schreibtransaktionen, persistente Messwerte, fehlerhafte Seiten/
Metadaten/Tail, getrennte Vollprüfung und konkurrierende Zustandsänderung
über einen zweiten Kontext. Die konkurrierende Cleanup-Reservierung
verwendet im Test einen vollständigen Fixture-Proof und ausdrückliche
Bestätigung; sie löscht **keinen** Record. Die UI selbst erhält dabei nie
Cleanup-Autorität. Prototyp-Instrumentierung bleibt ausschließlich im Harness.
Der Runner sendet zusätzlich vertrauenswürdige native Enter-Ereignisse und
prüft genau eine Owner-Aktion ohne A/B-Messwertänderung.

Physische Fernbedienung, tatsächliches Tizen-4.0-IDB-/Lifecycle-Scheduling,
Quota/Power-Loss und Prozessneustart sind weiterhin **nicht geprüft**.
Keine TV-/Installations-/Mergefreigabe. Rücknahme: ausschließlich diesen
Labordiff auf Basis `e5eed38` zurücknehmen; persistierte Labordaten werden
dabei nicht automatisch gelöscht. Der folgende Komponentenbericht bleibt
als historischer Vor-UI-Stand erkennbar.

Der separate Host-only B/A-Neustarttest wird mit
`node labs/phase-6c2-idb/tests/run-owner-process-restart.js` gestartet. Er
beendet Chromium vollständig, startet einen neuen Prozess mit demselben
temporären Profil/Origin und führt die Cleanup-Bestätigung ausschließlich im
Harness aus. Das ist kein TV-Nachweis und keine App-UI-Berechtigung; Samsung
dokumentiert für Tizen 4.0 keinen App-seitigen Prozess-Generationsbeleg. Der
Test löscht sein Profil unter dem System-Tempverzeichnis.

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
- Der frühere A/B-Quickcheck/Quarantäne-Prototyp wurde entfernt, weil Pointerprüfung und
  Sperre nicht atomar ohne TOCTOU waren. Kein schneller Start- oder
  Quarantäneversprechen bleibt für diesen A/B-Pfad bestehen. Das separate
  Fenced-IDB-Seitenexperiment oben ersetzt diesen Pfad nicht.
- Teilstand des bisherigen `app/storage.js`-Schnellstartansatzes: Neue Kontroll-DBs erhalten bei
  verfügbarer `crypto.getRandomValues`-API eine zufällige 128-Bit-Instanzkennung
  und einen Zähler. Zustandswechsel einschließlich Leerung und leerer
  Kandidatenwiederherstellung lesen Zustand und Revision und schreiben beides
  in derselben IDB-Transaktion; Messwerte ändern den Zähler nicht. Fehlen
  Zustand, Kennung oder Zufallsquelle, oder ist der Zähler ungültig bzw.
  ausgeschöpft, gibt es keine verwendbare Revision. Altbestände erhalten keine
  nachträgliche Kennung. Zufällige Instanzkennungen haben ein sehr kleines,
  aber nicht mathematisch ausgeschlossenes Kollisionsrisiko.
  **Im bisherigen getrennten Kontroll-/Katalogpfad keine Schnellstartaktion:**
  Ein Vergleich erwarteter Revisionen bei
  konkurrierenden Zustandswechseln und der lesende Vorher-/Nachher-Nachweis
  fehlen. Auch Katalogdaten und Kontroll-DB sind nicht gemeinsam atomar.
  Die Revision allein ist kein Integritäts- oder Neustartnachweis.
- Kein echter Tizen-TV-, native-Quota-, Dauerlauf- oder
  Abschluss-/Wiederanlauf-Nachweis. A/B/A wird jetzt nur im separaten
  synthetischen Fencing-Modul auf Chromium-IDB geprüft, nicht für den
  bestehenden `app/storage.js`-Pfad oder auf Tizen.
- Der Tizen-CLI-Build ist nicht verfügbar.

## Separate Fencing-IDB-Komponente (nur Labor)

`owner/fenced-idb.js` implementiert zusätzlich einen eigenständigen,
wiederverwendbaren ES5-Prototyp mit der festen Datenbank
`StreamX-Phase6C2-Fenced-IDB-Lab-v1`. Nur `control`, `generationA` und
`generationB` liegen darin; es gibt keine Kopplung an `app/storage.js`, keine
Änderung der Produktdatenbank. Die oben beschriebene separate Labor-UI
ergänzt jetzt den zuvor ausschließlich komponentenseitigen Stand.
Instanzkennung, Revision, Owner, Phase, Ziel, Zeiger und die jeweilige
synthetische Generation werden in denselben IDB-Transaktionen geprüft bzw.
geändert. Reservierung, Batch, Recovery, Release, Cleanup und Zeigerwechsel
geben einen Token erst nach `transaction.oncomplete` zurück. Veraltete
Revisionen werden verworfen. Das Modul stellt keine offenen IDB-Handles oder
Transaktions-Hooks bereit; Abbrüche betreffen ausschließlich die intern
besessene Transaktion.

`open()` bricht ein nötiges `upgradeneeded` ab und validiert anschließend die
exakte Datenbankversion, die drei Stores und deren Keypaths. `create()` ist
explizit, erzeugt nur eine neue Datenbank und lehnt eine vorhandene nach
Schema-/Zustandsvalidierung ab. Zufällige 128-Bit-Instanzkennungen benötigen
`crypto.getRandomValues`; fehlt die Quelle, wird die Erzeugung abgebrochen.
Fehlende, ungültige oder ausgeschöpfte Revisionen und unbekannte Schemata
bleiben gesperrt. Cleanup im Labor verlangt `confirmed === true` plus einen
privaten, an Instanz/Revision/aktive Generation gebundenen
`verifyRestart()`-Fixture-Nachweis. Die Komponente erzwingt dabei nur, dass
dieser Owner das bereits vorhandene DB per `open()` geöffnet und die aktive
synthetische Generation vollständig geprüft hat. Sie erzwingt **weder** einen
neuen Dokument-/Prozesskontext noch einen neuen Boot relativ zur
Veröffentlichung. Nur der Browser-Test-Harness öffnet vor dem Nachweis ein
neues iframe-Dokument. Das ist kein tatsächlicher Restart-Proof und keine
Produktions-Cleanup-Autorisierung. Öffentliche Proof-Objekte werden gegen eine
getrennte private Kopie validiert; mutierte oder stale Proofs werden abgelehnt.

Der Code bleibt ES5 und verwendet keine Promise-/Fetch-/Worker-Abhängigkeit.
Samsungs [Web-Engine-Kompatibilitätsmatrix](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
führt IndexedDB und Web Cryptography für den Tizen-4.0-Web-Engine-Zweig auf;
das ist eine Dokumentationsprüfung, kein Lauf auf dem 2018-TV. Fehlt
`crypto.getRandomValues`, stoppt die Erzeugung fail-closed.

`readFirstPage()` liest ausschließlich Control-Metadaten, Generation-Metadaten
und höchstens die angeforderte Seite plus einen Lookahead-Eintrag (maximal 51
Datensätze). Es verlangt einen unveränderten Idle-Snapshot und prüft
Fixture-Version, Verified-Marker, Count-/Seitenkonsistenz, fortlaufende Keys
und jeden zurückgegebenen Datensatz; fehlerhafte Ergebnisse werden verworfen.
Es führt keinen Vollscan aus. Ein Aufruf von `open()` auf einer nicht
vorhandenen Datenbank bricht die Initialisierungs-Transaktion ab; der native
Chromium-Test bestätigt, dass danach keine Datenbank angelegt ist.

Diese Begrenzung ist absichtlich **kein vollständiger Integritätsbeweis**:
Bei Seitengröße 50 prüft der Pfad höchstens Keys 1–51. Wenn Metadaten `count:
100` melden und Key 80 beschädigt oder ein zusätzlicher Key 101 vorhanden ist,
bleibt dieser Fehler außerhalb der gelesenen Seite/des Lookaheads unsichtbar.
Die lokale Count-/`hasMore`-Konsistenz prüft nicht die gesamte Store-Anzahl
oder den Restbestand. Nur die getrennten synthetischen
`verifyCandidate()`-/`verifyRestart()`-Vollscans untersuchen diesen Fixture-
Bestand vollständig; auch sie beweisen keine realen Kataloge.

Das Modul hat keine öffentliche Cancel-API und reicht keine
Transaktionshandles weiter. Ein interner Abort verwirft nur die eigene
Transaktion der jeweiligen Operation; er ist kein Mechanismus, fremde oder
parallel laufende Transaktionen abzubrechen. Der native Browserregressionstest
abortiert einen absichtlich kollidierenden Batch und bestätigt danach über
eine zweite IndexedDB-Verbindung einen erfolgreichen, unveränderten Snapshot.
Damit ist diese eine Isolationseigenschaft getestet, nicht ein allgemeines
Cancel-/Shutdown-Protokoll.

Die komplette Inhaltsprüfung für Candidate/Restart und der Eintragvertrag
gelten ausschließlich für die synthetischen Records `{key, value:
"fixture-<key>"}` bis 50.000 Einträge. Das ist keine Prüfung realer
Katalogformate, kein Beweis gegen externe/manuelle IDB-Manipulation, keine
Tizen-Mehrprozessgarantie und kein echter Geräte-Neustart. Nur der
Browser-Test-Harness erzwingt ein Reopen in einem neuen gleich-originigen
iframe-Dokument vor jedem Fixture-Scan; die Komponente selbst erzwingt diese
Grenze nicht. Ein Browser-/TV-Prozessneustart ist damit nicht bewiesen.
Details: [ADR-0003](docs/ADR-0003-fenced-idb-component.md).

### Verifikation dieses Komponentenstands – 2026-12-22

- `node --expose-internals --test labs/phase-6c2-idb/tests/*.test.js`:
  **90/90 bestanden**; dies sind bestehende Host-/Modelltests, keine nativen
  IndexedDB-Tests.
- `node --expose-internals labs/phase-6c2-idb/tests/validate.js`: **bestanden**;
  ES5-Parser für `owner/fenced-idb.js` sowie bestehende Isolation,
  Tizen-Manifest und Release-Allowlist.
- `node scripts/prepare-release.js --check`: **bestanden** (22 öffentliche
  Dateien plus lokaler Config-Slot; lokale private Config nicht gelesen).
- XML-Parse von `app/config.xml`: **bestanden**.
- `tests/browser-owner.html`, Playwright Chromium auf frischer Origin
  `127.0.0.1:18780`, ohne Virtual Time: **PASS**. Ergebnistext:
  `PASS native IDB: reservation race; recovery/reuse and delete ABA; abort
  rollback/isolation; verified switch; active protection; private-snapshot restart
  proof; bounded/corrupt-page rejection; no-create reopen; invalid
  revision/schema fail closed`. Getestet wurden
  konkurrierende Reservation (genau ein Gewinner), Recovery/Reopen/Reuse mit
  verspätetem Writer, Cleanup-ABA mit verspätetem Delete, Rollback eines
  nativen IDB-Aborts, Candidate-Verifikation und späterer Zeigerwechsel,
  aktiver Cleanup-Schutz, Confirmation-/Restart-Proofs einschließlich
  mutierter stale Proofs, begrenzte First-Page-Lesezahl, fehlerhafte
  Metadaten/Records, No-Create-Open, fehlende/überlaufene Revision und
  Ablehnung eines vorhandenen bzw. zusätzlichen Schemas.

Der Browserbefund ist ausschließlich natives Chromium-IDB-Verhalten mit
synthetischen Fixture-Daten. Er ersetzt weder die ausstehenden vollständigen
Host-/Browser-/Neustarttests für die App noch Tizen-4.0-/TV-Abnahme. Kein
WGT-Build, keine Signierung und kein physischer Fernseher wurden verwendet.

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
