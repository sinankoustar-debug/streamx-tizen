# Phase 1 — Arbeitspaket A: Parser und Katalog

Stand: 08.12.2026. Schritte 1 und 2 des [Implementierungsplans](PHASE-1-IMPLEMENTATION-PLAN.md).
Produktivmodule implementiert und auf dem Host geprüft; keine neue TV-Abnahme.
Schritt 0 bleibt mit den im [Gerätebericht](PHASE-1-STEP-0-REPORT.md) akzeptierten Einschränkungen abgeschlossen.

## 1. Umfang und Grenzen

`app.js` nutzt jetzt die eigenständigen Module `js/m3u-parser.js` und `js/catalog.js`.
Die bisherige Parserimplementierung ist aus der App entfernt und als unveränderte
Testreferenz in `tests/fixtures/phase0-parser.js` erhalten. Keine echte Playlist,
private Konfiguration oder Zugangsdaten wurden gelesen, verändert oder ausgegeben.
Alle Testdaten stammen aus dem bestehenden synthetischen `.invalid`-Generator.

Das Katalogmodell und seine Abfragen sind produktiv angebunden. Ein M3U-Ladevorgang
baut seinen neuen Katalog lokal auf und übernimmt ihn erst nach vollständiger
Parser-/Katalogvalidierung. Fehlgeschlagene oder überholte Ladevorgänge ersetzen den
vorhandenen Katalog nicht. Fortschritt erscheint im vorhandenen Einstellungstext;
Layout, Senderdarstellung und Fernbedienungssteuerung werden nicht neu gestaltet.

**Noch nicht implementiert:** IndexedDB-Repository, persistente Generationen,
atomarer Katalog-/URL-Commit, Offline-Start, einmaliger Bootstrap und dauerhafte
Live-Gruppenpräferenz. Das sind B/C. Insbesondere bleiben der bisherige automatische
Startdownload und das bisherige Zurücksetzen des Players nach einem erfolgreichen
vollständigen Laden in A erhalten. A ist keine vollständige Phase-1-Umstellung.
„Alle“, vollständiges DOM-Rendering und sofortige Logos bleiben bis Phase 2 bestehen.
Wiedergabe, Xtream-Import und Episodenauflösung verwenden weiterhin die bestehenden
Funktionen. Nur der Datenladezugriff erhält Generationstoken gegen verspätete Ergebnisse.

## 2. Parserarchitektur und Kompatibilität

- UMD-Modul: `window.StreamXM3U` im Browser, `require()` für Host-Tests. Keine
  DOM-, Netzwerk-, Speicher-, Worker- oder Promise-Abhängigkeit im Parser.
- Direkter Scan des vorhandenen Texts mit Zeilenposition; kein `split()` des ganzen
  Dokuments, kein vollständiger Zeilen-Zwischenarray und keine BOM-Kopie des Texts.
  Das heruntergeladene Dokument selbst bleibt bis zum Abschluss im Speicher.
- `EXTINF` und die nachfolgende URL dürfen in verschiedenen Batches liegen.
  Standardgrenzen: 250 Einträge, 500 Zeilen, 65.536 UTF-16-Codeeinheiten und kooperatives
  8-ms-Lesebudget je Slice. Die zuerst erreichte Grenze beendet den Batch.
- Einzelne Zeilen über 65.536 Zeichen werden gezählt und übersprungen; dabei wird
  ausstehende Metadatenzuordnung verworfen. Die Grenze ist konfigurierbar.
  Die native Suche nach einer Zeilengrenze und eine einzelne Operation sind nicht
  präemptiv unterbrechbar; das Zeitbudget ist keine garantierte maximale Blockierzeit.
- Metadaten werden einmal vorwärts ausgewertet. Bekannte Attribute werden direkt
  übernommen; unbekannte Werte werden übersprungen. Lange Wörter ohne `=` führen
  nicht zu unbeschränktem RegExp-Backtracking.
- BOM, LF/CRLF, doppelte/einfache/unzitierte Attribute, Groß-/Kleinschreibung der
  Attributnamen, `#EXTGRP`, Kommentare und Kommas im Anzeigenamen bleiben unterstützt.
  Die Klassifizierung bleibt gruppenbasiert: Serie/Staffel hat Vorrang vor Film/VOD,
  sonst Live. Kein EPG und keine neue Dateiendungs-/Codec-Klassifizierung.
- Verwaiste URLs, unvollständige Einträge, kaputte Zitate und überlange Zeilen
  werden kontrolliert behandelt. Diagnostik enthält ausschließlich Zähler und feste
  Fehlercodes, keine Inhaltszeilen oder URLs. Leere/ungültige Gesamtkataloge werden
  vor Übernahme abgewiesen. URL-Prüfung bedeutet vorhandene Zeichenkette, keine
  Netzwerkerreichbarkeit oder Einschränkung auf HTTP; bisherige URI-Schemata bleiben erhalten.

### Gezielte Korrektur gegenüber der Referenz

Der bisherige Parser trennte `EXTINF` immer am ersten Komma, auch innerhalb eines
zitierten Attributwerts. Bei `tvg-name="Imaginary, Film"` gingen dadurch nachfolgende
Gruppenattribute verloren. Die neue Auswertung nimmt das erste Komma außerhalb
eines Attributwerts. Das behebt Namen, Logos mit Kommas und die Filmklassifizierung
in den bereits vorhandenen synthetischen Daten. Das Klassifizierungsregelwerk selbst
ist unverändert. Separate Regressionen dokumentieren diesen beabsichtigten Unterschied.

Unvollständig zitierte Metadaten werden jetzt verworfen statt als zufälliger
Resttext interpretiert. Beim Katalogaufbau erhalten leere Namen/Gruppen die definierten
Fallbacks `Unbekannt` / `Ohne Kategorie`; normale Parserfelder bleiben erhalten.

### Parservertrag für B

| API | Vertrag |
| --- | --- |
| `createReader(text, options)` | Pull-Reader für Tests/Adapter; `readBatch(limits)` liefert `entries`, `done`, `progress`. Metadatenzustand bleibt zwischen Batches erhalten. |
| `parseAsync(text, options)` | Produktiver Callback-Pfad; zunächst asynchron, dann jeweils ein begrenzter Slice. Liefert Job mit `cancel()`, `progress()`, `isWaiting()`. |
| `onBatch(entries, progress, resume)` | Sink bestätigt mit `resume()` erst nach Abschluss seines eigenen Batches, später z. B. einer IDB-Transaktion. Bis dahin wird nicht weiter gelesen. Doppelte/späte Bestätigungen werden ignoriert. `resume(error)` beendet mit festem Sink-Fehlercode. |
| `onProgress`, `onComplete`, `onError` | Exakte monotone Zähler; Completion erst nach Bestätigung des letzten Batches in einem weiteren Timer-Turn. Sink-Ausnahme nach Bestätigung kann daher keinen Erfolg veröffentlichen. Nach Fehler/Abbruch keine weitere Completion. |
| `cancel()` / `release()` des Readers | Textreferenz und ausstehende Metadaten freigeben; spätere Reads werden zurückgewiesen. Abbruchmeldungen und Fehler geben keine ursprünglichen Exceptiontexte weiter. |
| `parse(text)` | Synchroner Komfort-/Referenzpfad für Host-Tests und Benchmarks; nicht der produktive App-Ladepfad. |

Abbruch stoppt Parser-Timer und zukünftige Batches; er ist kein Netzwerk-Abort.
Generationsprüfungen in der App verwerfen späte Fetch-/Parser-/Xtream-Ergebnisse.
Die vollständige Synchronisierungszustandsmaschine folgt in C.

## 3. Katalogmodell, Identität und Indizes

`window.StreamXCatalog` ist ebenfalls ES5, rein im Speicher und unabhängig vom Parser.
`FORMAT_VERSION = 1` bezeichnet das **Recordformat**, nicht eine bereits angelegte
IndexedDB-Schemaversion. Es gibt keine Datenbankzugriffe, Metadatenveröffentlichung
oder Speicherung einer Playlist-Quell-URL in diesem Modul.

| Recordfeld | Bedeutung |
| --- | --- |
| `catalogId`, `sequence`, `formatVersion` | Generation und lückenlose Reihenfolge; spätere Repository-Schlüssel `(catalogId, sequence)`. |
| `id` | Bestehende TVG-ID unverändert; wird nicht mit einer technischen Eintragsidentität überschrieben. |
| `stableId`, `duplicateIndex` | Kollisionsfreie, längenpräfixierte Inhaltsidentität aus Typ, TVG-ID, Stream-URL, Name, Gruppe und Logo, ergänzt um die Vorkommensnummer identischer Records. |
| `name`, `group`, `type`, `url`, `logo` | Normalisierte bestehende Nutzfelder; Typ ist `live`, `movies` oder `series`. |
| `groupId`, `searchName`, `searchGroup` | Deterministische typgebundene Gruppe sowie einmalig normalisierte Suchfelder. |

Unveränderte Einträge behalten ihre Identität über Neuordnung und Kataloggenerationen.
Doppelte Namen/TVG-IDs werden nicht zusammengeführt; auch abweichende URLs, Gruppen
oder Logos unterscheiden Records. Vollständig identische Duplikate bleiben mit
deterministischen Vorkommensnummern erhalten; sie haben keine darüber hinausgehende
individuelle Identität. Eine Inhaltsänderung erzeugt eine neue Identität und fällt
später unter die geplante Auswahl-Reconciliation.

Die Identität ist absichtlich kein verkürzter Hash mit Kollisionsannahmen.
**IDs enthalten Inhaltsdaten einschließlich URLs und sind nicht als öffentliche,
anonymisierte Diagnosekennungen geeignet. Niemals IDs/Records in Fehlern oder Logs ausgeben.**
Längere IDs kosten Speicher; die Abwägung und die tatsächliche TV-Speicherlast bleiben
zu berücksichtigen. Null-Prototyp-Tabellen verhindern Schlüsselkonflikte mit Namen wie
`__proto__` oder `constructor`. Records werden eingefroren; Rückgabe-Arrays sind getrennt
von internen Indizes und verändern diese nicht.

Beim Hinzufügen entstehen in einem Pass Recordspeicher, Typ-/Gruppen-Sequenzindizes,
Gruppenreihenfolge und Identitätslookup. Gruppenabfragen greifen direkt auf ihren
Bucket zu; sie benötigen keinen zuvor materialisierten vollständigen Live-Array.
Der In-Memory-Katalog selbst hält weiterhin alle Records; dies ist keine Behauptung
eines bereits implementierten, nur seitenweise geladenen IndexedDB-Katalogs.

Substring-Suche scannt ausschließlich den gewählten Typ-/Gruppenbereich über die
vorberechneten Suchfelder. Ein begrenzter Cache hält nur die letzte Suchanfrage und
ihre Treffersequenzen; weitere Seiten derselben Anfrage benötigen keinen erneuten Scan.
Eine erstmalige Suche über alle Live-Einträge bleibt linear. Kein globaler Volltext-
oder Trie-Index und keine behauptete konstante Suchzeit.

| API | Repository-/App-Vertrag |
| --- | --- |
| `createBuilder({catalogId})`, `add()`, `addBatch()` | Normalisieren/validieren und inkrementell indizieren. Fehler machen den Builder unabschließbar; keine teilweise gültige Veröffentlichung. |
| `finish(expectedCount)` | Nichtleere Records und erwartete Anzahl prüfen; ergibt unveränderlichen Katalog. `summary()` liefert Format, Generation und Counts, niemals `status: complete`. Repository entscheidet später über Speicherung/Commit. |
| `addStored(record)`, `validateStored(record, catalogId, sequence)` | Gespeicherte Records auf Format, Generation, Sequenz, Typen und abgeleitete Felder prüfen. Builder prüft zusätzlich Duplikat-Reihenfolge. Cursor kann Records einzeln zuführen. Kein IDB-Durabilitätsnachweis. |
| `getBatch(offset, limit)` | Geordnete Records zum Serialisieren, Standard 250, maximal 1.000 je Aufruf. Keine Quell-URL-Metadaten. |
| `getGroups(type)`, `getGroupId(type, name)`, `resolveGroup(type, preferredId)` | Gruppen mit Counts und kanonischer Reihenfolge; ungültige Präferenz fällt auf erste nichtleere Gruppe zurück, ohne Live-Inhalt auf `null`. Synthetisches „Alle“ wird nicht im Modell erzeugt. |
| `count()`, `query({type, groupId, search, offset, limit})` | Bereichscount bzw. Seite mit `items`, `total`, `scanned`; fremde/fehlende Gruppe liefert leer, nicht versehentlich alle Einträge. Standardseite 250. |
| `getEntry(sequence)`, `getById(stableId)` | Direkter Recordzugriff ohne globale Suche. |

Für B: neuer Builder pro Staging-Generation; Sink-Acknowledge erst bei Transaktions-
`complete`, danach persistierten Inhalt per Cursor/`addStored` und Count prüfen.
Finale atomare Metadaten-/Zeiger-/URL-Transaktion und vorheriges Katalog-/URL-Paar
bleiben B-Aufgaben. Insbesondere darf `finish()` nicht mit einem IDB-Commit verwechselt werden.

## 4. Automatisierte Abnahme

**86/86 Node-Tests bestanden**, keine übersprungenen Tests im abschließenden Lauf.

- Referenzgleichheit für normale Altformate und separate Tests für korrigierte
  Attributkommas, kaputte Zitate, lange/überlange Zeilen und Prototype-Schlüssel.
- Batchgrenzen, Metadaten über Slice-Grenzen, Backpressure, doppeltes/spätes ACK,
  Abbruch vor/während Verarbeitung, Sink-Fehler und ACK mit anschließender Ausnahme.
- Klassen, Gruppen, normale/fehlende Gruppenpräferenz, stabile IDs bei Neuordnung,
  identische Duplikate, Lookups, Bereichs-/Suchanfragen und geschützte Records/Indizes.
- Record-/Format-/Generation-/Count-/Sequenz-/abgeleitete-Feldfehler, Roundtrip
  serialisierter Records und Indexvergleich mit einfachen Referenzfiltern.
- Vollständige Größenprüfungen 2.000/10.000/50.000/100.000; Typcounts jetzt korrekt
  70 % Live, 20 % Filme, 10 % Serien. Die Referenz enthielt wegen des Kommafehlers
  zu viele Live-Einträge; diese Abweichung ist kein neues Klassifizierungsregelwerk.
- App-VM mit tatsächlichen Lade-/Render-/Click-Handlern: Modulreihenfolge, bisheriger
  Startpfad, Typ-/Gruppen-/Suchauswahl, Wiedergabe, Fehlererhalt, überholte Requests,
  Parserabbruch sowie Xtream-Live/Film/Serie/Episoden. Keine privaten Skripte und
  keine echten Netzwerkanfragen; diese Modelle sind kein Samsung-Fernbedienungsnachweis.

Weitere Checks:

| Prüfung | Ergebnis |
| --- | --- |
| Node-Syntax für App, Module, Test-/Benchmark-/Prüfskripte | Bestanden. |
| ES5-Grammatik für `app.js`, Parser und Katalog | Bestanden mit Node-bündeltem Acorn, `ecmaVersion: 5`; kein npm-Paket installiert. |
| Lokale XML-/Identitäts- und Anbindungsprüfung | Bestanden: Manifest parsebar, App-/Package-ID und Tizen 4.0 unverändert, kein UnlimitedStorage; HTML bis auf zwei Modulreferenzen unverändert. Player-, Episoden-, Fokus- und API-Request-Funktionen sowie Altparser-Snapshot gegen den bisherigen Quellstand verglichen und unverändert. |
| Bestehender Python-Strukturvalidator | **Lokal nicht ausführbar:** `python` ist der Microsoft-Store-Alias, kein Python-Interpreter vorhanden. Nicht als bestanden gewertet. CI enthält weiterhin den Aufruf mit eingerichtetem Python 3. |
| GitHub Actions | Um Syntax, ES5, Tests und synthetischen Benchmark erweitert; **kein entfernter CI-Lauf ausgeführt**. Bestehende App-/Tizen-Strukturprüfung angepasst. |
| WGT-/TV-Prüfung | **Nicht ausgeführt**, ausdrücklich kein Build und keine Installation. |

Der ES5-Prüfer verwendet einen internen Node-Hostpfad. Falls Node diesen ändert,
scheitert die Prüfung ausdrücklich; das ist ein Tooling-Risiko, keine TV-Abhängigkeit.
Der ursprüngliche Sandbox-Teststart scheiterte an `spawn EPERM`; die Testläufe wurden
danach mit freigegebener lokaler Kindprozessausführung erfolgreich durchgeführt.

| Abnahmekriterium aus Schritt 1/2 | Stand |
| --- | --- |
| Parser ausgelagert, dokumentierte M3U/M3U-Plus-Regeln erhalten | Host-Tests bestanden; explizite Fehlerkorrekturen oben dokumentiert. |
| Begrenzte Arbeit, Fortschritt, Backpressure und deterministischer Abbruch | Implementiert und getestet; keine garantierte maximale TV-Latenz behauptet. |
| ES5-kompatible Produktionssyntax | Grammatikprüfung bestanden; neue physische TV-Abnahme ausstehend. |
| Index-/Referenzgleichheit, Reihenfolge und stabile Identitäten | Für alle vier Größen und Duplikat-/Neuordnungsfälle bestanden. |
| Fehlende Live-Gruppe / keine Live-Inhalte | Deterministische Modell-Fallbacks getestet; dauerhafte Präferenzspeicherung folgt in C. |
| Leere/fehlerhafte Records und inkonsistente Counts abweisen | Tests bestanden; gespeicherte Records per Adapter prüfbar, noch keine IDB-Integration. |

## 5. Reproduzierbare Host-Messung

Rohdaten einschließlich Min/Max und Quell-/Fixture-SHA-256:
[PHASE-1-PACKAGE-A-BENCHMARK.json](PHASE-1-PACKAGE-A-BENCHMARK.json).

```text
node --test tests/parser-catalog.test.js tests/app-data.test.js
node --expose-internals scripts/check-es5.js
node --expose-gc scripts/benchmark-playlist.js --output docs/PHASE-1-PACKAGE-A-BENCHMARK.json
python scripts/validate-project.py
```

Windows x64, Node **v26.14.0**, V8-Version im JSON; vollständig offline. Derselbe
unveränderte Generator erzeugt identische Bytes für Alt-/Neuparser; ein Warmup je
Größe, fünf Messungen pro synchronem Fall, alternierende Reihenfolge, explizite GC
außerhalb der Zeitmessungen. Tabellen zeigen Mediane in ms. Asynchroner Durchlauf
ist jeweils eine separate Messung mit Parser **und** Katalogaufbau, kein Median.
Timer-/GC-/Hostlast beeinflussen Wall-Time und Ausreißer.

| Einträge | Textbytes | Phase-0-Bericht: Parser, historisch | Altparser jetzt | Neuer Parser | Index/Validierung zusätzlich |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2.000 | 501189 | 14.666 | 4.203 | 4.985 | 6.319 |
| 10.000 | 2528136 | 47.556 | 19.702 | 19.659 | 27.704 |
| 50.000 | 12862794 | 354.791 | 100.316 | 105.451 | 143.831 |
| 100.000 | 25781141 | nicht gemessen | 204.179 | 207.176 | 344.049 |

Historische Phase-0-Werte bleiben unverändert. Runtime/Plattform und Eingabetextgrößen
stimmen überein, aber Phase 0 war ein einzelner Lauf mit Parserextraktion über `vm`,
dieser Vergleich nutzt CommonJS und warme Wiederholungen. Hostlast/GC wurden damals
nicht kontrolliert. **Keine pauschale Beschleunigung aus historischen Quotienten ableiten.**
Der kontrollierte Vergleich zeigt ähnliche Parserkosten, bei kleinen Fällen auch
Mehrkosten; der neue Parser ist nicht durchgängig schneller. Indexierung/Validierung
erledigen zusätzliche Arbeit, die die alte Parsermessung nicht enthielt.

Der Attributkomma-Fix verändert Gruppen-/Typzugehörigkeiten. Daher enthält der
Benchmark zusätzlich Referenzdurchläufe auf genau denselben korrigierten Records:

| Einträge | Wiederholte Gruppenbildung `indexOf` | Indizierte Gruppenliste | Direkte Gruppen-Seite | Erste Gruppensuche: gescannte Records |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 0.869 | 0.010 | 0.024 | 35 statt 1400 Live |
| 10.000 | 4.298 | 0.015 | 0.023 | 175 statt 7000 Live |
| 50.000 | 22.885 | 0.015 | 0.030 | 875 statt 35000 Live |
| 100.000 | 44.445 | 0.018 | 0.051 | 1750 statt 70000 Live |

Keine vollständige Live-Filterung ist vor einer Gruppen-Seite nötig. Die Abfragen
liefern hier höchstens 50 Records. Eine erneute Seite derselben Suchanfrage scannt
0 Records. Erstmalige globale Live-Substring-Suche bleibt linear und war in einigen
Messfällen langsamer als ein einfacher Referenzfilter; Min/Max und alle Werte stehen
im JSON. Der Gewinn besteht vor allem im Vermeiden wiederholter Typ-/Gruppenaufbereitung
und im begrenzten Suchbereich, nicht in einer behaupteten Volltextsuchmaschine.

| Einträge | Async gesamt ms | Slices | Größter Batch | Größter Slice inkl. Index ms | Heartbeat-Ticks | Größter Heartbeat-Abstand ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2.000 | 174.105 | 11 | 215 | 2.595 | 10 | 17.788 |
| 10.000 | 734.898 | 48 | 215 | 2.638 | 43 | 20.669 |
| 50.000 | 3540.200 | 235 | 215 | 9.143 | 218 | 25.021 |
| 100.000 | 6716.960 | 468 | 215 | 24.890 | 415 | 40.452 |

Heartbeat-Sollintervall: 5 ms, tatsächliche Timerauflösung nicht vorausgesetzt.
Die maximale Eintragszahl liegt wegen der 500-Zeilen-Grenze unter dem 250er-Limit.
Wall-Time enthält die Timerpausen; sie ist nicht mit der synchronen CPU-Zeit gleichzusetzen.
Die Ausreißer zeigen ausdrücklich, dass das 8-ms-Lesebudget weder GC noch Index-Sink-
Arbeit oder Host-Scheduling begrenzt. Es gibt daraus keinen realen TV-Bedienbarkeitsnachweis.

Heap-Snapshots nach den Fällen: 12.763 / 22.881 / 111.259 / 198.080 MiB.
Das sind Node-Momentaufnahmen einschließlich Text, Runtime, Indizes und verbliebener
Allokationen, keine Peaks, keine isolierten Kataloggrößen und keine Samsung-RAM-Werte.
Keine nachgewiesene Speicherreduktion oder ausreichende TV-Quota daraus ableiten.

## 6. Tizen, Risiken und Bereitschaft für B

Produktivcode bleibt ES5 mit Strings, Arrays, Null-Prototyp-Objekten, `Object.freeze`,
`Date.now` und Timer-Callbacks. Keine neuen Privilegien, Browser-Abhängigkeiten,
ReadableStream, Workers, Frameworks oder externen Pakete. Die App-Anbindung verwendet
die bereits vorhandenen Promises/Fetch-Funktionen; Parser/Katalog benötigen diese nicht.
Grundlagen: [Samsung Engine-Spezifikation](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html),
[Object.create](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/create),
[Object.freeze](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/freeze).
Das neue Modulverhalten wurde noch nicht auf M56 ausgeführt. Manifest, CSS und
Probe bleiben unverändert; neue Skripte sind im HTML statisch vor `app.js` referenziert.
Eine tatsächliche WGT-Packungsprüfung wird ohne Build nicht behauptet.

**Bereit für Arbeitspaket B:** ja, Parser-Sink, Recordformat, gespeicherte Validierung,
Gruppen-/Typabfragen und Serialisierungsbatches stehen zur Verfügung und sind mit
synthetischen Daten geprüft. B implementiert Schritte 3+6 gemeinsam; C bindet danach
Start-/Synchronisierungspolitik und Präferenzen ein. Schritt 7 begleitet beide.

Verbleibend: tatsächliche TV-Slicezeiten, Speicherdruck durch vollständigen Antworttext,
Records/Identitätsstrings und bisher unvirtualisiertes Rendering; Python-Validator lokal
nicht ausgeführt, Remote-CI noch offen. Nach B/C ist eine gebündelte normale TV-Prüfung
von Neustart, URL-Erhalt, manuellem Sync, Navigation und Wiedergabe vorgesehen.
Akzeptierte Probe-Lücken zu hartem Crash, Ressourcen, UnlimitedStorage und
Deinstallationsisolation werden dadurch nicht erneut zur Vorbedingung gemacht.

Geänderte/angelegte Dateien dieses Pakets: `app.js`, `index.html`, `js/m3u-parser.js`,
`js/catalog.js`, `scripts/benchmark-playlist.js`, `scripts/check-es5.js`,
`scripts/validate-project.py`, `.github/workflows/validate.yml`,
`tests/fixtures/phase0-parser.js`, `tests/parser-catalog.test.js`, `tests/app-data.test.js`,
`README.md`, dieser Bericht und die Benchmark-JSON. Bereits vorhandene Planänderungen
und Probe-Dateien werden nicht überschrieben.

Rollback: nur diese Paketänderungen zurücknehmen; ausgelagerten Parser/Modulreferenzen
und App-Anbindung gemeinsam zurücksetzen. Es gibt keine Datenbankschemamigration oder
TV-Installation zurückzurollen. Keine Commits, Pushes, WGT-Builds oder Installationen erfolgt.
