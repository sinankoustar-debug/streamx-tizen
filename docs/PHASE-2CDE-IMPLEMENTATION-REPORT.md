# Releasevorbereitung 10.12.2026 – StreamX 1.2.3 zur Geräteabnahme

Der Projektinhaber hat den abgeschlossenen Arbeitsstand ausdrücklich zur erneuten
Prüfung und anschließendem **Commit und Push auf `origin/ui-redesign`** freigegeben.
Die folgenden lokalen Implementierungsberichte bleiben historisch erhalten; ihre
Commit-/Push-Sperren gelten für die damaligen Aufgaben. **Keine neuen Funktionen,
Performanceoptimierungen oder Migrationen** in dieser Releasevorbereitung.
Kein WGT-Build, Zertifikatszugriff, privates Release-Staging oder TV-Aufruf.

## Diff, Datenschutz und Bestandsschutz

Vollständiger Vergleich aller **45 vorgesehenen Dateien** gegen Ausgangs-HEAD
`6baca9b6f9f06cce9d421a4f44061c7e72711ad7`: 33 bestehende und 12 neue Dateien.
Vor Staging frisch abgeglichener Branch `ui-redesign`, Remote
`sinankoustar-debug/streamx-tizen`, **0 voraus / 0 zurück**. Kein weiterer 1.2.3-Tag
oder veröffentlichter 1.2.3-Commit in der abgeglichenen Historie festgestellt.
Gezielte Releaseprüfung ohne zusätzliche funktionale Änderungen abgeschlossen;
kein neuer nachgewiesener Releaseblocker. Das ersetzt keine unabhängige Vollprüfung
oder reale Geräteabnahme der neuen Funktionen.

- Öffentliche Änderungen auf URLs/Secretmuster und Dateitypen geprüft: keine
  privaten Playlist-Adressen, Zugangsdaten, Schlüssel, Zertifikate oder Tokens.
  URL-Literale sind synthetische Testdomains, generische Beispielplatzhalter,
  Standard-Namespaces oder Dokumentationsverweise.
- Root-`playlist-config.js` nicht versioniert und durch `.gitignore` geschützt;
  **Inhalt weder gelesen noch ausgegeben**. Private Konfiguration, Zertifikate,
  Signaturprofile, WGTs und lokale Build-/Diagnoseartefakte nicht Teil des Commits.
- Bereits vorhandene unversionierte `.vscode/` und `tools/` bleiben lokal und
  unverändert. Kein pauschales `git add -A`; explizite Positivliste der 45 Dateien.
- **Version 1.2.3**, App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget
  `http://streamx.local/streamx`, Profil `tv-samsung`, Tizen **4.0**. Manifest gegen
  Basis ausschließlich in der Version geändert; dieselben drei Privilegien.
- AVPlay weiterhin einzige produktive Engine. DB `streamx-catalog-v1`, Schema und
  Recordformat **1**, Katalogidentitäten, atomarer Katalog-/URL-Wechsel und manuelle
  Sync geschützt. Fünf ausschließlich instrumentierte Basismodule nach Entfernen
  exakt der Timinghooks byteinhaltlich gegen HEAD verglichen; Player Lab unverändert.
  Alle **21 öffentlichen Produktionsfingerprints** über die Prüfserie unverändert.

## Erneute vollständige lokale Validierung

Windows x64, PowerShell 5.1, vorhandenes Node **v26.14.0**, Python **3.15.2**, Edge.
Keine Installation oder Änderung von Sicherheitsrichtlinien. Alle Testquellen
synthetisch; keine produktive Datenbank oder realen Medienquellen verwendet.

| Prüfung | Erneutes tatsächliches Ergebnis |
| --- | --- |
| Gesamte Produktsuite | **479/479 PASS**, 201929.64 ms; 0 Fehler, Skips oder Abbrüche |
| Unveränderte Player-Lab-Suite | **45/45 PASS**, 294.4578 ms; zusammen **524 unterschiedliche Tests** |
| JS-Syntax | **55/55 PASS**, öffentliche getrackte/neue JS-Dateien; private Konfiguration und Selector ausgeschlossen |
| ES5-Grammatik | **18 Produktionsdateien + 21 Inline-Marker PASS**, Lab separat **5/5 PASS** |
| Offline-/Datenschutz, Python-Struktur | PASS; Modulfolge, DOM-IDs, Manifestfingerprint und lokale Start-/Sync-Verträge |
| XML | **4/4 PASS**, Produkt- und bestehende Probe-Manifeste |
| Release-Positivliste und Paketregressionen | PASS, **21 öffentliche Dateien + privater Slot = 22 Quellen**; nur synthetisches Teststaging |
| StreamX-Hostlayout | **2/2 PASS**, 1920×1080 und 1280×720; 11/11 Transportbuttons sichtbar, Surfaceborder/-outline 0 px, Buttonoutline 3 px, keine Überläufe |
| Bestehende DOM-/Readbudgets | PASS; globale Zeilenpools 43/43 bzw. 30/30 innerhalb 80/48, zentrale Read- und Cachegrenzen in Gesamtsuite |
| Unverändertes Lab-Hostlayout | **2/2 PASS**, gleiche Auflösungen; je 16 Controls innerhalb der Oberfläche |
| Shellsyntax / Whitespace | PowerShell-Parser und beide bestehenden Bash-Buildhelfer mit `bash -n` PASS; `git diff --check` PASS; keine Skript-/Geräteausführung |
| Bestehende Benchmarks | **3/3 PASS**, nacheinander nach Gesamtsuite und vor Layoutchecks, jeweils 2k/10k/50k/100k |
| Remote-CI / WGT / TV | Remote-CI erst nach dem neuen Push bestimmbar; **kein WGT und kein 1.2.3-TV-Test** in diesem Auftrag |

Neu gelaufene Serien-Indexmodelle: 75.000 Einträge **16514 ms**, 750 Querybatches;
100.000 Einträge **16558 ms**, 1000 Batches; jeweils maximal 100 Records pro Batch.
Keine native IDB-/RAM-/TV-Zeitmessung. Zusätzliche bestehende 200k- und große
Einzelgruppenfälle sind in der Gesamtsuite enthalten.

Erneute Benchmarks, ms, Parsermedian bzw. ein Repository-/Startuplauf nach den
bestehenden Scriptbedingungen, kein kontrollierter A/B-Vergleich:

| Einträge | Parser | Import + Validierung im Repositorymodell | Gruppenpage | Erster Senderknoten im Startupmodell |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 4.859 | 187.204 | 0.388 | 138.578 |
| 10.000 | 20.072 | 914.038 | 0.515 | 208.721 |
| 50.000 | 111.374 | 4638.712 | 0.666 | 730.693 |
| 100.000 | 210.298 | 9354.045 | 0.623 | 1945.678 |

Je Startupgröße **0 Playlistrequests**, **0 materialisierte State-Einträge** und
16 Sender-/Gruppenbuttons. Host-/Modellwerte erklären oder beheben nicht den
gemeldeten **30-Sekunden-TV-Start**. Dessen Ursache erst anhand der realen lokalen
Diagnosewerte untersuchen; keine Integritätsprüfung abgeschwächt.
Lokale Rohwerte unter `$env:TEMP/streamx123-publish-*`, nicht im Repository/Commit.

## Vollständige spätere Release-Dateiliste

Diese Positivliste wurde mit HTML-Referenzen und Modulreihenfolge abgeglichen.
`playlist-config.js` bezeichnet ausschließlich den späteren privaten Slot;
dessen Inhalt wurde für diese Prüfung nicht benötigt oder gelesen.

```text
config.xml
index.html
styles.css
app.js
js/startup-trace.js
js/performance-metrics.js
js/m3u-parser.js
js/catalog.js
js/idb-store.js
js/catalog-repository.js
js/list-data.js
js/series-browser.js
js/virtual-list.js
js/catalog-browser.js
js/logo-loader.js
js/remote-controller.js
js/player-avplay.js
js/resume-store.js
js/playback-session.js
js/vod-controls.js
js/playback-ui.js
playlist-config.js
```

**22 Quellen**, nach späterer Signierung erwartete **24 Archivdateien** inklusive
`author-signature.xml` und `signature1.xml`. System-`$WEBAPIS` nicht kopieren.
Tests, Benchmarks, Probes, Source Selector, Dokumentation, Entwicklungswerkzeuge,
Debug-/VS-Code-Verzeichnisse, private Logs und Zertifikate gehören nicht ins WGT.
Das aktuelle Git-Commit darf dagegen öffentliche Tests und Dokumentation enthalten.

## Geräteabnahme und Rückkehr

1. Update ohne Deinstallation: vorhandenen Katalog, Offline-Live-Start, letzte
   Gruppe, null automatische Sync und manuelle atomare Synchronisierung prüfen.
2. Live-Menü/Return ohne Retune, Audio unter abgedeckter Videoebene, Stop,
   schneller Wechsel, Settings-/Overlay-/Fehlerfokus und gehaltene Remote-Tasten.
3. VOD-/Episodenpause, ±15 s/Seekgrenzen, Resume nach Neustart einschließlich
   Abbruch/Neustart; tatsächlich verfügbare Audio-/Textspuren und Bildmodi.
4. M3U Serie → Staffel → Episode, numerische Ordnung, direkte mehrdeutige Einträge,
   100/101-/50/51-Paging, Back, große Seriengruppen, Generationwechsel und Xtream.
5. Mindestens fünf definierte Kalt-/Warmstarts und Offlinefall mit Phasenwerten
   über PLAYLIST → Performance / Messwerte; erste bewusste Remoteaktion notieren.
   Keine Aussage zur Startursache vor Auswertung dieser Gerätedaten.

Neue 1.2.3-Funktionen noch **nicht am TV abgenommen**. Native Codec-/Track-/Seek-
Fähigkeiten, Compositor, Hintergrund/Langlauf, Speicher und Crash-Recovery bleiben
entsprechend den bisherigen Berichten offen. Rückrollquellstand
**`00f37f6c420d30b261421579eb756ceedf978e68` / 1.2.2**, Dokumente **`6baca9b`**.
Vorheriges signiertes Paket privat behalten; gleicher Autor und gleiche Identität,
**keine Deinstallation oder Datenbanklöschung**. Niedrigere Versionsinstallation
nicht garantiert; falls erforderlich gesondert freigegebener Forward-Rollback mit
höherer Version und unverändertem Schema. Keine Rückrollaktion hier ausgeführt.

---

# Nachtrag 10.12.2026 – M3U-Serien und Startupmessung, weiterhin 1.2.3

Dieser Abschnitt ist der aktuelle Stand und ergänzt die **vollständig erhaltene**
2C/2D/2E-Implementierung. Die weiter unten dokumentierten 30 Dateien, 447/45 Tests
und 20/22 Paketdateien beziehen sich ausdrücklich auf den Stand **vor** diesem
Nachtrag. Neue abschließende Werte folgen unten im Nachtragsergebnis.

## Gerätebefunde und Umfang

Der Eigentümer hat AVPlay 1.2.2 auf Samsung GQ55Q8FNG/Tizen 4.0 mit **18/19**
Punkten erfolgreich abgenommen: [tatsächlicher Gerätebericht](PHASE-2B-TV-ACCEPTANCE-1.2.2.md).
4K einschließlich früherer Audio-only-Fälle, bisher fehlerhafte Quellen, Filme,
Bild/Ton, Vollbild-/Senderoverlay, ca. 2-s-Wechsel und 15 Minuten Betrieb positiv.
Kein Cyanrahmen mehr. Das sind Eigentümerbefunde, keine neuen Host- oder Codex-
Gerätetests. Serienauflösung fehlt in 1.2.2; Start zuletzt 30 s, Ursache unbekannt.
Die vorherige Wartebedingung auf 1.2.2-Befunde ist erfüllt, **keine** automatische
Releasefreigabe. Kein Commit/Push/WGT/TV-Zugriff und keine alternative Engine.

## Zusatz A: tatsächliche lokale Serienrecords ohne Migration

Ursache: Der alte `openSeries()`-Guard lehnte lokale Einträge unabhängig von deren
vorhandener Stream-URL ab. Parser und Katalog speichern bislang die sechs M3U-
Basisfelder sowie Schema-/Identitäts-/Suchfelder; es gibt keinen persistierten
Staffelindex. Der Nachtrag **ändert weder Recordformat noch DB-Schema oder IDs**.
Auch Parserklassifikation bleibt erhalten: vorhandene `type:series`-Gruppen werden
aufgelöst, andere gespeicherte Medientypen nicht heimlich umklassifiziert. Dort
bleiben Einträge in ihrer bisherigen Ansicht spielbar. Kein erzwungener Neuimport.

`js/series-browser.js` erzeugt rein lesend einen temporären Metadatenindex für
genau eine Generation/Gruppe/Suche. Erkennt `S01E01`, `S1 E2`, `1x01` einschließlich
üblicher Leer-/Punkt-/Strichtrenner. Serienname stammt ausschließlich aus dem
Namenspräfix. Mehrdeutige Mehrfach-/Bereichsmarker, fehlender Name oder fehlende
Staffel-/Episodenangabe bleiben **echte einzeln abspielbare Records**, keine
erfundenen Serien, Staffeln, Episoden, URLs oder Anbieterabfragen. Staffel 0 ist
möglich, Episode 0 wird nicht geraten. Gleiche Namen verschiedener Anbietergruppen
bleiben getrennt; Dubletten bleiben erhalten und verwenden reale stabile IDs.

Serie → numerisch sortierte Staffel → numerisch sortierte Episode. Staffel-
Nummern sortiert, Episodenreihenfolge kooperativ mit höchstens 2048 Merge-Schritten
je Timerportion, Sequenz als stabiler Dubletten-Tiebreaker. Sammelkarten sind reine
UI-Deskriptoren; sichtbare Episoden behalten originale `stableId`, `sequence`,
`catalogId`, `type` und URL. Resume funktioniert dadurch ohne neue Schlüssel-
migration; echte URLs werden nur aus den vorhandenen Katalogrecords gelesen.

**Budgets:** ein Indexjob, ein Metadatenkontext, maximal 250.000 numerische
Episodenreferenzen und 25.000 Serien-/Direktdeskriptoren. Index enthält Serien-
und Gruppennamen sowie Zahlpaare, keine vollständigen Records, URLs oder kopierten
langen Eintragsidentitäten. Lesen in 100er-Batches über das bestehende Read-Gate,
Yield zwischen Batches; keine Startup-Serieindizierung in Live TV. Bei Indexgrenze
kontrollierter Rückfall auf die vorhandenen begrenzten, einzeln spielbaren Seiten
mit sichtbarem Hinweis, **keine Einträge löschen oder verstecken**. Speicherbedarf
des abgeleiteten Metadatenindexes ist O(Serienepisoden im Kontext), keine Behauptung
konstanten RAMs oder einer auf dem TV gemessenen Byteobergrenze.

Additives Repository-API `getEntries({catalogId,type,groupId?,sequences},cb)`:
maximal **100** primäre Schlüssel in einer readonly-Transaktion, bestehende
aktive Paar-/Generationsprüfung und `validateStored` für jedes Ergebnis. Antwort
`{catalogId,items,scanned}` in angeforderter Reihenfolge. Alte Generation, fehlender
Record oder falscher Typ/Gruppe sind feste Fehler. Kein neuer Store/Index, keine
Schreib-/Commit-/Leaseänderung. Aufruf ausschließlich über `list-data` und das
bestehende globale Zwei-Read-/Vier-Queue-Gate, kein versteckter Direktzugriff.

`catalog-browser` behandelt die abgeleitete UI-Seitenordnung additiv getrennt von
der echten Katalogsequenz (`viewOrdered`, `viewStart`, `previousAnchor`). Nur diese
Ansicht nutzt Positionsanker. Gruppenpaging bleibt unverändert im Repository;
auch Gruppen-Rückwärtsseiten werden delegiert. Alle anderen Typen/Keysetverträge
bleiben gleich. Virtuelle Zeilen 40/24 pro Liste, globale 80/48 und Recordcachegrenzen
bleiben bestehen. Hierarchie-Back speichert höchstens zwei Elternpositionen samt
logischer Fokusidentität. Settings-/Resume-/neuere UI-Kontexte behalten Fokusvorrang.
Abbruch/Generationswechsel verwerfen alte Antworten; eine neue Generation baut
den abgeleiteten Kontext neu auf und prüft noch vorhandene Serien/Staffeln.

Xtream-`get_series_info` bleibt ein separater unveränderter Auflösungspfad. Der
neue lokale Pfad erzeugt keine Xtream-Anfrage. AVPlay und sämtliche 2C/2D/2E-
Transport-/Resume-/Timeout-/Retryregeln bleiben erhalten. Keine Migration nötig.

## Zusatz B: beobachtender Startup-Zeitpfad

`js/startup-trace.js` ist das erste öffentliche Script **vor CSS, Plattform-SDK und
privatem Seed**. Ein bounded Ring ist dafür nicht nötig: feste Positivliste von
19 Phasen-/Modulnamen, jeweils nur ein Datensatz, ausschließlich Zeiten/Labels.
Keine Ressourcen-/URL-Liste, kein Netzwerk, kein Persistieren oder Versand.

- HTML markiert vor jedem öffentlichen Runtime-Script den Ladebeginn. Fehlerisolierte
  `enter/leave`-Hooks um die bestehenden Module messen Ausführung; Zeit davor ist
  **Laden/Parsing/Wartezeit**, kein isolierter Netzwerktransfer. Plattform/privater
  Seed werden unverändert geladen und nur als kombinierte Zeit gemessen.
- Legacy `performance.timing.navigationStart` wird ausschließlich defensiv gelesen;
  bei Fehlen/Fehler bleibt der Anteil vor dem ersten JS-Marker unbekannt. Eigener
  erster Script-Load und TV-Launch vor Navigation sind nicht vollständig durch JS
  beweisbar. Kein Performanceversprechen aus fehlenden Messwerten.
- AVPlay-Controllerkonstruktion separat. **Kein nativer Open beim App-Start**;
  tatsächliches Prepare/erster Fortschritt weiterhin erst nach bewusster Auswahl.
- IDB-Öffnung/Schema/Transaktionen und vollständige Katalogvalidierung bleiben
  instrumentiert. Zusätzlich `catalog.pointer`, `catalog.active` (inklusive
  Validierung), Konfigurationspaar und Live-Gruppenpräferenz. Keine extra Requests,
  keine ausgelassene Validierung und keine Änderung der Transaktionslebensdauer.
- Gruppen-/erste Senderabfrage, DOM-Erstellung/-Update, Layoutprobe und Render-
  Timer bleiben getrennt. Erster lokaler Bereitschaftsindikator ab frühem JS sowie
  **erste vom Router verarbeitete OK-/Pfeil-/Back-Eingabe danach** gesondert.
  Das ist ein beobachteter Handlernachweis, kein physischer Paint-/Framebeweis.
- Nachgelagerte Speicherpflege hat eine eigene `startup.background`-Messung;
  Startupwerte frieren ein, Nachlauf bleibt separat abrufbar. Negative/ungültige
  Clockdifferenzen sind unbekannt. Diagnoseoberfläche bleibt scrollbar/mit OK
  aktualisierbar. Keine Namen, Suchtexte, URLs, Zugangsdaten oder rohen SDK-Fehler.

Über **PLAYLIST → Performance / Messwerte** lokal abrufbar. Für Geräteauswertung
mindestens fünf klar definierte Kalt-/Warmstarts, Offlinefall und erste bewusste
Pfeilaktion nach Listenbereitschaft notieren. Keine Startursache aus 23→30 s
ableiten, bis reale Phasenwerte vorliegen. Kein 2F-Tuning in diesem Auftrag.

## Zusatzdateien und bestehender Stand

Zusätzlich zu den 30 ursprünglichen Dateien betreffen die Änderungen:

- **Neu:** `js/series-browser.js`, `js/startup-trace.js`,
  `tests/series-startup.test.js`, `docs/PHASE-2B-TV-ACCEPTANCE-1.2.2.md`.
- Bereits im 1.2.3-Diff befindliche `app.js`, HTML, Roadmap/README/Validatoren/
  Release-Positivliste und Workflow wurden gezielt ergänzt, nicht überschrieben.
- Zusätzlich gegenüber Basis geänderte Module: `catalog-browser`, `catalog-repository`,
  `list-data`, `performance-metrics`, `remote-controller`; die ersten beiden mit
  beschriebenen additiven Reads/Ansichtsankern, die übrigen mit Gate-/Messhooks.
- `catalog`, `m3u-parser`, `idb-store`, `logo-loader`, `virtual-list` erhalten
  **ausschließlich** die zwei fehlerisolierten Modulausführungsmarker. Ihre bisherige
  Logik sowie Schema-/Recordverträge unverändert. Module aus dem vorherigen
  1.2.3-Stand erhalten dieselben Messmarker, keine erneute Sessionimplementierung.
- Player Lab, privater Seed und unversionierter Source Selector unverändert.
- `tests/navigation-paging.test.js` ist zusätzlich gegenüber Basis geändert:
  vor dem weiterhin vollständigen 134er-Serien-Paging zuerst Serie und Staffel
  per echter Remote öffnen. Der bestehende M3U-Appfall prüft nun tatsächliche
  Direktwiedergabe statt des ausdrücklich behobenen alten Ablehnungstoasts.

Damit aktuell **45 Dateien** im vollständigen 1.2.3-Arbeitsstand: die unten
aufgelisteten 30 ursprünglichen Dateien, die vier neuen Nachtragsdateien, die
zehn zusätzlich instrumentierten/erweiterten Daten-/Basismodule und der genannte
Pagingtest. Bestehende unversionierte `.vscode/`-/`tools/`-Dateien nicht mitgezählt.

Künftige Positivliste jetzt **21 öffentliche Dateien + privater Slot = 22 Quellen**,
mit zwei Signaturen wären **24 Archivdateien** zu prüfen. Keine Vorbereitung mit
privater Konfiguration und kein tatsächliches WGT dieses Auftrags.

## Nachtragsergebnis

Abgeschlossen am **10.12.2026**, Node v26.14.0, Windows x64, vorhandenes Python
3.15.2 und Edge, keine Installation/Abhängigkeitsänderung. Gezielte Zwischenläufe:
32 Serien-/Startupfälle, 129 kombinierte native Player-/Navigations-/Serienfälle
und 50 wiederholte App-/Pagingfälle erfolgreich. Ein Gesamtdurchlauf war zunächst
477/479: zwei alte Erwartungen verlangten noch den ausdrücklich behobenen M3U-
Ablehnungstoast bzw. Episoden ohne vorherige Hierarchie. Beide Tests behalten
ihren funktionalen Umfang; sie prüfen nun tatsächliche Wiedergabe bzw. öffnen vor
dem vollständigen 134er-Remote-Paging Serie und Staffel. Keine Deaktivierung/Skips.

| Abschließende Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| Gesamte Produktsuite | **479/479 PASS** = 395 ursprüngliche + 52 Session-/VOD- + **32 Serien-/Startupfälle**, **217691.1182 ms**, 0 Fehler/Skips/Abbrüche |
| Unveränderte Player-Lab-Suite | **45/45 PASS**, **370.1497 ms**, 0 Fehler/Skips/Abbrüche; zusammen **524 unterschiedliche Tests** |
| Öffentliche JS-Syntax | **55/55 PASS**, private Konfiguration und Selector ausgeschlossen |
| ES5 | **18/18** Produktionsdateien + **21/21** Inline-Messmarker; Probe separat **5/5** |
| Offline-/Datenschutz / Python-Struktur | PASS, neue Modulfolge/DOM-IDs, Manifestfingerprint und bestehende Offline-/Bootstrap-/Sync-Regeln |
| XML | **4/4 PASS**, Produkt und bestehende Probe-Manifeste |
| Releasegrenze / Pakettests | PASS, **21 öffentliche + privater Slot = 22 Quellen / später 24 signierte Archivdateien**; ausschließlich Dummy-Staging, kein WGT |
| Hostlayout | **2/2 PASS**, 1920×1080 und 1280×720; 11/11 Transportbuttons sichtbar, Surfaceborder/-outline 0 px, Buttonoutline 3 px, kein Overflow |
| Vorhandene Ressourcenbudgets | PASS, globale Zeilenpools 43/43 bzw. 30/30 innerhalb 80/48, zentrale Read-/Cachegrenzen in Remote-/Pagingtests |
| Bestandsschutz | PASS, Logik der fünf nur instrumentierten Basismodule nach Entfernen ausschließlich der Messmarker exakt gegen HEAD; Schema/Identitäten unverändert; **21 Produktionsfingerprints** über vollständige Tests/Benchmarks unverändert |
| Shell / Whitespace | PS-Parser und `bash -n` PASS, `git diff --check` PASS; keine TV-/SDB-Ausführung |
| Bestehende Benchmarks | **3/3 PASS**, Parser-/Repository-/Offline-Startupmodelle, jeweils 2k/10k/50k/100k synthetisch |
| Remote-CI / Release / TV | Nicht ausgeführt; Auftrag verbietet Commit/Push/Build/TV-Zugriff |

Die großen Serienfälle verwenden eine **synthetische Read-API-Simulation**, keine
native TV-Datenbank. 75.000 Episoden einer einzelnen Serie/Staffel: **14932 ms**,
750 Querybatches; 100.000 Episoden über 100 Serien: **16130 ms**, 1000 Batches.
Je höchstens 100 gelesene Records/Batch, Timer-Heartbeat während Indexbau aktiv,
anschließend nur die sichtbaren **100 Episoden** über eine Nachladeabfrage.
Keine Stream-URLs/Recordkopien im abgeleiteten Index, keine Medienanfragen.
Das sind Host-/Timer-/Modellwerte, **keine TV-Leistung oder konstante RAM-Zusage**.
Der reale TV muss Ableitungsdauer und Metadaten-RAM noch bestätigen. Integration
mit Repository/virtuellem DOM wird separat an kleineren synthetischen Katalogen,
134er-Nummernsortierung, 100/101-/50/51-Grenzen, Back, Resume und Fokus geprüft.

### Erneute bestehende Benchmarks nach dem vollständigen Testlauf

Drei Scripts nacheinander, kein gleichzeitiger Test-/Layoutlauf; bestehende
Scriptbedingungen, synthetische Daten und explizites GC außerhalb der Messfenster.
Parsermedian und je ein Repository-/Startuplauf; kein kontrollierter A/B-Vergleich:

| Einträge | Parser median ms | Repository Import+Validierung ms | Gruppenpage ms | Erster Senderknoten im Startupmodell ms |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 5.154 | 209.766 | 0.405 | 111.718 |
| 10.000 | 25.228 | 925.246 | 0.551 | 150.899 |
| 50.000 | 117.814 | 4511.712 | 0.911 | 702.374 |
| 100.000 | 230.956 | 11978.320 | 0.609 | 1380.183 |

In allen vier Startupgrößen **0 Playlistrequests**, **0 vollständig materialisierte
State-Einträge**, je 16 Sender-/Gruppenbuttons. Die vollständige Suite enthält
weiterhin 200k-Fälle. Native IDB-/Flash-/Paint-/Decoder-/TV-Startmessungen sind
dadurch nicht ersetzt. Insbesondere keine Behauptung, dass die gemeldeten 30 s
behoben oder einer bestimmten Phase zugeordnet seien.

Rohresultate ausschließlich temporär unter `$env:TEMP`:
`streamx123-addon-verified.tap`, `streamx123-addon-lab.tap`,
`streamx123-addon-layout.log`, `streamx123-addon-{parser,repository,startup}.json`.
Keine privaten Konfigurationsdateien gelesen oder als Artefakt übernommen.

Noch am TV offen für **1.2.3**: tatsächliche Namenskonventionen/mehrdeutige M3Us,
Serie→Staffel→Episode und Resume nach Neustart, große Gruppen/Index-RAM und
Ableitungsdauer, schnelle Kontextwechsel/Sync, vollständige Startup-Phasenwerte,
sowie alle neuen 2C/2D/2E-Funktionen. 1.2.2-Erfolg ist kein automatischer PASS der
neuen 1.2.3-Features. Quell-Rückrollpunkt bleibt `00f37f6`, Dokumente `6baca9b`.

---

# Historischer erster 1.2.3-Stand – Phase 2C/2D/2E vor dem Geräte-Nachtrag

Stand **09.12.2026**, Branch `ui-redesign`, Quellbasis
`00f37f6c420d30b261421579eb756ceedf978e68`, Dokumentationsbasis
`6baca9b6f9f06cce9d421a4f44061c7e72711ad7`.
**Nur lokal. Release gesperrt**, bis der Eigentümer die parallelen 1.2.2-
AVPlay-Gerätebefunde ausgewertet hat. Kein Commit, Push, WGT, Zertifikatszugriff,
Installation oder Beginn von 2F. Keine privaten Konfigurationsdateien gelesen.

## 1. Implementierung und Bestandsschutz

AVPlay bleibt einzige produktive Engine. Drei kleine ES5-Module ergänzen die
bestehende Architektur, ohne Katalog-/Repository- oder Paging-Neuentwicklung:

1. `playback-session.js`: Session-/Transportabsicht, interner Menümodus versus
   echter Hintergrund, gleiche Quelle ohne Retune, manuelle Pause, Return und Stop.
   Separate gewünschte Playabsicht schützt auch Resume-Prepare vor versehentlicher
   Wiederaufnahme nach einem späteren manuellen Pausewunsch.
2. `resume-store.js`: optionale begrenzte History unabhängig von IndexedDB. Da
   bestehende stabile Katalog-IDs private URL-Anteile enthalten, persistiert die
   History ausschließlich SHA-256-Ableitungen und Zahlenwerte.
3. `vod-controls.js`: feste kompakte Controls, Zeit/Balken, 180-ms-Seekbündelung,
   modaler Resume-Dialog, optionale Spur-/Bildmodusbedienung und sichere Fokus-
   rückgabe. Keine neue Tasteneventroute und keine DOM-Neuerstellung bei Zeitupdates.

Die Session behält den aktuellen Eintrag unabhängig von den navigierten Datenfenstern.
Live läuft beim Menüwechsel weiter; VOD pausiert und spielt bei Return nur mit
vorherigem Playwunsch. Derselbe Eintrag (stabile ID **und** URL) öffnet keinen
neuen nativen Versuch. Neue Quelle benutzt weiterhin den exklusiven Owner mit
einem neuestens wartenden Wechsel. Native Timeouts, BLOCKED und physisch noch
offene Operationen werden nicht übergangen. Stop während Prepare/Seek bedeutet
weiterhin angeforderte Freigabe, nicht erfundenen sofortigen nativen Abbruch.

Prepare **20 s**, Seek **8 s**, Fortschrittswatchdog **30 s**, Retry **1/2 s**,
maximal drei Opens und Eventring **128** bleiben erhalten. Keine neuen Privilegien,
Abhängigkeiten, Enginefallbacks, SET_MODE_4K oder automatischen Downloads.

Geschützte Module gegen `00f37f6` unverändert: `idb-store`, `catalog-repository`,
`m3u-parser`, `catalog`, `catalog-browser`, `list-data`, `virtual-list`,
`logo-loader`, `remote-controller` und die **gesamte Player-Lab-Anwendung**.
Damit bleiben DB `streamx-catalog-v1`, Schema/Recordformat **1**, Eintragsidentitäten,
aktive/vorherige Generation samt URL, Integritätsprüfungen, Gruppenpräferenz,
manuelle Sync und lokale Live-Startansicht erhalten. Resume ist kein Katalogfallback.

App **StrmX2026A.StreamX**, Package **StrmX2026A**, Widget
**http://streamx.local/streamx**, Profil **tv-samsung**, Tizen **4.0** unverändert.
Manifeständerung ausschließlich **1.2.2 → 1.2.3**; normalisierter Fingerprint im
bestehenden Offlinevalidator geprüft. Unversionierter Source Selector und lokale
VS-Code-Dateien bleiben unberührt, außerhalb der Produktions-/Validierungsgrenze.

## 2. Vollständige Dateiliste

| Datei | Zweck |
| --- | --- |
| `app.js` | Sessionverdrahtung, Return/Markierung, modale Remotepriorität, Resume-Revalidierung, Lifecycle |
| `index.html` | Returnknopf, feste Transportcontrols, Resume-Dialog, Historybereinigung, Modulfolge |
| `styles.css` | Kompaktes VOD-Overlay, Play-Markierung, ausschließlich Surface ohne Rahmen/Outline/Schatten |
| `config.xml` | Nur Version 1.2.3 |
| `js/player-avplay.js` | Optionale Track-/Displaymethoden, IS_LIVE-Schutz und Pause-/Playabsicht auch für wartende Versuche; Owner/Timeout/Retrybudget erhalten |
| `js/playback-ui.js` | Menü-/Return-Anbindung, gleiche Wiedergaberoute, Stop; bestehendes Paging erhalten |
| `js/playback-session.js` **neu** | Unabhängige Sessionabsicht und begrenzter Save-Timer |
| `js/resume-store.js` **neu** | SHA-256, validierte begrenzte Resume-History |
| `js/vod-controls.js` **neu** | Feste VOD-/Resume-DOM-Bedienung und Seekbündelung |
| `scripts/check-es5.js` | Drei neue Produktionsmodule |
| `scripts/check-layout.js` | Zusätzliche echte Hostgeometrie-/Surface-/VOD-/Resumeassertions |
| `scripts/prepare-release.js` | Erweiterte Positivliste und 1.2.3-Version |
| `scripts/validate-offline.js` | Neue Modulfolge, Version, weiterhin Manifest-/Datenschutzprüfung |
| `scripts/validate-project.py` | Entsprechende Struktur-/XML-Verträge |
| `.github/workflows/validate.yml` | Neue Modulsyntax und zusätzliche Sessiontests, alle alten Suites erhalten |
| `tests/helpers/app-model.js` | Neue Module laden und geordnet aufräumen; weiterhin keine private Konfiguration |
| `tests/helpers/avplay-model.js` | Optionale Track-/Display-/IS_LIVE-Statechecks |
| `tests/playback-session.test.js` **neu** | Neue Resume-/Session-/VOD-/DOM-/Remote-/Safetyfälle |
| `tests/app-data.test.js` | Präzise neue Modulfolge |
| `tests/avplay.test.js` | Nur erwartete Kandidatenversion, alle 31 Fälle erhalten |
| `tests/phase2-a.test.js` | Explizit geforderte Episoden-Menüpause statt alter Weiterlauf-Erwartung; Preparezähler zusätzlich prüfen |
| `tests/phase2-b.test.js` | Wiederwahl ohne Retune; neuer debouncter Seek-/Controlvertrag; Versionsassertion |
| `tests/release-package.test.js` | Neue strikte Anzahlen 20/22; sämtliche Ausschlussfälle bleiben |
| `README.md` | Lokaler 1.2.3-Status, Releasegrenze und Dokumente |
| `docs/STREAMX-PERFORMANCE-PLAN.md` | Verbindlicher aktueller Nachtrag über historischer Planung |
| `docs/PHASE-2-IMPLEMENTATION-PLAN.md` | 2C/2D/2E-Auftrag, Abhängigkeit von 1.2.2-TV-Befunden, 2F zurückgestellt |
| `docs/PHASE-2C-PLAYBACK-SESSION.md` **neu** | Session-/Lifecycle-API und Geräteabnahme |
| `docs/PHASE-2D-VOD-CONTROLS.md` **neu** | VOD-/Resume-/Track-/Displayverträge und Quellen |
| `docs/PHASE-2E-VIDEO-OVERLAY-FOCUS.md` **neu** | Ebenen-/Fokusregeln und Host-/TV-Grenze |
| `docs/PHASE-2CDE-IMPLEMENTATION-REPORT.md` **neu** | Dieser Gesamtbericht |

## 3. API, Speicher- und Ressourcenbudgets

Details in [2C](PHASE-2C-PLAYBACK-SESSION.md),
[2D](PHASE-2D-VOD-CONTROLS.md) und [2E](PHASE-2E-VIDEO-OVERLAY-FOCUS.md).

- Native Erweiterungen prüfen Methoden **und** Zustände. Audioauswahl nur PLAYING,
  Textauswahl auch PAUSED; keine Unterstützung jedes DASH-/Textformats behauptet.
  Höchstens 64 Track-Metadaten, nur Index/validierte Sprachcodes in der UI.
- Original/AUTO_ASPECT_RATIO, Anpassen/LETTER_BOX, Ausfüllen/FULL_SCREEN. Modus
  nur RAM, nach Prepare anwenden. Keine erfundene Hide-API: Menü bedeckt Video
  undurchsichtig, nativer Rect bleibt 1920×1080; keine Transportoperation dafür.
- UI-Seek ein Timer/ein Delta, native Serialisierung ein Seek/ein neuestes Ziel.
  Bekannte Dauer >2 s und Position erforderlich, IS_LIVE=true sperrt. Die Flagge
  `seekable` bedeutet Zulässigkeit, nicht Decoderzertifizierung. Native Fehler
  führen kontrolliert zur bestehenden Fehlerpolicy. Kein Seek exakt auf 0/Ende.
- Resume-Slot `streamx_resume_v1`: maximal 100 Datensätze, 32.768-Zeichen-Leselimit,
  180-Tage-Filter beim Laden, Zahlen + 64-Hex-Digest. Unbekannte/defekte Felder,
  Duplikate, frühe/abgeschlossene Positionen verwerfen. Ein SHA-256-Vergleich mit
  Node-Standardkrypto prüft mehrere Block-/Unicodevektoren; kein WebCrypto nötig.
- Höchstens ein 1-s-Sessionbeobachter; persistenter Fortschritt maximal alle 30 s
  plus relevante explizite Ereignisse. Nach Stop/Ende/Hintergrund/Destroy abbrechen.
  Ein Overlaytimer 5 s; Pause/Seek/Settings verhindern Auto-Hide. Private Identität
  nur RAM, niemals Diagnose. localStorage-Fehler beeinträchtigen keine Sync-Commits.
- Vorherige Daten-/DOM-/Logo-/Readlimits unverändert (80/48 globale Zeilen,
  zentrale Read-Gates, 600 Eintragsreferenzen). Zeitupdates ändern feste Text-/Style-
  Knoten; weder Katalogscan noch Rebind aller Listen pro Zeitcallback.

## 4. Tests und Validierungen

Windows/PowerShell 5.1, vorhandenes Node **v26.14.0**, Python **3.15.2**, installiertes
Edge. Keine Software installiert und keine Sicherheitsrichtlinie geändert.
Alle Daten synthetisch; keine automatischen Medienanfragen oder produktive TV-DB.

Die abschließenden Resultate und Benchmarkzahlen stehen im folgenden
Ergebnisnachtrag. Frühere Zwischenläufe gelten nicht als abschließende Abnahme.
Insbesondere zeigte ein Zwischenlauf 437/438:
der Release-Bytevergleich wurde während einer parallelen eigenen Quelldateiänderung
rot. Das war ein tatsächlich geänderter Arbeitsstand während Staging, kein Grund
zur Abschwächung des Tests. Abschließender Lauf auf eingefrorenen Quellen.

Eine neue Abkürzung über einen zweiten Rechtsdruck in der Infoanzeige verdrängte
die bisherige Info-Schließen-/Senderlistenfolge. Der unveränderte R5-Test für zwei
belegte Read-Slots deckte dies auf. Korrektur: **Oben** öffnet die neue Steuerung,
Rechts behält die bestehende Semantik. Alle 27 unveränderten 2A-Reviewfälle plus
damals 47 neue Fälle bestanden anschließend **74/74**.

Zusätzlich reproduzierter Retry-Randfall: Menü/Manuell-Pause während RETRY_WAIT
oder Retirement erreichte früher nur den aktiven nativen Versuch, nicht die nächste
wartende Auswahl. Fünf neue Regressionen zunächst **1/5**, davon vier erwartete
Fehler am unkorrigierten Stand; nach gezielter Absichtsübernahme **5/5**. Native
Calls, Backoff, Openbudget und Lease bleiben dabei unangetastet. Alle 31 nativen
Bestandsfälle plus nun **52 neue** Session-/VOD-Fälle bestanden gezielt **83/83**.

Alle 395 Bestandsfälle bleiben vorhanden. Begründete Erwartungsänderungen:
**gleiche Quelle ohne Retune**, **VOD/Episoden im Menü pausiert**, **180-ms-Seek**
und neue Modul-/Versions-/Dateianzahlen. Zusätzliche Prepare-/Identitätsassertions
statt Löschen/Skippen alter Fälle. Der frühere 3-px-Computed-Outlinewert bei Stil
`none` war kein Beweis sichtbaren Cyanrandes; gezielte Breite 0 wird zusätzlich
assertiert. Tests/Browsermodelle sind keine Tizen-/Flash-/Decoderbeweise.

### Abschließende Ergebnisse

**30 geänderte/neue Dateien**, vollständige Liste in Abschnitt 2. Bestehende
unversionierte Bereiche `.vscode/` und `tools/` nicht mitgezählt und unberührt.

| Prüfung | Tatsächliches Endergebnis |
| --- | --- |
| Gesamte Produktsuite | **447/447 PASS** = 395 bestehende + **52 neue**, 0 Fehler/Skips/Abbrüche, **204281.4068 ms** |
| Unveränderte Player-Lab-Suite | **45/45 PASS**, 0 Fehler/Skips/Abbrüche, **529.5774 ms**; zusammen **492 unterschiedliche Tests** |
| Öffentliche JS-Syntax | **52/52 PASS**, ausschließlich getrackte öffentliche JS-Dateien plus vier neue Dateien; privater Seed und Selector nicht gelesen |
| Produktions-ES5 | **16/16 PASS**, Probe-Runtime zusätzlich **5/5 PASS** |
| Python-Struktur / Offline-Datenschutz | PASS, Identitäten/Manifestfingerprint, Modulfolge, DOM-IDs, Netz-/Speichergrenzen |
| XML | **4/4 PASS**, Produkt- und vorhandene Probe-Manifeste |
| Release-Positivliste / Pakettests | PASS, **19 öffentliche + 1 privater Slot**, **20/22** erwartet, ausschließlich synthetische Staging-Konfiguration, kein WGT |
| Native API-Sicherheit | PASS, alle 31 Bestandsfälle; neue Busy-Prüfung zählt auch Aufrufversuche **vor** einer im Adapter abgefangenen Modell-Ausnahme: **0** während Seek/BLOCKED |
| Hostlayout | **2/2 PASS**, 1920×1080 und 1280×720, keine Überläufe, alle **11/11** Transportbuttons innerhalb des Overlays, Resume erreichbar |
| Surface/Fokus | PASS, berechnete Surfaceborder/-outline jeweils **0 px**, Shadow `none`; Buttonoutline weiterhin **3 px** |
| DOM-Pools / Settings | PASS, globale Zeilen **43/43** bzw. **30/30** innerhalb 80/48; vorhandene Settingsfokusprüfung **9/9** |
| Bestehende PS-/Bashsyntax | PASS, nur Parser und `bash -n`, keine Skript-/TV-Ausführung |
| Benchmarks | **3/3 PASS**, synthetischer Parser, Repository und Startup, jeweils 2k/10k/50k/100k |
| Bestandsschutz / Whitespace | PASS, geschützte Module/Lab unverändert, **19 öffentliche Produktionsfingerprints** über finale Suite/Benchmarks unverändert, `git diff --check` |
| Remote-CI / Build / TV | **Nicht ausgeführt**, ausdrücklich untersagt; Workflow nur lokal erweitert |

Vorübergehender Node-Unterprozessstart für die Syntax-Dateiliste scheiterte in der
Sandbox an `EPERM`; mit genehmigtem lokalem Prozessstart vollständig bestanden.
Keine Installation oder Änderung von Sicherheitsrichtlinien. Aktuelle Testergebnisse
liegen ausschließlich temporär unter `$env:TEMP`: `streamx123-verified-product.tap`,
`streamx123-lab-final.tap`, `streamx123-layout-final.log` und die drei nachfolgend
genannten Benchmark-JSONs. Keine privaten Diagnose-/Konfigurationsartefakte erzeugt.

### Synthetische Hostbenchmarks

Node v26.14.0, Windows x64, explizites GC außerhalb der Messfenster, bestehende
Scripts unverändert. Drei Scripts nacheinander nach der Produktsuite; **teilweise
Überlappung mit der separaten Edge-Hostlayoutprüfung**. Kein kontrollierter A/B-
Vergleich, kein Tizen-/Native-IDB-/Flash-/Decoder- oder tatsächlicher RAM-Nachweis.
Parsermedian und je ein Repository-/Startuplauf nach bestehenden Scriptbedingungen:

| Einträge | Parser median ms | Repository Import+Validierung ms | Gruppenpage ms | Erster Senderknoten im Startupmodell ms |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 6.099 | 413.102 | 1.248 | 136.797 |
| 10.000 | 35.525 | 1700.143 | 1.122 | 176.996 |
| 50.000 | 228.401 | 8047.165 | 0.647 | 726.053 |
| 100.000 | 2320.231 | 11298.139 | 1.178 | 1479.211 |

Auch der erhöhte 100k-Parsermedian wird unverändert ausgewiesen; seine genaue
Hostursache ist nicht isoliert. Parser-/Katalog-/Repositoryquellen sind unverändert,
daher daraus weder Playbackregression noch Verbesserung der 23-s-TV-Startzeit
ableiten. In **allen vier Startupgrößen**: **0 Playlistrequests**, **0 vollständig
materialisierte State-Einträge**, je **16** Sender-/Gruppenbuttons. Die Produktsuite
prüft zusätzlich 75k/200k und große Einzelgruppen mit unveränderten Budgets.
Rohwerte: `streamx123-parser.json`, `streamx123-repository.json`,
`streamx123-startup.json`; Heap-/logische JSON-Zahlen dort beziehen sich auf das
vollständige Hostmodell, nicht auf den verfügbaren TV-RAM oder die Flash-Quota.

Abdeckung der 16 angeforderten Themen: Live-Return und gleiche/neue Auswahl;
VOD-Menüpause/manuelle Pause; Stop/late Prepare; serialisierter Seek inklusive
Menu/Retry/BLOCKED; lineare/unbekannte Dauer; Resume/Defekte/Entfernung/Capacity;
optionale Track-/Displayfähigkeiten; Timeout/Fokus/feste Knoten; native Ebene als
Hostgeometrie; Sync bei laufendem Live im Menü und Vollbild; echter Hintergrund;
vollständige bestehende 2A-Navigations-/Paging-/Read-Gate-Regressionen. Reale
Decoder-/Ton-/Bild-/Compositoraussagen bleiben ausdrücklich Geräteprüfungen.

## 5. Releasegrenze und erforderliche TV-Abnahme

Künftige Positivliste: **19 öffentliche Dateien + privater Slot = 20 Quellen**,
nach Signierung **22 Archivdateien**. Gegenüber 1.2.2 ausschließlich drei neue
Runtime-Module: `resume-store.js`, `playback-session.js`, `vod-controls.js`.
System-WebAPIs nicht kopieren. Tests/Lab/Selector/Docs/Buildtools/Zertifikate
ausgeschlossen. Keine private Konfiguration in diesem Auftrag gelesen oder kopiert.
`prepare-release --check` ist kein WGT-Build; synthetische Pakettests verwenden
ausschließlich Dummy-Konfiguration in isolierten temporären Verzeichnissen.

**Vor jeder späteren Veröffentlichung** tatsächliche 1.2.2-Gerätebefunde auswerten.
Dann gesondert freigegebene gemeinsame 1.2.3-Abnahme ohne Deinstallation:

1. Update erhält Katalog; lokaler Offline-Live-Start, null automatischer Sync.
2. Live-Menü/Return und gleiche Quelle ohne zusätzliche Opens/Prepares, Ton im
   Menü und korrekt abgedeckte Videoebene. Stop und andere Quelle bewusst testen.
3. Filme und Episoden: Menüpause, Return, manuell pausiert bleibt pausiert,
   Prepare/Seek während Back/Stop, kurz/lang/linear/unbekannte Dauer.
4. ±15 s, gehaltene Pfeile, Clamp/Coalescing, Pause und Ende, keine Konkurrenz.
   Resume nach Neustart: Fortsetzen/Neustart/Abbruch, Historybereinigung und Fehler.
5. Tatsächlich verfügbare Audio-/Textspuren, aus, Original/Anpassen/Ausfüllen.
   Nicht verfügbar bleibt so bezeichnet, niemals funktionierende Bildspur aus Ton
   oder Bufferfortschritt ableiten. HEVC/4K und betroffene Providerquellen separat.
6. Smart-Remote-Fokus bei allen Overlays/Dialogs/Auto-Hide, 2A-Grenzen 100/101 und
   Gruppen 50/51, Live gruppenintern ohne Wrap. Sync während Playback und Menü,
   entfernter Resume-/Senderanker, verspätete Antworten und Settingsfokus.
7. Home/Hintergrund, Netzwerkfehler, Timeout/BLOCKED, Recovery und Langlauf.

23-s-Startursache, Bootstrap-/Quota-/Crash-/Ressourcennachweise bleiben offen;
keine neue Performanceursache oder Geräte-PASS erfunden. Reale Surfaceabdeckung,
Untertitelrenderer, DAR/PAR-/Firmware- und Codecunterstützung sind Hostgrenzen.
Hash-Resume ist keine garantierte Identität über Anbieter-/URL-/Metadatenwechsel.
AVPlay benötigt bei initial pausierter Vorbereitung den zulässigen Übergang
READY→PLAYING→PAUSED; ein möglicher sehr kurzer Ausgabeübergang bei dieser Folge
ist auf dem Gerät zu prüfen, nicht durch Hostaufrufreihenfolge physisch ausgeschlossen.
Rückrollpunkt **00f37f6 / StreamX 1.2.2**, Dokumente **6baca9b**; spätere Rückkehr
mit gleicher Identität/Autor und ggf. höherer Version statt Schema-/Datenreset.
**Nach lokalen Prüfungen stoppen; Freigabe bleibt beim Projektinhaber.**
