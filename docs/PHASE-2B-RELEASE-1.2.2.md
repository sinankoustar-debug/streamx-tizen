# StreamX 1.2.2 – Releasekandidat für die produktive TV-Abnahme

Stand: 09.12.2026. Branch **ui-redesign**, Vergleichspunkt
`95170dcfcd6d6c7714687a8b020969487db0fc4c`. Der Projektinhaber gibt nach Vorlage
des [Implementierungsberichts](PHASE-2B-AVPLAY-INTEGRATION-REPORT.md) die gezielte
Releaseprüfung, Commit/Push und nach erfolgreicher tatsächlicher Remote-CI einen
signierten WGT-Build frei. **Keine Installation oder Deinstallation** dieses
Auftrags; keine zusätzlichen Playerfunktionen, Refactorings oder neuen Abhängigkeiten.

## 1. Gezielte Releaseprüfung und Bestandsschutz

Alle **25** im Implementierungsbericht aufgeführten Dateien gegen `95170dc`
geprüft: produktiver Controller/App/Remote/Videoebene, Manifeste/Releasegrenzen,
Validatoren/Workflow, Testmodell/Regressionsfälle und Dokumentation. Keine
reproduzierten kritischen P0-/P1-Blocker im geprüften Hostumfang festgestellt.
Das ist eine gezielte Releaseprüfung, kein neuer vollständiger unabhängiger
Architekturaudit oder vorweggenommener TV-Nachweis. **Keine zusätzliche
Playercodeänderung** für diese Releasevorbereitung; öffentliche Dateifingerprints
vor Commit und nach Build werden verglichen.

Bestätigt:

- **AVPlay ist die einzige produktive Engine.** Genau eine native Oberfläche,
  Plattformskript und eigener ES5-Controller; kein HTML5-Transport/Fallback,
  keine automatische Enginewahl oder MSE-/Playerbibliotheken im Release.
- Exklusiver nativer Besitzer, höchstens neueste wartende Auswahl, keine weiteren
  Native-Aufrufe während Prepare/Seek; alte Antworten dürfen nicht neu starten.
  Timeout ist kein physischer Abbruch. Bei unklarer Freigabe bleibt BLOCKED.
- Wiederverbindung begrenzt auf drei Opens je bewusster Auswahl, mit 1-/2-s-
  Backoff. Keine pauschale SET_MODE_4K-Aktivierung oder URL-/Headerumschreibung.
- App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget
  `http://streamx.local/streamx`, Profil `tv-samsung`, Tizen **4.0** unverändert.
  Widget-Version ausschließlich **1.2.2**; normalisiertes Manifest geprüft.
- Datenbank `streamx-catalog-v1`, Schema-/Recordformat 1, Parser/Indizes,
  Katalog-/URL-Publikation, Gruppenpräferenz und Read-/DOM-/Logobudgets unverändert.
  Die betreffenden Daten-/Repositorymodule sind bytegleich gegen `95170dc`.
  Kein Reset, Neuimport, automatischer Sync oder abgeschwächte Startvalidierung.
- Private `playlist-config.js` bleibt aus Git ausgeschlossen; nur im freigegebenen
  lokalen Build opak kopieren und auf unveränderte Bytes prüfen. Keine Auswertung
  oder Ausgabe ihres Textes, keine privaten URL-/Tokenwerte in diesem Bericht.

Der unvollständige **tools/test-source-selector/** bleibt unverändert lokal,
vollständig außerhalb von Commit, CI und Release-Positivliste. Keine seiner
Dateien gelöscht oder als abgenommen dargestellt. Auch `.vscode/`, private
Konfiguration, Zertifikate, Schlüssel, Signaturprofile, WGTs und lokale
Diagnose-/Builddateien werden nicht gestaged. Gezieltes Staging: die 25 geprüften
Dateien plus dieser Bericht = **26 Dateien** für den Release-Commit.

## 2. Erneute lokale Abnahme

Vorhandene Umgebung: Windows/PowerShell 5.1, Node **v26.14.0**, Python **3.15.2**,
installiertes Edge. Keine Softwareinstallation oder Änderung von Sicherheitsrichtlinien.

| Prüfung | Tatsächliches Ergebnis vor Commit |
| --- | --- |
| Produkt-/Integrationssuite | **395/395 PASS**, 364 bestehende + 31 AVPlay-Tests, 0 Fehler/Skips/Abbrüche, **228653.0588 ms** |
| Isolierte Player-Lab-Suite | **45/45 PASS**, **513.18 ms**, getrennt von Gerätetests |
| Öffentliche JS-Syntax | **48/48 PASS** |
| ES5 | **13/13** Produktionsmodule und **5/5** Probe-Runtime-Skripte PASS |
| XML / Python / IDs / Modulfolge | PASS, Version 1.2.2 und unveränderte Mindestversion/Identitäten |
| Offline-/Datenschutzprüfung | PASS, nur benannte öffentliche Kandidaten; private Datei vor Build nicht geöffnet |
| Release-Positivliste / Integrationstests | PASS, 16 öffentliche Dateien + privater Slot = **17 Quellen**, später **19 Archivdateien** |
| Hostlayouts | PASS bei 1920×1080 und 1280×720, kein Überlauf, Settingsfokus **9/9**, Listenpools innerhalb 80/48 |
| Bestehende Bash-/PowerShell-Syntax | PASS, ausschließlich `bash -n` und Parser, kein Skript-/Build-/TV-Aufruf |
| Benchmarks | **3/3 PASS**, bestehende synthetische Parser-/Repository-/Startup-Scripts mit allen Assertions |
| Git / Staging | Branch/Origin bestätigt; vor Beginn HEAD und frisch abgerufener Remote `95170dc`, keine Divergenz; nur 26 freigegebene Dateien und `git diff --cached --check` vor Commit |

Die Workflowdatei enthält weiterhin alle Bestands-/Labtests sowie die zusätzliche
AVPlay-Suite. Der tatsächlich gepushte Release-Commit muss in GitHub Actions
vollständig erfolgreich sein, **einschließlich 364 + 31 + 45 Tests**. Lokale Erfolge
werden nicht als Remote-PASS gewertet. Erst anschließend darf gebaut werden.

## 3. Exakte WGT-Grenze und Prüfverfahren

```text
config.xml
index.html
styles.css
app.js
js/m3u-parser.js
js/catalog.js
js/idb-store.js
js/catalog-repository.js
js/catalog-browser.js
js/performance-metrics.js
js/list-data.js
js/logo-loader.js
js/remote-controller.js
js/player-avplay.js
js/playback-ui.js
js/virtual-list.js
playlist-config.js
author-signature.xml
signature1.xml
```

Genau **19 Dateien**. `$WEBAPIS/webapis/webapis.js` ist eine Systemreferenz und
kein Archivbestandteil. Kein Test-/Tool-/Selector-/Probe-/Dokumentationsinhalt.
Vorbereitung über den vorhandenen `scripts/prepare-release.js`-Prozess in einem
neuen externen temporären Projekt, bestehende private Konfiguration unverändert.
Signieren über die vorhandene Samsung-Tizen-TV-Erweiterung mit dem bereits
aktiven Zertifikatsprofil **StreamX-Samsung**, ohne Projekt-Init oder TV-Launcher.
Keine Zertifikate oder Profile neu erzeugen, aktivieren oder verändern.

Nach Build werden Dateiliste/ZIP-CRC, alle öffentlichen Bytes gegen Staging und
der freigegebene Git-Stand mit üblicher Zeilenendennormalisierung geprüft.
Private Bytes müssen mit der vorhandenen Datei übereinstimmen und danach noch
unverändert sein; keine privaten Einzelhashes oder Inhalte ausgeben. Manifest,
Version, Profil, App-/Package-/Widget-ID und required_version erneut prüfen.
Beide RSA-SHA256-Signaturwerte und sämtliche SHA256-Referenzdigests einschließlich
Properties prüfen. Offline-Signaturprüfung ersetzt keine Online-Sperrlisten- oder
Samsung-TV-Vertrauensprüfung. Tatsächliche CI-/Builddaten folgen nach Abschluss
in einem reinen Dokumentationsnachtrag, ohne die Playerquellen zu verändern.

## 4. Bekannte Einschränkungen und TV-Abnahmeplan

Die [fünf positiven AVPlay-Kontrollen](PHASE-2B-AVPLAY-PROBE-RESULTS.md) bestätigen
die grundlegende Machbarkeit auf GQ55Q8FNG/Tizen 4.0, **keine produktive 1.2.2-
Abnahme**. Bewusst offen: HEVC/4K und betroffene Quellen, echtes Provider-Live-TV,
physische Ressourcenfreigabe, Firmware-Compositor, reale Smart-Remote-Folgen,
Lifecycle/Recovery, Netzwerkfehler und Langlauf. Bild niemals allein aus Ton,
Buffer-Completion oder Zeitfortschritt als erfolgreich werten.

Prepare 20 s, Seek 8 s, fehlender Fortschritt 30 s sind feste Policies, keine
gemessenen optimalen TV-Werte. Fehlender nativer Callback kann einen manuellen
App-Neustart erfordern; keine zweite Pipeline als Ausweg. Die 23-s-Startursache
bleibt ungeklärt, ebenso frühere akzeptierte Quota-/Crash-/Ressourcennachweise.
Vollständige Session-Rückkehr und Film-Timeline/Resume sind spätere Phasen.

Nach separater Geräteaktion, ohne Deinstallation oder Datenreset:

1. WGT-Fingerprint/Signatur/Identität, Gerät/Firmware und Ausgangskatalog notieren.
   Update mit gleichem Autor; vorhandener Katalog bleibt nutzbar. Offline-Neustart
   in Live TV/letzter gültiger Gruppe, kein automatischer Playlistabgleich.
2. Bekannte öffentliche Kontrollen sowie reale Live-/Film-/Serienquellen bewusst
   öffnen; Bild **und** Ton prüfen. 4K/HEVC/problematische Quellen separat und
   ehrlich bewerten, unbekannte Codecs nicht als unterstützt markieren.
3. Wiederholte schnelle Senderwechsel, gehaltene Pfeile/OK und Gruppen-/Listen-
   Grenzen einschließlich 100/101 und 50/51; nur neueste Auswahl nach verzögertem
   Prepare. Kein doppeltes Audio, kein alter Callback startet einen Sender neu.
4. Vollbild/Seitenverhältnis/Overlay an und aus, Settings/fokussierte Eingaben,
   Back, Stop, Pause/Play und geeigneter VOD-Seek. Keine Video-/Fokusrahmen oder
   verdeckten Listen; Menü-/Overlayaktionen dürfen nicht ungewollt neu öffnen.
5. Manueller Sync bei aktiver Wiedergabe: Erfolg, sicherer Fehler/Abbruch und
   entfernte Einträge. Wiedergabe nicht durch Sync neu starten; Katalog und aktive
   URL bei Fehlern erhalten. Keine absichtliche Speichererschöpfung.
6. Sichere Netzunterbrechung, Retrybudget, Stop/Home während Prepare/Seek,
   Hintergrund/Rückkehr, ausbleibende native Abschlüsse und Langlauf prüfen.
   Kein automatischer Medienneustart nach Hintergrundrückkehr behauptet.
7. App-Start separat von Medien-Prepare/Fortschritt messen; keine private Quelle,
   Titel, Credentials oder rohe SDK-/Netzwerkdumps in Ergebnisprotokolle übernehmen.

Bis tatsächliche Ergebnisse vorliegen, bleiben diese Punkte **offen / nicht
nachgewiesen**, nicht PASS. Kein Release-Tag oder Merge in main in diesem Auftrag.
Rückrollpunkt **95170dc / StreamX 1.2.1**; später ggf. gleicher Autor/Identitäten
und höher versionierter Forward-Rollback ohne Schema-Downgrade/Datenlöschung.
