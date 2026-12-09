# StreamX Player Lab – isolierte AVPlay-/HTML5-Probe

Stand: 09.12.2026, Phase **2B.1**, Probeversion **1.0.0**. Ausgangspunkt StreamX
1.2.1 / `14574417f7f5bd4cc1280e9546ee48f4f278df29`. Diese Anwendung ändert
keinen StreamX-Player, Katalog, Parser, Produktivstart oder Datenvertrag.
Implementierung und Hostmodelle sind **keine bestandene TV-Abnahme**.

Nachtrag zur Gerätevorbereitung: Der Projektinhaber hat Commit/Push und einen
signierten isolierten Probe-Build nach erfolgreicher Remote-CI freigegeben und
ein zusätzliches ausführliches Code-Review übersprungen. Installation und Phase
2B.2 bleiben ausgeschlossen. [Freigabe, Paketgrenze und private Quellen](../../docs/PHASE-2B-AVPLAY-PROBE-RELEASE.md).

## Identität und Dateigrenze

| Merkmal | Wert |
| --- | --- |
| Name | StreamX Player Lab |
| Package | `Sx2bP00001` – zehn alphanumerische Zeichen |
| Application | `Sx2bP00001.PlaybackProbe` |
| Widget | `http://streamx.local/playback-probe` |
| Profil / Minimum | `tv-samsung` / `required_version="4.0"` |
| Speicherung | **Keine** Datenbank, kein localStorage/sessionStorage, keine Dateien durch die App |
| Privileg | Nur `http://tizen.org/privilege/internet`; keine alten AVPlay-, UnlimitedStorage-, Dateisystem-, DRM- oder Inputdevice-Privilegien |

Identitäten unterscheiden sich von StreamX und beiden IndexedDB-Proben. Die
Widget-ID ist eine Identität, keine abzurufende Netzwerkadresse. AVPlay wird über
die **Systembibliothek** `$WEBAPIS/webapis/webapis.js` geladen; kein Fremdcode,
keine kopierte Bibliothek, keine Produktionsmodulabhängigkeit. Pfeile, OK und
Zurück benötigen hier keine optional registrierten Medientasten.

Die spätere Paketvorbereitung verwendet eine Positivliste von **acht** Dateien:
`config.xml`, `index.html`, `lab.css`, `sources.js`, `core.js`, `engines.js`,
`remote.js`, `lab.js`. Bei normaler Signierung wären **zehn** Archivdateien
einschließlich `author-signature.xml` und `signature1.xml` zu erwarten; **noch
kein Paket erstellt oder geprüft**. README, Hosttests, `.gitignore` und `scripts/`
gehören nicht in das WGT. Der produktive 16-Dateien-Releaseprozess bleibt gleich.

## Private Quellen ausschließlich außerhalb des Repositories

Die versionierte `sources.js` enthält eine leere Liste. Kein Download und kein
Playerstart beim App-Start. **Diese Datei im Repository nicht mit echten Quellen
befüllen.** Auch keine StreamX-`playlist-config.js` einlesen oder wiederverwenden.

Der Eigentümer kann später eine getrennte Datei außerhalb jedes Git-Projekts
erstellen. Erlaubter Datenvertrag, hier ausschließlich fiktive Adresse:

```javascript
window.PLAYER_LAB_SOURCES = [
    { url: 'https://media.example.invalid/fictional.mp4', kind: 'vod' }
];
```

`kind` ist `live` oder `vod`; höchstens 50 Quellen. Keine privaten Titel, Labels,
Header oder sonstigen Felder. Die App zeigt nur **S1, S2, …**; diese Nummern
kommen aus der Listenposition, nicht aus Adresse oder Anbietername. Nur HTTP/S,
keine Quellumschreibung, keine vorgeschalteten HEAD-/Fetch-Anfragen, kein Proxy,
TLS-Bypass, URL-Suffixraten oder automatischer Fallback. Echte Medienanfragen
gehen nach bewusstem Start ausschließlich von der gewählten Engine aus.

**Erst bei gesondertem Vorbereitungsauftrag** kann der vorhandene Node mit
gebündeltem ES5-Parser diesen Helfer verwenden (Pfad ist ein Platzhalter):

```powershell
node --expose-internals tests/tizen4-avplay-probe/scripts/prepare.js --config 'C:\PRIVATE-LAB\sources.private.js'
```

Er erstellt ein neues temporäres Verzeichnis außerhalb des Repositories und
kopiert nur die acht Dateien. Die Eingabe muss außerhalb des Repositories liegen
und darf nicht `playlist-config.js` heißen. Der Helfer akzeptiert ausschließlich
die obige Datenzuweisung mit Literalen, führt sie nicht aus und gibt nur den
Zielpfad bzw. feste Fehlercodes aus. Kein Build, Signieren, Zertifikatzugriff,
SDB oder Installieren. Ohne `--config` würde die leere öffentliche Liste kopiert.
In diesem Implementierungsauftrag wurde **kein solches Projekt vorbereitet**.

Die lokale Ignore-Regel für `sources.private.js` ist zusätzlicher Schutz,
keine Aufforderung, private Dateien im Repository abzulegen. Ein später signiertes
WGT mit echten Quellen selbst ist vertraulich: nicht einchecken oder als CI-
Artefakt veröffentlichen. SDK-/Inspector-Netzwerkansichten können URLs enthalten;
keine rohen Dumps, Screenshots davon oder unbekannte SDK-Logs weitergeben.

## Bedienung mit Samsung Smart Remote

- Pfeile bewegen den Fokus in einer festen Reihenfolge über die sichtbaren
  Schaltflächen; Wiederholung ist erlaubt. Kein Medienstart bei Fokusbewegung.
- Quelle −/+ und Engine wählen verändern nur die nächste Auswahl. **Start /
  Wiederholen** startet sie bewusst. Aktuelle Engine/Quelle stehen separat im
  Laufstatus; die Auswahlbeschriftung ist keine Behauptung eines Enginewechsels.
- Play setzt eine Pause fort; Pause, Stop, Seek ±15 s sind explizite Befehle.
- **Overlay aus/an** lässt dieselbe Wiedergabe bestehen; der Umschaltknopf und
  Statusbadge bleiben erreichbar. Zurück öffnet ein verborgenes Overlay zuerst,
  ansonsten fordert es Stop an. Home/Hintergrund stoppt logisch; Rückkehr startet
  nicht automatisch erneut. Beenden der App selbst erfolgt über TV-Bedienung.
- **Bild bestätigt / Nur Ton / Bild fehlt** sind manuelle Ergebnisse pro Lauf.
  Keine automatische Videobestätigung durch Fortschritt, Prepare oder Audio.
- Weitere Tracks blättert in Viererfenstern; Protokoll älter/neuer zeigt je sechs
  Ereignisse aus höchstens 200 RAM-Ereignissen. Kein Export/Netzversand/Persistenz.

OK verwendet eine gemeinsame Route für alle Bedienelemente, erfasst das Ziel bei
keydown und verhindert Repeat-/nachlaufende Click-Aktionen nach Fokuswechsel.
Eine separate neue OK-Betätigung mit keyup wird sofort akzeptiert. Fehlt keyup,
erlaubt eine **900-ms-Ruhephase** eine neue Betätigung; wiederholte keydowns
verschieben diese Grenze. Ein echter Mausklick wird durch vorausgehendes
mousedown am selben Element erkannt. Die Sequenz „langer Tastendruck mit mehr
als 900 ms Ereignispause ohne Repeatmerkmal“ ist von „neuem Tastendruck ohne
keyup“ technisch nicht eindeutig zu unterscheiden. Ein Mausereignisse vollständig
nachbildendes TV-OK ist ebenfalls nicht sicher unterscheidbar. **Am TV prüfen**;
Hostevents beweisen die tatsächliche Samsung-Eventfolge nicht.

## Lifecycle und Sicherheitsgrenzen

`core.js` besitzt genau eine Session und einen Watchdog, `engines.js` die jeweilige
Engine. `start(engine, source, index, mode4k)` validiert und übernimmt einen
bewussten Versuch. `play/pause/stop/seek(deltaMs)` liefern Annahme/Ablehnung;
`snapshot()` liefert ausschließlich diagnosegeeignete Daten; `destroy()` sperrt
neue Starts und fordert Freigabe an. UI/Overlays rufen keine Engine direkt auf.

Ein Start bei sicher freigebbarer laufender Engine schließt diese **zuerst**.
Während offenem AVPlay-Prepare/Seek oder unbestätigter Freigabe wird ein weiterer
Start abgelehnt. Keine Warteschlange und kein automatisches Wiederholen: nach
Freigabe bewusst erneut Start drücken. Stop/Background invalidieren die
Wiedergabeabsicht sofort. Ein verspäteter Erfolg darf nur noch freigeben, niemals
Play oder eine neue Oberfläche aktivieren.

| App-Watchdog | Verhalten |
| --- | --- |
| Prepare 20 s | HTML5 kann Quelle/Listener entfernen; AVPlay hält Eigentum bis nativer Callback. Ohne Callback **BLOCKED**. |
| Seek 8 s | Keine anderen AVPlay-Aufrufe bis zu einem der Seek-Callbacks, auch keine Metadaten-/State-Abfrage. Timeout ist kein nativer Abbruch. |
| Kein Zeitfortschritt 15 s bei Play | `PROGRESS_TIMEOUT`, Freigabe wenn kein nativer Auftrag offen ist; keine Wiederverbindung. Pause/Seek werden davon ausgenommen. |

Werte sind sichtbare Probe-Policies, keine gemessenen optimalen TV-Werte. Die
Bereinigung prüft AVPlay `close()` plus `getState() === 'NONE'`; Modellnachweis,
**noch kein physischer Decoder-/Netzwerkfreigabenachweis**. Bei Exception oder
abweichendem State bleibt **BLOCKED / RELEASE_UNCONFIRMED**, niemals zweite
Engine. Stop kann eine fehlgeschlagene Freigabe erneut versuchen, aber keine
offene native Operation übergehen. Keine behauptete Prepare-/Seek-Cancel-API.

HTML5 bekommt pro Versuch ein frisches Videoelement. Alte Listener werden
entfernt, Pause, Entfernen von `src` und `load()` erfolgen vor Wiederverwendung
der Fläche. Zusätzlich müssen `paused === true` und `readyState === 0`
(HAVE_NOTHING) bestätigt sein; andernfalls bleibt der Wechsel BLOCKED. Auch das
ist ein API-Indiz, kein gemessener Decoder-Freigabenachweis. Session-/Operation-/Watchdogtokens und Playgenerationen schützen
auch verspätete Promisefehler. Geprüfte Resource-Fehler dürfen nicht durch einen
scheinbar erfolgreichen zweiten Cleanup verdeckt werden.

## Diagnosewerte und Kompatibilität

- UI-Zustände (`PREPARING`, `PLAYING`, `PAUSED`, `SEEKING`, `RETIRING`, `BLOCKED`,
  `ERROR`, `ENDED`, `IDLE`) sind eigene Zustände. `PLAYING` ist eine angenommene
  Playanforderung, kein Bildbeweis. Native State/Version werden optional und
  bereinigt gezeigt; während exklusiver Operation **unbekannt**.
- Lauf-ID, generisches Quellenlabel, Engine, feste Fehlercodes, Zeitstempel und
  Laufdauer; Prepare-Abschluss, HTML5-playing-Ereignis, erster positiver
  Zeitfortschritt getrennt. AVPlay bietet hier kein behauptetes First-Frame-Event:
  dessen playing-Ereigniszeit bleibt unbekannt. Zeitangaben in Millisekunden,
  HTML5 intern Sekunden. Dauer nach Stop nur aus letzter optionaler Erhebung.
  HTML5-Prepare misst `loadedmetadata`, AVPlay den Prepare-Callback: verschiedene
  Engine-Meilensteine, keine unmittelbar identischen First-Frame-Messungen.
- Bufferstart/-ende und Prozent soweit gemeldet. Kein Buffer-Completion-PASS.
  Codec und Auflösung ausschließlich aus erlaubten Trackfeldern oder HTML5-
  Videodimensionen. Keine rohen Track-JSONs, Sprachnamen oder Fehlermeldungen.
  Höchstens 32 native Tracks; unbekannte Codecbezeichnungen heißen `UNKNOWN`.
  Fehlende HTML5-audioTracks/videoTracks, Codec, Dauer, RAM, freie Kapazität,
  Container und echter First Frame bleiben **unbekannt / nicht unterstützt**.
- Seek nur bei `kind: 'vod'`, bekannter Dauer >2 s und bekannter Position. HTML5
  benötigt zusätzlich einen gemeldeten seekable-Bereich. AVPlay bietet einen
  ausdrücklich experimentellen Seek, keine bewiesene Seekbarkeit aus der Dauer.
  Ziel bleibt mindestens 1 s von beiden Enden entfernt. Live/Timeshift ausgenommen;
  Pause wird nach Seek erhalten. Keine Auswahl von Tracks, DRM oder Untertitel-
  Downloads in diesem engen Diagnoseumfang.
- Native Fläche immer 1920×1080, auch bei CSS-Viewport 1280×720. Transparentes
  App-Fundament, dunkles abblendbares Bedienoverlay, kein Video-Fokusrahmen.
  Overlay-/Object-Layer und Seitenverhältnis müssen physisch geprüft werden.
- ES5, Timer/Date.now und feature-geprüfte Methoden, kein Promise als Pflicht,
  kein Stream, Worker, MSE, hls.js oder Framework. Keine Grid-/Flexgap-Abhängigkeit.

**SET_MODE_4K:** Standard AUS und keine automatische Aktivierung. Nur eine
separat bereitgestellte Quelle mit `adaptiveMissingResolution: true` macht den
expliziten Knopf wirksam. Damit bestätigt der Bediener die dokumentierte
Voraussetzung: adaptive Quelle, deren Manifest nicht alle benötigten Auflösungen
beschreibt. AVPlay setzt dann ausschließlich in IDLE `SET_MODE_4K = TRUE`, vor
Prepare. Gleiche Quelle zuerst ohne Option vergleichen. Kein allgemeiner UHD- /
HDR-/„nur Ton“-Fix und keine Tizen-5-Alternative ungeprüft verwenden.
Nach einem erfolgreich gesetzten TRUE setzt der nächste AVPlay-Basisversuch
explizit FALSE in IDLE; ein automatisches Reset durch Close wird nicht angenommen.

Grundlagen: [Samsung AVPlay-Referenz](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html),
[AVPlay-Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html),
[2018-Mediengrenzen](https://developer.samsung.com/smarttv/develop/specifications/media-specifications/2018-tv-video-specifications.html)
und [Recherche](../../docs/PHASE-2B-RESEARCH.md). Insbesondere `getCodecInfo()` /
`getVideoSize()` (erst Tizen 10) werden nicht aufgerufen. Kein fremder Code.

## Lokale Prüfungen

```powershell
node --expose-internals --test tests/tizen4-avplay-probe/host.test.js
node --expose-internals tests/tizen4-avplay-probe/scripts/validate.js
node tests/tizen4-avplay-probe/scripts/check-layout.js 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
```

Der letzte Befehl nutzt optional vorhandenes Edge, ausschließlich synthetische
Diagnosewerte, keine System-/Quellskripte, kein Media-Open. Geometrie in modernem
Edge ist kein M56-/TV-Videolayernachweis. Hosttests verwenden echte Probe-Module
und DOM-Handler mit strengem Native-State-/Busy-Modell, keine echten Streams.
Ergebnisse dieses Auftrags und vollständige TV-Matrix stehen im
[Probeplan](../../docs/PHASE-2B-AVPLAY-PROBE-PLAN.md).

## Gerätefolge erst nach gesonderter Freigabe

1. Probeidentitäten/Dateiliste/Signatur mit Eigentümer prüfen. StreamX manuell
   öffnen, Katalog/Gruppe/Wiedergabe stichprobenartig bestätigen, keine Daten auslesen.
2. Separat bereitgestellte Kontrollen SD/HD/FHD, funktionsfähiges 4K, nur-Ton-4K,
   bislang nicht öffnende Quelle, seekbarer Film/Episode und linearer Filmkanal.
   Fehlende Klasse ausdrücklich **nicht getestet**.
3. Für jede Quelle HTML5 und AVPlay nacheinander, mindestens drei Kontrollläufe,
   jeweils neue Lauf-ID notieren. Bild UND Ton manuell beurteilen. Quelle bleibt
   exakt gleich; Netzwerkbedingungen/Inspector/Firmware festhalten, keine URL.
4. Pause/Play, geeigneter Seek vor/zurück und pausierter Seek; Ende, Bufferstall,
   wiederholte Starts, Enginewechsel, Stop während Prepare/Seek, Home/Rückkehr.
   Bei BLOCKED nicht durch neue Starts oder eine zweite App zu umgehen versuchen.
5. Overlay an/aus, Fokus und OK-Halten, beide CSS-Viewportgrößen soweit real
   verfügbar, Videoebene/Proportionen/Audio prüfen. 4K-Experiment nur separat
   und bei belegter Voraussetzung. Keine erzwungene Speichererschöpfung.
6. Manuell bestätigen, dass StreamX unverändert arbeitet. Eine spätere
   Probe-Deinstallation und Isolation danach brauchen eigenen Geräteauftrag;
   nicht automatisch aus separaten IDs als bestanden ableiten.

Vor Hardwareentscheidung keine Produktiv-AVPlay-Umstellung. Rückrollpunkt für
StreamX bleibt `1457441`; die Probe kann separat nicht weiterverwendet werden,
ohne StreamX-Dateien oder gespeicherten Katalog zurückzusetzen.
