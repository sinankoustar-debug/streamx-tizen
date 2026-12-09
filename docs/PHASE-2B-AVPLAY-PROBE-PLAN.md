# Phase 2B.1 – StreamX Player Lab: Umsetzung und Geräteprüfplan

Stand: **09.12.2026**. Freigegeben ist ausschließlich die isolierte Probe, nicht
der produktive AVPlay-Wechsel oder Phase 2B.2. Basis StreamX **1.2.1**, Commit
`14574417f7f5bd4cc1280e9546ee48f4f278df29`, Phase-2A-TV-Gesamtmeldung 13/13 laut
[Abnahme](PHASE-2A-TV-ACCEPTANCE.md). Bisherige [Recherche](PHASE-2B-RESEARCH.md),
[Architektur](PHASE-2B-PLAYER-ARCHITECTURE.md) und
[Phasenplan](PHASE-2B-IMPLEMENTATION-PLAN.md) bleiben unverändert erhalten.

Umfang ist die Implementierung der isolierten Probe mit diesem Markdown-Plan.
Kein Build, Signieren, Installieren, TV-/SDB-Zugriff, Commit oder Push in diesem
Auftrag. Die spätere Hardwareentscheidung bleibt ein eigener Freigabeschritt.

## 1. Isolationsgrenze und freigegebene Dateien

Eigene Anwendung **StreamX Player Lab**, Version **1.0.0**, unter
`tests/tizen4-avplay-probe/` (der konkrete Benutzerpfad ersetzt den älteren
Pfadvorschlag `tizen4-playback-probe`). Paket **Sx2bP00001**, App
**Sx2bP00001.PlaybackProbe**, Widget **http://streamx.local/playback-probe**.
Zehn alphanumerische Paketzeichen, exakter App-Prefix, andere Identitäten als
StreamX und IndexedDB-Proben. Andere vorhandene Probe-Manifeste verwenden diese
neue Identität nicht. Die tatsächlich auf dem TV installierten IDs wurden nicht
ausgelesen; vor einer Installation erneut manuell bestätigen.

Die App verwendet **überhaupt keinen persistenten Speichernamespace**. Keine
DB-/localStorage-/sessionStorage-/Dateioperation, kein Zugriff auf den StreamX-
Katalog oder dessen Konfiguration. Nur explizit getrennt bereitgestellte Quellen
im Arbeitsspeicher. Einziger Probeprivileg ist Internet für bewusst gestartete
Medien; kein UnlimitedStorage, DRM, Dateisystem oder altes AVPlay-Privileg.
Produktivmanifeste/-module/-release und Signaturkonfiguration unverändert.

| Datei | Zweck |
| --- | --- |
| `tests/tizen4-avplay-probe/config.xml` | Eigenständige Identität, Samsung-TV-Profil, Tizen 4.0, Internetzugriff |
| `tests/tizen4-avplay-probe/index.html` | AVPlay-Object, HTML5-Fläche, fokussierbare TV-Aktionen, Diagnosen |
| `tests/tizen4-avplay-probe/lab.css` | Transparentes Videofundament, dunkles kompaktes Overlay, 1080-/720-CSS-Größen |
| `tests/tizen4-avplay-probe/sources.js` | Öffentliche leere Liste, ausschließlich kommentiertes fiktives Datenbeispiel |
| `tests/tizen4-avplay-probe/core.js` | Sessionowner, exklusiver Operationskanal, Token-/Timeout-/Stoplogik |
| `tests/tizen4-avplay-probe/engines.js` | AVPlay-/HTML5-Adapter, Einheiten, bereinigte optionale Metadaten |
| `tests/tizen4-avplay-probe/remote.js` | Gemeinsame OK-/Click-Aktivierung, Pfeile, Zurück, Fokus |
| `tests/tizen4-avplay-probe/lab.js` | Verdrahtung, Bedienaktionen, begrenzte Ergebnisdarstellung, Hintergrundstopp |
| `tests/tizen4-avplay-probe/.gitignore` | Zusätzlicher Schutz für private Probe-Konfigurationsnamen und lokale Ausgaben |
| `tests/tizen4-avplay-probe/host.test.js` | Strenges Native-/HTML-/Timer-/DOM-Hostmodell, ohne Streams |
| `tests/tizen4-avplay-probe/scripts/validate.js` | ES5, Identitäten, Datengrammatik, Speicher-/Netzgrenzen, Positivliste |
| `tests/tizen4-avplay-probe/scripts/prepare.js` | Spätere externe Vorbereitung aus acht Dateien, ausschließlich datenförmige private Konfiguration |
| `tests/tizen4-avplay-probe/scripts/check-layout.js` | Optionale installierte Hostbrowser-Geometrie mit synthetischen Diagnosen |
| `tests/tizen4-avplay-probe/README.md` | Datenvertrag, Bedienung, Ressourcen-/Diagnosegrenzen, spätere Gerätefolge |
| `.github/workflows/validate.yml` | Zwei additive CI-Schritte: Probe-Hosttests und ES5/Manifest/XML |
| `docs/PHASE-2B-AVPLAY-PROBE-PLAN.md` | Dieses Dokument |

Es sind **14 neue Probedateien**, ein neues Dokument und eine bestehende
Workflow-Datei. Die vier vorhandenen 2B.0-Dokumente bleiben unversioniert und
unverändert erhalten; `.vscode/` bleibt unberührt. Keine Produktionsdatei geändert.

## 2. Implementierter Vertrag

`core.create({factory, now?, setTimeout?, clearTimeout?})` besitzt genau einen
Adapter. `start('HTML5'|'AVPLAY', source, index, mode4k)` beginnt einen bewussten
Versuch; `source = {url, kind:'live'|'vod', adaptiveMissingResolution?:boolean}`.
URL bleibt unverändert und intern. `play/pause/stop/seek(deltaMs)` akzeptieren
nur passende Zustände; `confirmImage` nimmt feste manuelle Bildbewertungen an;
`snapshot` liefert ausschließlich Diagnosefelder und höchstens 200 Events.
`destroy` verhindert neue Versuche. Keine implizite Wiederverbindung/Fallbacks.

Adaptervertrag: `load(url,options,notify,done)`, `play(done)`, `pause()`,
`seek(positionMs,done)`, `info()`, `close():boolean`, `cancelSafe`. Native
Callbackwerte verlassen diese Grenze nur als Zahlen oder feste Fehlercodes.
`getTotalTrackInfo/getCurrentStreamInfo` werden optional und zustandsabhängig
abgefragt; Track-JSON und unbekannte Codecstrings bleiben privat/UNKNOWN.
Keine Tizen-10-Methoden `getCodecInfo/getVideoSize`.

Zustände/Op-Tokens sind vom nativen AVPlay-State getrennt. Höchstens eine offene
Operation und ein Watchdog; keine angehäufte Eingabewarteschlange. Stop gewinnt
logisch, aber beendet keine native async Operation allein durch eine JS-Variable.
Während offenem Prepare/Seek blockieren Metadatenreads, Pause, zweiter Seek und
neue Starts. Nach Timeout bleibt Eigentum **BLOCKED**, bis ein nativer Callback
eintrifft und Close plus NONE geprüft werden kann. Exception beim Cleanup behält
ebenfalls Eigentum. Verspätete Callbacks alter Session/Operation/Watchdogs und
Play-Promiserejections dürfen nicht die aktuelle Engine verändern.

Prepare 20 s, Seek 8 s, kein Zeitfortschritt bei Play 15 s sind **Probewerte**, keine
Geräteoptimierung. Pausierte Medien lösen keinen Fortschrittstimeout aus. Ein
Stall ohne offene native Operation kann sicher zur Close-Prüfung übergehen;
offene Operationen niemals durch Timer als frei deklarieren. Für unbestätigt
hängende Freigabe gibt es bewusst keinen erfundenen Force-Cancel-Befehl.

HTML5 verwendet ein neues Videoelement pro Versuch und entfernt alte Listener,
Pause/Quelle/Load vor Enginewechsel. Erst `paused === true`, `readyState === 0`
und entfernter `src` geben den Wechsel frei; Abweichung bleibt BLOCKED.
UI-Aktionen erzeugen keine zweite Engine.
Quell-/Engineauswahl ändern nur den nächsten Versuch; Start während Busy wird
protokolliert abgelehnt. Overlaywechsel erzeugt weder Open, Play noch Pause.
Sichtbarkeit/Verlassen fordert Stop an; Rückkehr startet nicht automatisch neu.

## 3. Diagnose und Kompatibilitätsbeleg

Grundlagen am 09.12.2026 erneut geprüft:
[AVPlay-Referenz](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html),
[Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html).
Vertiefende 2018-/Codec-/Versionsbelege stehen in Research §4. Kein fremder
Playercode oder zusätzliche Abhängigkeit übernommen.

| Messung | Bedeutung / Grenze |
| --- | --- |
| Run-ID, Engine, S1…S50, Zustand, Laufzeit | RAM, generisch, unabhängig von Quelle/Anbieteridentität; abgeschlossener Lauf friert Laufdauer ein |
| Preparezeit | HTML5 loadedmetadata versus AVPlay-Prepare-Callback; engineeigene Meilensteine, kein gleicher First Frame |
| Playing-Ereigniszeit | HTML5 optional; für AVPlay ohne belegtes passendes Event ausdrücklich unbekannt |
| Erster positiver Zeitfortschritt | Numerischer Playbackhinweis, kein Videonachweis und keine gesamte App-Startzeit |
| Bufferstart/-ende/-prozent | Engineereignisse, nicht automatisch Bild/PASS |
| Tracks, Codec, Auflösung, Dauer, aktuelle Zeit | Feature-/State-geprüft; bekannte Codecpositivliste, Zahlen und max. 32 Tracks; unbekannte Felder bleiben unbekannt |
| Fehler | Fester Phasencode plus nur bekannte native Fehlernamen; keine rohe Exception, URL oder Trackdaten |
| Bild | Ausschließlich manuell VIDEO_CONFIRMED / AUDIO_ONLY / NO_IMAGE; Standard UNKNOWN |
| RAM, freie Kapazität, native Decoderbytes, tatsächlicher First Frame | **Unbekannt**, kein Messweg erfunden |

AVPlay-Displayrechteck 1920×1080 auch bei CSS-720p; eigene absolute Flächen und
Overlay, keine Grid-/Flexgap-Voraussetzung. ES5-Grammatik in allen fünf
Runtime-Skripten. Systemskript statt Shim. HTML5 prüft Promise-Rückgabe optional;
Promise, Worker, Streams, MSE und moderne Diagnose-APIs sind keine Voraussetzung.

`SET_MODE_4K` standardmäßig **nicht gesetzt**. Experiment nur über expliziten
Knopf **und** externe Voraussetzung `adaptiveMissingResolution:true`: adaptive
Manifestquelle ohne vollständige Auflösungsangaben. Property wird vor Prepare
in IDLE gesetzt. Keine automatische Ableitung aus „4K“ oder Audio-only und kein
Tizen-5-Alternativparameter. Nach erfolgreichem TRUE erfolgt beim nächsten
AVPlay-Basisversuch ein explizites FALSE in IDLE; Close-Reset wird nicht angenommen.
Transport/Defaultpuffer ansonsten unverändert.

Bedienung über Pfeile/OK/Zurück; zentrale Zielerfassung, Repeat-/Trailing-Click-
Schutz auch nach Fokuswechsel, echter Pointerpfad, 900-ms-Ruhefallback bei fehlendem
keyup. Ununterscheidbare Folgen und unbekannte reale TV-Eventfolge bleiben im
README ausdrücklich beschrieben. Fokusaktionen selbst starten kein Medium.

## 4. Geplante Gerätefolge und Abnahme je Prüffall

**Alle folgenden Gerätefälle sind noch NICHT GETESTET.** Ein späterer Auftrag
muss Paketvorbereitung, bestehendes Signaturprofil und Installation freigeben.
Keine Zertifikate neu erstellen; Probe ersetzt StreamX nicht.

| ID | Durchführung | Abnahmekriterium / Fehlernachweis |
| --- | --- | --- |
| G01 Identität/Isolation | App-/Package-/Widgetwerte und Dateien vor Installation; StreamX vorher/nachher manuell verwenden | Separate Installation; StreamX/Katalog unverändert bedienbar. Keine automatische DB-/Konfigurationsprüfung. Isolation nach späterer Deinstallation bleibt separater offener Test. |
| G02 Umgebung | Q8FN-Modell/Firmware, CSS-Auflösung, Quelle als S-Nummer, Netz/Inspector notieren | Tatsächliche Bedingungen, keine Übernahme historischer Firmware als neue Messung |
| G03 leere Konfiguration | Probe ohne Quellen öffnen | Kein Medienrequest, beide Engines inaktiv, Hinweis statt Absturz |
| G04 Positivkontrollen | SD/HD/FHD und geeignetes 4K jeweils HTML5→Stop→AVPlay, je mindestens drei Versuche | Gleichbleibende Quelle; sichtbares Bild UND Ton manuell bestätigt; Zeitpunkte getrennt. Fehlende Klasse nicht getestet. |
| G05 Problemquellen | Audio-only-4K und bisher nicht öffnende Quelle mit beiden Engines | Ergebnisvergleich ohne pauschale Reparaturbehauptung; Enginefehler, nur Ton und Bildfehler getrennt |
| G06 VOD | Film/Episode: Pause, Play, Seek ±15 s, Pause→Seek, kurzes/unklares Medium, Endnähe | Geeignete Seeks bestätigt, manuelle Pause erhalten, Endpunktbegrenzung; Live/lineare Movie-Quelle nicht als timeshiftfähig behaupten |
| G07 Wiederholungen | Mindestens zehn bewusste Wiederholungen/Wechsel derselben Quelle | Alter Decoder/Audio beendet vor neuem Start, kein doppeltes Audio oder verdeckte zweite Session |
| G08 Race/Stop | Stop/Zurück/Wechsel während Prepare und Seek, späte Rückmeldung | Kein spätes Play; offene Operation hält Sperre. Timeout/BLOCKED ist ehrliches Ergebnis; Freigabe erst nach Callback und geprüftem NONE. Reale native Freigabe separat hören/sehen/beobachten. |
| G09 Buffer/Fehler | Sichere Netzunterbrechung nur nach Freigabe, ungültige getrennte Testquelle, längerer Stall | Feste bereinigte Fehler, keine Retry-Schleife, kein Buffer-Completion-Videopass |
| G10 Remote | Einzel-/gehaltenes OK, schneller Fokuswechsel, neuer OK, Back, Overlay an/aus, Maus optional | Genau eine unterscheidbare Aktivierung; Navigation erreichbar; Overlay verändert laufende Session nicht |
| G11 Videoebene | 1080-/720-CSS soweit real möglich, Overlay auf/zu, verschiedene Seitenverhältnisse | Normierte volle native Fläche, lesbares Overlay, kein ungewollter Rahmen/Clipping, tatsächliches Bild manuell bestätigen |
| G12 Hintergrund | Home/Wechsel/Zurück während Play/Pause/Prepare/Seek | Logischer Stop, kein automatisches Wiederöffnen; unbekannte native Abbruchwirkung nicht als bestanden markieren |
| G13 4K-Option | Nur belegte adaptive Metadatenlücke: gleiche Quelle ohne/mit Option | Bewusster IDLE-Vergleich, Ergebnis dokumentiert, keine generelle UHD-/HDR-Zusage |

Protokoll je Fall: Datum, Gerät/Firmware, Source-S-Nummer, Engine, Run-ID, Option,
Prepare/Progress/Playingzeiten, Bild-/Tonbeurteilung, Fehler, Zustand und physische
Freigabebeobachtung. Keine Adressen, Credentials, Streamnamen oder Rohmetadaten.
Ungeeignete Quellen/fehlende Testbedingungen bedeuten **NICHT GETESTET**;
fehlender Beleg **NICHT NACHGEWIESEN**, nicht PASS. Keine Speichererschöpfung.

## 5. Hostvalidierung dieses Implementierungsauftrags

Windows/PowerShell 5.1, vorhandenes Node **v26.14.0**, Python **3.15.2**, installierter
Edge. Keine Software installiert und keine Sicherheitsrichtlinie geändert.

| Prüfung | Ergebnis |
| --- | --- |
| Unveränderte vollständige Bestandssuite | **364/364 PASS**, 0 Fehler/Skips/Abbrüche, **192760.9847 ms** |
| Neue Probe-Hosttests | **45/45 PASS**, **453.1867 ms** im abschließenden Lauf; Runtime-/Remote-/UI-Module direkt getestet |
| JavaScript-Syntax | **45/45 PASS** öffentliche bestehende und neue JS-Dateien; private Konfiguration ausgeschlossen |
| ES5 | **12/12** Produktionsmodule unverändert PASS; **5/5** neue Runtime-Skripte PASS |
| Probeidentitäten/Schema der Quellen/Modulfolge/Isolationsscan | PASS; acht freigegebene Probe-Quelldateien; öffentliche Quellenliste leer |
| XML / Python-Struktur | Probe-XML nativ geparst PASS; vorhandener Python-Projektvalidator PASS |
| Offline-Struktur / Datenschutz / Produktiv-Release-Positivliste | PASS; weiterhin 15 öffentliche Produktionsdateien + privater Slot, keine private Datei gelesen |
| Drei bestehende synthetische Benchmarks | Alle Exit 0; Host-Smokechecks parallel, keine vergleichbaren neuen TV-/Performanceaussagen abgeleitet |
| Hostbrowser-Geometrie mit synthetischen Tracks | **1920×1080 und 1280×720 PASS**, 16 Panelaktionen sichtbar, kein Bodyüberlauf; initial gefundenes 720p-Protokollclipping korrigiert und erneut bestanden |
| Whitespace / Bestandsschutz | `git diff --check` sowie neue Dateien direkt geprüft; Produktivcode/-manifest und vorhandene Dokumente unverändert |
| Remote-CI / echte Medien / WGT / TV | **NICHT AUSGEFÜHRT**; Workflow nur erweitert, kein Commit/Push und kein Paket |

Der normale Node-Teststart war zunächst durch `spawn EPERM` in der Prozess-Sandbox
nicht ausführbar. Die autorisierten lokalen Tests wurden anschließend mit
erlaubtem Prozessstart erfolgreich ausgeführt. Kein übersprungener Test als PASS.

Abgedeckt sind Busy-/State-Verstöße im strengen nativen Modell, asynchrones
Prepare, Fehler/Timeout/Spätantworten, Tokenbesitz, Stop/Destroy, exklusiver
Enginewechsel, Seek/Pause/Einheiten, Medienfehler/Play-Promiserejections,
Cleanupfehler, Stall ohne Retry, Datenschutz, Trackgrenzen, Run-ID, Remote-
Repeats/native Clicks/Fokuswechsel/fehlendes keyup und tatsächliche UI-Handler.
Die Native-Fakes weisen API-Aufrufe während offener Operation ausdrücklich
zurück. Weder diese Modelle noch modernes Edge beweisen Decoder, M56-Verhalten,
TLS/Redirects/Provider, echtes Audio/Video, native Plane oder Crash-Recovery.

## 6. Offene Risiken und Stopp

Physische Freigabe von AVPlay, tatsächliche TV-Eventfolge, Bild-/Codecunterstützung,
Video-/Weblayer und geeignete Timeouts bleiben ungeprüft. `close` + NONE ist ein
API-Indiz, noch kein Nachweis geschlossener Decoder-/Netzverbindungen. Hängende
native Operation kann einen kontrollierten App-Neustart durch den Bediener
erfordern; die Probe startet deshalb niemals eine zweite Engine als Ausweg.
Keine Trackauswahl-/DRM-/Resume-/Timeshift-Implementierung, kein produktiver
Fallback und keine Startupoptimierung. Die gemeldeten **23 s** bleiben ungeklärt.

Nächster Schritt: gemeinsame Prüfung der Probe und getrennt bereitgestellter
Quellen, danach ausdrücklich freigegebene isolierte Paketvorbereitung und
Hardwaretest. Erst dessen Auswertung entscheidet über **2B.2**. StreamX-
Rückroll-/Bestandspunkt bleibt **1457441**, Daten und Phase-2A-Korrekturen bleiben
unangetastet. Nach Abschluss dieser Implementierung stoppen.
