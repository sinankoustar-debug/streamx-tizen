# Phase 2, C.1 – Review, Integrationsabnahme und Kandidat 1.2.0

Stand: **09.12.2026**. Branch `ui-redesign`; Vergleichscommit
`5e60efe82212c27f600cb486bce90403af429ec0`. Paket A/B und vorhandene lokale
Dokumentationsänderungen erhalten. **Release-Kandidat 1.2.0 auf Quell-/Hostebene
vorbereitet, keine Geräte- oder Veröffentlichungsfreigabe.** Kein WGT-Build,
keine Installation, TV-/SDB-Aktion, Deinstallation, Zertifikatsänderung, Commit,
Tag oder Push. Private Konfigurationen und reale Playlistdaten nicht gelesen.

## 1. Reviewgrundlage und tatsächlicher Prüfumfang

AGENTS.md, Performance-Plan, Phase-1-Abschluss, Phase-2-Plan, A-/B-Berichte und
vorhandene Messdaten vollständig berücksichtigt. A besitzt eine separate
Messdatei; B dokumentiert seine Messwerte im Bericht. Die tatsächlichen Quellen
wurden geprüft, nicht nur deren Berichte oder die bisherigen grünen Tests.

Prüfumfang: HTML/CSS/Appcontroller; Metrics, Parser, Encoder, IDB-Driver,
Repository, CatalogBrowser, Seiten-/Sessionadapter, VirtualList, Logo-Scheduler,
Remote-Controller und Playback-UI; dazu Ereignis-/IDB-Hostmodelle, Release-Positivliste,
Bash-Helfer, Validatoren und sämtliche Workflowbefehle. Schwerpunkt waren
asynchrone Grenzen, Generations-/Fokusidentität, modaler Eingabebesitz,
Wiedergabeentkopplung, Back-/Seitenränder, Timer/Listener und Datenschutz.

Bestehender Zustand vor C-Korrekturen: **278/278 Tests PASS**, 148.935,4451 ms.
Der anschließend geprüfte Code hatte trotzdem reproduzierbare Randfehler.
Zehn neue Regressionen wurden jeweils **vor der zugehörigen Korrektur fehlschlagend**
ausgeführt. Ein weiterer Timerbefund ergibt sich direkt aus dem Code; dessen
Korrektur ist durch einen gezielten Lastfall abgesichert. Kein fehlender
Gerätenachweis wurde durch Hostresultate ersetzt.

## 2. Befunde und gezielte Korrekturen

| Befund | Auswirkung vorher | Korrektur / Nachweis |
| --- | --- | --- |
| Live-Präferenz während Sync | Nach Auswahl einer anderen Live-Gruppe im Overlay schrieb die vorbereitete Hintergrundbibliothek ihre alte Gruppe wieder als Präferenz. | Hintergrund-Apply/Remember überschreibt den unabhängigen Live-Overlaykontext nicht. Regression wählt während ausstehendem Download eine Gruppe und prüft Präferenz nach Commit; Video startet nicht neu. |
| Erste Live-Gruppe mit positiver Sequenz | Liegen zuerst Filme im Katalog, kann die erste Live-Gruppe Sequenz >0 haben. Reverse-Lesen vor dieser Gruppe leerte die Gruppenliste. | Ein erschöpfter leerer Reverse-Abschnitt liest begrenzt ab der inklusiv wieder erreichbaren ersten Gruppe vorwärts; Previous ist danach abgeschlossen. Kein Sammelgruppenfallback. |
| Erster Sender nach Reconcile | Beim Rückwärtsblättern vor einem ersten Live-Sender mit Sequenz >0 verschwand dieser; der Vorwärtsanker konnte ihn überspringen. | Begrenzter Forward-Rückfall am nachgewiesenen Anfang; bei leeren nichtterminalen Suchabschnitten den tatsächlich gescannten Reverse-Anker erhalten. Keine unbeschränkte Suche/Materialisierung. |
| Scroll-Recycling bei vorhandenem Fokus | Derselbe fokussierte DOM-Button konnte still einen anderen Sender repräsentieren. | Beim manuellen Scrollen logische Position erhalten, sofern im neuen Fenster; sonst definierten sichtbaren Nachfolger fokussieren. Programmatische Fokusbewegung bleibt separat, keine Wiedergabe durch Fokus. |
| Episoden-Zurück | Rückkehr aus Xtream-Episoden verlor vorherige Seriengruppe und Elternzeile; Session-IDs von Serien und Episoden konnten zusammenfallen. | Elternkontext kurzzeitig merken, bei Back wiederherstellen und flüchtige Episodenidentitäten getrennt benennen. Keine Änderung gespeicherter Katalogidentitäten oder des Providerschemas. |
| Suchscope per Smart Remote | Die Schaltfläche für Gruppen-/Bereichssuche hatte keinen erreichbaren Kerntastenpfad. | Suche → Oben erreicht Scope; Links/Rechts bleiben native Eingabe. Übergreifende Suche bleibt ohne künstliche Gruppe erhalten. |
| Suchabfragen bei Eingabeburst | Sofortiges Starten plus späteres Coalescing führte weiterhin unnötige Zwischenabfragen aus. | Lokale Suche um **180 ms** entprellt; Revisionsfence sofort setzen, verspätete alte Antwort nicht malen. 30 Eingaben führen zu einer endgültigen Abfrage. Sessionverhalten bleibt kompatibel. |
| Logo-Subscriber wirft | Exception eines Subscribers konnte die übrigen Subscriber und das Nachstarten wartender Jobs verhindern. | Asynchrone Subscriber unabhängig abarbeiten. Queue-/Slotregeln erhalten; Regression prüft weitere Subscriber und gestarteten nächsten Job. |
| Image-Allokation scheitert | Fehlerpfad griff auf ein noch nicht vorhandenes Image zu und warf erneut. | Nullsicherer Abschluss, negativer Cache/Platzhalter und freier eigener Jobslot. Kein behaupteter Netzwerkabbruch. |
| Overlay-Teardown | Header-/Pagerlistener blieben nach `destroy()` verbunden. | Benannte Listener entfernen, Listen-/Timerzustände abbauen, Teardown idempotent. Remote-Teardown separat geprüft. |
| Wiederholte Grenzmeldung | Jede Meldung erzeugte einen weiteren Toasttimer. | Ein ersetzbarer Timer; 1.000 Grenzaktionen behalten höchstens einen zusätzlichen Meldungstimer. Quellenbefund plus gezielter Test, kein erfundener Vorhermesslauf. |

Die Startvalidierung und die atomare Veröffentlichung wurden **nicht** für bessere
Zeiten abgeschwächt. Kein Bootstrap-Reparaturversuch, Decoderwechsel, Framework,
neues Privileg, EPG oder neue Produktionsabhängigkeit. Anpassungen bleiben auf
nachgewiesene Integrationsfehler und die ausdrücklich beauftragte Messansicht begrenzt.

## 3. Layout, Daten- und Ressourcenbudgets

Konservative Flex-/Block-/absolute Basis mit physischen Kanten, festen Zeilen und
sichtbarem Fokus; keine Abhängigkeit von Flex-gap, Grid, `inset`, IntersectionObserver,
automatischem Lazyloading oder Browser-Fullscreen. Native Videocontrols konkurrieren
nicht mit dem zentralen Router. Ein Videoelement bleibt beim selben Elternknoten.

| Bereich | Geprüfte Grenze / Aussage |
| --- | --- |
| Ein Komponentenpool | ≤40 Eintrags- und ≤24 Gruppenbuttons einschließlich Puffer/verborgener Reserve. |
| Gleichzeitig gemountete Bibliothek + Overlaypools | ≤80 Eintrags- und ≤48 Gruppenbuttons; verborgener Sender-/Gruppenpool mitgezählt. |
| Prepare-vor-Publish | Zusätzlich kurzzeitig ≤40/24 **detached** Kandidatenbuttons. Damit ≤120/72 Zeilenobjekte einschließlich dieser Vorbereitung, nicht fälschlich als 80/48 Gesamtobjekte bezeichnet. Nach Apply freigegeben. |
| Datenfenster und Cache | 100 Einträge/50 Gruppen je Fenster; Hauptcache ≤300 Einträge/150 Gruppenmetadaten. Overlayread leert den Hauptcache. Keine vollständige lokale Sendergruppe oder Katalogkopie als Abfragevoraussetzung. |
| Navigation | Vorwärts/rückwärts über Fenster und 32 Historienanker hinaus, große Einzelgruppen, gehaltene Pfeile und schnelle Gruppenwechsel; keine Verluste/Duplikate in geprüften Traversierungen. |
| Logo-Scheduler | Drei eigene Image-Jobs, Queue ≤40 Quellen, gemeinsamer positiver/negativer LRU ≤64. Keine Bereitschaftsbarriere durch Logos. |
| Hängende Bilder | 8-s-Timeout behält den Slot bis `load/error`; drei hängende Jobs stoppen Nachstarts. Browsercache/Revalidierung und Byte-RAM werden durch diese Objektzahlen nicht garantiert. |
| Steuerung | Ein erfasstes OK-Ziel mit Bindung/Kontext; Repeat/native Clicks auch nach Fokuswechsel entdoppelt. 1200-ms-Ruhefallback und 500-ms-Clicknachlauf; technisch identische alte/neue Ereignisfolgen bleiben uneindeutig. |
| Asynchronität | Bibliotheksreads serialisiert; Overlay ein Read + neueste Absicht; Zapping ein Read + neueste Richtung. Alte Generationen/Antworten werden verworfen. Prepare kann unabhängig begrenzt lesen. |

Der native moderne **Host-Edge** verwendete öffentliche HTML/CSS/VirtualList und
synthetische Daten, ohne `app.js`, private Konfiguration oder echte Streams auszuführen:

| CSS-Viewport | Bibliotheks-Listenhöhe | Bibliothek Einträge/Gruppen | Senderoverlay Höhe / Pool | Alle vier Listenpools Einträge/Gruppen | Fokussierbare Settings/Performanceelemente |
| --- | ---: | --- | --- | --- | --- |
| 1920×1080 | 840 px | 22 / 22 | 803,40625 px / 21 | 43 / 43 | 9/9 innerhalb Dialog/Viewport sichtbar |
| 1280×720 | 492 px | 15 / 15 | 486,625 px / 15 | 30 / 30 | 9/9 innerhalb Dialog/Viewport sichtbar |

Kein Root-/Dialog-Horizontalüberlauf, horizontale Tabs, Listengrenzen innerhalb
Viewport, Overlaybreite 580 px, Videoknoten erhalten; Fehlerlayer über Settings.
Performancefläche 260 px, scrollbar und fokussierbar. Ein scrollbarer Dialog zeigt
nicht alle Inhalte gleichzeitig: jedes geprüfte Element wird beim Fokus sichtbar.
Das ist **kein M56-/TV-/Overscan-/IME-/Decoder-Nachweis**. Reale Font-/Layerabweichungen
bleiben Teil der gemeinsamen Geräteabnahme.

## 4. Performanceansicht und Messvertrag

**PLAYLIST → Performance / Messwerte**, ohne Inspector/CDP/PowerShell. Pfeile
scrollen, OK aktualisiert ausschließlich die Anzeige, Back schließt zuerst die
Messansicht und stellt ihren Button wieder her, danach Settings. 16-px-Text und
Fokusrahmen. Kein automatischer Export, keine Netzwerkübertragung oder Speicherung.
Formatierung und zusätzlicher aktueller DOM-Count erfolgen erst beim bewussten Öffnen
oder Aktualisieren, blockieren also nicht den normalen Start.

Erste und letzte Messung je fester Phase sowie ein einmalig eingefrorener
Startsnapshot bleiben neben Ring ≤256 und ≤64 offenen Handles begrenzt erhalten.
Späterer Sync oder Ring-Eviction ersetzt die ursprünglichen Startwerte nicht.
Rückwärts springende Uhr wird ungültig/unbekannt, Fehler werden sichtbar gezählt.
Nur feste Labels/Phasen und geprüfte Zahlen; keine Namen, Suchtexte, URLs, Tokens,
Stable-/Gruppen-IDs, Configinhalte oder Rohfehler. Stable IDs können URLs enthalten
und sind deshalb ausdrücklich keine Diagnoseidentitäten.

| Anzeige | Tatsächliche Bedeutung |
| --- | --- |
| JS-Start bis bereit | Öffentlicher Metrics-Marker bis erstmals Daten/DOM/Router bereit. Vorherige Seed-/Runtime-/TV-Launchzeit ist nicht enthalten. |
| TV-Gesamtlaunch | **Unbekannt**, extern messen. Keine erfundene API oder Ableitung aus Teilsummen. |
| DB-Öffnung / Katalogprüfung | Eigene Spans; vorhandene vollständige Inhalts-/Gruppenprüfung bleibt enthalten. |
| Erste Gruppen-/Senderabfrage | Erste Gruppenabfrage einschließlich Lookup bzw. erstes Senderfenster; nicht vollständiger Providerdownload. |
| DOM-Erstellung/-Aktualisierung | Senderzeilen-Erzeugung und gebündelte Ansichtsbearbeitung. Erzeugte Sender-Zeilenknoten separat, kein behaupteter Totalzähler sämtlicher jemals erzeugter DOM-/Textknoten. |
| Layoutprobe / Render-Timer | Geometriearbeit bzw. Timerproxy, **kein nachgewiesenes Paint**. Frühe Leeransicht kann in den Proben enthalten sein. |
| Erste bedienbare Liste | JS-Daten-/DOM-/Routerbereitschaft, keine menschlich bestätigte Bildschirmdarstellung. |
| Gruppe / Remote / Overlay / Sender | Letzter Gruppenwechsel, synchroner Remote-Handler, Overlayquery+Bindung, Nachbarquery und Quell-/Play-Anforderung. Remote umfasst auch Menübedienung; kein physisches Eingabe-zu-Paint-Maß. |
| Logo / Datensätze / DOM | Eigene aktive/Queue-/Cache-/Treffer-/Start-/Timeoutzahlen, geprüfte Records und erste gelesene Senderrecords, aktuelle DOM-Elemente/Pools. Bilddekodierung/HTTP-Cache bleiben unbekannt. |
| IDB-Requestzähler | Gezählt abgeschlossene erfolgreiche `api.request`-Callbacks des Drivers, keine vollständige native I/O-/Flash-/Bytebilanz. |
| Playlist-Downloadstarts | App-eigene Dispatches am vorhandenen Playlistload-Pfad: normaler restaurierter Start 0; bewusster Sync 1. Keine Paket-/Redirect-/sämtliche Browser-Netzwerkzählung. |
| RAM, freie Kapazität, Video-First-Frame | **Unbekannt**, keine Ressourcenmessung vortäuschen. |

Spans überlappen; Summen sind keine Gesamtstartzeit. Date.now hat begrenzte
Auflösung: 0 ms bedeutet unterhalb dieser Auflösung, nicht kostenlose Arbeit.
Die bekannte TV-Beobachtung **15 Sekunden und länger bleibt ungeklärt**. Die
lineare vollständige Prüfung ist ein belegter Arbeitsanteil, aber kein neuer Beweis
für die historische Hauptursache. Bootstrapkonflikt bleibt zurückgestellt.

## 5. Tatsächliche automatisierte Ergebnisse und Performancevergleich

Rohwerte, Bedingungen und **20 öffentliche Quellhashes**:
[PHASE-2-PACKAGE-C-MEASUREMENTS.json](PHASE-2-PACKAGE-C-MEASUREMENTS.json).
Windows x64, Node v26.14.0; synthetische `.invalid`-Daten, DOM-/IDB-Modell und
Fake-Images. Kein TV-RAM, echte Netz-/Bild-/Decoderzeit oder native Flashmessung.
Je Größe ein Lauf; im Gesamttest keine explizite GC, in separaten Benchmarks
explizite GC außerhalb der Timings. Leichte Host-/Prüfaktivität möglich,
kein isolierter Laborbenchmark. Historische A/B-Daten nicht überschrieben.

| Einträge | A Hoststart ms | B Hoststart ms | C Hoststart ms | C volle Prüfung ms | C Import ms | C Prozess-Heap MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2.000 | 103,041 | 96,011 | 92,776 | 41 | 282,608 | 40,709 |
| 10.000 | 202,776 | 244,685 | 206,555 | 170 | 996,319 | 96,667 |
| 50.000 | 761,988 | 1.011,044 | 664,485 | 617 | 4.924,702 | 235,856 |
| 75.000 | 1.135,824 | 1.777,400 | 1.106,762 | 1.050 | 7.296,320 | 386,512 |
| 100.000 | 1.587,622 | 1.627,377 | 1.483,740 | 1.442 | 9.523,365 | 518,821 |
| 200.000 | 2.999,762 | 3.747,618 | 2.230,403 | 2.197 | 18.166,331 | 1.252,804 |

Hoststart umfasst VM, volle Validierung, begrenzte Ansicht und Harness-Idle/Wartung.
Gleiche grobe Endmarke, aber unterschiedliche Einzelruns/Hostlast/Allokationszustände:
**keine belastbare Beschleunigungsquote oder TV-Prognose ableiten**. Heap enthält
insbesondere die vollständige In-Memory-Testdatenbank und Runtime, ist kein Peak
oder isolierter Appverbrauch. Alle C-Größen: 16/16 Poolbuttons, Cache 35 beim 2k-Fall,
sonst 100 Einträge; Modellrequests 2.475/10.540/50.540/75.540/100.540/200.540.
**0 Playlistanfragen, 0 lokale `state.entries`**, volle Recordprüfung N unverändert.

156 bestätigte Zappingwechsel plus Randabfrage: **3.915,681 ms** einschließlich
Modellreads, Assertions und Idle, Hauptpool 16. Separater Overlayfall 100 Records:
**4 ms**, zwei synchrone Remote-Handler zusammen **1 ms**, Quell-Dispatch unter
Millisekundenauflösung. Das sind keine TV-Medienstart- oder Remote-Paintzeiten.

Die drei bestehenden Benchmarks wurden einzeln nacheinander ausgeführt, jeweils
2k/10k/50k/100k. Separater Appbenchmark: erste Sendernode
112,748 / 127,655 / 566,131 / 1.101,263 ms; Idle einschließlich Wartung
128,093 / 161,212 / 572,106 / 1.108,894 ms. Je null Playlistdispatches/-anfragen und
materialisierte Katalogeinträge, 16/16 Pools. Andere Endmarken als oben getrennt behandeln.

| Prüfung | Resultat |
| --- | --- |
| Abschließende Gesamtsuite, neun Dateien, `--test-concurrency=1` | **296/296 PASS**, **130.980,9402 ms**, 0 Fehler/Skip/Cancel. Alle 278 vorherigen Fälle plus 18 neue C-Fälle. |
| Vier angeforderte Zusatzchecks | **4/4 PASS**, **561,3365 ms**: Fokus/Resize/Vollbild, Episoden-Back, getrennte Metriken und Xtream. |
| Nachgeholter C-Einzellauf | **18/18 PASS**, 2.742,2748 ms. Eine vorherige Prüfung wurde wegen Nutzungslimit der automatischen Freigabe nicht ausgeführt; nach Fortsetzung nachgeholt. |
| JavaScript-Syntax | **33/33 PASS**, öffentliche Produktions-/Tool-/Testdateien einschließlich unveränderter Probe. |
| ES5 / gebündelter Acorn | **12/12 Produktionsdateien PASS**, keine installierte Abhängigkeit. |
| Python-Struktur / XML | PASS, vorhandenes Python 3.15.2 und XML-Parser; Manifest 1.2.0, Identitäten/4.0/Profil/Privilegien erhalten. |
| Privacy / Offline / Release | PASS: Modulreihenfolge, feste Datenschutzregeln, 15 öffentliche Dateien + privater Slot, 18 signierte Dateislots. Kein tatsächlicher privater Config-/Signaturinhalt gelesen. |
| Quellvergleich gegen `5e60efe` | Parser/Encoder unverändert; Manifest bis auf 1.2.0 identisch; `schema/checkSchema/acquire/stage/append/publish/lease` unverändert. |
| Bash-Helfer | `bash -n scripts/build-wgt.sh` PASS; **Helfer nicht ausgeführt**. |
| Drei Workflow-Benchmarks / zwei Hostlayouts | PASS im ausdrücklich begrenzten Umfang oben. |
| Workflowdefinition | 27 Befehle/Dateiverweise, Syntaxabdeckung aller Produktions-JS-Module, C-Testeinbindung, Branchtrigger und Readrechte geprüft. Lokale Befehle erfolgreich ausgeführt. |
| YAML-Schema / Node 20 / Remote-CI | Kein lokaler YAML-Schemaparser vorhanden, keiner installiert. Lokal Node 26, kein zusätzlicher Node-20-Installationslauf. **Kein neuer gehosteter CI-Lauf**, weil kein Commit/Push. Nicht als Remote-PASS ausgeben. |
| Whitespace / neue Dokumente | PASS nach Dokumenterstellung: `git diff --check`, UTF-8/Whitespace/Konfliktmarker aller 20 C-Dateien, vollständige Dateiliste/lokale Verweise und 20 aktuelle Messquellhashes. |

Reproduktion ohne Build/TV:

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js
node --test --test-name-pattern="focus moves do not activate|Back closes episode|metrics separately|Xtream remains functional" tests/phase2-a.test.js tests/app-data.test.js
node --expose-internals scripts/check-es5.js
node scripts/validate-offline.js
node scripts/prepare-release.js --check
python scripts/validate-project.py
node --expose-gc scripts/benchmark-playlist.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-offline-app.js
```

Layoutcheck mit ausdrücklich vorhandenem Browserpfad gemäß README. Keine Browser-
oder sonstige Softwareinstallation. Host-IDB serialisiert konservativ, cached
Indexarbeit und bildet weder native Transaktionsparallelität noch Quota/Crash-
Durabilität vollständig ab. Das Modell erlaubt Requests nur in passenden
Request-/Erstellungsphasen; diese Prüfung ersetzt dennoch keine Browserkonformität.

## 6. Releasevorbereitung und vollständige Dateiliste

**1.2.0** ist die freigegebene gemeinsame Minor-Version für neue UI-/Remotefunktionen
bei kompatibler Speicherung; keine isolierte 1.1.1. Manifest und aktuelle
Validator-/Testannahmen konsistent angepasst. Historische A/B-/Phase-1-Berichte
bleiben ihrem damaligen Stand zugeordnet, nicht nachträglich auf 1.2.0 umgeschrieben.

Release-Positivliste bereits vollständig: config.xml, index.html, styles.css, app.js
und elf JS-Module; zusätzlich privater Config-Slot, später zwei Signaturen. HTML-
Reihenfolge: privater Seed, Metrics, Parser, Encoder, IDB, Repository, ListData,
VirtualList, CatalogBrowser, Logos, Remote, Playback, App. Kein Entwicklungsordner,
Test, Fixture, Benchmark, Probe, README/Dokument, Debug, Editorprofil oder Diagnosefile
im vorgesehenen WGT. Die Slotprüfung ist keine ausgeführte Paketierung oder
Kryptosignaturprüfung. Bestehende Signaturkonfiguration unverändert.

**C.1 neu/geändert (20 Dateien):**

| Datei | C.1-Änderung |
| --- | --- |
| `app.js` | Live-Präferenzschutz, Timer-/Suchsteuerung, Serienrückkehr, Messansicht und App-Playlistcounter; bestehende Offline-/Syncfunktionen erhalten. |
| `config.xml` | Ausschließlich Widget-Version 1.1.0 → 1.2.0. |
| `index.html` | Optionale fokussierbare Performancefläche und Bedienhinweis. |
| `styles.css` | Lesbare 16-px-Performancefläche mit Fokusrahmen. |
| `js/catalog-browser.js` | Sichere leere Reversegrenzen, begrenzter Forward-Rückfall und gescannte Fortsetzungsanker. |
| `js/virtual-list.js` | Semantischer Fokus beim manuellen Scrollen, Trennung von programmatischem Fokus. |
| `js/logo-loader.js` | Subscriber-/Observerisolation und nullsicherer Allokationsfehler. |
| `js/playback-ui.js` | Vollständiger idempotenter Listener-/Listenteardown. |
| `js/performance-metrics.js` | Erste/letzte Werte, eingefrorener Startsnapshot, feste Textdarstellung und numerischer Playlistcounter. |
| `tests/helpers/app-model.js` | Sichtbare Timerzählung und Erfassung der entprellten Suchbereitschaft. |
| `tests/phase2-b.test.js` | Aktuelle Manifestversionsannahme 1.2.0. |
| `tests/phase2-c.test.js` (neu) | 18 gezielte Review-/Integrations-/Budget-/Performancefälle. |
| `scripts/check-layout.js` | Alle vier Poolbudgets, Settings-/Performancefokus, Scrollbarkeit, Überläufe und Layerpriorität. |
| `scripts/prepare-release.js` | Aktuelle Version 1.2.0, bestehende Positivliste unverändert vollständig. |
| `scripts/validate-offline.js` | 1.2.0 und normalisierter Identitätsvergleich. |
| `scripts/validate-project.py` | Aktuelle Releaseversion 1.2.0. |
| `.github/workflows/validate.yml` | C-Tests in fortgeschriebener Gesamtabnahme. |
| `README.md` | 1.2.0, korrigierte Paketdateizahl, Performancebedienung, Grenzen und Updatepfad. |
| `docs/PHASE-2-PACKAGE-C-MEASUREMENTS.json` (neu) | Tatsächliche synthetische Messwerte, Bedingungen und öffentliche Quellhashes. |
| `docs/PHASE-2-PACKAGE-C-REPORT.md` (neu) | Dieser Bericht und gemeinsame Geräteabnahme. |

Alle übrigen A/B-Änderungen bleiben erhalten: insbesondere Repository-/IDB-
Leseschnittstellen und Observer, ListData, zentraler Remote-Controller, Parser/
Encoder, bestehende Tests, A/B-Berichte und A-Messdatei. Vorhandene Änderungen an
Performance-Plan, Phase-1-Abschluss und Phase-2-Plan nicht überschrieben. Lokales
`.vscode/` unberührt, nicht gelesen oder übernommen. Probe/SDB-Dateien unverändert.

## 7. Ein kompakter gemeinsamer Geräteabnahmeplan

**Noch vollständig offen.** Erst nach separat freigegebenem Build/Installationsauftrag
auf Samsung **GQ55Q8FNG (2018), Tizen 4.0**, bestehende 1.1.0-App mit 74.799
Einträgen. Keine isolierten Probe-Experimente, keine absichtliche Speichererschöpfung.
Nur aggregierte Counts, Zeiten, feste Fehlercodes und anonymisierte A/B-Schritte
notieren; keine privaten Namen/URLs, Configdateien, Tokens oder Screenshots der
Adress-/Zugangsdatenfelder in Berichte/Artefakte übernehmen.

| Reihenfolge | Gemeinsamer Ablauf | Abnahme / zu notierende Evidenz |
| --- | --- | --- |
| 1. Vorher / Kandidat | Bestehende Appversion, nutzbaren Katalogcount 74.799 und funktionierenden Live-Fall festhalten. Später vorbereitete Paketliste/Version/Autor mit bestehendem Profil prüfen. | Vergleichspunkt und vorheriges signiertes WGT privat erhalten; Signaturprofil/Identitäten gleich. Kein Build in C.1. |
| 2. Update | Später 1.2.0 **ohne Deinstallation** über vorhandene App installieren. | Kein Datenreset/Neuimport. Bei `118012` genaue Beobachtung festhalten und Installation untersuchen; Ursache weiterhin unbekannt, keine automatische Deinstallationsanleitung. |
| 3. Erhalt / erster Start | Vor manueller Synchronisierung Live TV öffnen; letzte echte Gruppe/Fallback und aggregierte Counts prüfen. | Vollprüfung im erfolgreichen Start 74.799 Records; bekannte Inhalte stichprobenartig nutzbar. Keine vollständige unabhängige Inhaltsprüfung behaupten. Playlist-Downloadstarts App = 0. |
| 4. Fünf Starts | Drei normale Online- und zwei Offline-Appstarts mit unverändertem Katalog; ersten Lauf gesondert markieren. Extern vom bewussten Appstart bis sichtbar navigierbarer Liste stoppen. Danach Performanceansicht öffnen. | Je Lauf externe Gesamtzeit, JS-Start, DB, Prüfung, Queries, DOM, Layout-/Timerproxy und Listenbereitschaft notieren. Fehlende Werte unbekannt. Kein Inspector erforderlich. Immer Live, gültige Gruppe, null App-Playliststarts. |
| 5. Layout / Kerntasten | Horizontale Tabs, Gruppen links, Einträge rechts, lange Namen, Fokus, Scrollränder, Settings und Messansicht prüfen. Panelauflösung nicht als bewiesenen CSS-Viewport ausgeben. | Keine abgeschnittenen notwendigen Controls; Performance scrollbar, Back zweistufig, Suchscope über Suche→Oben erreichbar. Tatsächliche Fonts/Overscan/IME am TV bestätigen. |
| 6. Große Listen | Verfügbare große Einzelgruppe über mindestens eine 100er-Fenstergrenze und zurück bewegen, Gruppen schnell wechseln; kurze/gehaltene Pfeile/OK und neues OK nach Loslassen testen. | Keine verlorenen/doppelten Einträge oder fokusseitige Falschauswahl. Fokus allein spielt nichts. Komponentengrenzen 40/24, gemountet global 80/48; keine fortlaufende Vergrößerung. |
| 7. Live / Overlays | Einen Sender explizit starten, gruppenintern vor/zurück über Seitengrenze zappen, Anfang/Ende prüfen. OK Senderoverlay, links Gruppen, rechts Information; Gruppe wählen, zunächst keinen Sender bestätigen. | Kein Wrap/heimlicher Gruppenwechsel. Fokus-/Gruppen-/Overlayaktionen unterbrechen Video nicht; nur bewusster Senderwechsel retunt. Back schließt oberste Ebene. Keine optionalen Tasten nötig. |
| 8. Neue Overlaygruppe | Andere Gruppe bestätigen, Video zunächst weiterlaufen lassen, anschließend bewusst einen Sender auswählen. Gruppenauswahl auch während laufendem Sync wiederholen. | Kein sofortiger Quellenwechsel, kein falscher alter Nachbar. Nach Commit und Neustart gewählte gültige Live-Gruppe erhalten. |
| 9. Filme / Serien | Tatsächlich verfügbare VOD-/Serien-/Xtream-Episodenfälle öffnen, Play/Pause, native Seekbarkeit und Back bis Elternserie/-gruppe prüfen. | Kein Live-Zapping bei VOD. Seek nur bei tatsächlichen Ranges, sonst klare Meldung. Nicht verfügbare Provider-/Codec-/M3U-Episodenfälle als nicht ausführbar, nicht PASS markieren. |
| 10. Manueller Sync | Erst nach Erhaltsprüfung bewusst bestehende Playlist synchronisieren, während Live und Overlay nutzbar bleiben; dabei Gruppen/Fokus ändern. | Nach Erfolg vollständig aktivierter passender Katalog/URL, keine Sync-bedingte Videoneuinitialisierung. Neuer Count darf nach tatsächlicher Anbieteraktualisierung abweichen; vorherigen Countvergleich getrennt erhalten. |
| 11. Kontrollierter Fehler / Abbruch | Bewussten Abbruch vor Commit und sichere fehlgeschlagene Kandidatenanfrage prüfen, z.B. ausdrücklich synthetischer `.invalid`-Endpunkt. Kein absichtlich voller Speicher. | Bisheriger Katalog und aktive URL erhalten, Overlay/Navigation weiter benutzbar. Natürlichen Streamausfall bei Netztrennung nicht als UI-Quellenwechsel fehlinterpretieren. Keine Adresswerte aufzeichnen. |
| 12. Abschlussneustart | Nach bewusstem erfolgreichem/fehlgeschlagenem Sync neu starten, einen Offlinefall wiederholen; aggregierte Counts/Präferenz/Paarverhalten prüfen. | Letzte erfolgreiche Generation korrekt, Live als Start, keine automatische Synchronisierung; Fehler-/offene Fälle ausdrücklich listen. |

Für wiederholte Gruppen-/Overlayaktionen mindestens fünf Werte mit gleicher
Datenbasis erfassen. Plan-Zielwerte (keine zugesagten Ergebnisse): geladene
Navigation ≤100 ms, erste Gruppenansicht ≤500 ms, Overlay aus vorhandenem Fenster
≤200 ms im Median der definierten Geräteabläufe. Remote-Handlerwerte sind keine
Bildschirmlatenz; Menüaktionen können die letzte Handlerprobe ersetzen. Langsame
oder unbekannte Werte dokumentieren, keine Scheingenauigkeit aus einer Stoppuhr
für 100 ms ableiten. Vor allem bestimmen echte DB-/Prüf-/Query-/DOM-Spans erst,
welcher Anteil bei diesem Gerät dominiert; die alte 15+-s-Ursache bleibt bis dahin offen.

## 8. Freigabestatus, verbleibende Grenzen und Rückrollmöglichkeit

**C.1 abgeschlossen auf Quell-/Hostebene:** gemeinsame Funktionen integriert,
nachgewiesene Reviewfehler korrigiert, automatisierte Abnahme grün, Kandidat 1.2.0
und eine gemeinsame Geräteabnahme vorbereitet. Für spätere Build-/Updatevorbereitung
geeignet; **noch keine finale Release-/Phase-2-Gerätefreigabe**.

Verbleibend: tatsächlicher neuer Remote-CI-Lauf nach späterem beauftragtem Commit/
Push; signiertes Paket/Autor-/Dateiliste am tatsächlichen Artefakt; Update mit
Datenbestand; reale Smart Remote/IME, Layout, Codec-/Video-/Logo- und Syncregression
sowie instrumentierte TV-Startmessreihe. Neues WGT oder Signaturverhalten wurde
hier nicht geprüft. YAML-Schemaparser lokal nicht verfügbar.

Die ausdrücklich akzeptierten Phase-1-Lücken zu hartem Prozessabbruch/Crash-Recovery,
Quota/Flash/RAM, UnlimitedStorage-Vergleich und Probe-Deinstallationsisolation bleiben
übersprungen bzw. nicht nachgewiesen; keine Wiederholung als C-Voraussetzung.
Bootstrapkonflikt und weitere Startoptimierung gehören in einen späteren separaten
Auftrag. Native Bildcache-/Revalidierungskosten sowie vorhandene volle Xtream-
Sessionarrays sind weiterhin bekannte Ressourcenrisiken.

Rückroll-/Vergleichspunkt `5e60efe` mit dessen bekannten Einschränkungen. Vor einem
späteren Update vorherigen signierten Kandidaten und Quellstand privat aufbewahren.
UI/Module zusammen zurücknehmen, Datenbank/URLs/Präferenzen erhalten; **kein Reset,
Schema-Downgrade oder Deinstallation**. Tizen muss ein älteres WGT nicht akzeptieren:
falls nötig gesondert freigegebener Forward-Rollback mit höherer Versionsnummer,
gleichen Identitäten/Autor und kompatiblem Schema. Keine solche Aktion jetzt.

Kompatibilitätsgrundlagen:
[Samsung Engine-Spezifikation](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html),
[TVInputDevice API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvinputdevice-api.html),
[Phase-2-Plan](PHASE-2-IMPLEMENTATION-PLAN.md),
[akzeptierter Phase-1-Abschluss](PHASE-1-FINAL-REPORT.md).
ES5, DOM-/Image-/Timer-/HTMLMedia-Basispfade und defensive optionale Registrierung
bleiben Grundlage; moderner Host-Edge und synthetische Modelle beweisen Tizen 4.0 nicht.
