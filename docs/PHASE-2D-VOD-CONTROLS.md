# Phase 2D – VOD-Steuerung und Resume, lokales 1.2.3

Stand 09.12.2026, ergänzt 10.12.: [1.2.2-Gerätebefunde](PHASE-2B-TV-ACCEPTANCE-1.2.2.md)
liegen positiv vor (AVPlay 18/19). Keine Build-/Releasefreigabe für die neuen
1.2.3-Funktionen; deren Geräteprüfung bleibt erforderlich. Lokale M3U-Episoden
nutzen nun ihre unveränderten Katalogidentitäten für diese Resume-Funktion.

`js/vod-controls.js` verwendet ausschließlich feste HTML-Knoten. Position,
Gesamt-/Restzeit und Balken werden ohne Neurendern aktualisiert; unbekannt bleibt
`unbekannt`. OK im VOD-Vollbild öffnet die Steuerung. Pfeile navigieren Controls;
Links/Rechts auf dem Balken suchen ±15 s. Direkte Links/Rechts im VOD-Vollbild sowie
registrierte Rewind/FastForward-Tasten nutzen dieselbe Seekroute. Play/Pause, Menü,
Stop und Playlist bleiben erreichbar. Sender-Zapping bleibt Live vorbehalten.
Live: Rechts öffnet die bestehende Infoanzeige, dort Oben die Transport-/Spur-
steuerung. Wiederholtes Rechts behält seine bisherige Info-Schließen-Semantik.

Seek sammelt schnelle Eingaben **180 ms** lang in genau einem begrenzten Delta
(maximal ±24 h). Danach clamp im nativen Controller auf `[1000,duration−1000]` ms,
höchstens ein nativer Seek und ein neuestes kumuliertes Ziel. Wiederholte Pfeile
spulen damit schneller, ohne parallele native Operation. Neue Quelle, Stop,
Hintergrund oder Settings verwerfen nicht ausgeführte UI-Seeks. Fehlende Dauer
oder `IS_LIVE=true` deaktivieren Timeline/Seek. Bekannte Dauer ist nur eine
Seek-Zulässigkeitsheuristik, **kein allgemeiner Beweis nativer Seekbarkeit**.
Ein nativer Seekfehler wird mit der bestehenden festen Fehler-/Freigabepolicy
behandelt; kein endloser Versuch. Zeit-Callbacks sind kein Bildnachweis.

Nach 5 s ohne Bedienung blendet die Steuerung aus. Pause, offene native Operation,
UI-Seek und Settings verhindern Ausblenden. Bei Ausblenden geht Fokus zur Surface;
verdeckte Controls besitzen `tabIndex=-1`. Media/OK/Pfeile zeigen die Steuerung
wieder. Zeitaktualisierung erzeugt keine neuen DOM-Knoten und startet keinen Stream.

## Resume ohne Schemaänderung

`js/resume-store.js`: separater optionaler localStorage-Slot **streamx_resume_v1**,
keine IndexedDB-Änderung und keine Verwendung des Katalog-/URL-Spiegels.
Maximal 100 zuletzt aktualisierte Einträge, maximal 32.768 Zeichen vor JSON-Parsing
(keine Behauptung über die native Quota-/Byteabrechnung);
abgelaufene Einträge nach 180 Tagen beim Einlesen verwerfen. Eintrag enthält nur
`key` (64 Hexzeichen SHA-256), `position`, `duration`, `updated`. Schema 1 nur für
diese unabhängige History. Kein Name, keine URL, kein Credential und kein roher
Katalog-`stableId` wird persistiert. Der bestehende `stableId` enthält URL-Anteile
und wird daher ausschließlich im RAM gehasht. Session-/Xtream-Episoden verwenden
statt flüchtiger Sequenz-IDs eine gehashte Inhaltsidentität aus vorhandenen Feldern.
Das ist keine Verschlüsselung oder garantierte Anbieteridentität über URL-Wechsel.

Ab 10 s Fortschritt anbieten; ab den letzten `min(30 s,5 % der Dauer)` gilt das
Medium als beendet. Echtes Ende löscht den passenden Eintrag. Neue/entfernte bzw.
geänderte Identitäten erhalten keinen falschen Resume-Treffer; verwaiste Einträge
verfallen/werden verdrängt, ohne Vollscan im Katalog. Kürzere neue Dauer wird beim
Seek begrenzt. Position beim Menü, Pause, Stop, Quellenwechsel, Hintergrund und
Destroy sowie maximal alle 30 s sichern; nicht pro Zeitcallback schreiben.
Storage-/JSON-/Quotafehler bleiben nonfatal für Katalog und Playback. Defekte
History wird nicht automatisch in andere App-Daten migriert oder repariert.

Bei Wiederöffnung explizit **Fortsetzen / Von vorne starten / Abbrechen**.
Kein automatischer Start durch Anzeige oder History-Lesen. Resume-Seek erst nach
Prepare, zunächst pausiert; Playabsicht erst nach abgeschlossenem Seek ausführen.
Ein manuelles Pause während Resume-Prepare bleibt dabei maßgeblich; die interne
Initialpause ist von der tatsächlichen Bedienerabsicht getrennt.
Settings bietet das ausdrückliche Löschen ausschließlich dieses History-Slots.

## Optionale Tizen-4.0-AVPlay-Funktionen

Grundlage: [Samsung AVPlay API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html),
[State Guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html),
[Seek-Endpunkte / Audio-FAQ](https://developer.samsung.com/smarttv/develop/faq/multimedia.html).
Methodenvorhandensein **und** gültiger Zustand werden geprüft; SDK-Ausnahmen
ergeben feste Nicht-verfügbar-Texte statt roher Fehlermeldungen.

- `getTotalTrackInfo`: nur PLAYING/PAUSED, maximal 64 gelesene Spuren. UI bietet
  per erneutem bewussten Tastendruck zyklische Auswahl; Index und validierter
  Sprachcode, unbekannte Sprache ausdrücklich unbekannt. Keine rohe Metadatenausgabe.
- `setSelectTrack(AUDIO, index)` nur PLAYING; TEXT auch PAUSED. Keine zusätzlichen
  DASH-Audiospuren behaupten (Samsung nennt dafür erst Tizen 5.0). Formatfehler
  bleiben Nicht-verfügbar, kein alternativer Player.
- `setSilentSubtitle(true/false)` zum Aus-/Einblenden, keine externen Untertitel,
  Provider, heruntergeladenen Dateien oder Textinjektion.
- `setDisplayMethod`: Original = AUTO_ASPECT_RATIO (DAR/PAR), Anpassen = LETTER_BOX,
  Ausfüllen = FULL_SCREEN (kann das Bildverhältnis verändern). Kein SET_MODE_4K.
  Modus bleibt nur im RAM und wird nach Prepare auf die nächste Quelle angewendet.

Tests: SHA-256 gegen Node-Kryptoreferenz, Boundaries/Fehler/TTL/Storage/100er-Limit,
Sessionresume und wirkliche DOM-/Remote-Handler; [Gesamtbericht](PHASE-2CDE-IMPLEMENTATION-REPORT.md).
Noch am TV: echte seekbare Filme/Episoden, unbekannte/lineare Quellen, Pause/Return,
Resume nach App-Neustart, kürzere Medien, alle tatsächlich vorhandenen Audio-/Text-
Formate, Untertitel aus, Bildmodi und Langlauf. Keine dieser Prüfungen ist Host-PASS.
