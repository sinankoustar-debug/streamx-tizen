# Phase 2 – Arbeitspaket A: kompakte virtuelle Bibliothek und Messgrundlage

Stand: 08.12.2026. Branch `ui-redesign`, Vergleichspunkt
`5e60efe82212c27f600cb486bce90403af429ec0`. Keine neue App-Version, kein Build,
keine Installation, TV-Aktion, Commit oder Push. Bestehende Dokumentationsänderungen
und `.vscode/` bleiben erhalten; private Konfiguration wurde nicht gelesen.

## 1. Ergebnis und Scope

Implementiert ist die erste zusammenhängende Phase-2-Stufe: horizontale Hauptnavigation,
Playlist oben rechts, vertikale echte Gruppen, kompakte einspaltige Medienzeilen,
recycelte begrenzte DOM-Pools und indexbasierte Datenfenster. Der lokale Start öffnet
weiter Live TV mit letzter gültiger echter Live-Gruppe bzw. deterministischem Ersatz.
Kein Sammelschalter „Alle“, keine Gesamtliste als Voraussetzung für eine Gruppe,
keine großflächigen Poster und kein dauerhaftes Videovorschaufenster.

**Aktuelle Benutzeranforderung vor älterem Plan:** Suche über Gruppen des aktuellen
Medientyps bleibt möglich. `Bereich durchsuchen` aktiviert bei nichtleerem Suchtext
einen begrenzten Typindexscan; `Gruppe durchsuchen` beschränkt ihn auf die echte
Auswahl. Eine virtuelle Gruppe wird nicht angelegt. Leere/fehlende Live-Inhalte
lösen keine globale Abfrage und keinen automatischen Download aus.

Explizite Aktivierung öffnet das bestehende Video im App-Viewport, ohne Voraussetzung
für die Browser-Fullscreen-API. Fokusbewegung allein spielt nichts ab. Zurück bzw.
„Zur Liste“ schließt die Ansicht ohne Quellenwechsel oder Reload. Bei Episoden
schließt Zurück zuerst Vollbild, erst die nächste Zurück-Aktion verlässt die Liste.
Das Videoelement und seine vorhandenen nativen Controls bleiben erhalten.

Nicht vorgezogen: vollständige zentrale Remote-Zustandsmaschine, gruppeninternes
Vollbild-Zapping, Wiedergabe-Overlays und dedizierter verzögerter Logo-Scheduler/LRU.
Diese gehören zu B. A lädt Logos nur für montierte Zeilen einschließlich kleinem
Puffer; vorbereitete, noch nicht aktivierte Kandidaten erhalten keine Bildquelle.
Kein EPG, Framework oder zusätzliche Produktionsabhängigkeit.

## 2. Layoutanalyse und Kompatibilität

Die vorherige UI kombinierte Dreispalten-Grid, Mindestbreiten/Full-HD-Breakpoints,
große Zweispaltenkarten, horizontale Gruppen, Root-Overflow und generische
Abstände plus Margin-Fallbacks. Diese Struktur ist im Quellcode belegt, die genaue
Ursache der gemeldeten TV-Fehldarstellung dagegen weiterhin nicht gemessen.
Insbesondere ist „Tizen 4.0 unterstützt kein Grid“ **keine zulässige Diagnose**:
Samsung dokumentiert Grid Level 1 für diese Plattform.

Neue Basis: Flex-Langformen und Block-/absolute Positionierung, eindeutige zwei
Listenflächen, `min-width:0`/`min-height:0`, feste 52-px-Zeilen, 38-px-Logos,
physische vier Positionskanten, literale Farben und einfache Margins. Keine
Abhängigkeit von Grid, Flex-gap, `inset`, `place-items`, moderner Scrollbar-API,
Containment, CSS-Framework oder automatischem Lazy-Loading. Grundschrift 22 px,
kleinerer konservativer 1280er-Pfad, kontrastreicher Fokus innerhalb des Zeilenrands.

Der vorhandene Edge wurde headless mit frischen isolierten Profilen und ausschließlich
synthetischem DOM geprüft. Der Helfer führt weder `app.js` noch Konfigurationsskript
aus; er verwendet tatsächliches HTML/CSS und VirtualList. Browserfensterrahmen werden
anhand gemessener Werte kompensiert, bis der CSS-Viewport exakt der Zielgröße entspricht.

| Gemessener CSS-Viewport | Root-Überlauf | Horizontale Tabs | Listenhöhe | Sender-/Gruppenpool | Player beim Start |
| --- | --- | --- | ---: | --- | --- |
| 1920 × 1080 | Nein | Ja | 840 px | 22 / 22 | verborgen |
| 1280 × 720 | Nein | Ja | 492 px | 15 / 15 | verborgen |

Listenrechtecke lagen innerhalb des Viewports, Gruppen links von Medien. Das ist
**nativer moderner Host-Browser, kein Tizen-/M56-Gerätenachweis** und kein Test eines
echten Streamdecoders. Reale Font-, Overscan-, Video-/Fokus- und Inputbesonderheiten
bleiben Teil der gemeinsamen Geräteabnahme.

## 3. Architektur und Datenverträge

### Persistenz und Bestandsschutz

Datenbank `streamx-catalog-v1`, Schema 1 und Recordformat 1 bleiben unverändert.
Manifest/Version 1.1.0, Package `StrmX2026A`, App `StrmX2026A.StreamX`, Widget-ID,
Profil, Tizen 4.0 und Privilegien sind unverändert. Kein `deleteDatabase`, Downgrade,
Datenreset oder erzwungener Import. Der echte 74.799er-TV-Bestand wurde nicht gelesen;
sein Erhalt beim späteren Update ist durch Schema-/Vertragskompatibilität vorbereitet,
aber in diesem Auftrag nicht am Gerät nachgewiesen.

Gegen `5e60efe` wurden unveränderte Schemaanlage/Schemaprüfung sowie Lease-, Staging-,
Append- und atomare Publish-Funktionen verglichen. Parser und Katalogencoder sind
unverändert. Start-/Import-Inhaltsprüfung bleibt vollständig; hinzu kommen nur
beobachtende Messhooks. Ein gezielter Test mit werfendem Observer bestätigt gleiche
Request-/Commitzahlen und gleiches erfolgreiches Repositoryergebnis wie ohne Observer.
Keine Bootstrap-Reparatur oder Abschwächung der Integrität wurde eingebaut.

### Additive Repository-APIs

| API | Implementierter Vertrag |
| --- | --- |
| Bestehende `query/getGroups/getGroup/getById/...` | Bisherige Antwortformen und Sicherheitsprüfungen erhalten. Nur die UI wählt nun zwingend echte Gruppen, außer bei expliziter nichtleerer Bereichssuche. |
| `readWindow(options,cb)` | `kind:entries/groups`, Typ, Generation, echte Gruppe, Richtung `next/prev`, exklusiver `anchorSequence`, Limit ≤250 und Scanlimit ≤1000. Antwort `{catalogId,items,nextAnchor,done,scanned,direction}`. Rückwärts gelesene Batches werden begrenzt in kanonische Reihenfolge gedreht. |
| Bereichssuche im neuen API | Gruppenlos nur mit `globalSearch:true` und nichtleerem Suchtext erlaubt. Kein impliziter gruppenloser Start-/Leerabfragepfad. |
| `getAdjacent(options,cb)` | Für Live: stabile Ankeridentität und echte Gruppe prüfen, genau einen Nachbarn über vorhandenen Index lesen. `{catalogId,item,boundary}`, kein Wrap und kein Fallback in andere Gruppen. Für B vorhanden, noch nicht an Vollbildtasten angebunden. |
| Preview `readWindow` | Gleiche temporäre validierte Capability wie die übrigen Previewreads; Lease-/Revision-/Generationsprüfung, nach Publish/Abort geschlossen. Kein Schreibzugriff und keine Active-Abfrage als Ersatz für den Kandidaten. |

`prev` benutzt gebundene Cursor auf `byGroup` bzw. `byGroupOrder`, keinen neuen
Index und keinen Offset-Vollscan. Eine Cursorposition Vorgriff erkennt das Ende;
Counts werden nicht pro Fenster neu ermittelt. Sparse Suchabschnitte dürfen leer
sein und dennoch `done:false` liefern; Fortsetzung bleibt sichtbar möglich.

### Fensteradapter und VirtualList

`list-data.js` kapselt `query`, `getGroups`, `readWindow` und kleine Lookups. LRU:
höchstens drei Eintragsseiten à 100 und drei Gruppenseiten à 50, somit **300 gecachte
Einträge / 150 Gruppenmetadaten**. Cachehits prüfen die aktuelle Generation über
kleine Metadatenreads, melden null erneut gescannte Records und liefern keine
veraltete Generation als aktuellen Treffer. `clear/stats` unterstützen Wechsel und Tests.
M3U-Import hält weiterhin keinen vollständigen Katalogarray im Appzustand.

Für Xtream/Episoden existiert ein eigener Sessionadapter mit einmaligem Typ-/
Gruppenindex und binärer Ankersuche. Neue Fenster enthalten nur begrenzte Referenzen/
Viewobjekte. Der bereits vorhandene volle Anbieter-/Sessionarray und dessen einmalige
Indexierung bleiben RAM-/CPU-Kosten; das ist kein Streaming-Xtream-Import.

VirtualList benutzt feste Zeilenhöhen und eine Spacerhöhe für das aktuelle
Datenfenster, keinen vorgetäuschten beliebigen O(1)-Seek durch den Gesamtkatalog.
Im DOM höchstens **40 Eintrags- und 24 Gruppenbuttons**; tatsächlich sichtbare Fläche
plus bis zu sechs Pufferzeilen bestimmen die kleinere Anzahl. Ein Datenfenster hält
maximal 100 Einträge bzw. 50 Gruppen. Alte Poolzeilen werden wiedergebunden, unbenutzte
deaktiviert/verborgen. Fokus im sichtbaren Fenster verursacht keinen Neuaufbau.
Resize passt die Pools neu an. Zusätzliche View-/Prepare-Payloads bleiben ebenfalls
begrenzt; erfolgreiche Publikation gibt temporäre DOM-Kandidaten wieder frei.

Logische Identität und Sequenz sind von DOM-Knoten getrennt, Zeilen erhalten eine
Bindungsrevision. Alte Seitenhistorie bleibt auf 32 kleine Anker beschränkt;
frühere Inhalte sind trotzdem über Reverse-Cursor erreichbar. Gruppen-/Sender-
Pfeilnavigation überschreitet Fensterränder ohne doppelte oder fehlende Records.
Der Hintergrundplayer wird durch Listenupdates nicht ersetzt.

Ansichtsreads werden serialisiert und schnelle neue Anforderungen auf die neueste
Absicht zusammengefasst. Ein vorheriger Callback darf sie nicht übermalen. Prepare
kann unabhängig die validierte Kandidatenansicht lesen; normale Seiten zeigen
weiter Active. Das vermeidet einen Read pro Repeat-Taste. Die vorhandene OK-/Click-
Sperre bleibt erhalten; ein vollständiger zentraler Router folgt in B.

## 4. Messinstrumentierung und Datenschutz

`performance-metrics.js`: ES5, `Date.now`, höchstens 256 Ereignisse und 64 offene
Handles, feste Phasen-/Zählerlisten und kleine Aggregate. Rückwärts springende Uhr
ergibt `ms:null` und einen Invalidzähler statt einer erfundenen Zeit. Keine
Voraussetzung für PerformanceObserver, User Timing, Long Tasks oder Ressourcen-API.

Getrennte Phasen: `app.initialization`, `db.open`, `db.schema`, `db.transaction`,
`catalog.validation`, `groups.query`, `senders.query`, `dom.create`, `dom.update`,
`layout.probe`, `render.ready`, `list.ready`, `group.change`. Erstes öffentliches
Metrics-Skript läuft nach dem unveränderten privaten Seed-Slot und vor Datenmodulen/App.
Die Zeit vor diesem JS-Marker ist kein erfasster TV-App-Launch.

DB-/Validierungshooks erzeugen keine Requests und verändern keine Transaktions-
Callbackverkettung. Request-/Recordzähler, Poolzeilen und erzeugte Zeilenelemente
werden gezählt; die Readinessprobe zählt zusätzlich alle DOM-Elemente,
jedoch keine Textknoten des Dokumentbaums. Layoutprobe misst eine gebündelte
Geometrieabfrage einschließlich möglicher erzwungener Layoutarbeit. `render.ready`
ist ausdrücklich ein **Timer-/Readinessproxy, keine gemessene Browser-Zeichnung**.
Nachlaufende Speicherpflege ist von erster Darstellung zu unterscheiden.

Die optionale Anzeige `PLAYLIST → Messwerte` zeigt ausschließlich diese Phasen,
Zeiten, Mengen und unkritische Maße. Keine Einträge, Namen, Suchtexte, URLs, Tokens,
Stable-/Gruppen-IDs, Originalexceptions oder Responses; keine Speicherung oder
Übertragung. Stable IDs können inhaltliche URL-Bestandteile enthalten und werden
deshalb explizit nicht zur Diagnoseidentität verwendet. Keine privaten Dateien gelesen.

## 5. Tatsächliche Hostmesswerte

Rohwerte, Bedingungen und öffentliche Quellhashes:
[PHASE-2-PACKAGE-A-MEASUREMENTS.json](PHASE-2-PACKAGE-A-MEASUREMENTS.json).
Aus dem letzten vollständigen 236er-Testlauf, Windows x64, Node v26.14.0, ein Lauf
je Größe, keine explizite GC, ausschließlich synthetische `.invalid`-Daten.

Import und Start sind separat gemessen. „Hoststart“ schließt VM, vollständige
Validierung, begrenzte Ansicht und Harness-Idle/Wartung ein, nicht nur den ersten
Sender. Validierungsspan benutzt die gröbere `Date.now`-Auflösung. Heap ist ein
Node-Prozesssnapshot einschließlich vollständiger In-Memory-Testdatenbank, Text,
Runtime und früherer Allokationen, **kein Peak, kein isolierter App- oder TV-RAM**.

| Einträge | Import ms | Hoststart ms | Validierung ms | Sender-/Gruppenbuttons | Gecachte Einträge | Modellrequests beim Start | Heap MiB |
| ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 2.000 | 224,926 | 103,041 | 40 | 16 / 16 | 35 | 2.475 | 29,542 |
| 10.000 | 1.061,681 | 202,776 | 147 | 16 / 16 | 100 | 10.540 | 48,905 |
| 50.000 | 5.149,601 | 761,988 | 704 | 16 / 16 | 100 | 50.540 | 178,931 |
| 75.000 | 7.551,434 | 1.135,824 | 1.102 | 16 / 16 | 100 | 75.540 | 448,734 |
| 100.000 | 11.128,237 | 1.587,622 | 1.545 | 16 / 16 | 100 | 100.540 | 601,298 |
| 200.000 | 22.441,581 | 2.999,762 | 2.950 | 16 / 16 | 100 | 200.540 | 930,750 |

Alle Größen: **0 Playlist-Anfragen**, **0 `state.entries`-Katalogeinträge** im lokalen
Pfad. Der feste 520-px-Listenviewport des Host-DOM-Modells erklärt seine 16er-Pools;
das echte Hostbrowserlayout oben hat andere gemessene Höhen/Pools. Die weiterhin
lineare Vollprüfung erklärt lineare Modellrequests, aber **nicht bewiesen die
15+-Sekunden-Startzeit des TVs**. Keine belastbare Beschleunigungsquote gegenüber
Phase 1 aus anderen Messläufen/Hosts/GC-Zuständen ableiten.

Zusätzlich eine 50.000er-Einzelgruppe und lange Scroll-/Sessionfälle geprüft.
Keine echte Playlist, Importdauer der realen 74.799 Einträge oder native Speicher-
kapazität gemessen. RAM, Flashkosten, Quota und tatsächliche TV-Reaktionszeit unbekannt.

## 6. Tests, Anpassungen und Prüfergebnisse

Vor Änderungen: **212/212 PASS**, 66.535,0465 ms. Nach gemeinsamer Integration:
235/235; abschließend nach gezielter Episoden-Backkorrektur **236/236 PASS**,
**129.620,721 ms**, null Fehler/Skip/Cancel. Anschließend wurde die Fokuszuständigkeit beim Resize gezielt abgesichert; vier weitere
Fokus-/Resize-/Vollbild-/Episoden-/Messchecks bestanden (973,9835 ms). Die
Größenfälle rufen Resize nicht auf; die Messdatei grenzt die Quellhashes entsprechend ab.
Alle ursprünglichen 212 Fälle erhalten,
24 zusätzliche A-Fälle, keine Fehlerfälle durch Skip entfernt.

Begründete Anpassungen der bisherigen Tests:

- Modulreihenfolge um drei neue öffentliche Module erweitert; Config bleibt vor App.
- Gruppenbuttons ohne synthetischen ersten Eintrag; reale Gruppen gezielt auswählen.
- DOM-Poolgröße statt kompletter Datenpage zählen, Datenvollständigkeit weiterhin
  separat an Fenstern/Traversierung prüfen. Modellhelper unterscheiden Spacer,
  verborgene Reservebuttons und tatsächlich aktive Zeilen.
- Pagingfall verwendet nun eine echte 140er-Einzelgruppe statt eines „Alle“-Bereichs;
  Rück-/Vorwärtsseiten und Ende bleiben 100/40 Records.
- Fokusinterleaving prüft tatsächlich montierte Zeilen. Stale-Callback-Test prüft
  nun serialisierten alten/neuen Read und erneut verspäteten Callback statt zwei
  absichtlich parallele Ansichtsloads vorauszusetzen.
- CSS-Test erwartet konservative Flex-Basis ohne gap-Abhängigkeit, keinen Grid-Fallback.
- Releasequelltests erwarten 13 Quellen bzw. 15 Dateien einschließlich Signaturslots.

Neue Fälle umfassen next/prev mit lückenhaften Gruppen-Sequenzen, Rand-/Ankerfehler,
explizite globale Suche, falsche Generation, Previewablauf, unveränderte Observer-
Semantik, Cache-Eviction/Metadatenguard, schnelle 100 Gruppenaktionen, 120 Gruppen
per Pfeil, 1.000 Senderbewegungen und zurück, Sessionnavigation über 32 Seiten hinaus,
Vollbild/Back ohne Retune, alle sechs Größen und eine große Einzelgruppe. Tests
benutzen wirkliche DOM-Handler im Modell; sie sind keine Samsung-Remote-Nachweise.

| Prüfung | Resultat |
| --- | --- |
| `node --test --test-concurrency=1` mit den sechs bestehenden Dateien plus `tests/phase2-a.test.js` | 236/236 PASS wie oben. |
| JavaScript-Syntax | 28/28 Dateien PASS, einschließlich neuer Module/Hosttools und unveränderter Probe. |
| ES5 mit Node-bündeltem Acorn | 9/9 Produktionsdateien PASS. Keine Abhängigkeit installiert. |
| Python-Struktur/XML/Identitäten | PASS mit vorhandenem Python 3.15.2; Manifest unverändert, Profil/4.0/IDs erhalten. |
| Offline-Struktur/Privacy | PASS, Modulreihenfolge, DOM-IDs, URL-/Speicherregeln und Manifestgleichheit. |
| Release-Positivliste | PASS, 12 öffentliche Quellen plus privater Config-Slot. Keine tatsächliche Privatdatei gelesen oder kopiert. |
| Öffentlicher Schema-/Publish-Vergleich | PASS gegen `5e60efe`; Parser/Katalog/Manifest unverändert. |
| Nativer Host-Layoutcheck | PASS bei 1920×1080 und 1280×720, siehe Grenzen oben. |
| Drei bestehende Workflow-Benchmarks | Je PASS für 2k/10k/50k/100k; Parser, Repositorymodell und Offline-Startmodell. Historische JSONs nicht überschrieben. |
| Whitespace | `git diff --check` PASS; vorhandene LF/CRLF-Hinweise sind keine Fehler. |

GitHub-Actions-Definition um die neuen Produktionsmodule und A-Tests erweitert.
Kein neuer tatsächlicher Remote-CI-Lauf, da weder Commit noch Push beauftragt sind.
Der frühere grüne D.2-Lauf zertifiziert diese neuen Dateien nicht. Der verfügbare
Python-Validator konnte ausgeführt werden; ein separater YAML-Schemaparser wurde
nicht installiert. Keine nicht ausgeführten Geräte-/Buildprüfungen als PASS.

## 7. Vollständige Dateiliste dieses Pakets

| Datei | Änderung |
| --- | --- |
| `app.js` | Gruppen-/Fenster-/Poolanbindung, serialisierte aktuelle Ansichten, globale Suchoption, kompakte UI, Messanzeige und grundlegendes Vollbild/Back; Sync-/URL-Grundlogik erhalten. |
| `index.html` | Horizontale Tabs, zwei Listenflächen, Suchscope, privater Seed-Slot/Module, verborgener permanenter Player und Messanzeige. |
| `styles.css` | Konservative kompakte Flex-Basis und feste Zeilen, keine Preview-/Kartenspalten. |
| `js/performance-metrics.js` (neu) | Begrenzte numeric-only Spans/Aggregate. |
| `js/list-data.js` (neu) | Kleine generationengeprüfte LRU-Pages und Session-Gruppenindex. |
| `js/virtual-list.js` (neu) | Recycelte Listen mit logischer Position/Bindung, Scroll/Resize und Pools. |
| `js/catalog-browser.js` | Echte Gruppen, explizite globale Suche, forward/reverse Fenster und Abfragemessung. |
| `js/catalog-repository.js` | Additive readWindow/Neighbor/Previewreads und beobachtender Validierungsspan. |
| `js/idb-store.js` | Defensive Open-/Schema-/Transaktions-/Requestmessung, Schema unverändert. |
| `tests/helpers/idb-model.js` | Vorhandenes Modell um rückwärtige Cursor ergänzt. |
| `tests/helpers/app-model.js` | Neue Module, Style-/Scroll-/Viewportfelder und aktive Poolhelfer; keine Browserkonformitätsbehauptung. |
| `tests/phase2-a.test.js` (neu) | 24 neue Funktions-/Budget-/Größenregressionen. |
| `tests/app-data.test.js` | Bestehende UI-/Modulassertions auf echte Gruppen/Pools angepasst. |
| `tests/offline-app.test.js` | Bestehende Gruppen-/Pagingassertions, neue echte Einzelgruppenfixture. |
| `tests/release-review.test.js` | Sichtbare Fokuszeilen, serialisierte stale Reads und Flex-Kompatibilitätsassertion. |
| `tests/release-package.test.js` | Geprüfte Quell-/Signaturslotzahlen angepasst. |
| `scripts/check-layout.js` (neu) | Optionaler installierter Headless-Browser mit ausschließlich synthetischem, externem temporärem Profil/DOM. |
| `scripts/benchmark-offline-app.js` | Poolgrenzen/aktive Gruppenbuttons statt alter Karten zählen. |
| `scripts/check-es5.js` | Drei neue Produktionsmodule in Grammatikprüfung. |
| `scripts/validate-project.py` | Erweiterte öffentliche Modulreihenfolge. |
| `scripts/validate-offline.js` | Erweiterte Modulreihenfolge, bestehende Datenschutzregeln erhalten. |
| `scripts/prepare-release.js` | Neue Module ausdrücklich auf Positivliste; Tests/Probes/Tools weiterhin ausgeschlossen. |
| `.github/workflows/validate.yml` | Neue Syntax-/A-Tests im gemeinsamen Prüfpfad. |
| `README.md` | Aktuelle UI, Suchscope, Messanzeige, Prüfbefehle, Releasezahlen und Grenzen. |
| `docs/PHASE-2-PACKAGE-A-MEASUREMENTS.json` (neu) | Tatsächliche sechs Größenmessungen mit Bedingungen/Quellhashes. |
| `docs/PHASE-2-PACKAGE-A-REPORT.md` (neu) | Dieser Bericht. |

Die zuvor vorhandenen Änderungen an Performance-Plan, Phase-1-Abschluss und Phase-2-
Plan bleiben erhalten und wurden durch A nicht überschrieben. Historische Benchmark-
JSONs und Berichte bleiben unverändert; ebenso private Config, Zertifikate, Manifest,
Parser, Katalogformat und Probe-/SDB-Dateien. Kein lokaler Diagnose-/Browserprofil-
Inhalt ist Bestandteil der Release-Positivliste.

## 8. Risiken, nächste Arbeit und Rückrollpunkt

**Bereit für Paket B auf Code-/Hostebene:** begrenzte Listen, reale Gruppen,
reverse Fenster, Nachbarabfrage und Messgrundlage stehen zur Verfügung. B kann
den vollständigen Remote-/Fokusrouter, dedizierten Logo-Scheduler mit begrenztem
Bildcache sowie kompakte Gruppen-/Sender-Overlays integrieren. Bestehende Source-
und Videoreferenzen dabei weiter unabhängig vom Katalog-/Listenlebenszyklus halten.

Offen für die gemeinsame Geräteabnahme: tatsächlich gespeicherter Katalog nach
Update ohne Neuimport, Tizen-Layout/Overscan/Fonts, native Video-/Fokus-/Smart-Remote-
Folgen und reale Latenzen. Host-IDB serialisiert konservativ und cached teilweise
Indexarbeit; weder native Transaktionsparallelität noch Quota/Flash/Crash werden
vollständig modelliert. Date.now-/Timerwerte und Node-RAM sind keine TV-Messungen.
Browserinterner Bild-/Decoderverbrauch bleibt unbekannt; ein fester DOM-Pool ist
keine harte Byte-RAM-Garantie. Sessiontypindexierung bleibt einmalige synchrone
Arbeit im vorhandenen Xtream-Speicherpfad.

Der bekannte Bootstrap-Speicherkonflikt, 15+-Sekunden-Start und akzeptierte Lücken
zu hartem Crash/Recovery, Ressourcen, UnlimitedStorage und Probe-Deinstallations-
isolation bleiben unverändert offen/zurückgestellt. Keine isolierte 1.1.1 oder
vermeintliche Startbeschleunigung durch Weglassen der Katalogprüfung.

Rückroll-/Vergleichspunkt: `5e60efe` mit dessen bekannten Einschränkungen. UI und
neue Modulreferenzen zusammen zurücknehmen, bestehende Datenbank/URLs/Präferenzen
erhalten; keine pauschalen Resets oder Deinstallation. Ein späterer signierter
Rollback braucht gleiche Identität/Autor und eventuell eine höhere Paketversion;
kein WGT-Downgrade zugesichert und keine solche Aktion in diesem Auftrag.

Quellen zur Kompatibilität: [Samsung Engine-Spezifikation](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
(Tizen 4.0/M56, Flex-Langformen und Grid-Teilumfang), bestehende
[Phase-1-Verträge](PHASE-1-IMPLEMENTATION-PLAN.md),
[Phase-2-Plan](PHASE-2-IMPLEMENTATION-PLAN.md) und
[akzeptierter Phase-1-Abschluss](PHASE-1-FINAL-REPORT.md).
