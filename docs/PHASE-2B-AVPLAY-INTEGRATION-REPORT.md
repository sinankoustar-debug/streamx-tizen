# StreamX 1.2.2 – produktive AVPlay-Integration

Stand: **09.12.2026**, Branch `ui-redesign`, Basis
`95170dcfcd6d6c7714687a8b020969487db0fc4c`. Lokaler Kandidat, **kein Commit/Push,
WGT-Build oder Installieren**. Nach Vorlage dieses Berichts stoppen.

## 1. Verbindliche Strategie und Evidenzgrenze

Der Projektinhaber entscheidet für **Samsung AVPlay als einzige produktive
Wiedergabe-Engine**. Grundlage sind fünf öffentliche HLS-/MP4-Kontrollen mit
Bild und Ton auf GQ55Q8FNG/Tizen 4.0, subjektiv schnellem Start und subjektiv mit
HTML5 vergleichbarer Qualität. [Gemeldete Ergebnisse](PHASE-2B-AVPLAY-PROBE-RESULTS.md)
bewahren auch die zuvor gemeldeten fünf HTML5-Vergleiche. Keine neuen TV-Tests
dieses Auftrags; die Probeergebnisse sind keine Abnahme des produktiven 1.2.2.

Keine automatische Enginewahl, kein HTML5-Fallback, keine Sender-Enginepräferenzen,
MSE/hls.js/mpegts.js/Shaka/dash.js oder weiteren Forschungs-/Vergleichsphasen.
Historische Dokumente und Probe bleiben erhalten. Die
[Phase-2-Roadmap](PHASE-2-IMPLEMENTATION-PLAN.md) und der
[Performance-Plan](STREAMX-PERFORMANCE-PLAN.md) enthalten den verbindlichen Nachtrag;
frühere Fallbackvorschläge sind überholt, nicht nachträglich als umgesetzt markiert.

HEVC/4K, echte Provider-Live-Streams, Lifecycle/Recovery und Stabilität werden
ausdrücklich zur **produktiven Geräteabnahme verschoben**. Kein weiterer
isolierter Gate als Implementierungsvoraussetzung, keine ungeprüften PASS-Werte.
Die Startbeobachtung von 23 s bleibt ohne bestätigte Ursache. Bootstrap,
Integritätsprüfung und IndexedDB werden dafür nicht geändert.

## 2. Vollständige Dateiliste dieses Implementierungsumfangs

**25 Dateien**, davon fünf neu. Bestehende Änderungen/Dateien nicht verworfen:

| Datei | Änderung |
| --- | --- |
| `js/player-avplay.js` **neu** | Eigenständiger ES5-Controller, einziger nativer Besitzer, Zustände/Token/Watchdogs/Retry/Diagnosen |
| `app.js` | Lazy-AVPlay-Verdrahtung, Auswahl und Transportübergabe, sichere Fehlermeldungen, Lifecycle und Diagnoseansicht |
| `js/playback-ui.js` | Native Transport-/Info-Schnittstelle statt HTML5-Methoden; bestehende Paging-/Overlaylogik erhalten |
| `js/remote-controller.js` | Native Oberfläche über unveränderte ID `video` als Aktivierungsziel erfassen |
| `index.html` | Ein natives AVPlay-Object statt Video; Systemskript, Modulreihenfolge, zugänglicher Status/Fehlertext |
| `styles.css` | Transparente native Fläche, undurchsichtige Bibliothek, bestehende Overlays und Fokus auf Bedienelementen; kein Fokusrahmen auf Surface |
| `config.xml` | Ausschließlich Widget-Version 1.2.1 → **1.2.2** |
| `scripts/check-es5.js` | Neues Produktionsmodul aufnehmen |
| `scripts/prepare-release.js` | 16 öffentliche Module/Assets + privater Slot; Systemskript als einzige nicht kopierte Plattformreferenz zulassen |
| `scripts/validate-offline.js` | AVPlay-Modulfolge/1.2.2, weiterhin strenge Identitäts-/Datenschutzprüfung ohne private Datei |
| `scripts/validate-project.py` | Version, Plattformskript und Modulfolge |
| `.github/workflows/validate.yml` | AVPlay-Syntax und zusätzliche native Hostsuite; Bestands- und Probeprüfungen erhalten |
| `tests/helpers/avplay-model.js` **neu** | Native Zustands-/Busy-Prüfung, manuell verzögerbare Callbacks, Fehler und Zähler |
| `tests/helpers/app-model.js` | Native Simulation einbinden, echte HTML5-Transportaufrufe ablehnen, Lifecycle/Cleanup |
| `tests/avplay.test.js` **neu** | 31 neue Lifecycle-/Race-/Retry-/Transport-/Remote-/Sync-Regressionsprüfungen |
| `tests/app-data.test.js` | Tatsächliche neue Skriptreihenfolge erwarten |
| `tests/phase2-a.test.js` | Genau eine permanente native Oberfläche statt einer HTML5-Oberfläche erwarten |
| `tests/phase2-b.test.js` | Native Fläche/Version, native Endpunktregel und konkrete Fehler-/Settings-Fokusregeln prüfen |
| `tests/phase2a-remediation.test.js` | Native Fehlerfreigabe vor Snapshot des späteren unabhängigen Read-Callbacks erfassen |
| `tests/release-package.test.js` | Strikte Anzahl **17/19** statt 16/18; alle bisherigen Positiv-/Negativfälle erhalten |
| `README.md` | Aktueller AVPlay-Kandidat, Plattform-/Paketgrenze, 1.2.1 als historische TV-Abnahme, neuer Vergleichspunkt |
| `docs/STREAMX-PERFORMANCE-PLAN.md` | Strategienachtrag, akzeptierte Verschiebungen, Bestandsschutz |
| `docs/PHASE-2-IMPLEMENTATION-PLAN.md` | Verbindliche neue Roadmap über historischer Planung |
| `docs/PHASE-2B-AVPLAY-PROBE-RESULTS.md` **neu** | Tatsächlich gemeldete TV-Ergebnisse und offene Nachweise |
| `docs/PHASE-2B-AVPLAY-INTEGRATION-REPORT.md` **neu** | Dieser Bericht |

Separater, bereits vor Strategieänderung begonnener Stand unter
`tools/test-source-selector/` bleibt **unversioniert, unvollständig und nicht
freigegeben**. Er wird nicht weiterentwickelt, nicht in Release/CI eingebunden
und nicht für die AVPlay-Abnahme gezählt. Sein letzter unterbrochener Auftrag
hatte 22/23 synthetische Tests bestanden; der Host-Header-Simulationsfall blieb
ungeklärt. Keine Fertigstellung oder Sicherheitsfreigabe dieses Werkzeugs behauptet.
Die vorhandene `.vscode/` bleibt unberührt. Keine dieser Dateien gelöscht.

## 3. Implementierter Playervertrag und Ressourcenbesitz

`StreamXAVPlay.create({api,onState,onError,onMessage,now?,setTimeout?,clearTimeout?})`
initialisiert **keine native Wiedergabe beim App-Start**. Erst bewusste Auswahl
prüft SDK und Methoden. Fehlt AVPlay, gibt es einen verständlichen Fehler und
keinen HTML5-Ersatz. Das gemeinsame Modul-Lease verhindert auch, dass eine zweite
Controllerinstanz eine andere native Session öffnet.

| API | Verhalten |
| --- | --- |
| `select(entry, callback?)` | URL bleibt ausschließlich intern; Live versus VOD aus bestehendem Typ. Ein aktiver Versuch und höchstens die neueste wartende Auswahl; übersprungene Auswahl meldet CANCELLED. Kein FIFO bei Repeat. |
| `play / pause` | Explizite Transportabsicht; während Prepare/Seek nur gewünschte Pause/Play speichern, keine konkurrierende native API. |
| `stop` | Wartende Auswahl/Retry/Resumeabsicht sofort verwerfen; alte Erfolge dürfen nicht Play auslösen. Native Freigabe zusätzlich abwarten. |
| `seekBy(ms)` | Nur VOD, endliche bekannte Dauer >2 s und Position; 1-s-Abstand zu Anfang/Ende. Eine native Operation plus höchstens ein neuestes Ziel. Dauer allein ist kein bewiesener Seekbarkeitstest; tatsächliche Unterstützung bleibt Geräteprüfung. |
| `snapshot / getInfo` | Diagnosegeeigneter Zustand und begrenzte Events; getInfo liest optionale native Metadaten ausschließlich ohne offene Operation. Keine Quelle, Stable-ID, Gruppen-/Such-/Anbieterinformationen. |
| `suspend / resume` | Hintergrund fordert Stop an und hält genau eine flüchtige Rückkehrabsicht. Resume ist explizite Schnittstelle für spätere Sessionbedienung, erhält manuelle Pause. Wiederholte Suspend-Signale zerstören die Absicht nicht; expliziter Stop verwirft sie. |
| `destroy` | Neue Starts sperren, Timer/Bedarfe abbrechen; offene Operation hält Besitz bis zu ihrem echten Abschluss. |

Native Reihenfolge: `getState(NONE) → open → setDisplayRect(0,0,1920,1080) →
setListener → prepareAsync → play`. Optionale Metadaten erst in zulässigem
PLAYING-/PAUSED-Zustand. Kein synchrones Prepare, kein Video-src/HTML5-play/pause,
kein Netzwerk-Preflight oder Provider-URL-/Headerumbau. **SET_MODE_4K wird nicht
gesetzt**; keine neue Berechtigung und keine kopierte Plattformbibliothek.

Sessionowner, Operationabschluss und Watchdoggeneration werden unabhängig
geprüft. Alte Prepare-/Seek-/Listener-/Timerantworten dürfen weder eine neue
Session schließen noch neue Playbackabsicht erzeugen. Callbackabschlüsse werden
einmalig behandelt, Observerexceptions abgefangen. Reentrante Stop-Aktionen nach
Statusmeldungen dürfen keinen anschließenden alten Open/Seek auslösen.

### Timeouts und kontrollierte Wiederverbindung

- Prepare **20 s**, Seek **8 s**. Solange der native Callback fehlt, **keine**
  weitere AVPlay-API, auch kein State-/Metadatenread während Seek. Timer bedeutet
  **BLOCKED**, nicht erfolgreiches Cancel oder frei erfundenes Close.
- Trifft der Callback später ein, wird die alte Session geschlossen und NONE
  geprüft; erst dann darf die neueste noch gültige Auswahl öffnen. Scheitert Close
  oder ist NONE nicht bestätigt, bleibt der globale Besitz gesperrt.
- Fehlender Zeitfortschritt bei gewünschtem Play: **30 s**; Pause ist ausgenommen.
  Dann nur nach gesicherter Freigabe kontrolliert neu öffnen.
- Bekannte Verbindungsfehler: höchstens zwei Wiederholungen mit **1 s / 2 s**
  Backoff, also **maximal drei Opens** je bewusster Auswahl. Format-/unbekannte
  Fehler, manuelle Pause, Stop, Suspend und echtes Ende führen nicht zu einer
  unbegrenzten Reconnectschleife. Neue Auswahl ersetzt einen alten Retry.
- Zeitwerte sind feste vorsichtige Produkt-Policies, **keine auf dem Q8FN
  gemessenen optimalen Werte**. InvalidAccessError unterscheidet nicht zuverlässig
  Netzwerk-/Anbieter-/Authentifizierungsursachen; das Budget bleibt auch dann drei.

Es gibt höchstens einen Operations-/Fortschrittswatchdog oder einen Retrytimer,
eine neueste Auswahl und ein neuestes Seekziel. Ereignisring **128** Einträge;
keine dauerhaften Logs, Credential-/URL-Ausgaben oder zusätzlichen Datenkopien
ganzer Kataloge. Physische Decoder-/Netzfreigabe bleibt trotz API-Indiz NONE eine
noch offene Geräteprüfung, nicht aus JavaScript-Timing bewiesen.

## 4. App, Remote, Videoebene und unveränderte Daten

Vorhandene IDs/Fokus-/Overlayobjekte bleiben; `video` ist jetzt ein einziges
`object type="application/avplayer"`. Alle Transportaktionen verwenden den
Controller. Info nutzt Millisekunden/optionale native Metadaten, keine HTML5-
Ranges. Native Playbackfehler geben Ressourcen frei und zeigen feste Texte;
Settings oder ein inzwischen neuer Bibliothekskontext werden dabei nicht vom
asynchronen Fehlerfokus überfahren. Overlay-/Gruppen-/Such-/Sync-Aktionen öffnen
keine Session neu. Medienwechsel passieren weiter nur durch bewusste Aktivierung.

`$WEBAPIS/webapis/webapis.js` kommt vom TV. Native Koordinaten bleiben **1920×1080**
auch bei CSS-720p. Hintergrund von Surface und Vollbildcontainer transparent,
Bibliotheksoberfläche weiterhin dunkel/undurchsichtig. Buttons/Inputs behalten
Fokusmarkierungen; die Videooberfläche hat keinen cyanfarbenen CSS-Outline.
Hostgeometrie beweist keine tatsächliche Samsung-Compositor-/Videoebene.

Home/Sichtbarkeitswechsel fordert sicheren Suspend/Stop an. Rückkehr löst **keinen
automatischen Medienstart oder Playlistdownload** aus; erneut bewusst wählen.
Ein späterer „Zur Wiedergabe“-Knopf, vollständige Sessionoberfläche, Timeline und
persistentes Resume gehören weiter zu 2C/2D. Die Schnittstellen sind vorhanden,
keine zusätzlichen Katalog-/Resume-Stores oder Privilegien eingeführt.

Byte-/Diff-Bestandsschutz gegen `95170dc`: `js/idb-store.js`,
`js/catalog-repository.js`, `js/m3u-parser.js`, `js/catalog.js`,
`js/catalog-browser.js`, `js/list-data.js`, `js/virtual-list.js`,
`js/logo-loader.js` und die isolierte AVPlay-Probe unverändert. Damit bleiben
DB `streamx-catalog-v1`, Schema/Recordformat 1, aktives/vorheriges Katalog-URL-Paar,
Integritätsprüfungen, 250er-Staging, Gruppenpräferenz und Read-/DOM-/Logobudgets
erhalten. App-/Package-/Widget-ID, Profil und Tizen 4.0 unverändert; normalisierter
Manifest-Fingerprint mit Versionsausnahme geprüft. Private `playlist-config.js`
weder gelesen noch geändert; Ignore-Regel unverändert.

## 5. Tests und Validierungen

Umgebung: Windows/PowerShell 5.1, vorhandenes Node **v26.14.0**, Python **3.15.2**,
vorhandenes Edge. Keine Installation oder Änderung einer Sicherheitsrichtlinie.

| Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| Abschließende Gesamtsuite | **395/395 PASS** = sämtliche 364 bestehenden + **31 neue** AVPlay-Fälle, 0 Fehler/Skips/Abbrüche, **250257.3756 ms** |
| Unveränderte Player-Lab-Suite | **45/45 PASS**, **871.6349 ms**; zusammen **440 unterschiedliche bestandene Tests** |
| Öffentliche JS-Syntax | **48/48 PASS**; inaktiver Selector nicht Teil dieser Produktprüfung |
| Produktions-ES5 | **13/13 PASS**, einschließlich neuem Controller; Probe zusätzlich **5/5 PASS** |
| XML / Python-Struktur / Identitäten | PASS, genau Version 1.2.2, übriger Manifestinhalt unverändert |
| Offline-/Datenschutz-/Modulprüfung | PASS; keine private Konfiguration gelesen |
| Release-Positivliste und Tests | PASS, **17 Quellen / erwartete 19 signierte Dateien**, kein tatsächliches WGT |
| Hostlayouts | PASS bei **1920×1080 und 1280×720**, kein Überlauf, Settingsfokus **9/9**, gemeinsame Zeilenpools 43/43 bzw. 30/30 innerhalb 80/48 |
| Drei bestehende Benchmarks | **3/3 PASS**, 2k/10k/50k/100k synthetisch; alle Assertions, kein TV-Messwert |
| Bestehende PowerShell/Bash-Syntax | PASS, nur Parser bzw. `bash -n`, keine Skript-/Build-/Geräteausführung |
| Whitespace / Datenschutz / Bestandsschutz | `git diff --check` und öffentliche neue Dateien geprüft; kein Zugriff auf private Dateien |
| CI | Workflow um AVPlay-Syntax und native Suite erweitert, Bestands-/Labtests erhalten; **kein neuer Remote-CI-Lauf ohne Commit/Push** |

Die anfängliche Bash-Prüfung scheiterte an der Sandbox-Signal-Pipe. Mit erlaubtem
lokalem Prozessstart wurde ausschließlich `bash -n` erfolgreich wiederholt;
kein Build oder TV-Befehl. Gleiches erlaubtes Node-Prozessstartverfahren wie bei
den bisherigen Tests. Nicht ausführbare Geräteprüfungen bleiben offen.

### Aussagekraft und begründete Testanpassungen

Keine bestehenden Tests entfernt, deaktiviert oder mit geringeren Budgets
versehen. Die 364 Fälle bleiben erhalten. Neue Modulfolge, native Oberfläche,
Version und zusätzliche Produktionsdatei verlangen entsprechend genaue neue
Struktur-/Paketwerte statt der alten 16/18-Anzahl.

Vier anfänglich rote Bestandsfälle wurden am neuen tatsächlichen Vertrag
nachgewiesen und gezielt angepasst:

1. VOD-Ziel am Ende liegt nativ 1 s innerhalb der bekannten Dauer (34 statt 35 s;
   anschließender Rücksprung 19 statt 20 s), nicht an problematischen Endpunkten.
2. Nativer Formatfehler gibt die Quelle frei; Dismiss darf **nicht neu öffnen**.
   Die vorherige HTML5-Erwartung einer unveränderten fehlerhaften Quelle entfällt.
3. Playbackfehler über Settings **behält den aktuellen Feldfokus** statt einen
   neuen modalen Fokus über den Dialog zu legen.
4. R2/R7 erfasst den Playbackzustand **nach** dessen eigener Fehlerfreigabe,
   bevor die unabhängig verspätete Readantwort ausgelöst wird. Diese Readantwort
   darf weiterhin weder retunen noch den neueren Fokus überschreiben.

Die Legacy-DOM-Suite führt native Prepare-/Seek-Callbacks standardmäßig sofort
aus, damit frühere synchrone Aktivierungsassertions weiterhin den Dispatch
prüfen. Ihre bisherigen `src/playCalls/pauseCalls/loadCalls`-Beobachtungsfelder
auf dem Surface zählen jetzt **native** Open/Play/Pause/Close-Aufrufe; echte
HTML5-Transportmethoden werfen im Modell. Das ist keine echte Videoimplementierung.
Die neue native Suite verwendet dagegen **explizit verzögerte** Operationen und
weist jeden unzulässigen State-/Parallelaufruf zurück, einschließlich Meta-/State-
Reads während Seek. Sie prüft auch den realen App-/Remote-/Settings-/Sync-Pfad.
Sofortige DOM-Modellantworten werden nicht als nativer Lifecyclebeweis ausgegeben.

Die 31 Fälle decken Idle/SDK-Ausfall, API-Reihenfolge, exklusiven Besitz,
A→B→C, Stop/Destroy, alte Callbacks/Watchdogs, Retrybudgets und Abbruch, Format-
und Netzwerkfehler, Seek-Serialisierung/Coalescing/Pause/Timeout, Closefehler,
Stall/Pause, Ende, Suspend/Resume/Stop, Observerfehler/Reentranz, sichere Diagnosen,
Modulwiring sowie Remote/Sync/Settings/Hintergrundintegration ab.

### Hostbenchmarks – keine TV-Performancebehauptung

Bestehende Scripts, synthetische Daten, drei Benchmarks nacheinander; teilweise
parallel zur Gesamtsuite auf demselben Host. Deshalb kein belastbarer A/B-
Geschwindigkeitsvergleich oder Schluss zur gemeldeten 23-s-TV-Startursache.

| Einträge | Parser median ms | Repository-Import+Prüfung ms | Gruppenpage ms | Erster Senderknoten im Startupmodell ms |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 14.247 | 300.782 | 0.667 | 254.546 |
| 10.000 | 44.192 | 1400.814 | 0.753 | 481.458 |
| 50.000 | 219.895 | 6847.147 | 0.781 | 1846.622 |
| 100.000 | 344.590 | 14381.300 | 2.156 | 5362.296 |

Alle Startupgrößen: **0 Playlistrequests**, **0 vollständig materialisierte
State-Einträge**, je **16** Sender-/Gruppenbuttons. Die Gesamtsuite enthält
weiterhin 75k/200k und große Einzelgruppen. Kein native-IDB-/Flash-/RAM-/Paint-
oder Medienstartnachweis. Player-Prepare/erster Fortschritt werden separat in
der Diagnoseansicht geführt, nicht als App-Start oder tatsächlich erstes Bild.

Rohresultate ausschließlich temporär: `streamx-avplay-final.tap`,
`streamx-avplay-native.tap`, `streamx-avplay-lab-final.tap`,
`streamx-avplay-layout.log`, `streamx-avplay-{parser,repository,startup}.json`
unter `$env:TEMP`. Keine privaten Diagnoseartefakte oder echten Quellen.

## 6. Release-Dateiliste, Risiken und nächster Schritt

Exakte freigegebene Quellen für einen **später separat beauftragten** Build:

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
```

Die Systembibliothek ist **kein Archivbestandteil**. Tests, Lab, inaktiver
Selector, Tools, Dokumente, Debug-/Builddateien bleiben ausgeschlossen. Mit zwei
Signaturen wären 19 Dateien zu prüfen. Privaten Seed nur im später ausdrücklich
freigegebenen lokalen Build opak übernehmen; kein Zertifikat verändert.

Offene, vom Eigentümer bewusst in die produktive Abnahme verschobene Risiken:
Decoder/HEVC/4K/echte Live-Streams, physische Freigabe trotz API-NONE, hängende
native Operationen, Buffer-/Retrywerte, reale Remote-Gesten, Compositor/Overlays,
Netzfehler/Seek/Home/Rückkehr und Langlauf. Keine allgemeine Zusage, dass jeder
früher problematische Sender jetzt funktioniert. Keine automatische Bildprüfung.

Nächster Schritt nach Prüfung dieses Berichts: ausdrücklich beauftragter
1.2.2-Kandidat und **eine kombinierte produktive TV-Abnahme**, Update ohne
Deinstallation. Bekannte öffentliche Kontrollen, echte Live-/Film-/Serienquellen,
betroffene 4K/HEVC-Fälle, wiederholte Senderwechsel, Pause/Seek/Stop, Home,
Überlagerungen/Settings und manueller Sync unter aktiver Wiedergabe gemeinsam
prüfen. Keine weitere Architektur- oder Forschungsphase vorgeschlagen.

Rückroll-/Bestandspunkt bleibt **95170dc / produktives StreamX 1.2.1**, inklusive
Phase-2A-Korrekturen und kompatiblem Katalog. Spätere Rückkehr gegebenenfalls als
höher versionierter Forward-Rollback mit gleicher Identität/Autor, ohne
Deinstallation, Schema-Downgrade oder Löschen von TV-Daten. Keine solche Aktion
dieses Auftrags. **Implementierung und Hostabnahme vollständig, TV-Abnahme offen.**
