# Gemeinsame Phase-2-Geräteabnahme – StreamX 1.3.0

Stand 10.12.2026. **Plan, keine ausgeführten Gerätetests. Alle folgenden Fälle
OFFEN.** Eine zusammenhängende Abnahme aller Phase-2-Funktionen nach gesonderter
Freigabe, erfolgreichem Commit/Remote-CI und signiertem Paketcheck. Keine neuen
Zwischenreleases, keine separate Installation/Abnahme 1.2.3. Frühere 1.2.1-/1.2.2-
Eigentümerbefunde bleiben gültige historische Teilnachweise, kein PASS neuer Fälle.

## Vorbereitung und Protokoll

Samsung **GQ55Q8FNG (2018), Tizen 4.0**, tatsächliche Firmware, CSS-Viewport,
Inspectorstatus, Netzwerk und Messmethode notieren. Freigegebenen Commit, WGT-SHA256,
Version, gleiche App-/Package-/Widget-ID und Autor prüfen. Update **ohne
Deinstallation**, ohne Datenreset, Neuimport oder erzwungene Synchronisierung.
Bestehender lokaler Katalog und letzte Gruppe müssen zuerst unverändert nutzbar
sein. Private Namen/URLs, Zugangsdaten, Tokens und rohe SDK-Dumps nicht exportieren.
Medien intern nur mit neutralen Testkennungen L1/V1/E1 referenzieren.

Je Fall: Zeitpunkt, Kandidat/Firmware, Vorzustand, Aktion, beobachtetes Verhalten,
feste Fehlercodes, Zahlen/Messwerte, Ergebnis **PASS / FAIL / NICHT NACHGEWIESEN**.
Fehlende Medienfähigkeit/Metadaten gesondert kennzeichnen, nicht aus Ton oder
Zeitfortschritt auf erfolgreiches Video schließen. Bild **und** Ton kontrollieren.
Keine absichtliche Speichererschöpfung und keine automatischen Streamtests.

## Gemeinsame funktionale Matrix

| ID / Phase | Bewusster Ablauf | Abnahmekriterium |
| --- | --- | --- |
| T01 Daten/Start | Update, App-Neustart, danach ohne Internet starten | Vorhandener vollständiger Katalog und aktive Quelle erhalten; Live TV/letzte gültige Gruppe oder deterministischer Ersatz; kein automatischer Playlistdownload. Eine Netztrace nur dann als Beleg nennen, wenn tatsächlich verfügbar. |
| T02 2A Listen | Hauptnavigation Live/Filme/Serien, echte Gruppen, Suche in Gruppe und Bereich | Kein künstliches Alle; kompakte lesbare Listen; alle Bereiche erreichbar, Fokus spielt nichts ab. |
| T03 2A Paging | Große Gruppe mindestens 134 Einträge; 99/100/101 und zurück; 50./51. Gruppe soweit vorhanden; gehaltene Pfeile | Keine Lücke/Dublette/Blockade; korrekte logische Auswahl, Vor/Zurück und erreichbare Pager. Fehlende Gruppengröße als nicht geprüft kennzeichnen. |
| T04 2A Fehler/Fokus | Während Read bewusst Settings/Header/anderen Typ wählen; sicheren Ladefehler und bewussten Retry prüfen | Keine alte Antwort zieht Fokus/aktiviert einen Sender; Reverse-Retry richtige letzte Zeile; keine Repeat-Retryschleife. |
| T05 2B AVPlay | SD/HD/FHD/4K und früher problematische Quellen, Filme/Episoden bewusst starten | AVPlay einzige Engine, Bild und Ton, kein Doppel-Audio; tatsächliche Codec-/Quellenauswahl dokumentieren, keine universelle Zusage. |
| T06 2B Zapping | Mindestens 50 bewusste Senderwechsel, auch schnelle Burstwahl; gruppeninterne Grenzen | Nur neueste gültige Auswahl, keine parallele Engine, kein Wrap in fremde Gruppen; Wechselzeit ungefähr 2 s erhalten. |
| T07 2B Recovery | Sichere Netzunterbrechung/Wiederkehr, Stop/Back bei Prepare/Seek, unbekannter Fehler | Begrenzter Retry, verständliche sichere Meldung, keine Endlosschleife; BLOCKED nicht umgehen. Falls nativer Callback ausbleibt, keine sichere sofortige Freigabe behaupten. |
| T08 2C Session | Live mehrfach Vollbild→Menü→Return, gleiche Quelle, danach neue Quelle/Stop | Live-Audio im Menü, Video abgedeckt; Return/gleiche Quelle ohne zusätzlichen Open/Prepare; Stop beendet Session, Rückkehrknopf verschwindet. |
| T09 2C VOD | Spielenden und manuell pausierten Film/Episode ins Menü, Return; auch während Prepare/Seek | Automatische Menüpause; nur vorherige Playabsicht fortsetzen; manuelle Pause bleibt erhalten, kein Positionsverlust/ungewollter Retune. |
| T10 2D Transport | Geeigneter seekbarer Film/Episode; ±15 s, gehaltene Pfeile, Balken/Play/Pause, Anfang/Ende | Coalescing und Clamp, kein paralleler Seek; aktuelle/Gesamt-/Restzeit korrekt. Lineare/unklare Quellen: unbekannt/nicht verfügbar statt falscher Seekzusage. |
| T11 2D Resume | Position >10 s sichern, vollständig neu starten, Fortsetzen/Neustart/Abbrechen und History löschen | Matching Episode/Film, explizite Entscheidung; keine Live-History, keine fremde Position; echter Abschluss entfernt Resume. Kürzere Medien sicher begrenzen. |
| T12 2D Serien | Lokale M3U-Kennzeichnungen S01E01 und 1x01, mehrere Staffeln, Episoden >100, mehrdeutiger Spezialfall | Serie→numerische Staffel→numerische Episode; Back mit Elternfokus, einzelne Episode über AVPlay/Resume; unsicher gruppierbare tatsächliche Einträge direkt spielbar, keine erfundenen Daten. Xtream separat im verfügbaren Umfang erhalten. |
| T13 2D/2E Spuren/Layers | Tatsächlich vorhandene Audio-/Textspuren, Untertitel aus, alle drei Bildmodi; Overlays/Settings | Unterstützte Auswahl funktioniert, fehlende Option harmlos; Bild korrekt überlagert, kein Cyanrahmen auf Surface, sichtbarer Fokus der Controls. Keine Garantie für jedes Untertitelformat. |
| T14 2A–2F Sync | Manuell bei Playback/Overlay navigieren; erfolgreicher Wechsel mit entfernten Zeilen, sicherer Fehler und Abbruch | Laufender Stream unverändert; alte auswählbare Zeilen ungültig. Neuer Katalog/URL erst nach atomarem Commit; bei Fehler altes vollständiges Paar. Fokus/Gruppe/Navigation behalten aktuelle Absicht. |
| T15 2C–2F Lifecycle | Home/Hintergrund/Rückkehr, neue bewusste Auswahl, wiederholte Wechsel | Sichere Ressourcenfreigabe, kein automatisches Wiederstarten; alte Callbacks starten nichts. Keine neue Session durch Overlay/Sync. |
| T16 2F Stabilität | Mindestens 60 Minuten reale Wiedergabe; wiederholt Listen/Overlays/Settings/Medien wechseln | Bild/Ton und Bedienung stabil; keine wachsende Timer-/DOM-/Read-/Logoarbeit, kein Blockieren. Das beschleunigte Hostzeitmodell ersetzt diesen Fall nicht. |

## Performance und Ressourcen getrennt erfassen

Jeweils mindestens **fünf klar definierte Kalt- und Warmstarts** mit demselben
Bestandskatalog. Kaltstart z.B. erster Appstart nach bestätigtem TV-Neustart;
Warmstart verwendete Beenden-/Öffnenmethode notieren. Ist vollständiger Prozessstop
nicht bestätigt, nicht als Prozess-Kaltstart ausgeben. Offlinefall aufnehmen,
ersten Lauf und Inspector an/aus getrennt halten. Keine Dateilöschung zum Erzwingen
eines Kaltstarts. Externe Launchzeit bis sichtbare/bedienbare Liste und erste
bewusste Pfeilreaktion separat messen, Median/Spanne und Ausreißer aufzeichnen.

Über **PLAYLIST → Performance / Messwerte** nach jedem Lauf lokal notieren:

- Navigation→erster JS-Marker, Modul-Laden/Parse/Ausführen, Plattform/Seed gesamt.
- DB-Öffnung/Schema, Zeiger, aktive Generation, **Einträge und Gruppenintegrität**.
- Tatsächliche **Bulk-/Cursorbatchzahl** und geprüfte Recordzahl, IDB-Requests.
- Konfiguration/Präferenz, erste Gruppen-/Senderabfrage, DOM-Erstellung/-Update,
  Layoutprobe/Render-Timer, JS-Listenbereitschaft und erste verarbeitete Eingabe.
- Hintergrundpflege, Logoqueue und -cache; Spans überlappen und dürfen nicht
  pauschal zur Gesamtzeit addiert werden. Unbekannte Werte bleiben unbekannt.

Ziele, **keine PASS-Vorgaben ohne Messung**: Start **2–5 s**, Gruppenwechsel
**<300 ms**, Senderliste **<200 ms**, Senderwechsel ungefähr **2 s** beibehalten;
mindestens 100k unterstützte Einträge auf Softwareebene, reale Größe notieren.
Je mindestens 20 Gruppen-/Overlay-/Senderwechsel, kalt/cached getrennt, Median
und Spanne. Verfehlte Ziele mit Phase/Bedienbarkeit dokumentieren, nicht kaschieren.

DOM: 40/24 pro Liste, global **80/48**; Read-Gate **2 aktiv/4 wartend**; Cache
**3×100 Einträge + eine 50er-Gruppenseite**, ein Prefetch. Logos **3 aktiv/40 Queue/
64 Cache**. Vor/während/nach 50 Wechseln bzw. Langlauf beobachten. Bestehende
Diagnose bietet nicht alle internen Queuewerte direkt: nur tatsächlich über eine
unterstützte Inspectoransicht ausgelesene Werte berichten, sonst unbekannt.

RAM-/Flash-/Quota-/Decoderbelegung bleibt unbekannt, sofern kein tatsächlich
funktionierendes Gerätetool verfügbar ist. Optional Inspector-Heap/Timeline mit
dokumentierter Methode, nicht aus Host-RSS ableiten. Keine geratenen SDB-Kommandos,
zusätzlichen Privilegien oder pauschale `performance.memory`-Unterstützung.
Bulk-API-Verfügbarkeit und CPU-/UI-Wirkung des 250er-Batches besonders prüfen.

## Entscheidung und sichere Rückkehr

Phase 2 erst nach den neuen Gerätebefunden abschließend bewerten. Kritischer
Daten-/Fokus-/Wiedergabefehler: NO-GO und konkrete reproduzierbare Korrektur.
Ungeprüfte optionale Medien-/Ressourcen-/Crashfälle offen lassen; nur ausdrückliche
neue Eigentümerentscheidung kann verbleibende Einschränkungen akzeptieren.
30-s-Ursache erst aus echten Phasenwerten begründen, sonst weiterhin unbekannt.

Quellrückrollstand `da17289` / 1.2.3 ohne neue TV-Abnahme; zuvor AVPlay `00f37f6` /
1.2.2 mit gemeldeter Abnahme. Derselbe Autor/App-Identitäten; Downgrade nicht
garantiert, ggf. separat freigegebener höher versionierter Forward-Rollback.
Keine Deinstallation, Datenbanklöschung, automatische Sync oder Schema-Migration.
