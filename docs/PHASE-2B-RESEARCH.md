# Phase 2B.0 – Playback Research

Stand: 09.12.2026. **Recherche und Quellanalyse, keine Implementierung.**
StreamX-Ausgangspunkt: `14574417f7f5bd4cc1280e9546ee48f4f278df29`, Version 1.2.1.
Die [13/13-TV-Gesamtmeldung](PHASE-2A-TV-ACCEPTANCE.md) ist Gerätefeedback des
Projektinhabers. Alle folgenden Bewertungen unterscheiden Quellbefund,
Herstellerdokumentation, fremden Reviewbericht, Hypothese und eigenen Entwurf.
Keine externen Programme ausgeführt oder Streams abgerufen; keine privaten
Konfigurationen/Playlists gelesen, kein fremder Code oder Asset übernommen.

## 1. Reproduzierbare externe Referenz

Untersucht: [bsogulcan/another-iptv-player](https://github.com/bsogulcan/another-iptv-player).

| Snapshot | Fester Bezug |
| --- | --- |
| Aktueller `main` beim Abruf | **`b4afb35269ffa1758a9aa1784f76cfd76e7d156f`**, Commitdatum 07.12.2026, `Website: drop the no-ads claims now that the free iOS app shows ads`. [Commit](https://github.com/bsogulcan/another-iptv-player/commit/b4afb35269ffa1758a9aa1784f76cfd76e7d156f). |
| Tizen-Port im selben Snapshot | Paketversion **0.1.0**, `apps/tizen/`, Browserziel Chrome 56 laut `.browserslistrc`. Das ist ein erklärtes Ziel, kein von uns durchgeführter Gerätetest. |
| Einführung des Tizen-Adapters | Dateihistorie führt auf **`b1f29eb6447d521b3dffa8cd876ebe49935204cb`**, 21.07.2026, `feat(tizen): add Samsung Tizen TV app`. [Commit](https://github.com/bsogulcan/another-iptv-player/commit/b1f29eb6447d521b3dffa8cd876ebe49935204cb). Für den Adapter lieferte die abgefragte Pfadhistorie einen Commit. |
| Historische Flutter-Version | Release **v1.3.0**, Commit **`cb1d94e9d12a4caf7b0da5a084bec8c56756a087`**, 30.11.2025, `fix: flutter upgrade`. [Commit](https://github.com/bsogulcan/another-iptv-player/commit/cb1d94e9d12a4caf7b0da5a084bec8c56756a087). Historische Pfade liegen dort unter `lib/`, nicht `apps/flutter/lib/`. |

Die rekursive aktuelle GitHub-Baumantwort enthielt 2057 Einträge und war nicht
abgeschnitten. Gelesen wurden gezielt Player-, Transport-, UI-, Lizenz- und
Reviewquellen, nicht sämtliche Plattformdateien. Kein vollständiger Build, Audit
aller Abhängigkeiten oder Testlauf des Referenzprojekts. Referenzen unten sind
auf den Snapshot gepinnt; reine Issue-/PR-Aussagen sind gesondert bezeichnet.
Der Connector bot die Tags-Sammlung nicht an; Release-/Commit-Endpunkte lösten
v1.3.0 eindeutig auf. Es wurde deshalb kein Tag-SHA geraten.

## 2. Aktuelle Architekturen: Plattformen getrennt bewerten

| Quelle im aktuellen Snapshot | Beobachtung | Nutzbares Konzept / Grenze |
| --- | --- | --- |
| [PlayerPort.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/PlayerPort.ts#L11) | Einheitliche Quelle, Millisekunden, Events, Tracks, Mount/Open/Play/Pause/Stop/Seek/Suspend/Restore/Destroy. | Trennung Engine/UI übernehmen **als neu zu schreibenden ES5-Vertrag**. TypeScript, Promises, Map/Set und generische Typen nicht kopieren. |
| [playerFactory.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/playerFactory.ts#L6), [platform.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/env/platform.ts#L5) | Wahl nach Vorhandensein von `webapis.avplay`; sonst HTML5. | **Verfügbarkeitswahl, kein nachgewiesener Laufzeit-Fallback** nach einem AVPlay-Fehler. Vorhandensein allein beweist weder Codec- noch Streamunterstützung. |
| [AVPlayAdapter.ts:55](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/AVPlayAdapter.ts#L55) | Vorheriges Close, neue Quelle, Listener, asynchrones Prepare, optionaler Resume-Seek und Play; ein Object als Fläche. | Lebenszyklus und Ereignisübersetzung sind relevante Referenz. Im gelesenen Adapter fehlen jedoch Sessiongeneration, Prepare-Watchdog und explizite Serialisierung überlappender Opens/Seeks. Das ist eine statische Robustheitslücke, kein hier reproduzierter TV-Fehler. |
| [Html5VideoAdapter.ts:62](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/Html5VideoAdapter.ts#L62) | HTML5; `.m3u8` nutzt hls.js nur im DEV-Zweig; Tracks leer, Auswahl ohne Funktion. | Entwicklungsfallback nicht mit einer auf 2018 geprüften Produktionsfallback-Engine verwechseln. Der tatsächliche gebaute Bundleinhalt wurde nicht geprüft; Kommentar „tree-shaken“ ist kein Artefaktnachweis. |
| [PlayerScreen.tsx:379](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/ui/screens/PlayerScreen.tsx#L379), [:433](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/ui/screens/PlayerScreen.tsx#L433) | Ein Player pro Mount; Quellenwechsel verwenden ihn weiter. Sichtbarkeit löst Suspend/Restore aus; Cleanup entfernt Listener/Timer und zerstört Player. `openIndex` wartet zuerst auf Historie/DB/Resume. | Eigentümer der Session explizit halten; Persistenz soll in StreamX einen Start nicht blockieren. Im gezeigten async Öffnungspfad kein Generationstest nach jedem Await. Deshalb kein Vorbild für ungeprüfte Überlappungen oder Menü-Unmount. |
| [Android MPVPlayer.kt](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/android/app/src/main/java/dev/android/anotheriptvplayer/player/MPVPlayer.kt#L131) | Native libmpv-Aufrufe auf einzelnem Executor, Watchdog; getrennte Live-/VOD-Cacheprofile, Netzwerkoptionen. | Serialisierung und differenzierte Policies sind übertragbar. JNI, Threads, MediaCodec und mpv-Optionen sind **keine AVPlay-/Browser-APIs**. |
| [iOS VideoPlayerController.swift:134](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/ios/another-iptv-player/Networking/VideoPlayerController.swift#L134), [KSPlayerEngine.swift](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/ios/another-iptv-player/PlayerCore/KSPlayerEngine.swift#L19) | Aktueller iOS-Pfad verwendet KSPlayerEngine, mit eigenen Seek-/Load-/Recoveryzuständen und AirPlay-Folgelogik. | Die allgemeine README-Angabe „mpv“ beschreibt nicht jede aktuelle Plattform. Kein AirPlay-/Remux-/Softwaredecoder-Port nach StreamX. |

### Transport, Buffering, Retry und Timeout

Der Tizen-[Adapter](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/AVPlayAdapter.ts#L73)
setzt UHD immer versuchsweise und reicht ausschließlich User-Agent und Cookie
über native Eigenschaften weiter. Seine Quellinterface-„headers“ bedeuten **nicht**
Unterstützung beliebiger HTTP-Header. Der HTML5-Pfad nutzt sie gar nicht.
URL-Suffix-Erkennung im Entwicklungsfallback beweist keinen echten Container.
[PlaybackUrlBuilder.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/api/playbackUrlBuilder.ts#L45)
erzeugt Xtream-Live-/Movie-/Series-Adressen mit unterschiedlichen Pfaden; dies
ist ein Providervertrag, keine allgemeine Streamreparatur.

Der Tizen-Adapter meldet Bufferereignisse, implementiert aber selbst keine
explizite begrenzte Wiederverbindung, keine sichere Prepare-Unterbrechung und
keinen Fehler-zu-anderer-Engine-Pfad. Seine [HTTP-Helfer](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/api/http.ts#L61)
gehören zu Katalog-/API-Requests: 15-s-Promise-Race und ein weiterer Versuch.
Der unterlegene Fetch wird nicht physisch beendet; Timeouttexte enthalten die URL.
**Nicht in StreamX übernehmen:** weder API-Retry mit Medien-Recovery verwechseln
noch URL-haltige Exceptions oder rohe nativen Fehler in Logs/UI übernehmen.
Auch die Kommentarannahme, `<access>` hebe pauschal CORS auf, ist kein geprüfter
Netzwerkvertrag für jede Firmware/Pipeline; im Probeversuch getrennt untersuchen.

Android hat im [mpv-Pfad](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/android/app/src/main/java/dev/android/anotheriptvplayer/player/MPVPlayer.kt#L516)
andere Timer/Cache-/Transportknöpfe. Deren Werte sind weder Messwerte für Q8FN noch
Parameter, die man an AVPlay gleichnamig durchreichen könnte.

### Filmposition, Seek, Tracks und Untertitel

[PlayerScreen.tsx:255](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/ui/screens/PlayerScreen.tsx#L255)
bündelt Seek-Eingaben mit einem verzögerten Commit; sichtbare Zeit wird auf ganze
Sekunden begrenzt und bei verdeckter Steuerung nicht ständig gerendert.
[seekAcceleration.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/seekAcceleration.ts)
trennt die reine Eingabeentscheidung vom Player. Das ist ein gutes Test-/UI-Konzept,
aber keine Grundlage für gleichzeitige native Seeks.
[watchHistoryRepo.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/data/watchHistoryRepo.ts#L72)
und der 5-s-Timer in PlayerScreen trennen Resume von der Engine. StreamX bekommt
dadurch **jetzt keine** neue Datenbank oder Resume-Migration; Persistenz gehört zu 2D.

[AVPlayAdapter.ts:197](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/AVPlayAdapter.ts#L197)
liest optionale Trackmetadaten defensiv.
[trackPreferences.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/trackPreferences.ts#L59)
bevorzugt Sprachen statt dauerhaft fremder Trackindizes;
[subtitleText.ts](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/src/player/subtitleText.ts)
reduziert Cue-Markup. Einzelne Kommentare/Tracktypen sind trotzdem weitergehend
als die Samsung-Zusagen unten. Für StreamX nur optionale Fähigkeiten, sichere
Textausgabe und dokumentierte zulässige Zustände planen.

## 3. Historischer Flutter-Pfad und technische Reviews

Alle Flutter-Links dieses Abschnitts gehören zu **v1.3.0 / cb1d94e**:

- [pubspec.yaml](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/pubspec.yaml#L17): media_kit, media_kit_video und native Medienlibs; Git-Abhängigkeiten zeigen auf `main`. Das ist keine unveränderliche Versionspinningstrategie; die tatsächlich gebauten Transitiven sind hier nicht als vollständiger SBOM auditiert.
- [player_widget.dart:85](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/widgets/player_widget.dart#L85): media_kit-Player und VideoController, Streams für Zustand/Tracks/Position; Dispose räumt Player und benannte Subscriptions/Timer auf. [:281](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/widgets/player_widget.dart#L281) öffnet Live nach Netzwerk-Rückkehr erneut, [:448](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/widgets/player_widget.dart#L448) auch nach Completion. Daraus kein begrenztes gemeinsames Retrybudget ableiten.
- [player_error_handler.dart](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/utils/player_error_handler.dart): bis fünf Fehler-Retries mit exponentiellem Backoff, abhängig von Fehlertext. Timer wird beim Reset verworfen; Fehlertexte werden ausgegeben. Konzept „begrenzt + Backoff“ nutzbar, Textmatching, Rohlogs und zusätzliche Reopen-Schleifen nicht übernehmen.
- [player_state.dart](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/services/player_state.dart) hält globale veränderliche Player-/Queue-/Track-/UI-Werte; [video_widget.dart](https://github.com/bsogulcan/another-iptv-player/blob/cb1d94e9d12a4caf7b0da5a084bec8c56756a087/lib/widgets/video_widget.dart) bindet Mediensteuerung/Gesten an die Plattformbibliothek. Keine direkt nutzbare ES5- oder AVPlay-Implementierung.

| Weitere Quelle | Beleg / zulässige Schlussfolgerung |
| --- | --- |
| [PR #62](https://github.com/bsogulcan/another-iptv-player/pull/62), gemergt als `75f48914a950c59db2955b84bd06d54c94404634` | Meldet iOS-Pause beim Vollbildwechsel und manuellen Lifecycle-/Observer-Fix. Plattformwechsel können versteckte Playeraktionen auslösen; kein Nachweis dieses iOS-Fehlers auf Tizen. |
| [PR #86](https://github.com/bsogulcan/another-iptv-player/pull/86) | Vorschlag 750-ms-HTTP-Timeout wegen blockierender Bildworker; **geschlossen, nicht gemergt**. Kein bewährter Medien-Timeout und kein Beweis, dass StreamX wegen Logos 23 s braucht. |
| [iOS-Stabilitätsreview vom 22.07.2026](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/ios-ksplayer-stability-review.md#L7) | Projektinternes Review beschreibt flagbasierte Handover-Races, alte Callbacks, Fehler-vs-EOF-Verwechslung und einen verlorenen Player während Prepare. Das sind Aussagen dieses Reports über dessen untersuchten iOS-Stand, keine hier unabhängig reproduzierten Befunde oder unverändert aktuelle Mängelliste. Ableitung für unseren Entwurf: explizite Zustände/Owner, terminale Ereignisse unterscheiden, Fehler nicht als Erfolg behandeln. |

## 4. Offizielle Samsung-Basis für 2018

Herstellerseiten am 09.12.2026 abgerufen; aktuelle API-Seiten enthalten auch neue
Generationen. **Neu auf der Webseite bedeutet nicht verfügbar auf Tizen 4.0.**

- [Modellgruppen](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html) führen QNQ8F in 18TV_PREMIUM/Tizen 4.0; die regionale Q8FN-Zuordnung ist anhand tatsächlichem Modell/Firmware im Probeprotokoll zu bestätigen. [Web-Engine-Tabelle](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html) ist die Basis für 2018/M56. Kein Syntax-/Framework-Port als Kompatibilitätsnachweis.
- [2018-Videospezifikation](https://developer.samsung.com/smarttv/develop/specifications/media-specifications/2018-tv-video-specifications.html): H.264 UHD Level 5.1, HEVC Main10 mit container-/profilabhängigen Grenzen; HEVC nur MKV/MP4/TS. MSE ist dort auf FHD begrenzt, DTS auf 2018 nicht unterstützt. Beschädigte Container/Indizes und Grenzüberschreitungen können Wiedergabe/Seek stören. Diese Tabelle ist keine Zusage für jede „4K“-Senderbezeichnung. Eine MSE-/hls.js-Nachrüstung löst deshalb nicht allgemein UHD-Probleme.
- [AVPlay-Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html): Systembibliothek `$WEBAPIS/webapis/webapis.js`, Object-Fläche `application/avplayer`; kein zusätzliches altes `avplay`-Privileg seit 2015. Displayrechteck benutzt **1920×1080-Koordinaten**, unabhängig vom CSS-Viewport. Async Prepare vermeidet den synchronen Prepare-Block. Unser externer Adaptervergleich muss daher seine `innerWidth/innerHeight`-Übernahme bei 720p kritisch sehen.
- [Adaptive Streaming](https://developer.samsung.com/smarttv/develop/guides/multimedia/adaptive-streaming.html): native HLS/DASH/Smooth-Pfade unterscheiden; Auflösungsmetadaten der Manifestvarianten sind wichtig. DVR-Seek erfordert serverseitige Segmente; in StreamX kein neues Timeshift planen. Keine 8K-/CMAF-Angaben neuerer Geräte ungeprüft auf 2018 übertragen. [UHD-Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/4k-8k-uhd-video.html): Panelunterstützung und tatsächliche Formatunterstützung sind getrennte Voraussetzungen.

### API-Fallen, die der neue Entwurf ausdrücklich vermeiden muss

Die folgenden Einschränkungen stammen aus der [AVPlay-Referenz](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html), insbesondere den Abschnitten `setStreamingProperty`, `seekTo`, `setSelectTrack`, `setTimeoutForBuffering` und `getCodecInfo`:

| Prüfpunkt | Dokumentierter Kern / Entwurfsfolge |
| --- | --- |
| Versionsgrenze | `getCodecInfo()` und `getVideoSize()` erst **10.0**, für TV lokal beschränkt: keine Tizen-4.0-Pflichtdiagnose. |
| Netzwerk/UHD | `USER_AGENT`/`COOKIE` in IDLE; `SET_MODE_4K` bedingt für unvollständige Auflösungsmetadaten, keine allgemeine HDR-Heilung. |
| Native Serialisierung | Während async Seek andere API-Aufrufe bis Callback sperren. |
| Tracks | AUDIO in PLAYING; PAUSED nur TEXT, READY-Ausnahme Smooth. DASH-AUDIO erst 5.0; DASH-TEXT nicht unterstützt. Keine VIDEO-Trackauswahl zusagen. |
| Buffering | `setTimeoutForBuffering` kann Completion trotz unvollständigem Puffer auslösen; kein First-Frame-Beweis. Sekundenpuffer mindestens vier Sekunden. |

[Multimedia-FAQ](https://developer.samsung.com/smarttv/develop/faq/multimedia.html)
nennt problematische Seek-Endpunkte 0/Ende und Verbindungs-/Zertifikatsursachen.
[Untertitel-Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/subtitles.html)
beschreibt native interne/externe Untertitel und absolute lokale Pfade für externe
Dateien. Der externe Port-Kommentar „AVPlay rendert nicht selbst“ darf daraus
nicht als allgemeines Gesetz übernommen werden. Nur ein bewusst gewählter
Darstellungspfad; keine neuen Download-/Filesystemprivilegien in 2B.
[Multitasking](https://developer.samsung.com/smarttv/develop/guides/fundamentals/multitasking.html)
belegt Sichtbarkeitsereignisse; App-Hintergrund ist vom internen Menüwechsel zu
trennen. [Security-FAQ](https://developer.samsung.com/smarttv/develop/faq/security.html)
ist ergänzende TLS-/Netzwerkreferenz, keine Erlaubnis zu Zertifikatsprüfung-Bypass.

## 5. StreamX: nachgewiesene Quellen und offene Ursachen

| Befund am festen StreamX-Commit | Bewertung und nächster Nachweis |
| --- | --- |
| [app.js:171](../app.js#L171) setzt direkt `video.src`, ruft `play()` und zeigt generischen Promisefehler; [:399](../app.js#L399) generischen Mediafehlerdialog. Kein AVPlay, kein Enginevertrag, keine Buffer-/Prepare-Recovery mit Sessionzuordnung. | Konkrete Architekturlücke. Erklärt nicht allein jeden nicht funktionierenden Sender. Engine-/Transportvergleich mit demselben erlaubten Testinhalt erforderlich. |
| [index.html:37](../index.html#L37) Video ohne native Controls; [playback-ui.js:78](../js/playback-ui.js#L78) kennt Play/Pause, ±15-s-Seek und kurze Info. Keine dauerhafte Timeline, keine Trackauswahl. | Fehlende Filmsteuerung ist im Quellcode nachvollziehbar. „Seek fehlt vollständig“ wäre falsch; aktuelle Fernbedienungs-Seekfunktion und fehlende Timeline unterscheiden. |
| [playback-ui.js:54](../js/playback-ui.js#L54) setzt bei Back `fullscreen=false`; Video bleibt bestehen. [app.js:162](../app.js#L162) kehrt zur Liste zurück, [:171](../app.js#L171) spielt jede neue Aktivierung erneut. Kein „aktive Sitzung zeigen“-Befehl. | Konkreter Integrationsmangel für 2C, kein Grund, während 2B.0 den Player neu zu schreiben. |
| [styles.css:29](../styles.css#L29) `button:focus,input:focus,video:focus` setzt 3-px-Outline `#8af5d9`; [playback-ui.js:60](../js/playback-ui.js#L60) fokussiert Video. | Starker Kandidat für cyanfarbenen Rand. Belegt ist die CSS-Regel; ob sie alle gemeldeten Medienfälle erklärt, benötigt Fokus-/Computed-Style-Vergleich am TV. Keine globale Abschaltung aller Fokusrahmen. |
| [m3u-parser.js](../js/m3u-parser.js), [catalog.js](../js/catalog.js) unterstützen bestehende M3U/M3U-Plus-Datensätze, aber keinen durchgängigen Quellheadervertrag für EXTHTTP/EXTVLCOPT; [app.js:252](../app.js#L252) bildet Xtream-Live standardmäßig als TS. | UA/Cookie/Referrer, Formatvarianten, Redirects/TLS oder Providerlimits sind **Hypothesen** für Unterschiede zu anderer App. Keine echte Quelle untersucht, keine URL-/Schemaumschreibung oder Parserregression freigegeben. |

Die bisherige Source-Verdrahtung ist ES5; `play()` prüft defensiv, ob ein
Promise-/Catch-Ergebnis existiert. Das Fehlen von AVPlay ist eine fehlende
Engineoption, **kein Nachweis eines allgemeinen ES5-/M56-Ausfalls**. Aktueller
Vollbildmodus nutzt CSS statt einer vorausgesetzten Fullscreen-API. Native
Tracks/Decoder, Protokoll-/Zertifikatsverhalten und vorhandene Browserfunktionen
bleiben dennoch auf Firmwareebene zu testen; reine Grammatiktests beweisen sie
nicht. Quellbasis: `app.js:171`, `index.html:37`, `playback-ui.js:20`,
`styles.css:262`, Samsung-Web-Engine-/Medienquellen oben.

### 23 Sekunden: aktueller Kontrollfluss, keine erfundene Diagnose

[app.js:208](../app.js#L208) führt `init → getActive → getConfiguration →
getLiveGroup → renderLocal` aus. [Repository:180](../js/catalog-repository.js#L180)
validiert bei `getActive` die aktive Generation vollständig.
[:116–178](../js/catalog-repository.js#L116) liest Einträge in 250er-Abschnitten,
prüft Records/Counts/Duplikate und danach Gruppen einschließlich Indexcount und
erstem Eintrag. **Falls** der Katalog noch 74.799 Einträge hat, sind für dessen
Eintragsphase 300 Transaktionen erforderlich; keine Messung ihres Zeitanteils.
[:243](../js/catalog-repository.js#L243) verwendet für `getConfiguration` den
verifizierten Paarcache. Eine zweite Vollprüfung bei jedem normalen Start ist
aus dem regulären Pfad **nicht** abzuleiten; nur bei Invalidierung/Fehler erneut.

[IDB-Driver:51](../js/idb-store.js#L51) besitzt 15-s-Open-/Transaktionslimits.
23 Sekunden oder frühere 15 Sekunden beweisen keinen solchen Timeout.
[app.js:17](../app.js#L17) misst Rechteckprobe plus Timer, nicht Paint;
[performance-metrics.js](../js/performance-metrics.js) nutzt standardmäßig
`Date.now`, 256 Events, erste eingefrorene Startwerte und unbekannte Zeit vor JS.
Es gibt keine native Messung des aktuellen 23-s-Falls. Mögliche Anteile:
TV-Launch/Scriptauswertung, Open, lineare Prüfung/Flash, Gruppen-/Fensterreads,
DOM/Layout, Nachlauf/Logoarbeit. Wartung startet über [:143](../app.js#L143) erst
nach der ersten Ansicht, kann aber die subjektive Bereitschaft danach beeinflussen.

Der Marker liegt gemäß [index.html:78](../index.html#L78) **nach** dem privaten
Seed-Script; dessen Inhalt wurde nicht gelesen, dessen Vorlaufzeit ist nicht
erfasst. Im normalen lokalen Start setzt der öffentliche Appcode keine
Medienquelle vor einer bewussten Auswahl, und AVPlay ist noch gar nicht verdrahtet.
Ein AVPlay-Prepare-Timeout kann deshalb nicht einfach als bestehende Ursache
dieser 23 Sekunden benannt werden. Launch, Listenbereitschaft und erster
Medienstart müssen in der Messung ausdrücklich verschiedene Endpunkte haben.

**Messplan vor jeder Optimierung** (eigener Entwurf, gestützt auf diese Hooks und
[Samsung Launch-Time-Guide](https://developer.samsung.com/smarttv/develop/guides/application-performance-improvement/launch-time-optimization.html)):

1. Identischer Katalog, Live-Gruppe und Ablauf; mindestens fünf Starts, kalt/warm,
   online/offline und mit/ohne Inspector getrennt. TV-Launch extern markieren;
   zunächst nur vorhandene numerische Messansicht erfassen, keine privaten Inhalte.
2. Separat ausweisen: frühestes JS, DB-Open, **jede** Validierung samt Records/
   Transaktionen und Recoverypfad, Konfiguration/Präferenz, Gruppenread, erstes
   Senderfenster, DOM-Bindung, Layoutproxy, menschlich bestätigte Navigation und
   Logo-/Cleanup-Nachlauf. Überlappende Spans nicht summieren.
3. Bestehende Gruppen-/Sender-Spans umfassen teils mehrere Abfragearten; Queuezeit
   ist noch kein eigener Messspan. Falls nicht ausreichend, in einem späteren
   eigenen Messschritt additive numerische Hooks/Counter planen. Zunächst kein
   Frühanzeigen ungeprüfter Daten, Cachevertrauen oder Weglassen der Integrität.
4. Unterstützte Inspector-Timeline nur nach Prüfung verwenden. RAM, freie Kapazität,
   nativer DB-Bytebedarf und tatsächlicher First Frame bleiben unbekannt, solange
   kein nachweislich verfügbarer Messweg vorliegt. Keine `performance.memory`-,
   Quota-/Long-Task-API oder CDP-Funktion für M56 erfinden.

## 6. Lizenz, Abhängigkeiten und Entscheidung

[Root-LICENSE](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/LICENSE)
ist MIT, mit Beibehaltung von Copyright-/Lizenzhinweisen bei Kopien bzw.
wesentlichen Übernahmen und ohne Gewährleistung. **In diesem Auftrag keine
Codeübernahme**, daher kein Lizenztext-/Assetimport. MIT im Hauptprojekt ist kein
pauschaler Freibrief für gebündelte native Bibliotheken oder Medien.

[Tizen-package.json](https://github.com/bsogulcan/another-iptv-player/blob/b4afb35269ffa1758a9aa1784f76cfd76e7d156f/apps/tizen/package.json)
deklariert u. a. React/ReactDOM ^18.3.1, Norigin ^2.3.0, idb ^8, Zustand ^5 und
js-sha256 ^0.11; Build/Test nutzen TypeScript, Vite, Legacy-Plugin, Vitest und
hls.js als Dev-Abhängigkeit. Das Legacy-Bundle ist deren Kompatibilitätsstrategie,
nicht StreamX'. Keine dieser Abhängigkeiten wird hinzugefügt, keine fremde
Speicherarchitektur, Navigationsbibliothek oder Frameworkmigration geplant.

media_kit erklärt [MIT](https://github.com/media-kit/media-kit/blob/16ea5564266ae7e6a53df62c6cff4ba69e9288d9/LICENSE),
geprüfter Upstream-Stand `16ea5564266ae7e6a53df62c6cff4ba69e9288d9`.
mpv beschreibt in [Copyright](https://github.com/mpv-player/mpv/blob/afd386480c27e8556e9fdef503a9ca82ab754d4f/Copyright)
GPL als Standard und einen unter Bedingungen möglichen LGPL-Build. Diese
Lizenzquelle ist auf `afd386480c27e8556e9fdef503a9ca82ab754d4f` fixiert; beide
Inhalte wurden zusätzlich gegen den jeweiligen Commit überprüft. Sie werden nicht als
reproduzierbare Binärlizenz des Referenzprojekts zertifiziert. Native Builds können
weitere FFmpeg-/Codecbedingungen enthalten; kein vollständiger Lizenz-/Patent-
oder Binäraudit durchgeführt. Selbst eine erlaubte Lizenz schafft keine Web-WGT-
oder Tizen-4.0-Lauffähigkeit. Kein libmpv/FFmpeg-/Softwaredecoderimport.

**Empfehlung:** eigene kleine ES5-Engineabstraktion, serialisierte Sessionverwaltung
und bounded Recovery entwerfen; AVPlay zunächst isoliert am Q8FN gegen den
bestehenden HTML5-Pfad prüfen. Erst ein erfolgreicher Hardware-Gate erlaubt den
Produktivwechsel. Keine allgemeine Zusage, dass AVPlay jeden defekten Sender
oder jeden 4K-Stream abspielen wird. Architektur und ausführbare Folgeschritte:
[Playervertrag](PHASE-2B-PLAYER-ARCHITECTURE.md),
[Implementierungsplan](PHASE-2B-IMPLEMENTATION-PLAN.md).
