# Phase 2F – Performance und Stabilität, StreamX 1.3.0

Stand 10.12.2026. Referenz `da172894456188db7adfd8f3401d8e54d9a99529` / 1.2.3,
Branch `ui-redesign`. Neue Entscheidung: verbleibende Phase-2-Arbeit lokal bündeln,
danach eine gemeinsame Abnahme 1.3.0. Kein Commit, Push, WGT oder TV-Aufruf hier.
Private Konfiguration, echte Katalogdaten und Zertifikate nicht gelesen.

## 1. Quellenbefund statt behaupteter TV-Ursache

Eigentümerbefund: **1.2.2 benötigt zuletzt 30 s App-Start, ca. 2 s Senderwechsel**.
1.2.3-Phasenwerte wurden noch nicht auf dem TV ausgewertet. Das sind keine
unter identischen Bedingungen instrumentierten Messreihen. Weder AVPlay noch
Flash, IndexedDB oder die Katalogprüfung ist dadurch als alleinige Ursache bewiesen.

Tatsächlicher kritischer Pfad, aus `index.html`, `app.js:initialize`,
`catalog-repository.js:active/validate`, `catalog-browser.js:load`:

| Schritt | Startrelevanz / Behandlung |
| --- | --- |
| Frühes `startup-trace.js`, CSS, synchrone Runtime-Scripts | Parser-/Lade-/Ausführungsreihenfolge blockiert vor Appstart. Eigene JS-Module aus lokaler Quelle, SDK-/Seedanteil nur zusammen messbar. Plattformladezeit und echter Paint bleiben Gerätefragen; keine riskante dynamische SDK-Nachladeroute eingebaut. |
| Controller/History/Session/Router/Listen konstruieren | Kleine Objekt-/Handlerinitialisierung, kein nativer Open/Prepare, keine History-Lesung. Bereits lazy, durch Hosttest abgesichert. Ein neues Proxy-/Initialisierungszustandssystem ist ohne Kostenbeleg nicht sinnvoll. |
| `repository.init`, IDB öffnen/Schema prüfen | Vor jedem lokalen Zugriff erforderlich. Keine Stores/Indizes oder Versionen geändert. |
| Aktiven Zeiger lesen, Generation vollständig prüfen | Linearer Pflichtanteil: jedes Recordformat, Normalisierung, abgeleitete Felder, Identität/Sequenz, Duplikatordinal, Mengen und Gruppenintegrität. Vorher ein Cursor-Callback je Record, zusätzlich Indexprüfungen. Genau diese Requestroute wird optimiert. |
| Vorherige Generation bei bewiesener Korruption | Dieselbe vollständige Prüfung, passendes URL-Paar, atomare Wiederherstellung und erneuter Zeigervergleich. I/O-Fehler sind kein Korruptionsbeweis. Unverändert. |
| Konfigurationspaar und letzte Live-Gruppe | Kleine metadatenbasierte Reads; aktive URL kanonisch aus DB, Spiegelwarnungen nonfatal. Kein Providerrequest. |
| Gruppe/50 Gruppenmetadaten und erste 100 Sender | Gebundene Indizes, bestehendes Read-Gate und Cache; keine Gesamtliste. Weitere Bereiche und Serienindex erst auf Anforderung. |
| DOM-Pools/Fokus, Layoutprobe, Bereitschaftstimer | Erste bedienbare Live-Ansicht. Kein Warten auf Logos/Stream, kein großer DOM-Aufbau. Sichtbarer Paint ist damit noch nicht physisch bewiesen. |
| Logos, Cleanup, weitere Ansichten, Wiedergabe/History | Bereits verzögert bzw. bedarfsgesteuert. Cleanup separat nach erster Ansicht; keine Vorverlagerung. |

`getActive` muss einen ungeprüften Bestandskatalog vollständig prüfen. Die
bestehenden Metadaten enthalten kein unabhängig vertrauenswürdiges Prüfsiegel
für nachträgliche beschädigte Inhalte. Counts oder `status:complete` alleine
erkennen z.B. falsche URL-/Such-/Identitätsfelder nicht. Deshalb **keine reduzierte
Startprüfung und keine ungesicherte Hintergrundfreigabe**. Physische Crash-Recovery
ist weiterhin nicht nachgewiesen; die Optimierung nimmt keine neue Garantie an.

## 2. Implementierte begrenzte Leseroute

`catalog-repository.js:validate` nutzt optional `IDBObjectStore.getAll(range,250)`.
Nur Werte aus derselben generationengebundenen Primärschlüsselspanne, maximal
250 Records pro Transaktion; kein unbegrenztes `getAll()`. Jedes Record durchläuft
weiter `Catalog.validateStored`; Duplikatfamilien werden unverändert per Indexcount
geprüft, Gruppen anschließend mit Count und erstem echten Record verglichen.

Nach Requesterfolg ist noch kein Erfolg freigegeben: der bisherige IDB-Driver
wartet unverändert auf `transaction.oncomplete`. Fehler/Abort/Quota führen durch
dieselben Rückwege; kein leerer/halber Katalog wird aktiv. Die Write-Batches,
Leaseverlängerung, Persistenzvalidierung, Prepare-Capability, CAS-Publikation,
Katalog-/URL-Paarung, vorherige Generation und Bereinigung wurden nicht ersetzt.
Keine Timer/Promises halten eine native Transaktion künstlich offen.

- API fehlt: alter Cursorpfad mit denselben 250er-Transaktionsabschnitten.
- Synchrones `NotSupportedError`: für diese Repositoryinstanz auf Cursor wechseln.
- Andere synchrone Fehler: bisheriger Transaktionsfehler; keine stille Umgehung.
- Asynchrone Requestfehler/Quota/Abort: Vorgang schlägt sicher fehl. Kein
  pauschaler Fallback, der einen echten Speicherfehler versteckt.
- Nicht-arrayförmige/überlange Antworten, falsche Reihenfolge, fehlende oder
  zusätzliche Records bleiben Fehler. Zeiger am Ende erneut prüfen.
- Interne Option `bulkValidation:false` ermöglicht deterministische Cursor-
  Vergleichstests; kein neues UI, keine private Konfigurationsänderung erforderlich.

Kompatibilitätsgrundlage: Googles [Chrome-48+-Beispiel](https://googlechrome.github.io/samples/idb-getall/)
dokumentiert Bulk-Reads mit Featurecheck und Cursorfallback. Die
[Samsung-Plattformtabelle](https://developer.samsung.com/smarttv/develop/specifications/general-specifications.html)
ordnet 2018 Tizen 4.0/Chromium M56 zu. Daraus wird **kein tatsächlicher getAll-
Gerätenachweis** abgeleitet; die vorhandene Cursorroute bleibt verpflichtend.
ES5, vorhandene KeyRanges und Standard-Callbacks; kein getAllRecords, Promise-
Transaktionsmodell, Worker, Stream, neues Privileg oder neue Abhängigkeit.

## 3. Messung und Ressourcen

Bestehender früher JS-Marker/Modulladepfad bleibt erhalten. Neue feste Phasen
`catalog.entries`, `catalog.groups`, `catalog.bulk`, `catalog.cursor` unterscheiden
Eintragsarbeit, Gruppenintegrität und tatsächliche Leseroute. Diagnose lokal über
**PLAYLIST → Performance / Messwerte**, weiterhin nur Labels/Zahlen, 256 Ereignisse
plus feste Aggregate, kein URL-/Namens-/Such-/Credentiallogging oder Versand.

Die Oberfläche bleibt auf 40/24 Zeilen je Liste, global 80/48, drei 100er-Cache-
seiten und eine Gruppenseite begrenzt. Read-Gate: zwei aktive/vier wartende Jobs,
ein Prefetch; Logos drei aktive/40 Queue/64 Cache. Validierung hat zusätzlich
höchstens 250 vorübergehende Records, unabhängig von Kataloggröße; **kein festes
Bytebudget**, da Metadatenlängen variieren. Nicht als neue 250 dauerhafte UI-
Cacherecords zählen. State enthält weiterhin keinen vollständigen Senderarray.

AVPlay-/Session-/VOD-/Logo-/Remotealgorithmen sind gegenüber `da17289` unverändert.
Ein nativer Owner, Prepare 20 s, Seek 8 s, Progress 30 s, maximal drei Opens mit
1/2-s-Backoff, BLOCKED ohne vorgetäuschten nativen Abbruch. Timer-/Listener-/
Resumegrenzen im vorhandenen Code geprüft und durch neue Langlauf-/Kombinationstests
abgesichert; keine neue Transportoperation beim Navigieren oder Synchronisieren.

RAM/freier Flash/Quota am TV bleiben **unbekannt**. Node-Heap/RSS beinhalten auch
den gesamten synthetischen Datenbankserver, Quelldaten, Indexmodell und VM. Sie
sind weder TV-RAM noch Peakwerte oder native Speicherlimits. Kein Quotaexperiment.

## 4. Reproduzierbarer Vorher-/Nachher-Vergleich

`scripts/benchmark-phase2f.js` lädt für `baseline` exakt das veröffentlichte
Repositorymodul aus `da17289` im RAM. Beide Seiten nutzen denselben optional
getAll-fähigen Hostadapter; alte Produktion verwendet weiterhin Cursor.
Andere Runtimequellen, Generator, Modelle, Zähler und Harness bleiben im Paar
gleich. Kein Checkout oder privates Seedlesen. Neue Daten: ausschließlich
synthetisch, reservierte `.invalid`-Domain, keine automatischen Medienanfragen.

```powershell
node --expose-gc scripts/benchmark-phase2f.js baseline docs/PHASE-2F-BASELINE.json
node --expose-gc scripts/benchmark-phase2f.js optimized docs/PHASE-2F-OPTIMIZED.json
```

2k/10k/50k/75k/100k/200k; ein Lauf je Größe, GC außerhalb der Messfenster, getrennte
Prozesse, gleiche Reihenfolge. Seedimport nicht im Startup, Parser und Sync separat.
Konsekutive Größen/JIT/Timer/GC/Hostlast beeinflussen Zeiten; kein statistisch
isolierter TV-Vergleich. Die JSONs enthalten effektive Quellfingerprints, Phasen,
Requests, Cursor/Bulk-Zähler, DOM-/Readbudgets und gesampelte Speicherindikatoren.
`startupReads` zählt bis Modell-Idle **einschließlich Wartung**, nicht nur bis Paint.
Erster angehängter Knoten, JS-Bereitschaft und tatsächlich verarbeitete Eingabe
sind getrennte Indikatoren. Verschachtelte Zeiten nicht addieren.

### Endgültige Messreihe

[Referenzdaten](PHASE-2F-BASELINE.json), [optimierter Stand](PHASE-2F-OPTIMIZED.json).
Node v26.14.0, Windows x64, ein Paar nach der vollständigen Produktsuite; keine
gleichzeitige Testsuite/Hostlayoutprüfung. Gleiche Modell-, Harness- und Benchmark-
fingerprints auf beiden Seiten. Parsermessung **ohne Fixturesynthese**, ein
asynchroner Lauf pro Größe; Sync einschließlich Parsing, Staging und Vollprüfung.
Frühere Zwischenreihen nicht übernommen. Im abschließenden Benchmark wird der
wirkliche `sender-overlay`-Kontext nach einem neuen OK ausdrücklich geprüft.

Zeiten in ms. JS-bereit ist der bisherige Readinessmarker, kein Paint/TV-Launch.
Requests umfassen das Modell bis Idle einschließlich nachgelagerter Wartung.

| Einträge | JS-bereit vorher | JS-bereit nachher | Vollprüfung vorher | Vollprüfung nachher | Requests vorher → nachher |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2.000 | 145 | 485 | 35 | 131 | 2475 → 483 |
| 10.000 | 523 | 181 | 421 | 132 | 10540 → 580 |
| 50.000 | 763 | 540 | 700 | 487 | 50540 → 740 |
| 75.000 | 1100 | 809 | 1046 | 748 | 75540 → 840 |
| 100.000 | 2108 | 1147 | 2029 | 1071 | 100540 → 940 |
| 200.000 | 3157 | 2584 | 3088 | 2485 | 200540 → 1340 |

In **allen sechs Größen**: weiterhin N vollständig geprüfte Records, **0** Playlist-
requests, **0** materialisierte `state.entries`, **0** native Aufrufe vor bewusster
Medienwahl, maximal **250** im Bulk-Read. Bei durch 250 teilbaren Mengen kommt ein
leerer Abschlussbatch hinzu. Weniger Requestevents ist ein deterministischer
Strukturbefund, **kein Nachweis** gleicher Reduktion nativer Flasharbeit oder TV-Zeit.

Die 2k-Einzelmessung ist **langsamer**, ebenso einzelne Sync-/Parserwerte. Diese
Werte bleiben sichtbar; Hoststreuung/JIT/GC wurden nicht isoliert, eine exakte
Ursache ist nicht nachgewiesen. Keine Aussage „überall schneller“ oder pauschale
Beschleunigungsquote. Die vollständige Prüfung bleibt O(N), Gruppenprüfung O(G).

| Einträge | Async-Parser vorher → nachher | Sync vorher → nachher | Gruppenwechsel nachher | Senderoverlay nachher |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 83.418 → 114.467 | 301.563 → 890.011 | 35.639 | 53.515 |
| 10.000 | 563.427 → 601.744 | 2469.480 → 1163.134 | 26.159 | 61.298 |
| 50.000 | 2741.859 → 2965.902 | 8921.003 → 6128.573 | 20.104 | 108.244 |
| 75.000 | 4616.168 → 4210.348 | 12677.445 → 11237.112 | 28.077 | 157.485 |
| 100.000 | 5904.324 → 6355.216 | 15082.202 → 12737.048 | 24.792 | 144.441 |
| 200.000 | 11541.265 → 10308.053 | 27258.964 → 27614.129 | 27.991 | 368.885 |

Der Parser wurde nicht geändert. Asynchroner Wall-Time-Anteil enthält Timer-
Backpressure; nicht mit synchronem Parsermedian gleichsetzen. Im 200k-Hostmodell
liegt das Senderoverlay **über dem Entwicklungsziel 200 ms**. Der Testadapter
(`tests/helpers/idb-model.js:source/list/get`) erzeugt beim ersten Punktzugriff
eine sortierte In-Memory-Indexansicht. Die echte Repositoryabfrage bleibt ein
gebundener `IDBIndex.get`, kein Produktions-JS-Vollarray. Daher enthält dieser
Hostwert auch Modellindexkosten; weder Zielerfüllung noch TV-Regressionsbeweis.

Nach bewusster Overlayöffnung jeweils **298 DOM-Elemente**, **32 Sender- und 16
Gruppenzeilen**, innerhalb der bisherigen globalen 80/48-Budgets. Gleiche UIgröße
über alle sechs Kataloggrößen; erster Bibliotheksviewport bleibt begrenzt.

| Einträge | Node-Heap nachher vor Optimierung MiB | Node-Heap nachher mit Optimierung MiB | RSS optimierter Hostprozess MiB |
| ---: | ---: | ---: | ---: |
| 2.000 | 18.14 | 18.95 | 82.00 |
| 10.000 | 43.42 | 55.41 | 167.75 |
| 50.000 | 162.51 | 201.80 | 383.93 |
| 75.000 | 333.80 | 355.86 | 660.93 |
| 100.000 | 552.40 | 632.59 | 978.89 |
| 200.000 | 1021.30 | 1187.29 | 1320.79 |

Die Modellprozesse sind groß und die Samples steigen teilweise. **Kein Nachweis
einer Speicherverbesserung.** Sie enthalten vollständigen Modellserver/Indizes,
Fixtures und Node/VM; aus diesen Zahlen keine TV-RAMbelegung oder Quota ableiten.
GC nach dem letzten Messfenster ist keine zusätzliche tatsächliche Peakmessung.

### Bestehende Benchmarks und Gesamtabnahme

Alle drei vorhandenen Scripts unverändert erneut erfolgreich. Ihr bisheriges
IDB-1-Modell hat standardmäßig kein getAll, prüft also weiterhin die **Cursor-
Kompatibilitätsroute**. Die neue Paarreihe und 38 Regressionen prüfen zusätzlich
die optionale Bulkroute. Alte Messdateien bleiben unverändert.

| Einträge | Synchroner Parsermedian ms | Repository-Import ms | Wiederöffnung/Vollprüfung ms | Erstes Sender-DOM im Startupmodell ms |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 27.157 | 313.633 | 42.306 | 148.526 |
| 10.000 | 41.408 | 1340.951 | 127.815 | 214.657 |
| 50.000 | 236.738 | 5340.445 | 638.954 | 797.692 |
| 100.000 | 262.663 | 10328.868 | 1372.168 | 1485.632 |

Weitere Einzelbedingungen in den bestehenden Scripts; Rohwerte temporär unter
`$env:TEMP/streamx130-{parser,repository,startup}.json`. Keine kontrollierte
isolierte Hostlast/JIT-Reihe; auch erhöhten 2k-Parsermedian nicht schönrechnen.
Alle Startupgrößen null Playlistrequests und null Vollkatalogeinträge im State.

**517/517 Produktfälle + 45/45 unveränderte Labfälle PASS**, 38 neue Fälle über
479 bestehenden, 0 Fehler/Skips/Abbrüche. Syntax/ES5, XML/Python/Privacy,
Releasegrenze und beide 1080p-/720p-Hostlayouts bestanden. Details und Grenzen
im [Integrationsbericht](PHASE-2G-INTEGRATION-REPORT.md).
Alle **21 öffentlichen Produktionsfingerprints** nach den abschließenden Läufen
kontrolliert; keine nachträgliche funktionale Änderung zur Ergebnisanpassung.
Kein neuer Remote-CI- oder TV-Nachweis dieses Auftrags.

## 5. Gerätefragen und Rückrollpfad

Gemeinsamer [TV-Plan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md), keine Einzelprobe/WGTs
hier. Insbesondere tatsächliche Leseroute, Dauer/Responsivität eines 250er-Batches,
Gruppenanzahl/Indexkosten, SDK-/Dateiladezeiten, Flashlatenz, Paint und warme/kalte
Starts erfassen. Große oder lange Recordfelder können einen Batch langsamer machen;
auch Gruppenintegrität bleibt O(Gruppen). Keine Ursache ohne neue Messwerte nennen.

Quellrückrollpunkt **da17289 / 1.2.3**, mit bislang fehlender neuer Geräteabnahme.
Letzter vom Eigentümer abgenommener AVPlay-Stand **00f37f6 / 1.2.2**. Gleiche App-
Identität/Autor und ggf. höher versionierter Forward-Rollback, keine Deinstallation,
Schemaänderung oder Datenlöschung. Keine Rückrollaktion oder Phase 3 ausgeführt.
