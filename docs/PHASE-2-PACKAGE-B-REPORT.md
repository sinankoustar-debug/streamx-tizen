# Phase 2 – Arbeitspaket B: Logos, Remote und Wiedergabe-Overlays

Stand: 08.12.2026. Branch `ui-redesign`, Vergleichspunkt
`5e60efe82212c27f600cb486bce90403af429ec0`. Paket A und die vorhandenen
Dokumentationsänderungen bleiben erhalten. **B ist auf Code-/Hostebene umgesetzt;
eine Tizen-Geräteabnahme ist damit nicht erfolgt.** Keine Builds, TV-Aktionen,
Installationen, Commits, Pushes oder neuen Abhängigkeiten.

## 1. Bestandsschutz und Architektur

Der permanente HTML-Player behält sein Videoelement und dessen Elternknoten.
Bibliothek, Vollbild und Overlays wechseln Klassen, Fokus und begrenzte Fenster.
Nur eine bewusste Medienaktivierung bzw. ein bestätigter gruppeninterner Nachbar
setzt eine neue Quelle. Listenfokus, Gruppenauswahl, Informationsanzeige,
Einstellungen und erfolgreicher/fehlgeschlagener Sync laden das Video nicht neu.

Unverändert: Manifest einschließlich Version **1.1.0**, App
`StrmX2026A.StreamX`, Package `StrmX2026A`, Widget `http://streamx.local/streamx`,
Profil `tv-samsung`, Tizen 4.0, Privilegien; `streamx-catalog-v1`, Schema 1,
Recordformat 1, Parser/M3U Plus, stabile Identitäten und aktive/vorherige
Katalog-/URL-Paare. Keine Datenlöschung, Migration, Importpflicht oder EPG.
Der vorhandene reale 74.799er-TV-Bestand wurde nicht gelesen oder verändert.

Ein Quellvergleich gegen den genannten Commit bestätigt unveränderte Parser-,
Encoder- und Manifestdateien sowie identische Funktionen `schema`, `checkSchema`,
`acquire`, `stage`, `append`, `publish` und `lease`. Die in A ergänzten
Validierungsmessungen bleiben erhalten; die vollständige Startprüfung wird nicht
verkürzt. Die neue Repositoryfunktion ist ausschließlich lesend.

### Module und Verträge

| Modul / API | Vertrag |
| --- | --- |
| `StreamXLogos.create(options)` | Ein gemeinsamer Scheduler für Bibliothek und Overlays; `request(key,url,binding,cb)`, `release(binding)`, `clearContext()`, `stats()`, `destroy()`. Callback erhält geladenes Image oder null. URL/Bindung sind ausschließlich interne Werte. |
| `StreamXRemote.create(options)` | Ein Besitzer für capture-`keydown`, `keyup`, `click` und IME-Komposition. Kontextauflösung, semantisch erfasstes Ziel, Bindungsrevision und Gesten-Token; Aktionen über dieselbe interne Clickroute. `destroy()` entfernt die globalen Listener. |
| `StreamXRemote.register(device)` | Fragt unterstützte optionale Tasten ab und übernimmt nur erfolgreich registrierte Namen/Codes aus einer Positivliste. Fehler ergeben weiterhin nutzbare Kernbedienung. |
| `StreamXPlayback.create(options)` | Getrenntes `playing`-Deskriptorobjekt, ausgewählte Overlaygruppe, Vollbildmodus, Overlay, Rücksprungkontext und asynchrone Revisionen. `start`, `navigate`, `ok`, `media`, `refresh`, `restoreFocus`, `reset`, `exit`, `current`, `stats`, `destroy`. |
| Repository `getPosition({type,groupId,stableId,catalogId?},cb)` | Antwort `{catalogId,position,total}`. Aktives Paar in derselben Readonly-Transaktion prüfen, Identität/Typ/Gruppe validieren, Gruppenmetadaten lesen und vorhandenen `byGroup`-Index bis zur Sendersequenz zählen. Keine neue Struktur, kein Array/Vollcursor aller Sender. Feste Fehler u.a. `REPO_QUERY_INVALID`, `REPO_STALE_PAGE`, `REPO_ANCHOR_INVALID`, `REPO_GROUPS_INVALID`. |
| Sessionadapter | Additiv `getGroup`, `groupWindow`, `position`; direkte Gruppenzuordnung und binäre Ankersuche statt vollständiger Gruppenkopien je Overlaytaste. Bestehende `query` bleibt kompatibel. |
| VirtualList | Vor Wiederbindung Revision erhöhen; optionaler Releasehook löst alte Logoabonnenten/Timer. Markierung aktualisiert sich auch ohne Neubindung. Bestehende Resize-/Fenster-/Fokusverträge bleiben erhalten. |

`app.js` verbindet die Module mit dem bestehenden Start-/Syncpfad. Wiedergabeanker
und Overlaygruppe sind von `state.selected`, Bibliotheksgruppe, Suche und
Kataloggeneration getrennt. Ein Sync darf die aktive Listenansicht reconciliieren,
ohne den spielenden Deskriptor umzuschreiben. Nach Commit wird ein offenes Overlay
gegen die neue Generation gelesen; verspätete alte Antworten bleiben unwirksam.
Ein fehlender Senderanker fordert eine bewusste neue Auswahl statt automatischem
Start eines anderen Senders.

Xtream/Episoden bleiben der vorhandene Sessionpfad. Während der Wiedergabe einer
Live-Session kann deren vorhandener Index für Nachbarn erhalten bleiben; ein neuer
expliziter Anbieterwechsel setzt den Wiedergabemodus zurück. Das ist keine neue
Offline-Xtream-Speicherung und kein Streamingimport: volle Anbieterarrays und ihre
einmalige Indexierung bleiben eine bekannte RAM-/CPU-Grenze.

## 2. Zustände, Fokus und Fernbedienung

Priorität: **Fehlerdialog → Playlist-Einstellungen/IME → aktives Overlay →
Live-/VOD-Vollbild → Bibliothekszone**. Bibliothekszonen sind Tabs, Gruppen,
Einträge und Eingabe. Überlagerte Bibliothek bleibt unsichtbar, Videoknoten bleibt
an seinem Platz. Ein Fehlerdialog verwendet feste Meldungen und einen eigenen
oberen Layer, keine unvertrauenswürdige Exception-/URL-Anzeige.

| Kontext | Steuerkreuz / OK / Zurück |
| --- | --- |
| Tabs | Links/rechts nur Fokus; rechts hinter Serien zu Playlist. Unten Gruppen. OK bestätigt Bereich. |
| Gruppen / Einträge | Oben/unten mit Wiederholung und Fensterwechsel; Fokus aktiviert nichts. Gruppe OK bestätigt, Eintrag OK spielt bzw. öffnet die vorhandene Serienfunktion. Links/rechts verbindet Zonen. |
| Suche / Settings | Links/rechts, Enter und Backspace bleiben in Inputs nativ; aktive Komposition (`compositionstart/end`, `isComposing`, 229) wird nicht übernommen. Oben/unten bewegt außerhalb laufender Komposition zu Controls. Zurück schließt die oberste Ebene. |
| Live-Vollbild | Oben vorheriger, unten nächster tatsächlicher Gruppensender. OK Senderoverlay, links Gruppenoverlay, rechts Information, Zurück Bibliothek. Kein Wrap. |
| Senderoverlay | Aktueller Sender fokussiert und separat markiert. Oben/unten nur Fokus; OK bewusst retunen und schließen; links Gruppen. Zurück ohne Retune. |
| Gruppenoverlay | Tatsächliche Gruppen, spielende Gruppe markiert. OK öffnet deren Senderliste, Video unverändert. Zurück stellt vorheriges Senderfenster samt Fokus wieder her oder schließt zum Vollbild. |
| Overlaykopf | Oben am ersten Eintrag erreicht Zurück, gegebenenfalls nach einer begrenzten Reverse-Endprüfung. Rechts erreicht Playlist; unten wieder die Liste. Damit ist Sync mit den Kerntasten bei laufender Wiedergabe erreichbar. |
| Information | Name/Gruppe, exakt ermittelbare Gruppenposition, tatsächlich verfügbare Videodimensionen bzw. VOD-Zeit. Sonst ausdrücklich unbekannt. Vier Sekunden Auto-Hide; keine Videoaktion. Kurzes Retune-Banner separat ohne modalen Eingabebesitz. |
| Filme / Episoden | Links/rechts ±15 s ausschließlich innerhalb eines tatsächlichen `seekable`-Intervalls; OK Play/Pause, oben/unten Information, Zurück vorherige Liste. Keine Live-Nachbarabfrage. |
| Fehlerdialog | Fokus auf Zurück; schließt vor Settings/Overlay/Player. Danach gültige frühere Feld-/Listen-/Vollbildposition. |

Optionale ChannelUp/Down, Medien- und bestehende Farbtasten nur nach erfolgreicher
Geräteabfrage/Registrierung. Play/Pause erhält die Quelle; Stop pausiert und führt
die Back-Aktion aus. Kein Home-/Power-/Lautstärkehandler. Samsung dokumentiert
Kerncodes sowie die Tastenabfrage/-registrierung seit Tizen 2.3:
[Remote Control](https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html),
[TVInputDevice API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvinputdevice-api.html).

Ein OK-Keydown erfasst Ziel, Kontext und Bindung **vor** einer Aktion. Repeat und
nachlaufende native Clicks werden auch nach Fokuswechsel/Recycling verworfen.
Keyup beendet die Geste, Click-Nachlauf bleibt 500 ms gesperrt. Ohne Keyup erlaubt
ein Nicht-Repeat nach mindestens 1200 ms Ruhe eine neue Geste. Ein echtes
Pointerereignis läuft ebenfalls durch diese Route; Pointer im uneindeutigen
Nachlauffenster wird konservativ unterdrückt. Eine technisch identische Folge aus
altem Repeat, neuem Druck oder verspätetem Keyup ist nicht vollständig unterscheidbar.
Das ist eine dokumentierte Grenze, kein behaupteter perfekter TV-Nachweis.

Fokus ist eine logische Zeilenidentität mit Bindung statt allein einer DOM-Referenz.
Rückkehr nach Zapping außerhalb des Bibliotheksfensters lädt ein begrenztes Fenster
um den gültigen Sender. Gruppenauswahl im Overlay speichert die echte Live-Präferenz;
bis zur bewussten Senderbestätigung öffnet Up/Down in einer abweichenden Gruppe deren
Liste. Keine heimliche Erstsenderwahl. Nachlaufende Reads dürfen weder Settings noch
Fehlerdialog fokusseitig übermalen. Automatische Fokusänderung aktiviert nichts.

## 3. Logo-, Fenster- und Ressourcenbudgets

- Ein gemeinsamer Scheduler: **3 eigene Image-Jobs**, **40 Queuequellen**,
  **64 positive/negative LRU-Einträge**. Gleiche Quelle teilt laufenden Job/Cache;
  kein Katalogscan, persistenter Bildspeicher, Blob-/Canvascache oder neuer Fetchpfad.
- Nur gemountete sichtbare/Pufferzeilen werden angemeldet. 40 ms Stabilitätsverzug
  für sichtbare, 100 ms für Pufferzeilen; fester sofortiger Buchstabenplatzhalter.
  Gruppe, Overlay, Recycling und Unmount lösen alte Queueabonnenten/Timer.
- Callback prüft Kontext, Schlüssel und Bindungsrevision. Alte Bilder werden nicht
  auf anders gebundene Zeilen angewandt. Geladene Images werden begrenzt für Zeilen
  geklont; alte Zeilenbilder werden beim Recycling entfernt.
- Ein 8-s-Timeout zeigt Fallback, **gibt den tatsächlichen Jobslot aber nicht frei**.
  Drei hängende Jobs stoppen neue Starts bis zu einem echten Terminalereignis.
  Destroy löst Listener/Referenzen; ein Netzwerkabbruch ist damit nicht bewiesen.
- Browserinterne HTTP-Caches, mögliche Revalidierung beim Klonen, Bildauflösung,
  Dekodierung und Byteverbrauch sind nicht durch diese eigenen Job-/Objektzahlen
  garantiert. Keine Behauptung von exakt drei sämtlichen Browser-Netzverbindungen
  oder einer festen RAM-Grenze. Keine absichtliche Speichererschöpfung.
- Bibliothek und Overlay verwenden dieselbe VirtualList-Implementierung mit
  getrennten begrenzten Pools: je **40 Eintrags- / 24 Gruppenzeilen**, global
  höchstens **80 / 48**. Fenster je **100 Einträge / 50 Gruppen**; keine volle
  Repositorygruppe. Hauptcache weiterhin ≤300 Einträge/150 Gruppenmetadaten,
  beim Overlayread geleert. Verdeckte Fenster/Pools bleiben begrenzt erhalten.
  Die unveränderte Prepare-vor-Publish-Prüfung aus A kann zusätzlich kurzzeitig
  höchstens 40/24 abgelöste Kandidatenbuttons halten; diese sind kein dritter
  gemounteter Listenpool und werden nach Apply freigegeben. Somit sind auch diese
  transienten DOM-Objekte begrenzt, aber nicht in der 80/48-Poolzahl enthalten.
- Overlay: ein gestarteter Listenread, höchstens eine neueste vorgemerkte Absicht.
  Zapping: eine Nachbarabfrage und eine neueste Richtung. Revisionen und
  Einmal-Callbacks verwerfen überholte/mehrfache Antworten; kein Repeat-Requeststau.
  Bibliotheks-/Preparebegrenzung aus A bleibt erhalten.

## 4. Messungen und Aussagegrenzen

Neue Positivlistenphasen: `logo.queue`, `logo.cache`, `logo.load`, `remote.response`,
`overlay.build`, `channel.query`, `channel.change`. Zusätzliche numerische Counts:
queued/active/cache/hits/misses/timeouts. Messwerte zeigt außerdem den aktuellen
numerischen Schedulerzustand. Ring weiter ≤256 Ereignisse, ≤64 offene Spans;
keine Namen, Suchtexte, Stream-/Playlist-/Logo-URLs, Tokens, IDs oder Rohfehler.
Insbesondere Stable IDs können URL-Inhalte enthalten und werden nicht ausgegeben.

`remote.response` ist synchrone Handlerdauer; `overlay.build` umfasst begrenzte
Abfrage und Bindung, `channel.query` Nachbarabfrage, `channel.change` Quellzuweisung
und Play-Anforderung. **Keine gemessene Netzwerklaufzeit, Dekodierung, erste
Videoframe oder menschliche Reaktionslatenz.** `Date.now` hat begrenzte Auflösung;
0 ms bedeutet darunterliegende Messauflösung, nicht kostenlose Arbeit. Aggregierte
Gauge-Counts sind Summen von Beobachtungen, keine Peaks; aktuelle Gauges aus `stats`.

Abschließender gemeinsamer Lauf: Windows x64, Node v26.14.0, synthetische `.invalid`-
Daten, DOM-/IndexedDB-Hostmodell, ein Lauf je Größe, keine explizite GC im Testlauf.
Zeit-/Heapwerte umfassen Modell, Fixtures, VM und Runtime. Nebenläufige leichte
statische Prüfungen/Hostaktivität sind möglich; kein isolierter Laborbenchmark.
Historische A-Messdatei unverändert, keine belastbare Beschleunigungsquote abgeleitet.

| Einträge | Import ms | Hoststart ms | volle Prüfung ms | Sender-/Gruppenpool | Cacheeinträge | Modellrequests | Prozess-Heap MiB |
| ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 2.000 | 232,785 | 96,011 | 42 | 16 / 16 | 35 | 2.475 | 40,580 |
| 10.000 | 1.426,853 | 244,685 | 201 | 16 / 16 | 100 | 10.540 | 96,693 |
| 50.000 | 6.725,841 | 1.011,044 | 935 | 16 / 16 | 100 | 50.540 | 235,903 |
| 75.000 | 16.383,503 | 1.777,400 | 1.702 | 16 / 16 | 100 | 75.540 | 369,210 |
| 100.000 | 12.510,150 | 1.627,377 | 1.571 | 16 / 16 | 100 | 100.540 | 520,028 |
| 200.000 | 28.543,969 | 3.747,618 | 3.695 | 16 / 16 | 100 | 200.540 | 1.239,441 |

Alle Größen: vollständige Validierung weiterhin N Records, **0 Playlistanfragen**,
**0 materialisierte lokale `state.entries`**. Heap ist ein Gesamtprozesssnapshot,
kein Peak/App-RAM/TV-RAM. Schwankungen, insbesondere der 75k-Import, bleiben echte
Einzelmesswerte und werden nicht geglättet oder zur Tizen-Ursachendiagnose erklärt.

Zusätzlich im finalen B-Test: **156 erfolgreiche Senderwechsel plus Randabfrage**
über eine 155er-Einzelgruppe mit Rückschritt: **4.372,913 ms** inklusive Modellreads,
Assertions und Harness-Idle. Hauptpool 16, Overlay dabei nicht geöffnet. Separater
100er-Overlayfall: 8 ms für einen Aufbau/100 Records, zusammen 1 ms für zwei
synchrone Remote-Handler, Quell-Dispatch unter Millisekundenauflösung. Fake-Images
haben ausdrücklich keine echte Netz-/Dekodierzeit. Diese Werte sind reproduzierbare
Hostabläufe, keine TV-Latenzgarantie.

Nativer **moderner Host-Edge**, synthetisches HTML ohne App/Configausführung:
1920×1080 und 1280×720; horizontale Tabs, keine Rootüberläufe, Listen innerhalb
Viewport, unveränderte Videoeltern, ausgeblendete Bibliothek bei Vollbild, begrenzte
Overlayzeilen. Finale Geometrie:

| CSS-Viewport | Bibliotheks-Listenhöhe px | Bibliothek Sender/Gruppen | Overlaybreite / Listenhöhe px | Overlaysender |
| --- | ---: | --- | --- | ---: |
| 1920×1080 | 840 | 22 / 22 | 580 / 803,40625 | 21 |
| 1280×720 | 492 | 15 / 15 | 580 / 486,625 | 15 |

Die drei vorhandenen Workflow-Benchmarks ebenfalls erfolgreich mit
`node --expose-gc scripts/benchmark-{playlist,repository,offline-app}.js`
(die drei tatsächlichen einzelnen Skripte, keine wörtliche Windows-Brace-Syntax),
je 2k/10k/50k/100k; JSON-Ausgaben nur temporär, historische Messdateien unverändert.
Separater Appbenchmark mit expliziter GC außerhalb der Messung: erste Sendernode
127,112 / 185,510 / 764,608 / 1.464,533 ms, Idle einschließlich Wartung
145,846 / 216,807 / 791,478 / 1.488,225 ms. Je null Playlistanfragen und
materialisierte Katalogeinträge, 16/16 Poolbuttons. Das sind getrennte Läufe und
Endmarken, kein Widerspruch zu den Testlaufzeiten oben und weiterhin kein Paint.

## 5. Automatisierte Abnahme

| Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| B-Ausgangsstand | **236/236 PASS**, 126.043,6784 ms. Alle bestehenden Änderungen erhalten. |
| Endgültiger gemeinsamer Testlauf, acht Dateien, `--test-concurrency=1` | **278/278 PASS**, 174.657,5261 ms, 0 Fehler/Skip/Cancel. 236 bestehende plus 42 neue B-Fälle. |
| Vier ausdrücklich geforderte Zusatzchecks | **4/4 PASS**, zuletzt 883,0339 ms: Fokus/Resize/Vollbild, Episoden-Back, getrennte Metriken und Xtream. |
| JavaScript-Syntax | **32/32 PASS**, öffentliche Produktions-/Tool-/Testquellen einschließlich vorhandener Probe. Der erste Sandbox-Spawn war EPERM; danach erfolgreiche erlaubte lokale Ausführung. |
| ES5 / Node-bündelter Acorn | **12/12 Produktionsdateien PASS**, keine installierte Abhängigkeit. |
| Offline-Struktur/Privacy | PASS: Modulreihenfolge, IDs, URL-/Speicherregeln, keine neue Telemetrie oder privaten Configzugriffe. |
| Python-Struktur, XML, Manifest | PASS mit vorhandenem Python 3.15.2 und XML-Parser; Identitäten, Version und Privilegien unverändert. |
| Release-Positivliste und Tests | PASS: 15 öffentliche Dateien + privater Config-Slot = 16 Quellslots; mit zwei Signaturslots 18. Kein echtes privates Configfile gelesen, kein WGT erstellt. |
| Öffentlicher Schema-/Publish-Vergleich | PASS wie Abschnitt 1. Kein Reset oder abgeschwächter Validierungspfad. |
| Drei bestehende Workflow-Benchmarks | Je PASS, vier synthetische Größen, Ergebnisse/Endmarken getrennt von Tests und TV behandelt. |
| Nativer Hostlayoutcheck | PASS bei beiden CSS-Viewportgrößen einschließlich Overlay/Videoeltern/Fokuslayer; kein Tizen-Test. |
| Whitespace | `git diff --check` PASS; LF/CRLF-Hinweise sind keine Fehler. Neue Dateien zusätzlich separat geprüft. |
| Workflow | Neue Module in Syntax/ES5/Struktur/Release und neue Testdatei eingebunden. Kein neuer tatsächlicher Remote-CI-Lauf ohne Commit/Push. |

Die neuen 42 Fälle prüfen Schedulergrenzen, Deduplizierung, negative LRU/Eviction,
Timeout/Circuit-Stop, Release/Destroy und recycelte Zeilen; unterstützte optionale
Tasten, einzelnes/gehaltenes OK, native Clicks, Fokus-/Bindungswechsel, fehlendes/
spätes Keyup, Pointer, native Eingabe/IME und Systemtasten; Nachbargrenzen,
Seitenwechsel, Coalescing und verspätete Antworten; komplette Sender-/Gruppen-
Overlaypfade, Rücksprung, Information/Auto-Hide, echte Seekranges, Fehlerdialoge,
Session/Xtream, Persistenz der Gruppenpräferenz sowie Sync bei Vollbild/Overlays
und modalen Einstellungen. Steuerungstests verwenden tatsächliche DOM-Handler,
keine direkten Overlay-Aktionsaufrufe als Ersatz für OK/Pfeile.

Begründete Anpassungen bestehender Tests: native Textfeldpfeile statt erzwungenem
geometrischem Fokuswechsel; Medientastentest mit ausdrücklich erfolgreicher
Geräteregistrierung; drei neue Module/Releasezahlen. Harness ergänzt Fake-Image,
Clone/Listenerabbau und native Pointer-Fokussierung, erfasst neue Repositoryreads
und Overlaypendingzustände. Die explizite `start`-Testhilfe markiert eine getrennte
Benutzeraktion außerhalb eines alten OK-Nachlaufs durch synthetischen Clockabstand;
zusätzliche B-Fälle prüfen Sync über den vollständigen Remote-/Settingspfad.
Keine Testfälle entfernt oder durch Skip grün gemacht.

Hostmodelle ersetzen keine native IDB-Parallelität, Crash-Recovery, TV-IME,
Samsung-Remote-Ereignisfolge, Videodekodierung oder Logo-Netzwerklimitmessung.

## 6. Vollständige Dateiliste dieses Pakets

| Datei | B-Änderung |
| --- | --- |
| `app.js` | Scheduler-/Controller-/Playbackanbindung, sichere Rückkehr/Fokus, Sessionfenster, Overlay-Sync, numerische Messanzeige und feste Fehlermeldungen. |
| `index.html` | Begrenzte Overlay-/Info-/Fehlerflächen, Playlistzugang im Overlay, native Videocontrols durch zentrale Steuerung ersetzt, drei neue Skripte. |
| `styles.css` | Kompakte Overlaylayer, Vollbild-/Bibliotheks-Sichtbarkeit und Fehlerpriorität mit konservativen CSS-Eigenschaften. |
| `js/logo-loader.js` (neu) | Begrenzte Imagequeue, Dedupe, LRU und sichere Timeout-/Releaseverwaltung. |
| `js/remote-controller.js` (neu) | Ein Aktivierungsbesitzer, Gestenerfassung, Clickguard, IME und optionale Tastenregistrierung. |
| `js/playback-ui.js` (neu) | Getrennte Wiedergabe-/Gruppen-/Overlayzustände, Nachbarn, Fokus, Information, native Seekranges. |
| `js/catalog-repository.js` | Additives rein lesendes `getPosition`, vorhandene Schreibverträge unverändert. |
| `js/list-data.js` | Direkte Sessiongruppe, binäre Gruppenfenster und relative Position. |
| `js/virtual-list.js` | Releasehooks und Bindungsrevision vor neuen Callbacks. |
| `js/performance-metrics.js` | Feste zusätzliche Phasen-/Countpositivlisten. |
| `tests/phase2-b.test.js` (neu) | 42 Scheduler-/Remote-/Overlay-/Wiedergabe-/Sync-/Sessionregressionen. |
| `tests/helpers/app-model.js` | Neue Module und Repositorymethoden, Fake-Image, DOMclone, Pointer-/Pending-/Teardownmodell. |
| `tests/app-data.test.js` | Modulreihenfolge um B erweitert. |
| `tests/offline-app.test.js` | Native Texteingabe statt alter Rechts-Fokusannahme. |
| `tests/release-review.test.js` | Optionaler Medientastentest mit expliziter Supported-Key-Fixture. |
| `tests/release-package.test.js` | Neue erlaubte Quell-/Signaturslotzahlen. |
| `scripts/check-es5.js` | B-Module in Grammatikprüfung. |
| `scripts/validate-offline.js` | B-Module in Reihenfolge/Privacyprüfung. |
| `scripts/validate-project.py` | B-Module in Strukturprüfung. |
| `scripts/prepare-release.js` | Drei öffentliche Module auf Positivliste; dynamische korrekte Dateizahl. |
| `scripts/check-layout.js` | Synthetische native Host-Overlaygeometrie und Erhalt des Videoknotens. |
| `.github/workflows/validate.yml` | B-Syntax und Testdatei im gemeinsamen Prüfpfad. |
| `README.md` | Aktuelle Bedienung, Budgets, API-/Messgrenzen, Testbefehl und Releasezahlen. |
| `docs/PHASE-2-PACKAGE-B-REPORT.md` (neu) | Dieser Bericht. |

A-Dateien wie CatalogBrowser/IDB-Observer/Modell, A-Bericht und A-Messdatei sowie die
bereits vorhandenen Performance-/Phase-1-/Phase-2-Planungsdokumente bleiben erhalten.
Kein B-Zugriff auf private Konfiguration, Zertifikate, lokale VS-Code-Inhalte oder
reale Playlistdaten. Probe-/SDB-Dateien unverändert; die öffentliche Probe-JS-Datei
wurde lediglich durch die Syntaxprüfung mitgelesen. Keine Änderung der Appversion.

## 7. Bereitschaft für C, Risiken und Rückrollpunkt

**Bereit für Paket C auf Host-/Codeebene:** kompakte Bibliothek, bounded Logos,
zentraler Remote-/Fokusbesitz und gruppenbezogene Wiedergabe-Overlays sind gemeinsam
integriert. C soll Review, endgültige Messauswertung und einen gemeinsamen späteren
signierten Kandidaten vorbereiten. Eine Gerätefreigabe oder Veröffentlichung wird
hier nicht erteilt oder behauptet.

Weiter erforderlich am Samsung GQ55Q8FNG: Update ohne Deinstallation und Erhalt des
74.799er-Bestands; Live-/VOD-/Xtream-Decodierung, echte Seekbarkeit, unterbrechungsfreie
Wiedergabe bei Sync/Overlays; Smart-Remote-/IME-/Pointer-/Back-Folgen, Logo-Netzwerk und
Dekodierverbrauch, Layout/Overscan/Fonts, reale Bedienlatenzen. Mindestens fünf
instrumentierte Starts mit gleicher Datenbasis einschließlich Offlinefällen gemäß
Plan; DB-Öffnung, vollständige Prüfung, Queries, DOM und Readiness getrennt auswerten.

Bekannter Bootstrap-Speicherkonflikt und Ursache der **15+-Sekunden-Startzeit bleiben
ungeklärt/zurückgestellt**. Keine vorzeitige Abschwächung der Integrität. Die
akzeptierten Lücken zu hartem Crash/Recovery, Quota/RAM, UnlimitedStorage und
Probe-Deinstallationsisolation bleiben unverändert nicht nachgewiesen. Die
[Phase-1-Abschlussgrenzen](PHASE-1-FINAL-REPORT.md) werden nicht umgedeutet.

Kompatibilitätsbasis: ES5, Image-/DOM-/Timer-/HTMLMediaElement-Basispfade und
optionale defensiv abgefragte Tizen-API; keine IntersectionObserver-, Lazyloading-,
ServiceWorker-, Worker-, Blobcache- oder Fullscreen-API-Voraussetzung.
[Samsung Engine-Spezifikation](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
und die tatsächliche Geräteabnahme bleiben maßgeblich; moderner Edge beweist M56
nicht. Langsame native Indexcounts, große Logodateien und retained Sessionarrays
können weiterhin Ressourcen beanspruchen.

Rückroll-/Vergleichspunkt bleibt `5e60efe` mit bekannten Phase-1-Einschränkungen;
B-Module und ihre UI-/Release-/Controllereinbindung bei Bedarf zusammen zurücknehmen,
A und alle lokalen Dokumentationsarbeiten gesondert erhalten. Keine Datenbanklöschung,
Deinstallation oder zugesicherter WGT-Downgrade. Späterer signierter Forward-Rollback
braucht gleiche Identitäten/Autor und eine gesondert passende Versionsentscheidung.
