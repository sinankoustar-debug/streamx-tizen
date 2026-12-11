# Lokaler Kandidatenstand – StreamX 1.3.3

The current 1.3.3 working tree remains a local candidate. Confirmed search
prepares bounded first pages for Live TV, Movies, and Series; its one-term
cache is capped at three areas, three 100-row pages per area. Series-title
results still wait for a complete in-memory index, built with at most 250
records per repository query. This does not change the required 50-object
startup-audit sections. The paired synthetic benchmark measures only the
series index and hierarchy, not first interactive list, browser layout, or TV
latency. See [search architecture](STREAMX-SEARCH-ARCHITECTURE.md),
[benchmark](STREAMX-1.3.3-BENCHMARK-REPORT.md), and
[candidate report](STREAMX-1.3.3-IMPLEMENTATION-REPORT.md).

The reported 1.3.2 TV observations are recorded separately in
[PHASE-2-TV-ACCEPTANCE-1.3.2.md](PHASE-2-TV-ACCEPTANCE-1.3.2.md). They are not a
new acceptance run. This note does not authorize commit, push, package build,
TV action, or Phase 3.

# Verbindlicher lokaler Nachtrag – StreamX 1.3.2

Dieser Nachtrag ersetzt für den lokalen 1.3.2-Kandidaten die frühere
1.3.1-Aussage „vollständige Prüfung vor UI-Freigabe“. Vor der ersten Ansicht
prüft der Startup-Fast-Path den aktiven Zeiger, das katalog-/URL-Paar,
Generationsrevisionen, gespeicherte Mengen und notwendige Metadatenkonsistenz.
Er liest dabei keine vollständigen Entry-Batches und ist **kein Beweis**, dass
jeder persistierte Datensatz korrekt ist. Nach erster Ansicht folgt eine
vollständige Prüfung in höchstens 50 Einträgen je Hintergrundtransaktion. Jede
zurückgegebene Zeile wird unabhängig geprüft; verdächtige Inhalte dürfen nicht
abgespielt werden. Nachgewiesene Integritätsverletzungen quarantänisieren die weiterhin aktive
Generation und starten den sicheren Recoverypfad. Temporäre Speicher-/I/O-Fehler,
Abbruch und veraltete Generationen invalidieren die Ansicht nicht; temporäre
Fehler erhalten höchstens zwei zeitversetzte Wiederholungen und bleiben bis zum
erfolgreichen Inhaltsaudit ausdrücklich vorläufig. Entry- und Gruppenabschnitte
geben jeweils nach höchstens 50 zusammen gelesenen Entry-/Gruppenobjekten an den
Eventloop zurück. Die 250er-Limits anderer Repository-Operationen sind getrennt.

Weitere 1.3.2-Änderungen: Suche wird erst durch ausdrückliche OK-Aktivierung zum
Textfeld; Fokus allein öffnet keine Tastatureingabe. Der manuelle Reset ist
bestätigungspflichtig, wartet auf einen sicheren AVPlay-Stopp und löscht nur
Katalogdaten. URL-/App-Einstellungen, Resume-History und lokale Präferenzen
bleiben erhalten. Speicherdiagnosen zeigen nur logische JSON-Größenschätzungen;
native Quote und physische Freigabe bleiben unbekannt. Keine Schemaänderung,
neue Abhängigkeit, automatische Löschung, automatische Sync, EPG oder Änderung
der TV-Identität.

Siehe [Startup-Architektur](STREAMX-STARTUP-ARCHITECTURE.md),
[Quota-Analyse](PHASE-2-QUOTA-ANALYSIS.md) und
[1.3.1-TV-Befunde](PHASE-2-TV-ACCEPTANCE-1.3.1.md) sowie
[1.3.2-Implementierungsbericht](STREAMX-1.3.2-IMPLEMENTATION-REPORT.md).
Ergebnisse dieses lokalen Kandidaten sind keine Tizen-TV-Abnahme.

# Verbindliche Korrekturfreigabe 10.12.2026 — gemeinsamer lokaler Kandidat 1.3.1

1.3.0 wurde gemeinsam am GQ55Q8FNG/Tizen 4.0 geprüft: **61/62** Formularpunkte,
zusätzlicher Serien-Suchfehler, Startprüfung ca. 15 s, Sync-Speicherfehler.
[Tatsächliche Abnahme](PHASE-2-TV-ACCEPTANCE-1.3.0.md).
Neue letzte-Auswahl-Regel ersetzt ausdrücklich „immer Live TV“: Bereich,
Gruppe, Titel und Serienpfad ohne Autoplay wiederherstellen; Live nur Fallback.
Kleine gehashte/numerische Präferenz im bestehenden appState, kein Schemawechsel.
Neuimport voll prüfen, atomare aktive Katalog-/URL-Publikation erhalten, erst
nach vollständiger aktiver Prüfung veraltete vorige Generation freigeben.
Failed-Staging und verwaiste Daten sicher begrenzt entfernen; keine aktive
Generation für Platz löschen. Native Quote/UnlimitedStorage-Nutzen nicht erfinden.
Kaltstart-Fast-Path nur bei mehr als einem gespeicherten Prüfmarker; andernfalls
vollständige Prüfung erhalten und gezielt optimieren. Serientitel nach Aggregation
filtern, keine Episoden einer gefundenen Serie wegfiltern; Read-/DOMbudgets erhalten.

[Quota](PHASE-2-QUOTA-ANALYSIS.md), [Startup](PHASE-2-STARTUP-OPTIMIZATION.md),
[Implementierung/Prüfstatus](STREAMX-1.3.1-IMPLEMENTATION-REPORT.md).
Alle Korrekturen gemeinsam lokal prüfen, danach stoppen. **Kein Commit, Push,
WGT, TV-Zugriff oder Phase 3.** Die folgenden Abschnitte sind historische Stände.

# Verbindliche Strategie 10.12.2026 — Phase 2F/2G, gemeinsamer Kandidat 1.3.0

Ausgangspunkt `da172894456188db7adfd8f3401d8e54d9a99529`, Branch `ui-redesign`.
Der Projektinhaber bündelt die verbleibende Implementierung und Qualitätssicherung
von **2A–2F in 2G**. **Eine gemeinsame Geräteabnahme mit 1.3.0**, keine zusätzlichen
Zwischenreleases oder separaten Unterphasenabnahmen. Die bereits gemeldeten 13/13
für 1.2.1 und 18/19 für AVPlay 1.2.2 bleiben historische Gerätebefunde; daraus folgt
kein Geräte-PASS für Session, Resume, Serien oder die neue Optimierung.

Die separate Auslieferung/Installation von 1.2.3 wird nicht weiterverfolgt. Im
vorherigen freigegebenen Auftrag wurde bereits ein lokales signiertes 1.2.3-WGT
erstellt; dieser historische Paketcheck wird nicht gelöscht oder zu einer
Geräteabnahme umgedeutet. **In diesem Auftrag kein Build oder TV-Zugriff.**

- **2F:** gesamten Startpfad messen; optionale begrenzte `getAll(range,250)`-Reads
  statt eines Requestevents je Prüfdatensatz. Vollständige Inhalts-/Duplikat-/
  Mengen-/Gruppenprüfung und aktive/vorherige Katalog-/URL-Paare erhalten. Bei
  fehlender optionaler API weiterhin Cursor; kein Schemawechsel oder Prüfsiegel,
  das unbekannte Inhalte ungeprüft freigibt. Neue Diagnose-Unterphasen und
  reproduzierbarer Vergleich gegen das veröffentlichte Referenzmodul.
- AVPlay-Open/Prepare und Resume-History sind schon lazy; keine zusätzliche
  komplexe Playerinitialisierung ohne Messnachweis. Bereits verzögerte Logos,
  Wartung, Reihen-/Read-/Cachebudgets bleiben bestehen. Kein Bootstrapumbau,
  Neuimport, Datenreset, automatischer Sync oder Phase-3-Vorgriff.
- **2G:** alle 479 Produkttests und 45 Labtests plus neue Bulk-, Fehler-, Remote-,
  Sync-/Playback- und Langlaufmodelle. Syntax/ES5, XML/Python/Privacy, Releasegrenze,
  Hostlayouts, bestehende Benchmarks und sechs Vergleichsgrößen 2k bis 200k.
- Ziele am echten TV: Start 2–5 s, Gruppenwechsel <300 ms, Senderliste <200 ms,
  Senderwechsel ungefähr 2 s erhalten. **Entwicklungsziele, keine zugesagten oder
  aus Hostzeiten abgeleiteten TV-Ergebnisse.** Ursache der gemeldeten 30 s offen.

Ergebnisse: [2F](PHASE-2F-PERFORMANCE-REPORT.md), [2G](PHASE-2G-INTEGRATION-REPORT.md),
[gemeinsamer TV-Plan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md),
[1.3.0-Bereitschaft](STREAMX-1.3.0-RELEASE-READINESS.md).
Vor Vorlage des vollständigen Berichts **kein Commit/Push/WGT/TV-Zugriff**.
Identitäten, Tizen 4.0/ES5, Schema/Recordformat 1, private Konfiguration, Player Lab
und unversionierter Source Selector erhalten. Phase 2 ist erst nach der gemeinsamen
Geräteabnahme bzw. neuer ausdrücklicher Risikoentscheidung abschließend abgenommen.

# Freigabe 10.12.2026 — 1.2.3 zur Geräteabnahme vorbereiten

Der Projektinhaber gibt den abgeschlossenen 1.2.3-Arbeitsstand nach erneuter
Prüfung ausdrücklich für einen zusammenhängenden Commit und Push ausschließlich
auf `origin/ui-redesign` frei. Die nachfolgenden Commit-/Push-Sperren dokumentieren
die früheren Implementierungsaufträge. Aktuelle Releasegrenze und Prüfergebnisse:
[Gesamtbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Keine neuen Funktionen, Performanceoptimierungen, Migration, WGT-Builds oder
TV-Aktionen. 1.2.3-Geräteabnahme weiterhin offen; die Ursache der gemeldeten 30 s
Startzeit erst anhand der Geräte-Messwerte untersuchen. 2F bleibt zurückgestellt.

# Verbindlicher Nachtrag 10.12.2026 — Serien und Startupdiagnose in 1.2.3

Die produktive 1.2.2-AVPlay-Integration ist laut Eigentümer **18/19 erfolgreich
abgenommen**; [Gerätebericht](PHASE-2B-TV-ACCEPTANCE-1.2.2.md). Die frühere
Wartebedingung auf dessen Befunde ist damit erfüllt. Es folgt **keine** automatische
Veröffentlichung: weiterhin ausschließlich lokale Implementierung, kein Commit,
Push, Build, TV-Zugriff oder neue Engine. Zielversion unverändert **1.2.3**.

- **Zusatz A:** bestehende lokale `type:series`-Records nach gebräuchlichem SxxExx /
  NxNN im Namen gruppieren; keine erfundene Anbieterauflösung. Ein temporärer,
  abbrechbarer Metadatenindex pro Gruppe/Suche, numerische Staffeln/Episoden,
  bounded primäre Nachladeabfrage und vorhandene Virtualisierung/Pager. Ohne
  zuverlässige Kennzeichnung direkt tatsächlichen Eintrag spielen. Katalogschema,
  Identitäten und aktive/vorherige Generation nicht migrieren; Xtream erhalten.
- **Zusatz B:** frühestes öffentliches JS vor CSS/SDK/Seed markieren, Modul-
  Laden/Parsing und Ausführung soweit beobachtbar trennen, AVPlay-Controller/lazy
  Native, IDB, aktiven Zeiger, Validierung, Gruppen/Sender, DOM/Layout, erste
  verarbeitete Eingabe und Hintergrundpflege lokal anzeigen. Unmessbare Schritte
  ausdrücklich unbekannt, keine Abschaltung der Validierung oder Startup-Umstellung.

32 neue Serien-/Startupfälle ergänzen die zuvor implementierten 447 Produkttests
und unveränderten 45 Labtests. Große synthetische Kataloge, numerisch vom
Katalog abweichende Reihenfolge, 100/101-/50/51-Paging, Resume, Abbruch, spätes
Ergebnis und Fehlerretry prüfen. Abschließende Ergebnisse im
[Gesamtbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md). Die ursprünglichen Pläne und
Ergebnisse bleiben unten als historische Entscheidungen erhalten.

# Verbindlicher Auftrag 09.12.2026 — Phase 2C/2D/2E, lokal 1.2.3

Implementierung auf `00f37f6`, Dokumentationsbasis `6baca9b`, Branch `ui-redesign`.
Der Eigentümer führt parallel die produktive TV-Abnahme von **1.2.2** durch.
**1.2.3 bleibt bis zur Auswertung dieser Befunde für Veröffentlichung und Build
gesperrt.** Kein Commit/Push, WGT, Installation oder Beginn von 2F in diesem Auftrag.

- **2C:** eigenständige Sessionabsicht über dem bestehenden exklusiven AVPlay-Owner;
  Live-Audio im Menü, VOD-Menüpause mit Erhalt manueller Pause, Rückkehrknopf ohne
  Open/Prepare, gleiche Quelle ohne Retune, expliziter Stop. Echter App-Hintergrund
  bleibt sicherer Stop statt eines internen Menüwechsels.
- **2D:** festes kompaktes Transportoverlay, Position/Dauer/Rest, bedienbarer Balken,
  ±15 s (dieser Auftrag ersetzt die historische ±10-s-Idee), 180-ms-Bündelung und
  weiterhin ein nativer Seek plus ein neuestes Ziel. Resume maximal 100 gehashte
  Identitäten mit Zahlenwerten in separatem optionalem Slot, keine URL-History und
  keine Änderung am Katalogschema. Expliziter Fortsetzen-/Neustartdialog. Optionale
  Audio-/Textspuren und ausschließlich dokumentierte Displaymodi defensiv abfragen.
- **2E:** feste transparente Videooberfläche, undurchsichtige Menüabdeckung,
  rahmenlose Surface, sichtbarer Fokus bedienbarer Controls und modaler Vorrang.
  Keine Überarbeitung der gruppenbasierten Sender-/Pagingalgorithmen.

Implementierte Verträge und Abnahmegrenzen:
[Session](PHASE-2C-PLAYBACK-SESSION.md), [VOD](PHASE-2D-VOD-CONTROLS.md),
[Video/Fokus](PHASE-2E-VIDEO-OVERLAY-FOCUS.md),
[gemeinsamer Bericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
AVPlay bleibt einzige Engine; Identitäten, Schema/Recordformat 1, aktives/vorheriges
Katalog-/URL-Paar, manuelle Sync, lokale Live-Startansicht und 2A-Budgets bleiben
erhalten. Keine neue Abhängigkeit, Berechtigung oder SET_MODE_4K. Neue Gerätebefunde
vor späterer Freigabe berücksichtigen; keine Hostprüfung als TV-PASS ausgeben.
Die folgenden Planstände bleiben historische Entscheidungen.

# Strategieentscheidung 09.12.2026 — AVPlay produktiv, StreamX 1.2.2

Diese Ergänzung ist für die weitere Arbeit verbindlich und ersetzt bei Widerspruch
die frühere Hybrid-/Fallback-Planung. Der Projektinhaber entscheidet für **Samsung
AVPlay als einzige produktive Engine**. Die fünf öffentlichen HLS-/MP4-Quellen
wurden auf GQ55Q8FNG/Tizen 4.0 mit AVPlay mit Bild und Ton wiedergegeben;
Grundmachbarkeit ist bestätigt, nicht alle Medien-/Lifecycle-Fälle. Einzelheiten:
[Probe-Ergebnisse](PHASE-2B-AVPLAY-PROBE-RESULTS.md).

- 2A bleibt abgenommen; alle Paging-/Fokus-/Readbudget-Korrekturen bleiben erhalten.
- **2B jetzt implementieren:** nativer, exklusiver ES5-Player für Live/Filme/Serien,
  serialisierte Prepare-/Seek-/Wechselabläufe, Token-/Timeout-/Retry-Schutz,
  native Fläche, sanitierte Diagnosen und vorhandene Remote-/Overlayintegration.
  Kandidat **1.2.2**, Basis `95170dc`; Umsetzung und Abnahme im
  [Implementierungsbericht](PHASE-2B-AVPLAY-INTEGRATION-REPORT.md).
- Keine automatische Enginewahl, kein HTML5-Fallback, keine Senderpräferenzen,
  MSE/hls.js/mpegts.js/Shaka/dash.js oder weiteren Forschungsphasen. Der bereits
  begonnene unversionierte Source Selector wird nicht weiterentwickelt oder
  eingebunden; sein Zwischenstand bleibt erhalten und ist nicht freigegeben.
- Verbleibende Codec-/HEVC-/4K-/Live-TV-/Lifecycle-/Recovery-/Stabilitätsprüfungen
  werden bewusst in die **produktive Geräteabnahme** verschoben. Kein weiterer
  isolierter Hardware-Gate blockiert die Implementierung. Kein ungetesteter Fall
  wird PASS. Die 23-s-Startursache bleibt offen; Katalogprüfung nicht abschwächen.
- 2C Rückkehr/Sessionoberfläche, 2D VOD-Timeline/Resume und 2F Startupanalyse bleiben
  spätere Aufgaben. Die notwendige transparente native Videoebene und der
  Surface-Fokus werden bereits in 2B hergestellt; übrige 2E-Arbeit nach Gerätebefund.
- Keine DB-/Schema-/Katalog-/URL-Vertragsänderung, kein automatischer Sync, kein
  EPG, keine neuen Privilegien/Abhängigkeiten. Live TV bleibt Startansicht.
- **Vor Vorlage des Berichts kein Commit/Push, WGT-Build oder TV-Installation.**

Die folgenden Abschnitte bleiben historische Planung; insbesondere deren Aussagen
zu HTML5-Fallback und zusätzlichem isolierten Gate sind damit überholt.

# Ergänzung 09.12.2026 — Gerätefeedback und Phase-2-Nachbesserung

**Aktueller Arbeitsauftrag:** StreamX 1.2.0 ist installiert. Die folgenden Teilphasen 2A–2F sind die neue Reihenfolge für die Nachbesserung; sie sind nicht mit den historischen Paketen P2-A/B/C im unverändert erhaltenen ursprünglichen Plan zu verwechseln. Bei Konflikten gilt diese Ergänzung für die neuen Arbeiten. Codex bearbeitet zunächst ausschließlich 2A und stoppt nach Hosttests/CI und dokumentierter Geräte-Testanleitung zur Abnahme durch den Eigentümer. Keine automatische Umsetzung der Folgephasen.

## Gerätebefunde (Eigentümer, 09.12.2026)
SD, HD, FHD, manche 4K und Filme funktionieren mit Bild und Ton; manche 4K nur Ton, einzelne Wiedergabefehler. Start ca. 5 s, ein Katalogladevorgang ca. 15 s. Gruppennavigation schnell. 35.467 Live-TV- und 7.553 Film-Einträge sichtbar; Gruppe mit 134 Einträgen: Navigation endet bei 100, Pager unerreichbar. Cyanfarbener Rand bei manchen Vollbildwiedergaben. VOD-Zeitbalken fehlt; beim Zurückgehen ins Menü läuft Ton weiter, Rückkehr zur aktiven Wiedergabe fehlt. Keine bestätigte Ursache aus diesen Beobachtungen ableiten.

## 2A — Navigation und Paging (P0)
- Aktuellen Stand, AGENTS.md, Tests und Release-Skripte lesen. app.js moveFocus und Pager-Handler, virtual-list, remote-controller, list-data, catalog-browser/repository sowie Session- und Overlaypfade untersuchen. Der Quellcode enthält bereits beabsichtigtes automatisches Paging; Ursache des Gerätefehlers erst reproduzieren (Fokus, pendingFocus, Anker, async render, Repeat, deaktivierte Buttons).
- Nahtloses bidirektionales Paging 100→101 und 50→51 Gruppen, ohne Auslassen/Duplikate; Vorladen nahe Grenze, begrenzte Fenster und DOM-Pools gemäß ursprünglichem Plan. Kein vollständiger Katalogscan je Taste; kein unbeschränktes RAM-Wachstum. Sparse Suchseiten bis done korrekt behandeln.
- Ein aktiver Bedarf pro Richtung/Kontext, bestehende globale Read-Budgets einhalten; alte Antworten nach Gruppe/Suche/Generation verwerfen. Bei Ladefehler Fokus halten, Wiederholung anbieten. Repeat bündeln, kein Wrap, logische Auswahl und Scrollposition wiederherstellen.
- Sichtbare Zurück/Weiter-Pager erst entfernen, wenn Ersatzpfad funktioniert; sonst erreichbaren Fallback erhalten. Position/Gesamtzahl nur bei bekannten Werten. Gleiches Verhalten für Gruppen, Live, Filme, Serien/Episoden, Suche, Session/Xtream und Vollbildlisten.
- Tests über echte Remote-Handler: 0/1/99/100/101/134/971/1000/10000 Einträge, 49/50/51 Gruppen, vor/zurück, gehaltene Tasten, verzögerte/fehlgeschlagene Reads, Kontextwechsel/Sync, erstes/letztes Element, DOM-/Cachegrenzen. Bestehende Tests nicht abschwächen.
- TV-Abnahme: Gruppe 134, 99→100→101 und zurück, langes Scrollen, Gruppen 50→51 soweit vorhanden, keine verlorene Auswahl. Vor 2B Eigentümerfreigabe einholen.

## 2B — Playback Engine (P0)
Aktuelles app.js startVideo nutzt HTML5 video.src/play und generische Fehlermeldung. Zunächst isolierte AVPlay-Probe auf Samsung GQ55Q8FNG/Tizen 4.0 mit erlaubten bekannten funktionierenden und betroffenen Streams; gleiche Quellen mit HTML5 vergleichen. Samsung-Referenzen: https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html und https://developer.samsung.com/smarttv/develop/specifications/media-specifications.html ; tatsächliche API-/Privilegien-/Formatunterstützung für 2018 prüfen. Keine privaten URLs in Repo/Logs. Audio-only kann Quelle, Codec, fehlender Videotrack oder Videoebene sein; keine automatische Schwarzbilderkennung versprechen.
- Eigenständiger Controller/Adapter: open/prepare/play/pause/stop/close, seek/position/duration, Status, Fehler und Track-Fähigkeiten. AVPlay bevorzugen erst nach Gerätevalidierung, HTML5 gezielter Fallback; niemals beide Engines gleichzeitig aktiv.
- Serialisierter Lebenszyklus mit Session-/Generationstoken, verspätete Callbacks verwerfen; schnelle Senderwechsel, Timeout, Stop/Exit und Suspend/Resume sicher handhaben. Native Videoebene/Displayrechteck und transparente Fläche prüfen.
- Begrenzte Wiederverbindung bei transienten Fehlern (Vorschlag max. 2 mit Backoff), maximal ein geeigneter Engine-Fallback; bei Wechsel/Stop abbrechen. Keine Endlosschleife. Manuelles Retry, verständliche Fehlerkategorien. Diagnosen: Engine, Status, verfügbare Tracks/Codec/Auflösung, Buffering, Startdauer, sanitierter Fehlercode; unbekannt bleibt unbekannt.
- Hosttests für Lifecycle/Races/Fallback/Cleanup; TV-Gate SD/HD/FHD/4K/VOD einschließlich betroffener Streams, Overlays über Video, mindestens 50 Senderwechsel. Restfehler offen dokumentieren.

## 2C — Navigation unabhängig von Wiedergabe (P0)
Aktive Playback-Session getrennt von Browser-/Overlay-/Fokuszustand. Zurück schließt zunächst oberste Ebene, dann Vollbild→Menü bzw. Menü→aktive Wiedergabe. Erreichbarer Button „Zur Wiedergabe“ und Now-playing-Indikator. Auswahl desselben aktiven Eintrags öffnet Vollbild ohne Retune; neuer Eintrag ersetzt Session ausdrücklich. Expliziter Stop, normale Exit-Route ohne Session.
- Live läuft im Menü weiter; VOD pausiert beim Menüöffnen und setzt nur fort, wenn zuvor spielend (vorgeschlagener Standard; manuelle Pause respektieren). Kein erneutes src/load/open/prepare/reconnect allein wegen Menü, Einstellungen, Navigation oder Sync; Position und Session erhalten. Native Videoebene darf Menü nicht verdecken.
- Tests/TV-Gate: wiederholtes Menüwechseln, Live-Ton, VOD-Position, manuelle Pause, gleiche/neue Auswahl, Stop, Sync, Fehler. Open-Zähler/Session-ID und Position prüfen.

## 2D — VOD-Steuerung (P0) und Fortsetzen (P1)
Seekbarkeit aus Engine und Metadaten ermitteln, nicht allein aus Kategorie Filme (lineare Filmkanäle sind möglich). Unbekannte Dauer ehrlich anzeigen; kein Seek bei nicht seekbaren Streams.
- Auto-hide Overlay mit Titel, aktueller/Gesamt-/Restzeit, Fortschritt, Play/Pause, ±10s Seek und beschleunigtem gehaltenem Tastendruck; Seek clamp/debounce; OK öffnet Steuerung, Back schließt zuerst Overlay. Pausierte Steuerung erreichbar halten.
- Persistente kleine Resume-Datensätze nach stabiler Identität, separat von Katalogpublikation, ohne URL/Token in History-Schlüsseln oder Logs. Periodisch/bei Pause/Exit speichern, Fortsetzen/Von vorne anbieten; abgeschlossene/ersetzte Inhalte behandeln. Keine destruktive Migration. Audio/Subtitel nur bei nachgewiesener Unterstützung.
- TV-Gate echter seekbarer Film/Episode: beide Seek-Richtungen, Pause, Menü-Rückkehr, Wiederöffnung; linearer Filmkanal ohne falschen Zeitbalken.

## 2E — Randloses Vollbild/Fokus (P0)
CSS/DOM-Fokusquelle des cyanfarbenen Randes lokalisieren. Nur Video-/Vollbildcontainer von border/outline/shadow befreien, sichtbaren Fokus aktiver Menü-/Overlay-Controls erhalten; keine globale Outline-Abschaltung. Verdeckte Controls nicht fokussierbar, Fokus bei Schließen wiederherstellen. TV-Gate Live und VOD mit HTML5/AVPlay sowie Dialogen/Overlays.

## 2F — Performance und Stabilität (P1)
Kalt-/Warmstart getrennt messen, Katalogöffnung/-prüfung, erstes sichtbares bedienbares Fenster, Logos und Playlistrequests separat. Beobachtete 5–15 s erklären, warm etwa 5 s als Ziel, keine Garantie. Bestehende Startvalidierung nicht zur kosmetischen Messverbesserung umgehen. Normaler Start null Playlist-Downloads. Manuelle Sync und atomare Publikation erhalten. 50k+ synthetische Einträge, Ressourcenbudgets, Stresswechsel, 60 min Wiedergabe, Suspend/Resume und Netzwerkunterbrechung testen. Bestehende CI plus neue Tests; reale Gerätebefunde separat. 

## Lieferregeln
Katalog/Schema/IDs, ES5/Tizen 4.0, private Konfiguration, manuelle Sync, Live-Start und vorhandene Funktionen unverändert erhalten. Keine neuen Abhängigkeiten, kein Datenreset oder private Testdaten. Kein EPG/Favoriten/großes Redesign/Timeshift in diesem Auftrag. Version je freigegebenem Kandidaten nach Prüfung des aktuellen Manifestes; 1.2.1 als vorgeschlagener Navigation-Hotfix, falls frei. Rückrollpfad mit gleicher Identität und höherer Versionsnummer statt angenommenem Downgrade. Pro Teilphase separate überprüfbare Änderung, Build erst nach vereinbarter Freigabe. Codex berichtet für 2A Ursache, Diff, Tests/CI, offene Grenzen und genaue Geräte-Testschritte; danach stoppen.

---

## Historischer ursprünglicher Phase-2-Plan (08.12.2026, unverändert)

# Phase 2 – Kompakte Gruppenoberfläche, virtuelle Listen und TV-Bedienung

Stand: 08.12.2026. **Technischer Plan, noch keine Implementierung.** Grundlage ist
der [Phase-1-Abschluss](PHASE-1-FINAL-REPORT.md) mit ausdrücklicher Risikoakzeptanz
des Projektinhabers. Maßgeblicher Quellcheckpoint: `5e60efe`, StreamX 1.1.0.

## 1. Scope, Bestandsschutz und Voraussetzungen

Ziel: klassische kompakte Oberfläche, horizontale Hauptnavigation Live TV / Filme /
Serien, vertikale echte Gruppen und kompakte virtuelle Eintragslisten; anschließend
Vollbild mit kleinen Sender-/Gruppen-Overlays und zentraler Samsung-Smart-Remote-
Bedienung. Live TV bleibt Startansicht, letzte gültige Live-Gruppe bleibt Präferenz.
Kein EPG, Framework, zusätzliches Privileg oder neue Abhängigkeit.

Verbindlich erhalten bleiben Datenbank `streamx-catalog-v1`, Schema 1, Recordformat 1,
Stores/Indizes und bestehende Datensätze, `stableId`, `groupId`, kanonische Sequenzen,
aktive/vorherige Generation samt zugehöriger URL, Bootstrap-Marker und Präferenzen.
App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget `http://streamx.local/streamx`,
Profil `tv-samsung` und `required_version="4.0"` bleiben erhalten. Keine Löschung,
Neuinitialisierung, Schemaerhöhung oder Neuimportpflicht als UI-Migration.

Parser, M3U/M3U Plus, atomarer Commit, Prepare-vor-Publish, manuelle Synchronisierung,
URL-Spiegel und bereits vorhandene Xtream-/Episodenfunktionen bleiben kompatibel.
Ein Katalogwechsel darf weder laufendes Video neu laden noch alte Ansichtsantworten
nachträglich sichtbar machen. Unvollständige Kandidaten bleiben unsichtbar.

**Nicht Teil dieser UI-Umsetzung:** isolierte Phase-1-Version 1.1.1, Bootstrap-
Reparatur, Abschwächen/Überspringen der Startvalidierung, neue Speicherstrategie,
Wiederaufnahme von SDB-/Crash-/UnlimitedStorage-Experimenten oder eine behauptete
Ursachenbehebung der 15+-Sekunden-Startzeit. Instrumentierung wird vorbereitet,
nach UI-Optimierung ausgewertet; weiterführendes Tuning folgt separat.

## 2. Tatsächlicher Ausgangscode und Layoutanalyse

Die folgenden Zeilen beziehen sich auf den genannten Checkpoint. Es gibt keine
neuen TV-Screenshots, gemessenen CSS-Viewportwerte oder Elementrechtecke. Daher sind
Quellbefunde von Hypothesen zum gemeldeten fehlerhaften TV-Layout zu trennen.

| Quelle | Nachweisbarer Quellbefund | Mögliche TV-Auswirkung / geplante Prüfung |
| --- | --- | --- |
| `index.html:26`, `styles.css:102`, `styles.css:127` | Hauptnavigation sitzt in einer linken Sidebar; Body-Inhalt ist ein Dreispalten-Grid. Hauptnavigation ist vertikal. | Entspricht nicht der nun gewünschten horizontalen Navigation. Das ist eine belegte Strukturabweichung, kein Beweis für einen CSS-Enginefehler. |
| `styles.css:107`, `styles.css:600`, `styles.css:609` | Unterschiedliche Mindestbreiten/Breakpoints; Full-HD-Regel erst bei CSS-Breite ≥1600 und Höhe ≥850. Physische Panelauflösung ist nicht automatisch CSS-Viewport. | Falsche Größenannahme kann andere Regeln aktivieren, Texte umbrechen oder Listenfläche verkleinern. Tatsächliche `innerWidth/innerHeight`, aktiven Breakpoint und Rechtecke messen, keine fest behauptete 1920er-CSS-Breite. |
| `styles.css:24`, `styles.css:191`, `styles.css:212` | `#app` hat Mindesthöhe 720; Kopfzeile, Titel/Suche, Status und Pager beanspruchen Platz; Root hat `overflow:hidden`. | Bei kleinerer nutzbarer Höhe oder Umbruch können Controls abgeschnitten sein. Im Quellcode bedingtes Risiko, am TV noch nicht lokalisiert. |
| `styles.css:236`, `styles.css:262`, `styles.css:629` | Horizontale Gruppenleiste, zweispaltige Karten und bis 118 px hohe Zeilen, 82-px-Logos bei Full-HD-Regel. | Wenige sichtbare Sender und Platzkonkurrenz; kein klassischer kompakter Einspalten-Senderbrowser. |
| `styles.css:50`, `styles.css:585` | Generische `gap`-Angaben und zusätzliche Flex-Marginalabstände existieren parallel; Grid hat `grid-gap`-Fallbacks. | Je nach unterstütztem Teilumfang andere Abstände; bei Unterstützung beider Mechanismen auch doppelte Abstände möglich. Nicht als gemessene TV-Ursache behaupten. Neue Basis verwendet genau einen konservativen Abstandspfad. |
| `styles.css:242`, `styles.css:272` | Scrollbar-Sonderregeln, Fokusrahmen/Boxshadow nahe Scrollrändern, mehrere verschachtelte Flex-/Grid-/Overflow-Flächen. | Teilweise ignorierte Kosmetik, Clipping oder falsche Scrollhöhe möglich; reale Rechtecke und Scroll-/Fokusränder prüfen. Nicht pauschal Grid als nicht unterstützt erklären. |
| `app.js:58`, `app.js:66`, `app.js:105` | Künstliches „Alle“ im lokalen und Session-Rendering; Nullgruppe erlaubt medientypweiten Bereich. | Sammelgruppe einschließlich ihres UI-Nullpfads in allen Medien-/Overlay-/Sessionansichten entfernen; Daten/Einträge nicht löschen. |
| `app.js:76`, `app.js:92`, `js/catalog-browser.js` | Pro Ansicht bis 100 Sender und 50 echte Gruppen; Container werden geleert und komplett neu befüllt. Jeder neue Sender erhält beim Einfügen sofort sein Logo-`src`. | Bereits begrenzt, aber keine viewportbasierte Virtualisierung oder echtes verzögertes Logo-Laden. Suche/Bereich/Seite baut beide Listen erneut auf. |
| `app.js:105` | Xtream-/Episodenpfad filtert und rendert Sessionlisten vollständig im RAM. | Dort ist DOM-Wachstum weiterhin unbeschränkt. Gemeinsamer Fensteradapter muss auch diese Pfade abdecken, ohne den Anbieterimport neu zu entwerfen. |
| `app.js:224`, `app.js:225`, `index.html:80` | Jeder Pfeil sammelt Fokusziele und liest Geometrie aller Kandidaten; Video besitzt native Controls und einen eigenen Pfeilpfad. | Fokus hängt von Layout/Scrollposition ab; native Controls konkurrieren mit zukünftigen Overlays. Semantische Zonen statt globalem Geometriescan. |

Samsung dokumentiert Grid Level 1 für Tizen 4.0. Aus der M56-Zahl allein folgt
deshalb **kein nachgewiesener genereller Grid-Ausfall**. Konkrete Geometrie und
Featureverhalten sind später am Gerät zu erfassen. Eine neue einfache Flex-/Block-
Basis wird wegen der überschaubaren zwei Listen gewählt, nicht als vorgetäuschter
Nachweis einer einzigen alten Fehlerursache. Siehe Quellen in Abschnitt 10.

### Abgrenzung zur Startverzögerung

`app.js:152` initialisiert seriell `init → getActive → getConfiguration → getLiveGroup`
und die erste begrenzte Ansicht. `catalog-repository.js:115` prüft Inhalte in
250er-Abschnitten und anschließend Gruppen einschließlich Indexzählungen;
`getActive` startet diese Prüfung ausdrücklich neu. Bei 74.799 Einträgen sind allein
rund 300 Eintragsabschnitte nötig, zuzüglich anderer Arbeit. Das ist ein belegter
linearer Startanteil, **kein Nachweis**, dass er die gemeldeten 15 Sekunden dominiert.
Danach können Abfragen, DOM, Layout, Bilddekodierung und Wartung weitere Zeit kosten.
Die numerische Nähe zum 15-s-Speicherzeitlimit beweist ebenfalls keinen Timeout.

## 3. Zieloberfläche und Zustände

Basislayout: schmale obere Leiste mit horizontalen Tabs, Einstellungen und kurzem
Status; darunter links vertikale Gruppenliste, rechts kompakte einspaltige
Sender-/Medienliste. Keine dekorative Bibliotheks-Sidebar und keine große leere
Playerkarte als Voraussetzung für Navigation. Ruhiger dunkler Hintergrund, kurze
Texte, klarer Fokus und getrennte Markierung des spielenden Senders. Zeilenhöhe als
explizite Konfiguration zunächst 48–56 CSS-px, am TV auf Lesbarkeit prüfen.

Flex-/Blockbasis mit `min-width:0`, `min-height:0`, eindeutigen Scrollcontainern und
expliziten Rändern. Kein Flex-gap, `inset`, `place-items`, Container Queries,
Subgrid oder browserabhängiges Smooth-Scrolling als Voraussetzung. Basissicht
auch ohne optionale CSS-Variablen-/Featurepfade benutzbar. 1280×720 und 1920×1080
sind Host-Prüfgrößen; tatsächliche TV-CSS-Geometrie gesondert notieren.

Ein Videoelement behält seinen permanenten DOM-Elternknoten. UI-Moduswechsel ändern
nur Klassen/Layer und Größen, weder `src`, `currentTime`, `load()` noch `play()`.
„Vollbild“ bedeutet zuerst App-Viewport mit absolut positioniertem Player und
ausgeblendeter Bibliothek, keine Voraussetzung für die Browser-Fullscreen-API.
Native Video-Controls dürfen zentrale Tasten nicht parallel verarbeiten; deren
Ersetzung durch getestete minimale Play/Pause/Stop-Bedienung erfolgt erst in Paket B.

Zustände trennen: `browse` (Medientyp/Gruppe/Suche/Fenster), `playback` (spielender
Deskriptor und Gruppenanker), `focus` (Zone/logische Identität), `overlay` und
`sync` (bestehende Operation). Eine Fokusbewegung bestätigt weder Gruppe noch Sender.
Overlay-Zeitablauf pausiert während Navigation/Abfrage/Dialog; Fokus fällt vor dem
Ausblenden kontrolliert auf die noch gültige Vollbildzone zurück.

**Gruppenvertrag:** Kein Sammelschalter „Alle“, kein Nullgruppen-Fallback auf eine
Gesamtliste in UI-Abfragen, auch nicht bei Filmen, Serien, Xtream und Overlays.
Erste nichtleere echte Gruppe nach kanonischer Reihenfolge ist Fallback. Ohne
Gruppen: leerer Zustand mit erreichbaren Tabs/Einstellungen. Einträge ohne Kategorie
bleiben in ihrer bestehenden Fallback-Inhaltsgruppe sichtbar. Keine Records oder
echten Gruppen nur wegen eines gleichlautenden Anbieternamens aus dem Katalog
entfernen; die künstliche Aggregation wird abgeschafft, keine Inhaltsmigration.

Suche gilt für die ausdrücklich ausgewählte Gruppe des aktuellen Medientyps. Beim
Gruppenwechsel Suchtext erhalten und neu in dieser Gruppe auswerten; klar anzeigen,
dass dort gesucht wird. Null Treffer ersetzen keine Gruppe. Vollbild-Zapping folgt
der ausgewählten Gruppe in kanonischer Reihenfolge, unabhängig von Suchfilter und
gerade geladenem Fenster. Kein Sprung in andere Gruppen, kein Wrap am Listenende;
Grenzmeldung statt Retune. Nach Gruppenbestätigung bleibt das Video unverändert.
Gehört der spielende Sender nicht zur neuen Gruppe, erst bewusst einen Sender
bestätigen; Up/Down öffnet solange die Gruppen-Senderliste statt einen fremden
Anker oder heimlich den ersten Sender zu benutzen.

## 4. Daten-, Modul- und API-Verträge

Neue Module bleiben ES5/Callback-basiert, ohne Produktionsabhängigkeiten. Namen sind
Planvorschläge, nicht bereits vorhandene Exporte. Bestehende Repositorymethoden und
Antwortformen bleiben unverändert. Erweiterungen sind additiv und rein lesend.

| Schnittstelle / Modul | Verbindlicher Vertrag |
| --- | --- |
| Vorhandenes Repository | `init`, `getActive`, `getMetadata`, `getGroup(s)`, `getById`, `query`, `sync`, `getConfiguration`, `get/setLiveGroup`, `cleanup`, `close` bleiben kompatibel. `query` bleibt Keyset-basiert, limit ≤250, scanLimit ≤1000, leere Trefferseite mit `done:false` möglich. Keine Vollvalidierung bei jeder Pfeiltaste. |
| Neue additive `readWindow(options,cb)` | `kind:'entries'|'groups'`, `catalogId`, `type`, echte `groupId` für Entries, `anchorSequence` (null für Richtungsanfang), `direction:'next'|'prev'`, `limit`, `scanLimit`, optional `search` nur für Entries. Strikt exklusiver Anker; Antwort `{catalogId,items,nextAnchor,done,scanned,direction}`. `items` immer in kanonisch aufsteigender Reihenfolge; `nextAnchor` ist letzte tatsächlich gescannte Position in Leserichtung, auch bei leerer Suchseite. `done` gilt nur für diese Richtung. Alte `query`-Semantik nicht umdeuten. |
| Umsetzung `readWindow` | Bestehende `byGroup`-/`byGroupOrder`-Indizes, gebundene KeyRanges und Cursor `next`/`prev`; bei rückwärtigem Lesen nur begrenzten Antwortbatch umdrehen. Ein Vorgriff fürs Richtungsende, kein erneutes Vollzählen. Gleiche aktive Paar-/Generationsprüfung und sichere Fehler wie bestehende Abfragen. Kein Schemawechsel und kein `getAll`/`continuePrimaryKey` vorausgesetzt. Vor Nutzung Cursor-Richtung im Hostmodell ergänzen und nativ regressionsprüfen. |
| Neues `getAdjacent(options,cb)` | Aktive Generation, `type:'live'`, echte Gruppe, `stableId` des Ankers, Richtung. Identität und Gruppenzugehörigkeit prüfen, dann streng vor/nach Sequenz über vorhandenen Index höchstens einen Nachbarn lesen. Ergebnis `{catalogId,item:null|record,boundary}`. Fehlender/veralteter Anker ist eigener fester Fehler; niemals als Gesamtliste oder automatischer Gruppenwechsel behandeln. |
| Prepare-Capability | Wenn neue Fensterabfrage dort benötigt wird, dieselbe additive rein lesende Methode an validierter Preview mit bestehender Lease-/Revision-/Lebensdauerprüfung anbieten. Kein Rückgriff auf Active zur Kandidatenvorbereitung. Nach Commit/Abort geschlossen; alte Nutzer bleiben kompatibel. |
| `list-data.js` | Einheitliche `open(context)`, `readWindow(request,cb)`, `adjacent(request,cb)`, `cancel(token)`, `dispose()`. Kontext enthält Generation, Medientyp, echte Gruppe, Suchrevision. Read-only Adapter für Repository bzw. vorhandene Xtream-/Episodenarrays. Abbruch verwirft logisch späte Antworten, behauptet keinen nativen Request-Abbruch. |
| `virtual-list.js` | `setContext`, `setWindow`, `move`, `focusKey`, `resize`, `destroy`. Behält logische Auswahl/Anker unabhängig von DOM-Knoten. Wiederverwendete Zeile erhält Bindungsrevision; alte Handler dürfen neuen Eintrag nicht versehentlich bestätigen. Keine ungeprüfte HTML-Injektion. |
| `remote-controller.js` | Eine Aktivierungsroute für Tabs, Gruppen, Sender, Suche/Settings, Overlays, Messansicht und Sync/Abbruch. Erfasster Gesture-Token + semantisches Ziel + Bindungsrevision + Kontext. Automatisches Fokussieren aktiviert nie. |
| `playback-ui.js` | Overlay-/Moduszustand und Nachbarabfrage; eigentliche bestehende Wiedergabe nur nach bewusst bestätigter Sender-/Medienaktion. Serialisierte/überholbare Zappinganfragen verhindern späten Wechsel zum alten Nachbarn. Video-Lebenszyklus bleibt separat. |
| `logo-loader.js` | `request(key,url,binding,cb)`, `release(binding)`, `clearContext()`, `destroy()`, nur interne Daten. Zähler/Fehlercodes statt URL-Logging. Regeln in Abschnitt 5. |
| `performance-metrics.js` | `begin(phase)`, `end(handle,fixedOutcome,counters)`, `snapshot`, `clear`. Phasen-/Zähler-Positivliste statt beliebiger Records/Exceptions. Keine DB-/Konfigurationsschreiboperation. Regeln in Abschnitt 7. |

Ein neuer Generationstoken invalidiert alle alten Fenster, Seitenanker, Suchantworten
und Vorabladungen. Spielender Deskriptor bleibt davon unabhängig. Benutzerabsicht
während Sync wird vor/nach Commit mit aktueller Revision reconciliert. Keine
Aufweichung von Prepare-Fehlern oder Wiedergabeschutz zugunsten schneller Darstellung.

Xtream-Adapter darf bestehende Sessiondaten einmal kooperativ nach Gruppen/Typen
indizieren; keine wiederholten Vollfilter pro Taste oder zweite vollständige
Recordkopie. Der vorhandene volle Anbieterantwort-/Sessionarray wird dadurch nicht
zu einem Streamingimport. Diese verbleibende RAM-Grenze separat ausweisen.

## 5. Virtualisierung, Abfragen und Logos

Startbudgets (Implementierungsgrenzen für Tests, keine gemessenen TV-Optimalwerte):

- Höchstens **40 Sender-/Medienzeilen und 24 Gruppenzeilen je gemounteter Liste**,
  einschließlich sichtbarem Bereich und Puffer. Bibliothek und Overlays teilen die
  Komponenten; verdeckte Listen lösen ihre Pools oder bleiben innerhalb einer
  globalen Grenze von **80 Eintrags- und 48 Gruppenzeilen**. Feste UI-Controls
  separat zählen; auch detached Altansichten dürfen nicht unbegrenzt anwachsen.
- Datenfenster: maximal drei Seiten à 100 Einträge je aktivem Kontext, insgesamt
  höchstens **600 gecachte Eintragsreferenzen**, **150 Gruppenmetadaten** und 32
  Rücksprunganker. Kein vollständiger Senderarray für Repositorygruppen. LRU und
  Kontext-/Generationsinvalidierung sind Teil der Abnahme, nicht nur Hinweise.
- Ein Demand-Read und höchstens ein Prefetch pro Listencontroller; global höchstens
  zwei gestartete Listenreads. Tastennavigation innerhalb des Puffers braucht keine
  Repositoryabfrage. Bei laufendem Read nur neuesten Bedarf vormerken, keine Queue
  für jede Repeat-Taste; alte Antwort darf keinen neuen Kontext überschreiben.
- Feste Zeilenhöhe und logische Position, Puffer etwa eine zusätzliche Bildschirm-
  höhe ober-/unterhalb, gekappt durch Poollimit. Keyset-Fenster nachführen; Fokus
  vor Recycling des fokussierten Knotens auf gültigen gebundenen Nachfolger setzen.
  Bei unbekannter Suchtrefferzahl keine erfundene Gesamthöhe/-trefferzahl anzeigen.
- Keine unbeschränkte globale Scrollbar mit behauptetem O(1)-Random-Seek planen:
  globale Sequenzen sind innerhalb einer Gruppe nicht lückenlos. Ankerbasiertes
  Fenster, Up/Down und begrenzte Abschnittsschritte sind der Primärpfad. Beliebige
  weite Sprünge benötigen später eigene begrenzte Cursorarbeit und ehrlichen
  Ladezustand, niemals versteckten Vollscan pro Taste.
- Neue Gruppe: Cache prüfen, sonst kleine erste Seite, keine neue aktive Vollprüfung.
  Gruppenmetadaten nur bei Typ-/Generationswechsel neu lesen. Suche zunächst
  150–250 ms entprellen; `input`/IME nicht unterdrücken. Sparse Suchabschnitte mit
  Yield fortsetzen und Fortschritt/Abbruch zulassen; kein „keine Treffer“ vor `done`.

Logos erst nach kurzer stabiler Fensterlage, zuerst sichtbare Zeilen, danach kleiner
Puffer; höchstens **drei eigene parallele Ladevorgänge**, Queue höchstens 40 und
LRU höchstens **64 Logo-Einträge** über Bibliothek und Overlays gemeinsam.
Gleiche Logoquelle zusammenfassen, Fehler für die Sitzung begrenzt negativ cachen,
keine automatischen Endlosschleifen. Gruppenwechsel entfernt nicht mehr benötigte
Queueeinträge; späte Bildereignisse prüfen Kontext und Bindungsrevision.

`Image`/`img` plus `load/error` und bestehende DOM-/Timerfunktionen; kein
`loading="lazy"`, IntersectionObserver, Fetch-Blob-/Canvascache, Service Worker oder
persistenter Bildspeicher als Voraussetzung. Zeilen besitzen feste Logogröße, damit
Bildankunft keine Layoutverschiebung auslöst. Beim Evict Handler/Referenzen lösen,
DOM-Bild bei Recycling entfernen, Fallbackbuchstabe/-symbol sofort verfügbar.

Ein Bildtimeout beweist keinen Netzwerkabbruch. Slot nicht blind freigeben und
unbegrenzt weitere hängende Requests erzeugen: bis Terminalereignis mitrechnen bzw.
bei drei blockierten Slots Nachladen für diese Sitzung aussetzen und Fallbacks
behalten. Browser-HTTP-/Dekodiercache und große Anbieterdateien lassen sich durch
64 Einträge nicht auf eine garantierte Bytezahl begrenzen; RAM/Netzabbruch unbekannt
lassen. Kein Proxy, keine Zugangsdatenlogs und kein Quotaexperiment.

## 6. Zentrale Smart-Remote- und Fokusregeln

Basis: Steuerkreuz 37–40, OK 13 und Zurück 10009; optionale Medienkeys nur über
bestehende defensive Registrierung. Keine Pflicht für Farbtasten/Ziffern, die eine
Smart Remote nicht direkt bietet. Keynamen ergänzen, Keycodes bleiben ausreichend.

| Zone | Pfeile / OK / Zurück |
| --- | --- |
| Hauptnavigation | Links/rechts verschiebt Fokus zwischen Live TV, Filme, Serien; OK bestätigt Bereich; unten geht zur gemerkten gültigen Listenposition. Fokus allein wechselt keinen Bereich. |
| Gruppenliste | Oben/unten bewegt logisch; OK bestätigt Gruppe, speichert bei Live die echte Präferenz; rechts führt zur aktuellen Senderliste. Am oberen Ende ist die Hauptnavigation erreichbar. |
| Sender-/Medienliste | Oben/unten virtualisiert; links zur Gruppenliste; OK spielt den bestätigten Sender im Vollbild bzw. führt die bisherige Film-/Serienaktion aus. Leere Listen lassen Gruppen/Tabs/Einstellungen erreichbar. |
| Vollbild Live | Up/Down vorheriger/nächster Sender nur mit gültigem Anker in ausgewählter Gruppe; OK öffnet Senderoverlay, links Gruppenoverlay. Grenzen ohne Wrap; abweichende neue Gruppe erfordert erst Senderbestätigung. |
| Senderoverlay | Up/Down Fokus, OK bewusst retunen und Overlay schließen; links Gruppenoverlay. Zurück schließt nur oberste Ebene und hält Video unverändert. |
| Gruppenoverlay | Up/Down Fokus; OK bestätigt neue Gruppe und öffnet deren Senderliste, ohne Video neu zu laden. Zurück stellt vorigen Overlay-/Fokuskontext her. |
| Settings/Suche | Modalbesitz hat Vorrang; native Eingabe/IME einschließlich Enter/Backspace erhalten. Zurück schließt oberste Eingabe-/Dialogebene, kein zufälliger Sync-Abbruch. Sync-/Abbruchaktionen bleiben erreichbar. |

Priorität: Dialog/Eingabe → aktives Overlay → Vollbild → Bibliothekszone. Kein
zusätzlicher Video-/DOM-Handler darf dieselbe Bestätigung parallel ausführen.
Medienkeys bleiben explizite Play/Pause/Stop-Aktionen; Overlay öffnen/schließen,
Gruppennavigation und Bibliotheksrückkehr verändern die Videoquelle nicht.

Ein OK-Keydown erfasst semantisches Ziel und dessen Bindung **vor** einer Aktion.
Weitere keydowns derselben Geste und nachlaufende native Clicks werden auch nach
Fokuswechsel/Recycling verworfen. `preventDefault` nur für selbst verarbeitete
Aktionen, keine zweite native Buttonaktivierung; Pointer läuft durch dieselbe
Route. Interne Einzelaktivierung darf nicht vom eigenen Clickguard verschluckt werden.
Keyup beendet die Geste, Click-Nachlauf bleibt begrenzt unterdrückt. Fehlendes/
verspätetes keyup braucht Ruhezeit-/Repeat-Fallback und eine dokumentierte Grenze:
technisch identische Ereignisfolgen sind nicht zuverlässig als neue/alte Geste
unterscheidbar. Kein Versprechen perfekter Entdopplung aller denkbaren TV-Folgen.

Pfeilrepeat weiter zulassen, aber überholte Bewegungsbedarfe bündeln und niemals
als OK interpretieren. Beim Async-Rand fokussierte Zeile behalten und Laden melden;
kein Sprung auf inzwischen anders gebundenen Button. Kein globaler Geometriescan
pro Taste. Layoutmessung nur beim Resize/Zeilenwechsel mit gebündeltem Read.
Fokusziele als Zone + interne Identität/Anker, nicht nur DOM-Referenz, führen.
Deaktivierung, Kontextwechsel und Auto-Hide haben definierten sichtbaren Nachfolger.
Diese internen IDs dürfen wegen möglicher URL-Inhalte nicht in Diagnoseausgaben.

## 7. Getrennte Performanceinstrumentierung

Instrumentierung in Paket A vorbereiten, während B unverändert mitführen und erst
nach gemeinsamer UI-Optimierung in C für Ursachenbewertung verwenden. Keine parallele
Bootstrap-Reparatur oder Startvalidierungsänderung, sonst wäre der Vergleich unklar.

| Messbereich | Start / Ende | Aussage und Einschränkung |
| --- | --- | --- |
| Frühester App-Marker | Erstes ausführbares öffentliches JS vor Appinitialisierung; optional DOM-ready gesondert | TV-App-Launch bis JS liegt außerhalb dieses Markers. Ein bereits angehängter Inspector sieht frühen Start nicht zwingend. Manueller Launchzeitpunkt separat. |
| DB-Öffnung | Vor `indexedDB.open` bis Open-Erfolg/Fehler; Schemaanlage/-prüfung als Unterspan | Native Öffnung nicht mit dem ganzen `repository.init` gleichsetzen. Erfolg erst bei verbindlichem Event/Schemaergebnis, Blocked/Timeout getrennt zählen. |
| Katalogprüfung | Vor aktiver Inhaltsprüfung bis akzeptiertem Paar; Unterspans Einträge, Duplikatchecks, Gruppen, gegebenenfalls Recovery | Gezählt werden Cursorabschnitte, Records, Requests und Outcome, keine Datensätze/IDs. Für `getActive` Wall-Time messen; kein bloßer Metadata-get als Vollprüfung ausgeben. |
| Repositoryabfragen | Aufruf bis Callback, je Methodenklasse; Queuewartezeit des UI-Adapters separat | Gruppenauswahl, Fenster/Suche, Nachbar, Präferenz und Wartung unterscheiden. Transaktionsdauer separat vom gesamten API-Aufruf; native I/O-/CPU-Zerlegung ohne Trace unbekannt. |
| DOM-Rendering | Start Binden/Erzeugen bis Ende gebündeltem Einfügen/Aktualisieren | Pool-/Knoten-/Bildanzahl notieren; kein Paint und keine Bedienbereitschaft nur aufgrund eines angehängten Knotens. |
| Layoutbeobachtung | Nach DOM-Schreiben einmal gebündelte Rechteckmessung; sofern vorhanden anschließende Frame-Callbacks separat | Geometrieprobe kann Style/Layout erzwingen und enthält JS-Overhead. Kein exakter isolierter Browser-Layout-/Paint-Zeitwert. Echte Layout-/Paintanteile nur mit unterstütztem Inspector-Timeline-Nachweis; sonst unbekannt. |
| Bedienbereitschaft | Datenfenster gebunden + sichtbarer gültiger Fokus + aktiver Router; erste erfolgreiche Navigation/OK-Reaktion gesondert | Sichtbare Bereitmarke und Eingabe→Fokus-/Aktionslatenz. Logo-/Streambereitschaft nicht als Vorbedingung. Programmatischer Test ist kein menschlicher TV-Nachweis. |
| Nachlauf | Logoqueue/-dekodierung und Cleanup nach erster nutzbarer Ansicht | Darf nicht heimlich zur Startmessung addiert oder daraus entfernt werden. Überlappungen markieren; Summen verschachtelter Spans sind keine Gesamtzeit. |

Clock: `performance.now()` nur nach Laufzeitprüfung, sonst `Date.now()` mit
Clock-Bezeichnung und Erkennung rückwärts springender Uhr (Messung ungültig, keine
negativen oder auf null schöngerechneten Ergebnisse). Framebeobachtung per
`requestAnimationFrame` nur falls Funktion vorhanden; Timerfallback wird als solcher
beschriftet und nicht als gemessener Paint gewertet. Keine Voraussetzung für User
Timing, Long Tasks, PerformanceObserver oder native RAM-/Quota-APIs.

Kleines beobachtendes Metrics-Interface in Adapter/Repository/IDB-Driver optional
injizieren, standardmäßig minimale Aggregation oder deaktiviert. Hooks dürfen keine
neuen DB-Requests erzeugen, keine laufende IDB-Transaktion durch Timer/Promise
auseinanderziehen und weder Commit, Abort noch Lease-Lebensdauer verändern.
Fehler der Messung beeinflussen kein Produktivergebnis. Vergleich ein/aus prüft
Aufrufzahlen und Outcomes, Overhead separat messen.

Maximal 256 rohe Spans/Ereignisse im RAM plus feste aggregierte Zähler; Run-ID aus
unabhängigem Sitzungszähler, keine Ableitung aus URL/Katalog-/Sender-/Gruppen-ID.
Nur Phasen, Zeiten, feste Fehlercodes, Mengen und unkritische Viewportmaße. Keine
Namen, Suchtexte, URLs, Tokens, rohe Exceptions, Netzwerkantworten oder persistente
Diagnoseaufzeichnung. Benutzer öffnet bei Bedarf eine kompakte Messansicht;
keine Übertragung, keine automatischen CI-Artefakte vom realen TV.

Nach UI-Optimierung: mindestens fünf normale App-Neustarts mit demselben lokalen
Katalog und festem Ablauf, davon Offlinefälle, erster Lauf separat von Wiederholungen.
Inspectorstatus, Netzwerkzustand und Clock notieren; Medienstart nicht in Appstart
vermischen. 1.1.0 hat nur die grobe Beobachtung „15 Sekunden und länger“, keine
instrumentierte Referenz. Deshalb keine erfundene Vorher/Nachher-Aufteilung und
kein Beweis, dass eine gemessene Restdauer exakt dieselbe alte Ursache hat.
Dominante Phase erst aus echten Spans/Trace begründen, sonst Ergebnis „ungeklärt“.
RAM, freie Kapazität und physische DB-Größe bleiben unbekannt, bis eine tatsächlich
unterstützte Methode gesondert nachgewiesen ist.

## 8. Drei zusammenhängende Arbeitspakete

Alle Dateinamen unten bezeichnen **erst später zu ändernde/anzulegende Dateien**.
Dieser Auftrag erstellt nur Dokumente. Wenige Quellpakete bedeuten nicht mehrere
Pflichtinstallationen; gemeinsame reale Abnahme nach grüner Integration.

### P2-A – Messgrundlage, Datenfenster und kompakte Bibliothek

Umfang: Metrics-Hooks ohne Semantikänderung, additive Window-/Neighbor-Lesemethoden,
Repository-/Sessionadapter, VirtualList, horizontale Tabs und vertikale Gruppen/
kompakte Medienlisten ohne Sammelgruppe. Grundfokus nach logischer Position; noch
keine isolierte neue App-Version. Abhängig nur von unverändertem Phase-1-Bestand.

Dateien: `app.js`, `index.html`, `styles.css`, `js/catalog-browser.js`, nötigenfalls
`js/catalog-repository.js`/`js/idb-store.js` ausschließlich für additive Reads/Hooks;
neu `js/list-data.js`, `js/virtual-list.js`, `js/performance-metrics.js`. Passende
Tests/Modelle, ES5-/Struktur-/Privacyvalidatoren und Release-Positivliste erweitern.

Abnahme: bestehenden Katalog ohne Schreiben/Neuimport anzeigen; alle Medien und
Fallbackgruppen erreichbar; kein künstliches „Alle“/Nullgruppen-Gesamtergebnis.
Vorwärts/rückwärts keine Verluste/Duplikate, limit/scanLimit/Cache-/DOM-Budgets aus
Abschnitt 5 eingehalten. Neue Gruppe ohne Vollscan/Vollvalidierung und ohne alle
Sender zu laden. Stale-Generation und schnelle Wechsel dürfen nicht neuere UI
überschreiben. Metriken unterscheiden die Phasen ohne Records/URLs und ohne Änderung
von Transaktionsrequests oder Commitresultaten. Bestehende Phase-1-Tests bleiben grün.

Automatisiert: 2k/10k/50k/100k synthetisch, zusätzlich synthetische 74.799er-Größe;
große Einzelgruppe, viele Gruppen, leere Typen, identische Namen/IDs und Duplikate,
Sparse-Suche, prev/next an Grenzen, Cache-Eviction, 1.000 simulierte Scroll-/Wechsel-
Schritte mit konstanten Pools, Wiederherstellung gespeicherter echter Live-Gruppe.
Vorhandene 212 Fälle beibehalten; UI-Assertions bei geplanter „Alle“-/Pagerentfernung
auf neuen Vertrag umstellen, nicht streichen oder skippen.

### P2-B – Logo-Lebenszyklus, zentrale Remote und Wiedergabe-Overlays

Auf A aufbauen: gemeinsamer Router/Fokusmanager, entkoppelte Wiedergabe-/Gruppenanker,
Viewport-Vollbild, kleine virtuelle Sender-/Gruppen-Overlays und begrenzter Logo-
Scheduler. Bestehende Player-/Xtream-Episodenfunktionen integrieren, kein Decoder-
oder Backendwechsel. Sync/Settings bleiben über dieselbe Aktionsroute erreichbar.

Dateien: `app.js`, `index.html`, `styles.css`; neu `js/remote-controller.js`,
`js/playback-ui.js`, `js/logo-loader.js`; A-Module gezielt anbinden, keine erneute
Storageimplementierung. Tests, Host-Eventmodell, Release-/ES5-/Privacychecks ergänzen.

Abnahme: ein OK genau eine beabsichtigte Aktion im unterscheidbaren Ereignismodell,
Pfeilrepeat ohne Requestflut, sichtbarer Fokus trotz Recycling/deaktivierter Controls,
Settings/Overlay/Back-Reihenfolge eindeutig. Keine unkontrollierte Dauer-Tastensperre.
Kein erneutes Video-`src/load/play` bei Overlay-/Gruppen-/Layoutwechsel oder Sync.
Senderwechsel über Fenstergrenzen ausschließlich innerhalb ausgewählter Gruppe,
Rand ohne Wrap, alte Nachbarantwort kann neuere Wahl nicht überschreiben. Logo-
Parallelität/Queue/LRU und Freigabe sämtlicher Timer/Listener/Zeilenbindungen begrenzt.

Automatisiert mit echten DOM-Handlern: einzelne/gehaltene OKs, native Zusatzclicks,
Fokus-/Bindungswechsel innerhalb einer Geste, fehlendes/spätes keyup, Pointer und
IME; volle Up/Down/OK/Back-Routen. Kein direkter Aktionsfunktionsaufruf als Ersatz.
Wiedergabespies prüfen Quellen-/Load-/Play-/Pause-/Positionsänderungen nur bei
beabsichtigter Wiedergabeaktion. Gruppenwechsel ohne Retune, Beginn/Ende/fehlender
Anker, Katalogwechsel bei offenem Overlay, Film-/Serien-/Episodenregression und
Sync-Abbruch aus Dialog. Logos: Race nach Recycling, Fehler-/Timeout/Circuit-Stop,
keine Quellen außerhalb Sichtfenster/Puffer, gemeinsamer LRU bei zwei Ansichten.

### P2-C – Gemeinsame Integration, Messauswertung und Geräteabnahme

Beide Pakete gemeinsam prüfen, Regressionen korrigieren, neue Module in Release-
Positivliste/HTML/CI nachweisen und **einen integrierten Kandidaten** für spätere
gesondert freigegebene Build-/Installationsaktion vorbereiten. Keine automatische
Version 1.1.1 und kein Build in dieser Planung. Version erst für gemeinsamen
Phase-2-Kandidaten festlegen; App-/Speicheridentitäten unverändert.

Dateien: ergänzende Integrations-/Ressourcenbudgettests, synthetische Benchmarks,
`.github/workflows/validate.yml`, Validatoren, `scripts/prepare-release.js`, README
und zukünftiger Phase-2-Bericht; Produktivkorrekturen nur für nachgewiesene A/B-Fehler.

Automatische Abnahme: gesamte fortgeschriebene 212er-Suite plus neue Fälle, ES5 und
Syntax aller Produktionsmodule, XML/IDs/Privilegien, Struktur, Datenschutz, genaue
Release-Dateiliste und Whitespace. Normaler lokaler Start exakt null Playlistrequests,
vollständige Generation/URL bei allen bisherigen Fehler-/Commitgrenzen; Prefetch und
Logos dürfen keine Playlist-Synchronisierung verstecken. Keine Fixtures aus realen
Einträgen. Tatsächliche Remote-CI gesondert prüfen, Modelle nicht als Browser ausgeben.

Erst nach UI-Integration vorhandene Messspans auswerten: UI-/Gruppen-/Tastenlatenz
von Storage-/Validierungszeit trennen, verbleibende Startursachen mit Evidenz
einordnen oder unbekannt lassen. Keine zusätzliche Startoptimierung oder Bootstrap-
Korrektur in C einschleusen. Spätere Änderung daran benötigt eigenen Auftrag und
Fehlernachweis. Ein schlechtes Messresultat darf nicht durch Weglassen von Arbeit
oder irreführende Definition der Bedienbereitschaft verbessert werden.

## 9. Gemeinsame tatsächliche TV-Abnahme und Abschlusskriterien

Nach separater Freigabe auf Samsung GQ55Q8FNG/Tizen 4.0, Update ohne Deinstallation
über bestehenden 1.1.0-Katalog. Einen erfolgreichen Paket-/Autorencheck durchführen,
keine Zertifikatsänderung oder Datenlöschung. Erneutes `118012` nur als Beobachtung
festhalten; keine bestätigte Ursachenlösung aus dem bisherigen Neustart ableiten.

1. Vorhandener lokaler Katalog bleibt nach Update nutzbar; kein neuer Bootstrap,
   keine automatische Playlist-Synchronisierung. App-Neustart und Offline-Start
   stellen seit 1.3.1 letzte Bereichs-/Gruppen-/Titel-/Serienauswahl ohne Autoplay
   wieder her; ohne gültigen Zustand Live TV/Fallback. Zunächst nur Counts/
   Verhalten, keine privaten Inhalte exportieren.
2. Horizontale Hauptnavigation, vertikale Gruppen, kompakte Listen, alle Einträge
   gruppenbasiert erreichbar, kein Sammelschalter. CSS-Viewport/Breakpoints,
   sichtbare Fokusrechtecke/Scrollenden, lange Texte und Settings auf dem TV prüfen.
3. Lange Listen/mehrere Gruppen zügig durchlaufen: DOM-/Cache-/Read-/Logobudgets
   beobachten, kein anhaltendes Wachstum, keine verlorenen oder doppelten Einträge.
   Medien-/Serien-/Xtreampfad im tatsächlich verfügbaren Umfang separat bestätigen.
4. Smart Remote: Einzel-/gehaltene Pfeile/OK, neue Geste nach Fokuswechsel, Back,
   Eingabe/IME, Modalgrenzen, Paging über virtuelle Fenster; keine Doppelaktionen.
   Native Ereignisfolgen nur begrenzt und ohne Inhaltsdaten beobachten.
5. Live-Sender vollflächig, Up/Down nur in gewählter Gruppe, Randverhalten, Overlay
   auf/zu und Gruppenwechsel ohne Quellenwechsel. Film-/Serienwiedergabe bleibt
   funktional. Fehlender/entfernter Sender braucht bewusste Auswahl, kein Retune.
6. Bewusster Sync bei laufendem Video, Gruppen-/Such-/Fokusänderungen dabei,
   erfolgreicher Generationswechsel sowie sicherer kontrollierter Fehler/Abbruch:
   alter Katalog/URL bleibt vor Commit, nach Commit das passende neue Paar;
   Overlays/Player laufen ohne Sync-bedingten Neustart weiter. Nur synthetischer
   Fehlerendpunkt oder sichere Netzunterbrechung, keine absichtliche Quota-Erschöpfung.
7. Mindestens fünf klar definierte normale Starts und wiederholte Gruppen-/
   Navigationsaktionen messen. Gesamtstart ab manueller Launchmarke und JS-Phasen
   getrennt, Inspectorstatus vermerken. Als anfängliche Zielwerte: Navigation im
   bereits geladenen Fenster ≤100 ms, erste Gruppenansicht ≤500 ms, Overlay aus
   vorhandenem Fenster ≤200 ms (jeweils Median der definierten Gerätewiederholungen).
   Ziele sind **keine gemessenen Ergebnisse oder garantierten Maxima**; verfehlte
   Ziele samt Verteilung/Ausreißern und Ursache dokumentieren. Keine feste neue
   Startzeit versprechen, solange deren bestimmender Anteil unbekannt ist.

Phase-2-Abschluss verlangt funktionierende Zieloberfläche, eingehaltene messbare
Budgets, grüne Host-/CI-Regressionen und dokumentierte reale Remote-/Playback-
Abnahme. Fehlende Geräteevidenz bleibt offen und darf nur mit neuer ausdrücklicher
Risikoentscheidung akzeptiert werden. Frühere Phase-1-Ausnahmen bleiben sichtbar;
sie werden nicht automatisch zu bestandenen oder erneut verpflichtenden Probe-Tests.
Die frühe Startursache darf weiter ungeklärt sein, aber die vorgesehenen Phasen
müssen getrennt beobachtbar sein. Bootstrap-Restfehler bleibt im separaten Backlog.

### Rückrollpunkt und Risiken

Vergleichs-/Rückrollcheckpoint `5e60efe`, mit den ausdrücklich bekannten 1.1.0-
Fehlern. UI-/Moduländerungen zusammen zurücknehmen, Persistenz unverändert lassen;
kein Reset, Schema-Downgrade, Löschen des TV-Bestands oder angenommener WGT-Downgrade.
Ein späterer Forward-Rollback braucht gleiche Identität/Autor und eine passende
höhere Version, gesondert freigegeben. Keine Aktion dieses Auftrags.

Hauptrisiken: native Layoutabweichungen, flexible Videolayer, Bilddekodierkosten und
browserinterner Cache, verzögerte IDB-Antworten, lange Identitätsstrings, fehlende
native Crash-/Quota-/RAM-Nachweise und schwer unterscheidbare Remote-Gesten.
UI-Virtualisierung löst nicht automatisch Startvalidierungs-/Flashkosten oder den
bestehenden Bootstrapkonflikt. Kein falscher Erfolg aus Hostmodellen ableiten.

## 10. Anforderungen und geprüfte Quellen

| Verbindliche Anforderung | Geplanter Nachweis |
| --- | --- |
| 1–3 Klassisch kompakt; horizontale Hauptnavigation; vertikale Gruppen/Sender | A, Abschnitt 3, Geometrie-/TV-Abnahme. |
| 4 „Alle“ entfernen | A; alle Medien-/Session-/Overlaypfade, kein UI-Nullgruppen-Aggregat. |
| 5 Virtuelle Listen / begrenzter DOM | A; Zahlenbudgets und Langlauf-/Recyclingtests. |
| 6 Verzögerte Logos / begrenzter Cache | B; Scheduler-/LRU-/Timeouttests. |
| 7 Effiziente Abfragen / Gruppenwechsel | A; Indexfenster, Read-/Cachegrenzen, keine Vollmaterialisierung. |
| 8–9 Vollbild, gruppeninterner Wechsel, kompakte Overlays | B; Video-/Neighbor-/Grenz-/Overlaytests und TV. |
| 10–11 Zentrale Remote, Fokus, Repeat/Entdopplung | B; tatsächliche Handler und Smart-Remote-Abnahme. |
| 12 Live als Start | A–C; vorhandene Gruppenpräferenz und Null-Playlistrequest-Regression. |
| 13 Kein EPG | Alle Pakete, Scope-/Releaseprüfung. |
| 14 Tizen 4.0 / ES5 | Grammatik, konservative Layout-/APIpfade, Featurefallbacks, TV. |
| 15 Katalog / Phase-1-Verträge erhalten | A–C; gleiche DB-/Recordversion und Identitäten, bestehende Suite, Update ohne Neuimport. |

- [Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): 2018/M56, Grid Level 1 und Featuretabellen. Keine Abhängigkeit von IntersectionObserver oder modernen Timing-/Layout-Erweiterungen; unklare Verfügbarkeit durch konservative Basispfade ersetzen.
- [Samsung Remote Control](https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html): TV-Tasten und Smart-Remote-Kontext; tatsächliche Gerätefolgen bleiben zu prüfen.
- [Samsung Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html): ergänzende Laufzeit-/Timelineanalyse, keine durch verspätetes Anhängen erfundene Startupabdeckung.
- [Phase-1-Implementierungsplan](PHASE-1-IMPLEMENTATION-PLAN.md), [Repositorybericht](PHASE-1-PACKAGE-B-REPORT.md), [Integrationsbericht](PHASE-1-PACKAGE-C-REPORT.md), [D-Review](PHASE-1-PACKAGE-D-REPORT.md): bestehende Verträge und Modellgrenzen.

Dieser Plan und die Quellenprüfung führen keinen Produktivcode, TV-Test, Build,
Commit oder Push aus. Nächster Schritt ist ein gesondert beauftragtes P2-A, nicht
eine stillschweigende Umsetzung während der Dokumentation.
