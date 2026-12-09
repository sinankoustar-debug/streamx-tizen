# Phase 2B.0 – Playerarchitektur für StreamX

Stand: 09.12.2026. **Eigener Architekturvorschlag, noch nicht implementiert oder
auf dem TV nachgewiesen.** Ausgangspunkt ist die vom Eigentümer abgenommene
Phase 2A, StreamX 1.2.1 / `14574417f7f5bd4cc1280e9546ee48f4f278df29`.
Belegkette und externe Commit-/Versionsangaben stehen in
[Research](PHASE-2B-RESEARCH.md); die [TV-Abnahme](PHASE-2A-TV-ACCEPTANCE.md)
enthält die Grenzen der gemeldeten 13/13 Ergebnisse.

## 1. Entscheidungen und unveränderliche Grenzen

| Entscheidung | Begründung / Evidenz |
| --- | --- |
| Eigener ES5-Controller plus HTML5-/AVPlay-Adapter, keine Playerbibliothek | Aktueller Direktzugriff in `app.js:171`; Referenz-PlayerPort zeigt die Trennstelle. Native mpv-/Flutter-/React-Implementierungen werden nicht portiert. Details/Quellen in Research §§2–6. |
| Zunächst HTML5 als bestehender Pfad; AVPlay-Produktion erst nach Hardware-Gate | Keine AVPlay-Gerätemessung an diesem Q8FN vorliegend. Eine Auswahl nach bloß vorhandenem API-Objekt reicht nicht. Probe vor Standardwechsel, kein automatisches Umstellen allein durch diese Planung. |
| Höchstens eine aktive Engine / Native-Session | Bestehendes einteiliges Video-/Overlaymodell erhalten; konkurrierende Opens, Decoder und Providerverbindungen vermeiden. Architekturregel, keine Behauptung, Samsung könne generell nie mehrere Instanzen unterstützen. |
| Session gehört dem Controller, nicht der dargestellten Liste | Derzeit koppelt `playback-ui.js:57` Vollbild und spielenden Deskriptor. Menü-Rückkehr fehlt; Phase-2A-Fokus-/Generationsschutz darf dabei nicht verloren gehen. |
| Storage und Playback bleiben getrennt | `catalog-repository.js` ist alleiniger Katalog-/URL-Publisher. Keine Änderung an IndexedDB, Recordformat, Stable-IDs, Such-/Gruppenindizes, Bootstrap, manueller Sync oder Integritätsprüfung. |
| Keine neue Abhängigkeit, Berechtigung oder erzwungene Migration | AGENTS.md und Phase-2-Lieferregeln. Native Fähigkeiten fehlen ggf. ehrlich; keine neuen APIs auf Basis moderner Browserannahmen. |

App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget
`http://streamx.local/streamx`, Profil `tv-samsung`, Tizen 4.0, DB
`streamx-catalog-v1`/Schema 1 bleiben gleich. Die 1.2.1-Version wird in 2B.0 nicht
erhöht. M3U/M3U Plus, Live/Filme/Serien/Xtream und sämtliche R1–R7-Korrekturen
bleiben Bestand. Keine neue Gesamtlistenabfrage, kein EPG, Timeshift, Transcoding,
DRM-/TLS-Umgehung oder Softwaredecoder. Neue Resume-Persistenz ist nicht 2B.

## 2. Modulgrenzen und Laufzeitdaten

Alle Dateinamen sind **Vorschläge für spätere Aufträge**, keine jetzt angelegten
Produktionsdateien. Module im vorhandenen ES5-/Callbackstil, keine Imports,
Klassen, Promises, Worker oder Streams als neue Laufzeitvoraussetzung.

```mermaid
flowchart LR
  R[Vorhandener Remote-Router] --> U[Playback UI und Overlays]
  U --> C[PlaybackController: Session und Befehle]
  Q[Vorhandenes Repository und Read-Gate] -->|explizite Auswahl / Nachbar| C
  C --> H[HTML5 Adapter]
  C --> A[AVPlay Adapter nach Geräte-Gate]
  C --> E[Feste Events und numerische Messungen]
  E --> U
  S[Atomarer Katalogwechsel] -->|aktuelle UI-Fenster erneuern| U
```

Die beiden Adapter sind Alternativen, keine gleichzeitig laufenden Player.
Katalogwechsel erneuert UI-Fenster und deren Bindungen, ruft aber **kein**
`select/load/play/stop` im Controller auf. Der laufende alte Deskriptor darf
weiterlaufen; alte Overlayeinträge bleiben entsprechend R1 nicht aktivierbar.

| Modul | Vertrag / Besitzer |
| --- | --- |
| `js/playback-controller.js` | Ein Sessionowner, ein nativer Aufrufkanal, aktuelle/neuste Benutzerabsicht, Retry-/Timeoutbesitz, Fehlerzuordnung und Capability-Snapshot. Alle Enginebefehle nur hierüber. |
| `js/player-html5.js` | Eigentümer der Listener am vorhandenen permanenten Videoelement; Sekunden ↔ Millisekunden. Übersetzt Mediaereignisse, sichere Quellefreigabe und Fehlercodes. Keine eigene automatische Wiederverbindung. |
| `js/player-avplay.js` | Eigentümer der einen verwendeten AVPlay-Instanz, Systemlistener und Object-Fläche. Prüft native Zustände/Verfügbarkeit; setzt nur freigegebene Optionen im erlaubten Zeitpunkt. Keine direkte Repository-/DOM-Menülogik. |
| `js/playback-ui.js` | Behält R1/R3-Overlayinvalidierung, Claims, Paging/Readlimits. Verwendet Controller-Snapshot/Kommandos statt direkten Zugriffen auf Videoeigenschaften. Kein zweiter Keydown-/OK-Router. |
| `app.js` | Verdrahtung, bewusste Auswahl und Modal-/Remotepriorität; `startVideo`, `video.error`, `video.paused` und Mediaaktionen erst später kontrolliert hinter Adaptervertrag verschieben. Nicht parallel alte und neue Besitzer belassen. |
| `js/performance-metrics.js` | Vorhandene Zahlen-/Phasenpositivliste additiv erweitern, falls beauftragt. URLs, rohe Track-/Errorobjekte und stabile Inhalts-IDs bleiben ausgeschlossen. |

Eine Session hält einen bereits ausgewählten Datensatz/Deskriptor, keine ganze
Gruppe: interne Sessionnummer, Enginegeneration, aktuelle Operation, ausgewählte
Gruppenidentität, Kataloggeneration beim Start, Inhaltstyp, unveränderte Quell-URL
und flüchtige Optionen, beabsichtigtes Play/Pause, bestätigte Zeit/Fähigkeiten.
URL/Identitäten dürfen intern erforderlich sein, **nicht** in Diagnoseevents.
Eine URL wird nicht aus einem Codec-/Endungstipp rekonstruiert. Stabile ID und
Transportadresse sind verschiedene Dinge; Wiederöffnen gleicher Session im Menü
soll später keine neue Netzwerkanfrage erzeugen.

## 3. Vorgeschlagene Callback-API

| Aufruf | Verhalten / Fehlervertrag |
| --- | --- |
| `controller.select(entry, context, callback)` | Neue **bewusste** Quelle oder Kanalwechsel. Prüft aktuelle Auswahl/Generation; ungültige entfernte Auswahl ablehnen. Gleiche laufende Session auf Wunsch nur präsentieren; diese Rückkehraktion gehört zur Integration 2C. |
| `controller.play/pause/stop(callback)` | Explizite Absicht, kein Toggle aus einem veralteten DOM-Snapshot. Stop invalidiert Folgebedarfe/Retry sofort, native Freigabe über den serialisierten Kanal. |
| `controller.seekTo(positionMs, callback)` | Endliche Zahl, kein Live-Timeshift, Capability berücksichtigen, höchstens ein Seek plus neuestes Ziel; Abschluss/Fehler explizit. Pausenabsicht nach nativem Seek wiederherstellen, nicht blind Play. |
| `controller.retry(callback)` | Nur bewusste Wiederholung nach terminalem Fehler; neue Attemptgeneration, begrenztes Budget. Keine versteckte Playlist-Synchronisierung. |
| `controller.suspend/restore(callback)` | App-Sichtbarkeit; unabhängig von internem Overlay/Settings/Menü. Zustand/Position und vorherige manuelle Pause erhalten, alte Rückkehrantworten verwerfen. |
| `controller.snapshot()` | Klein, ohne gesamte Listen: State, Sessionnummer, Engine, bestätigte Zeit/Dauer oder `null`, Bufferstatus, Capabilities. Geheimhaltungsgrenze zwischen interner Session und darstell-/logbarem Snapshot ausdrücklich testen. |
| `controller.on(event, fn)` | Liefert Abmeldefunktion; Events `state`, `time`, `buffering`, `prepared`, `ended`, `error`, `capabilities`. Callback erhält nur zugeordnete Sessiongeneration. Kein globaler Eventbus mit Inhalts-URLs. |
| Adapter `load(source,cb)`, `play/pause/stop/close`, `seekTo`, `getSnapshot`, `on`, `suspend/restore`, `destroy` | Gleiche normalisierte Einheiten und feste Fehler. Adapter entkoppelt native Eigenheiten; Controller besitzt Policy. Jede übernommene Callbackabsicht genau einmal abschließen, auch beim logischen Abbruch. |

`source` enthält `url`, Inhaltsabsicht und nur zugelassene flüchtige
Netzwerkoptionen. **Kein neuer persistenter Header-/Parservertrag** durch diesen
Entwurf: vorhandene Records bleiben unverändert. Wenn betroffene Anbieteroptionen
nachweislich benötigt werden, gesonderten kleinen Vertragszusatz planen, niemals
Zugangsdaten aus privater Konfiguration für einen Probebericht auslesen.

Capabilities: `seek`, `audioSelection`, `subtitleSelection`, `externalSubtitles`
als **unknown / supported / unsupported**, plus bestätigte Dauer/Tracks. Ein
vorhandener Methodenname oder eine Kategorie „Filme“ ist kein positiver Test.
Keine zugesagte VIDEO-Trackauswahl. HTML5 darf weniger Fähigkeiten liefern.

## 4. Zustände, Race-Schutz und sichere Freigabe

Controllerzustände sind eigene Zustände und **nicht** gleich den nativen AVPlay-
Enums. Die Bindung an erlaubte native Aufrufe folgt dem Samsung-Material in
[Research §4](PHASE-2B-RESEARCH.md#4-offizielle-samsung-basis-für-2018).

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Preparing: bewusste Auswahl
  Preparing --> Playing: aktueller Abschluss + Playabsicht
  Playing --> Paused: bewusste Pause
  Paused --> Playing: bewusstes Play
  Playing --> Buffering: Daten fehlen
  Buffering --> Playing: aktuelle Fortschrittsbestätigung
  Preparing --> Retiring: neue Auswahl / Stop / Fehler
  Playing --> Retiring: neue Auswahl / Stop
  Paused --> Retiring: neue Auswahl / Stop
  Retiring --> Idle: native Freigabe bestätigt
  Retiring --> Blocked: Freigabe nicht nachweisbar
  Preparing --> Failed: terminaler Fehler nach Freigabe
  Failed --> Idle: bewusste Wiederholung
```

Seek und Suspend sind exklusive Operationen innerhalb einer Session, mit
gespeicherter Transportabsicht; sie sind keine zusätzlichen parallel aktiven
Sessions. Wichtiger als ein Diagramm sind folgende Invarianten:

1. **Drei getrennte Tokens:** Session, Engineattempt, Operation. Bei neuer Auswahl,
   Stop oder Destroy alle dazugehörigen Timer/Listener/Folgebedarfe invalidieren.
   Nach jedem asynchronen Übergang Eigentum prüfen, vor jedem tatsächlichen
   `play/open/seek` ebenfalls. Alte Callbackdaten dürfen nicht in neue UI gelangen.
2. **Physische Exklusivität:** „Callback ignoriert“ ist kein nativer Abbruch.
   Ein alter Prepare-/Seek-/Close-Auftrag hält den Kanal, bis sein Abschluss oder
   eine im Probe-Gate belegte Freigabe feststeht. Erst danach neuer Open/Fallback.
   Insbesondere darf ein alter Callback nicht die inzwischen neue globale Instanz
   schließen. Kein Timeout, der nur einen JS-Slot freigibt und weiteröffnet.
3. **Stop gewinnt logisch sofort:** keine spätere alte Erfolgsmeldung darf Play
   auslösen. Native Stop-/Close-Ausführung muss zusätzlich zulässig sein. Für den
   Konflikt „Stop während Prepare/Seek“ zuerst Gerätetest; ohne dokumentierten/
   bestätigten Abbruchweg auf Abschluss warten. Bei ausbleibender Freigabe
   `Blocked` mit klarer Wiederherstellungsinformation, keine zweite Engine starten.
4. **Konstante Bedarfe:** ein aktiver nativer Auftrag, höchstens neueste Auswahl
   und neuestes Seekziel, feste Pause/Stop/Suspend-Absichten; kein FIFO pro Repeat.
   Ein Retrytimer und ein Watchdog; keine rekursiven unbeschränkten Retries.
5. **Session ≠ Fokus ≠ Datenrevision:** Engineantworten aktualisieren Zustand,
   niemals selbst Header-/Settingsfokus oder einen recycelten Button aktivieren.
   Bestehende zentrale OK-Erfassung bleibt alleinige Aktivierungsroute. Navigation
   verwirft veraltete UI-Reads mit dem bestehenden Zwei-plus-vier-Gate.
6. **Terminale Ereignisse unterscheiden:** echte Completion, Abbruch, Netzwerkfehler,
   Seekfehler und unbekanntes Ende getrennt behandeln. Fehler nicht als EOF oder
   automatisches Episodenende ausgeben. Listener/Timer genau einem Owner zuordnen.

Diese Regeln sind unsere Antwort auf aktuelle StreamX-Integrationsstellen und die
statischen externen Race-/Handoverbeispiele, keine Behauptung eines bereits
vorhandenen generischen Controllers.

## 5. Enginewahl, Fehler und Recovery

Erste Probe: HTML5 und AVPlay **manuell nacheinander** mit identischen erlaubten
Quellen, ohne Fallback die Ergebnisse zu vermischen. Nach Hardware-Gate kann
AVPlay zum bevorzugten TV-Pfad werden; HTML5 bleibt gezielte Alternative.
Fehlt AVPlay oder die verifizierte Initialisierung, bleibt HTML5 nutzbar.

Vorgeschlagene Policy, noch am Gerät abzustimmen:

| Fehlerklasse | Reaktion |
| --- | --- |
| Ungültige Quelle / Auth / fehlende Berechtigung | Fester Fehler, bewusste Korrektur. Kein Retryloop, keine URL-/Tokenausgabe. |
| Unterstützungs-/Formatfehler | Optional genau **ein** sinnvoller Enginewechsel nach belegter Freigabe. Kein Codec-/TLS-Bypass und kein erfundener Formatwechsel. |
| Transienter Verbindungs-/Openfehler | Höchstens zwei Wiederholungen, vorgeschlagen 1 s / 2 s Backoff; bei Wechsel/Stop verwerfen. |
| Pausiert / beendet / Anwendung verdeckt | Kein Stall-Reconnect nur wegen fehlender Zeitänderung. Nutzerpause respektieren. |
| Bufferstall während bestätigtem Play | Erst Eingangs-/Zeitereignisse und Zustandskontext auswerten, begrenzte Recovery. Fortschreitende Zeit oder hörbares Audio ist kein sicherer Bildnachweis. |
| Native Freigabe unklar / Zustand unerwartet | Nicht weiteröffnen. Fehlerzustand, keine parallele Engine, keine stille Erfolgsmeldung. |

Gemeinsames Budget: **maximal drei Opens insgesamt je bewusster Auswahl**, also
Initialversuch plus höchstens zwei zusätzliche Versuche, inklusive eventuellem
Fallback; höchstens ein Enginewechsel. Damit addieren sich Retry- und Fallback-
Policies nicht zu einer längeren versteckten Kette. Bewusstes manuelles Retry
ist eine neue Aktion; gehaltenes OK darf sie nicht mehrfach auslösen.

Für die Probe vorgeschlagene, sichtbare **Applikationswatchdogs**: Prepare/Open
20 s, Seek 8 s, ausbleibender Fortschritt bei aktivem Play 15 s. Das sind keine
gemessenen TV-Optimalwerte, native Abbruchzusagen oder Ursachen der 23-s-Startzeit.
Erst native Defaultpuffer testen; Änderungen getrennt vergleichen. Durch einen
Timeout niemals native Buffer-Completion oder First Frame vortäuschen. Fehler
mit festen Codes wie `PLAYER_PREPARE_TIMEOUT`, `PLAYER_NETWORK`,
`PLAYER_UNSUPPORTED`, `PLAYER_SEEK_FAILED`, `PLAYER_RESET_REQUIRED` normalisieren;
native Details nur aus enger Positivliste, keine rohen Exceptions.

## 6. Transport, Fläche und Vorbereitung der Folgephasen

- Transporthint aus vorhandener Quelle/Metadaten nur im Speicher, URL unverändert.
  Keine Probe-HEAD-/Fetch-Anfragen vor jedem nativen Open: sie verdoppeln
  Verbindungen und können Providerlimits oder Tokens beeinflussen. Unbekannter
  Container bleibt unbekannt. Die StreamX-Transportvorgaben fehlen nicht automatisch,
  nur weil eine andere App eine Quelle öffnen kann.
- Freigegebene UA/Cookie-Optionen auf tatsächlicher Firmware testen; kein globales
  WebView-Spoofing. Headerwerte und Redirect-/Lizenzantworten nicht protokollieren.
  HTTPS-/Zertifikatsfehler bleiben Fehler; kein blindes Downgrade auf HTTP.
- Eine permanente HTML5-Fläche und eine alternative AVPlay-Object-Fläche dürfen
  existieren, aber nur eine ist aktiv. Video-/Weblayer und Objektposition im Gate
  prüfen. Fullscreenrechteck aus CSS-Geometrie normieren; keine Annahme, dass der
  CSS-Viewport dieselben Pixelmaße hat wie die native Fläche. Metadaten-/UHD-Optionen
  nicht pauschal auf jeden Stream erzwingen (Research §4).
- **2C:** Controller erhält `presentSession` ohne Load-/Playneustart; sichtbare
  Rückkehraktion und Now-playing später. Internes Menü/Settings ist kein natives
  Suspend. Live bleibt im Menü aktiv; VOD-Pausenpolitik benötigt den getrennten
  2C-Auftrag und muss eine manuelle Pause erhalten.
- **2D:** Zeit/Dauer immer Millisekunden im Vertrag, HTML5 intern Sekunden. Dauer
  positiv allein beweist kein Seek. Zeitbalken kann bestätigte Zeit zeigen; Seek
  bleibt capabilityabhängig bzw. als bewusste begrenzte Probe kenntlich. Native
  Randpunkte/kurze Medien und Pause nach Seek gesondert testen. Audio-/TEXT-Menüs
  nur für tatsächlich bestätigte Kombinationen; externe Untertitel vorerst nicht.
  Resume-Persistenz ist eine spätere separate kleine Datenentscheidung ohne
  Katalogschema-Umbau. UI-Zeit höchstens einmal je sichtbarer Sekunde aktualisieren;
  keine DB-Reads für jeden Tick und kein Vollrender der Listen.
- **2E:** Video-Outline erst nach TV-Beweis eng korrigieren; Menüs und Overlays
  behalten sichtbaren Fokus. AVPlay-Surface darf keinen globalen Fokusreset erfordern.
- **2F:** Startupmessungen getrennt von Prepare/First-Frame. Kein Weglassen der
  Katalogprüfung, neuer Bootstrap oder Engineinitialisierung vor erster benötigter
  Wiedergabe als ungeprüfte Startup-„Optimierung“.

## 7. Prüfbarkeit, Ressourcen und Stopp

Alle bisherigen 364 Hosttests und 13 gemeldeten 2A-Geräteabnahmepunkte bilden
Bestandsschutz; kein alter Test wird zugunsten einer neuen Engine deaktiviert.
Adaptermodelle müssen native Zustandsfehler und überlappende Aufrufe **ablehnen**,
späte Callbacks/ausbleibende Freigabe unterstützen und einen kaputten Controller
nicht durch sofortige synchrone Modellantworten kaschieren.

DOM-Pools 40/24 pro Liste, insgesamt 80/48, bestehende Cache-/Prefetchgrenzen,
Readgate zwei aktiv/vier wartend und bounded Logoarbeit bleiben gleich. Native
Pufferbytes sind kein durch diese JS-Grenzen bewiesenes RAM-Budget. Bestehende
numeric-only Metrics bleiben auf 256 Events begrenzt; Session-/Attemptzähler
sind unabhängig von privaten Stable-IDs. Kein rohes Track-JSON, keine URLs,
Zugangsdaten, Suchtexte, Titel oder Tokens in Diagnoseexporten.

Prüf- und Dateischritte im [Implementierungsplan](PHASE-2B-IMPLEMENTATION-PLAN.md).
**Nach 2B.0 stoppen.** Kein hier freigegebener Standard-Enginewechsel,
Produktivpatch, Build, Probe auf dem TV, Commit oder Push. Rückrollbasis ist der
abgenommene 1.2.1-Commit, Katalog und Phase-2A-Korrekturen bleiben unangetastet.
