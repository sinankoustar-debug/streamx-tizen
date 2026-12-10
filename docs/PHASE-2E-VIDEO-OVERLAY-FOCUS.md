# Phase 2E – Videoebene, Overlay und Fokus

Stand 09.12.2026, ergänzt 10.12.: lokaler Kandidat 1.2.3, Basis AVPlay 1.2.2.
Der Eigentümer bestätigt inzwischen den beseitigten Cyanrahmen auf **1.2.2**;
[TV-Abnahme](PHASE-2B-TV-ACCEPTANCE-1.2.2.md). Das ersetzt keine Abnahme der neuen
1.2.3-Overlays. Veröffentlichung/Build weiterhin nicht beauftragt.

Die permanente `object#video[type=application/avplayer]` bleibt am selben Elternknoten.
Native Koordinaten bleiben **0,0,1920,1080**, unabhängig vom CSS-Viewport. Vollbild
verwendet den transparenten App-Viewport; Menümodus entfernt nur die Vollbildklasse
und verdeckt die weiter laufende native Ebene mit dem undurchsichtigen `#app`.
Kein erfundenes AVPlay-Hide-API, Nullrechteck, Stop/Prepare für internen Menüwechsel
oder pauschales 4K. Die CSS-/Samsung-Compositorwirkung erfordert weiterhin den TV.

Surface und nicht bedienbare Frame-/Panelcontainer: `border:0;outline:0;box-shadow:none`.
Dies gilt ausdrücklich auch für Surface-Fokus. Button-/Input-/Timeline-Fokus bleibt
sichtbar; kein globales Abschalten. Im Host lieferte `outline:none` zunächst eine
berechnete Breite von 3 px bei Stil `none` (kein Beweis eines sichtbaren Rahmens).
Die gezielte explizite Breite 0 beseitigt auch diese Uneindeutigkeit. Die genaue
Ursache früherer cyanfarbener TV-Ränder wird dadurch nicht rückwirkend bewiesen.

Bestehende Sender-/Gruppenoverlays behalten ihre virtuellen Pools und Z-Indizes.
VOD-Overlay liegt darüber; Settings und Fehlerdialog behalten modalen Vorrang.
Neuer Resume-Dialog ist separat modal. Die Remote verarbeitet weiterhin dieselbe
einzige Enter-/Click-Route mit Zielbindung/Repeatguard. Pfeilrepeat bleibt möglich;
keine neue zweite Keyboardroute oder native Controls. Verdeckte VOD-Bedienelemente
sind zusätzlich zu `display:none` aus der Tabfolge entfernt, ihre Aktionshandler
verwerfen verspätete Aktivierungen im falschen Zustand.

Auto-Hide gibt Fokus an die Surface, Menü an die erhaltene Bibliotheksposition,
Return an Wiedergabe/Controls und Settings-Schließen an den vorherigen gültigen
Control zurück. Resume-Abbruch stellt die vorherige gültige Zeile wieder her.
Neue Modal-/Fokuskontexte schützen vor asynchroner Wiederherstellung älterer
Listen- oder Resume-Antworten. Die bestehenden 2A-/Pager-/Read-Gates bleiben erhalten.

`scripts/check-layout.js` prüft mit installiertem Edge **1920×1080 und 1280×720**:
Bibliotheks-/Sender-/Gruppenpools, Settings, VOD-Controls samt langem Titel, Resume-
Dialog, Grenzen, Surfaceborder/-outline/-shadow und sichtbaren Buttonoutline.
Diese rein synthetische HTML/CSS-Prüfung lädt weder App/private Konfiguration noch
AVPlay oder Medien. Kein Hostwert gilt als Tizen-4.0-Compositor-/Overscan-Nachweis.

Gemeinsame TV-Abnahme nach Freigabe: Bild und Ton separat, Original-/Letterbox- und
Ausfüllmodus, Menü ohne durchscheinendes Video bei weiterlaufendem Live-Audio,
Return ohne Retune, Overlay über AVPlay, Smart-Remote-Fokus bei Pause/Seek/Sync,
Settings/Resume/Fehler, gehaltene Tasten, Home und Katalog-/Gruppenränder. Bekannte
1.2.2-Gerätebefunde zuerst auswerten. Kein Build oder TV-Aufruf dieses Auftrags.
