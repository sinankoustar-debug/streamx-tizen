# Phase 2B – Implementierungsplan nach Research & Architecture

Stand: 09.12.2026. **Plan zur Prüfung; jetzt ist ausschließlich 2B.0 beauftragt.**
Basis: StreamX 1.2.1 / `14574417f7f5bd4cc1280e9546ee48f4f278df29` und die
[gemeldete TV-Abnahme 13/13](PHASE-2A-TV-ACCEPTANCE.md).
Grundlagen: [Quellen und Befunde](PHASE-2B-RESEARCH.md),
[eigener Playervertrag](PHASE-2B-PLAYER-ARCHITECTURE.md).

## 0. Umfang, Reihenfolge und Freigabegrenzen

2B verbessert später den Engine-/Session-Unterbau. Sichtbare Rückkehr zur aktiven
Session, vollständige VOD-Timeline/Resume und endgültige Rahmenkorrektur bleiben
die getrennten Phasen **2C / 2D / 2E**. Diese Anforderungen dürfen die 2B-Verträge
nicht verbauen, werden hier aber nicht heimlich mitimplementiert. Startup-
Instrumentierung/-Analyse bleibt vom Enginevergleich getrennt; keine Bootstrap-
Reparatur oder schwächere Katalogvalidierung. Kein EPG/Timeshift/Transcoding.

Wenige zusammenhängende Lieferpakete: **2B.1 isolierter Hardware-Gate → 2B.2
Controller/Adapter mit Hostintegration → 2B.3 integrierte Geräteabnahme**.
Kein Zwischenbuild je Modul. Ein isoliertes Probe-WGT und später ein integrierter
Kandidat sind wegen der nativen Engine-/Videolayergrenze begründet; beide brauchen
einen späteren expliziten Build-/Geräteauftrag. Kein heute autorisierter Build.

## 1. 2B.0 – abgeschlossene Recherche, noch keine Implementierung

Angelegt werden ausschließlich die vier Dokumente dieses Auftrags. Externe
Referenz einschließlich Tizen-/Flutterpfad, Versionen, Lizenz und in-repo-Reviews
ist mit konkreten Quellen erfasst. Architektur und Hardware-Gate sind Entwurf.
Die 23-s-Startbeobachtung bleibt ungeklärt; Messplan vorhanden. Prüfresultate dieses
Dokumentationsauftrags stehen am Ende. **Danach stoppen und Planung vorlegen.**

## 2. 2B.1 – isolierte AVPlay-/HTML5-Probe und Hardwareentscheidung

**Ziel:** Auf dem tatsächlichen Q8FN Format-, Transport-, Lifecycle- und
Videoebenenverhalten vergleichen, bevor der Produktivstandard geändert wird.
Die externe Referenz allein gilt nicht als bestandenes Gate.

**Vorgesehene Dateien, noch nicht erstellt:** `tests/tizen4-playback-probe/` mit
Manifest, ES5-Probelogik, Oberfläche und README; externe private Quellzuordnung
außerhalb Git. Eigenständige Identitäten, z. B. Paket **`Sx2bP00001`** (10
alphanumerische Zeichen), App `Sx2bP00001.PlaybackProbe`, eigenes Widget
`http://streamx.local/playback-probe`. Vor Umsetzung auf Verfügbarkeit prüfen.
Keine StreamX-IDs oder Probe-IndexedDB-IDs wiederverwenden. Vorzugsweise **keine
DB/localStorage-Nutzung**: Session, Quelloptionen und Diagnose ausschließlich RAM.

Die Probe liest weder StreamX-Konfiguration noch Datenbanken, hat keinen Zugriff
auf dessen gespeicherte Playlist und führt keinen Katalogimport aus. Testquellen
werden separat bewusst durch den Eigentümer bereitgestellt, nicht automatisch
aus StreamX extrahiert. Keine private URL oder Credentials in Code, Git, Logs,
Screenshot oder Fehlermeldungen. Generische Testlabels S01, S02 usw., keine
Ableitung aus URL/Stable-ID. Installation/Deinstallation der Probe darf StreamX
nicht ersetzen oder Daten verändern. Nur bestehendes freigegebenes Signaturprofil,
keine neuen Zertifikate oder Privilegien; kein SDB-Helfer mit Installation/Start
anderer Apps. In 2B.0 **keine** solche Datei oder Geräteaktion.

**Ablauf nach späterer Freigabe:**

1. Identitäten, Firmware, CSS-Viewport, verfügbare native Methoden und optional
   AVPlay-Version festhalten. Keine neue Tizen-10-Methode voraussetzen. Quelle
   jeweils unverändert verwenden, kein „funktionierendes“ Umschreiben verbergen.
2. Bekannte SD/HD/FHD-Kontrollen, funktionierendes 4K, 4K nur Ton, bisher nicht
   öffnende Quelle, seekbarer Film/Episode und linearer „Filmkanal“ getrennt testen.
   Private Quelle wird nicht in das Ergebnisprotokoll übernommen. Ohne geeignete
   Quelle den betreffenden Fall **nicht getestet** markieren.
3. Jede Quelle zuerst HTML5, vollständig freigeben, danach AVPlay; gleiche
   Netzwerkbedingungen soweit kontrollierbar, mindestens drei Wiederholungen je
   positiver Kontrollklasse. Kein automatischer Fallback im Vergleichslauf.
4. Systembibliothek/Object/Videoebene, native Standardpuffer und unveränderte
   Transportoptionen als Basis. Metadaten-/UHD-/UA-/Cookievariation nur einzeln
   und bei sachlichem Anlass, separat ausweisen. Keine globalen Headeränderungen,
   CORS-Ausnahmen oder Zertifikatsprüfung umgehen. Bild/Ton manuell bestätigen;
   Prepare/Buffer-Completion oder Zeitfortschritt allein sind kein Bildnachweis.
5. Seek vor/zurück, kurze Filme und Anfang/Ende, Pause→Seek→weiterhin Pause,
   Audio-/TEXT-Wechsel nur in erlaubtem Zustand/Protokoll; DASH-Audio auf 4.0 nicht
   als zugesagt testen. Unbekannte Dauer/Seekbarkeit als unbekannt darstellen.
6. Schnelles A→B→C, Stop/Zurück während Prepare und Seek, späte Erfolge/Fehler,
   Bufferstall, manuelle Wiederholung und Suspend/Resume. Den tatsächlich sicheren
   nativen Freigabepfad **nachweisen**, nicht aus einem JS-Timer ableiten. Kein
   neuer Open vor Freigabe der alten Operation. Bei nicht auflösbarem Zustand
   Fehler/Blockade statt zweiter Pipeline; Recoverygrenze dokumentieren.
7. 1920-/720-CSS-Flächen gegen normierte native Fläche, Seitenverhältnis und
   Menülayer/Overlays testen. Keine angenommenen Nullrechtecke oder erfundenen
   „hideVideo“-APIs verwenden. Undurchsichtige Menülayer können die Fläche
   abdecken, müssen aber vor Produktivwahl am TV bestätigt sein.

**Sichtbares Messprotokoll:** Lauf-/Versuchsnummer, generisches Quellenlabel,
Engine, Phase/State, native Aufruf-/Abschlusszahlen, feste Fehlercodes,
Preparezeit, erstes Fortschrittsereignis, manuelle Bild-/Tonbestätigung,
bestätigte Dauer/Seekausgang und optionale erlaubte Codec-/Formatmerkmale.
Native Speicher-/Framezahlen unbekannt, falls kein unterstützter Messweg belegt.
Niemals rohe SDK-Objekte, Track-JSON, Serverantworten oder URL ausgeben.

**Abnahme:** Kontrollen mindestens so gut wie HTML5, betroffene Quellen mit
ehrlichem Ergebnisvergleich, keine konkurrierende native Pipeline, belegte
Freigabe/Teardown, sichere Frame-/UI-Layer und Rückkehr nach Hintergrund.
Kein behauptetes „alle Sender repariert“. Scheitert das native Gate, HTML5
beibehalten; anhand des Befunds gezielt entscheiden, keine globale Umstellung.
Dateien/Tests/Resultate im späteren Probebericht dokumentieren; alle nicht
ausführbaren Codec-/Track-/Recoveryfälle bleiben offen.

## 3. 2B.2 – eigener Controller, Adapter und unveränderte 2A-Integration

**Abhängigkeit:** freigegebener Vertrag und belastbarer 2B.1-Gatebericht. Während
der Hostentwicklung kann der bestehende HTML5-Pfad unverändert Standard bleiben.

**Vorgesehene Dateien:** neue ES5-Module `js/playback-controller.js`,
`js/player-html5.js`, `js/player-avplay.js`; gezielte Verdrahtung in `app.js`,
`js/playback-ui.js`, `index.html`; native Flächen-CSS nur soweit für Adapter
erforderlich. `js/performance-metrics.js` für freigegebene Zahlenphasen, Tests/
native Zustandsmodelle, Release-Positivliste, ES5-/Strukturvalidatoren, Workflow
und README. Keine zweite Speicherimplementierung, kein neues Framework.

**Implementierungsschritte:**

1. Tests für den Architekturvertrag zuerst: Callbackabschluss, Zustände,
   Fähigkeit „unknown“, Zeitkonvertierung, Abmelden/Destroy. HTML5-Adapter in
   bestehende Funktionen einpassen, ohne neue Automatiken oder Quellenänderung.
2. Controller mit getrennten Session-/Attempt-/Operationstokens, exklusivem
   nativen Kanal, neuesten begrenzten Bewegungs-/Seekabsichten und priorisiertem
   Stop. Modellausführung muss native Busy-/State-Verstöße ablehnen.
3. AVPlay-Adapter anhand Gate, Runtimeprüfung und dokumentiertem Mindestumfang.
   UI/Nativen Zustand getrennt führen. Kein Lesen einer neuen API nur weil sie
   auf der aktuellen Samsung-Referenzseite erscheint.
4. Begrenzte klassifizierte Recovery, gemeinsames Drei-Open-Budget einschließlich
   maximal einem Fallback, Timer-/Ownercleanup. Defaultpuffer zunächst erhalten.
   Gate-unbelegte Abbruchwege nicht erfinden; unklare Freigabe blockiert neuen Open.
5. Alle bestehenden UI-Zugriffe auf Videozustand durch einheitlichen Besitzer
   ersetzen. Alte und neue Fehlerlistener dürfen nicht gleichzeitig handeln.
   Overlay-/Settings-/Gruppen-/Katalogaktionen erzeugen keinen Engine-Neustart.
   Noch keine vollständige 2C-/2D-/2E-Oberfläche implementieren.
6. Messspans für Prepare/Engine-/Seek-/Buffer-Recovery getrennt von Startup.
   Numerische Aufrufzähler machen unerlaubtes Retune sichtbar; kein Inhaltslog.

**Verbindliche automatisierte Abnahmematrix:**

| Bereich | Konkreter Test / Kriterium |
| --- | --- |
| Native API-Reihenfolge | Modelldriver weist illegale Zustände/Parallelität zurück. Prepare→Erfolg/Fehler, Seek→Callback, Pause/Stop/Close; neue Auswahl erst nach bestätigter Freigabe. |
| Races | A→B→C mit verzögertem A; Stop/Suspend/Destroy/Timeout vor und nach jedem Callback; alte Antworten dürfen weder neue Session schließen noch Play/Modal/Fokus auslösen. |
| Retry/Fallback | Transient vs Auth/Format vs unbekannt, doppelte Fehler, spät erfolgreicher alter Attempt, manueller Retry/gehaltenes OK. Maximal drei Opens insgesamt, ein Fallback, keine Schleife nach Completion oder Netz-Rückkehr. |
| Ressourcen | Native aktive Operation ≤1, konstante neueste Bedarfe, höchstens ein Retrytimer/Watchdog, Listener nach Destroy entfernt. Kein JS-Timer gibt eine physisch hängende Operation fiktiv frei. |
| Bestandsschutz 2A | Alle **364** vorhandenen Tests; Remote-Handler über 100 Sender/50 Gruppen, Gegenrichtung, Retry 99↔100, Claims/Modalpriorität, Quelle entfernt/verkleinert/kein Live bei Sync; kein stale Overlayretune. |
| Katalog und Readbudget | Gleiches Schema/Format/IDs, atomic URL-pair, Abbruch/Quota-Modelle, null Playlistrequests beim lokalen Start; zwei aktive/vier queued UI-Reads, keine neue DB-Abfrage pro Medientick. |
| UI und Player | Fokus-/Paginierung/Settings/Sync ändern keine Load-/Open-/Play-/Pause-/Quellschreibzahlen oder Position, außer bewusst angeforderter Transportaktion. Sessionrückkehr künftig ohne Retune möglich. |
| Zeit/Fähigkeiten | HTML5 Sekunden/AVPlay ms, Dauer unbekannt, Live-/lineare Movie-Fälle, kurze Inhalte, Endpunkte, mehrere Seeks nur neuestes Ziel, manuelle Pause bleibt erhalten; unerlaubte Trackkombination nicht angeboten. |
| Sicherheit | Exceptions/Metadata mit absichtlich synthetisch sensitiven Feldern einspeisen; nur feste Codes/Zahlen sichtbar. Keine URLs, Inhalte oder IDs in Diagnose; native Netzwerkoptionen unverändert durchreichen oder ausdrücklich ablehnen. |
| Maßstab/Verpackung | Bestehende 2k/10k/50k/75k/100k/200k-Skalen, DOM-/Cache-/Prefetch-/Logobudgets; neue Module in korrekter Reihenfolge/Positivliste. Syntax, ES5, XML/IDs, Python/Privacy/Release, Layouts, Benchmarks und Whitespace. |

Kein alter Test löschen/abschwächen, um einen Controllerfehler grün zu machen.
Notwendige Umstellung von Video-Spies auf Adapter-Spies muss **dieselben**
beabsichtigten/unerlaubten Aufrufe weiterhin nachweisen, zusätzlich die native
Pipeline. Echte DOM-/Remote-Handler bleiben Integrationspfad. Fake-Driver ist
kein Decoder-/DUID-/TLS-/Frame- oder nativer Crashnachweis.

**Abnahme:** alle bisherigen plus neue Tests grün; aus vollständigem Diff sind
Katalog-/URL-Publisher, private Konfiguration und Phase-2A-Budgets unverändert
belegbar; keine unbekannten Fähigkeiten als unterstützt ausgegeben. Bericht mit
Dateiliste, Verträgen, Gatebezug und Restrisiken vor Kandidatenvorbereitung.

## 4. 2B.3 – integrierter Kandidat und gemeinsame Geräteabnahme

Nur nach separater Freigabe: freie Kandidatenversion prüfen, bestehende
Signaturidentität verwenden, Release-Dateiliste um tatsächlich notwendige neue
Module aktualisieren. Die bisherige **16/18-Liste von 1.2.1 gilt nicht automatisch
für zusätzliche Module**; neue exakte Quellen-/Signaturanzahl vor Build festlegen.
Keine Probe, Fixtures, Logs, Entwicklungstools oder Dokumente im WGT.

Ein integriertes Update ohne Deinstallation, Neuimport oder Schemawechsel.
Gleiches echtes TV-/Firmware-/Katalogsetup protokollieren. Gesamte 2A-Abnahme
erhalten; zusätzlich Enginekontrollen aus 2B.1, **mindestens 50** bewusste
Senderwechsel und **60 Minuten** Wiedergabe/Langlauf, VOD-Seek/Pause,
Netzunterbrechung soweit sicher, App-Hintergrund/Rückkehr, Settings/Overlays und
manueller Sync bei aktiver Session. Kein absichtliches Speichererschöpfen.
Startzeit und Medien-Start/Bufferzeit getrennt erfassen.

**Abnahme:** keine 2A-Regressionsbeobachtung, keine alten Callbackaktionen oder
Parallelplayer, betroffene Quellen ehrlich bewertet, Zustände/Fehler bedienbar,
Katalog unverändert erhalten. Ungetestete Quellen/Firmwarefunktionen bleiben
offen. AVPlay darf erst dann Standard sein, wenn der konkrete Gate belegt ist;
bei nicht erreichter Abnahme keine globale Auslieferung als „behoben“ deklarieren.
Remote-CI und wirkliche TV-Tests getrennt dokumentieren. Kein Release-Tag allein
auf Basis von Hostmodellen.

## 5. Separate Messaufgabe für die 23-s-Startbeobachtung

Vor Playbackinitialisierung existierende Startupwerte auswerten. Fünf definierte
Starts je relevanter Vergleichsgruppe, Launch→frühestes JS extern messen,
Open/Vollvalidierung/Metadaten+Gruppe/erste Seite/DOM/Layoutproxy/erste echte
Bedienaktion/Nachlauf getrennt. Kataloggröße und Zahl der Vollprüfungen zählen,
keine Inhalte exportieren. Fehlende Queue-/Vor-JS-/Paintwerte als unbekannt
kennzeichnen; nur notwendige additive Instrumentierung in eigenem Schritt.
Details und konkrete Quellstellen in Research §5.

**Abnahme dieser Messaufgabe:** nachvollziehbares Protokoll mit Bedingungen,
gleichbleibenden Integritätsprüfungen und getrennten Phasen, keine behauptete
Ursache aus bloßer zeitlicher Nähe zu einem Timeout. Ein möglicher späterer
Optimierungspatch braucht eigenen nachgewiesenen Befund und Auftrag; keine
Reduktion der Prüfung in 2B.0/2B zur kosmetischen Startupverkürzung.

## 6. Aktuelle Prüfungen und offene Entscheidungen

Erneut ausgeführt am unveränderten 1.2.1-Ausgangspunkt (Windows/PowerShell 5.1,
vorhandenes Node v26.14.0, Python 3.15.2):

| Prüfung | Ergebnis dieses Auftrags |
| --- | --- |
| Bestehende vollständige Hostsuite | **364/364 PASS**, 0 Fehler/Skips/Abbrüche, **179450.4825 ms**. Keine Tests geändert oder ergänzt. |
| Vier bestehende Zusatzprüfungen | **4/4 PASS**, **1443.8319 ms**; Teilmenge der Suite, keine vier weiteren verschiedenen Tests. |
| Öffentliche JavaScript-Syntax | **34/34 PASS**. |
| Produktions-ES5-Grammatik | **12/12 PASS**. |
| Offline-Struktur / Datenschutz / Modulreihenfolge | **PASS**. |
| Python-Struktur / Manifest / Identitäten | **PASS**, Version 1.2.1 und unveränderte Tizen-4.0-/App-/Package-/Widgetwerte. |
| Release-Positivliste, nur `--check` | **PASS**, 15 öffentliche Dateien + privater Slot; keine Konfiguration gelesen und kein Releaseverzeichnis erstellt. |
| Neue Dokumente | **PASS**, UTF-8/Whitespace/Schlussnewline; **90 Links**, davon **39 lokale Ziele** mit Zeilen-/Überschriftsankern und **32 gepinnte externe Quellverweise** gegen die tatsächlich gelesenen Dateien/Zeilen geprüft. Die übrigen Links sind öffentliche Hersteller-/Commit-/PR-/CI-Seiten. |
| Bestandsschutz | Bestehende versionierte Dateien und Index gegen `1457441` unverändert; ausschließlich die vier beauftragten Markdown-Dateien neu. `.vscode/` unberührt und nicht gelesen. |

Kommandos: bestehender vollständiger Testaufruf in
`.github/workflows/validate.yml`, vier gezielte Zusatzfälle, `node --check`,
`node --expose-internals scripts/check-es5.js`, `node scripts/validate-offline.js`,
`node scripts/prepare-release.js --check`, vorhandenes Python
`-B scripts/validate-project.py` und `git diff --check`; neue unversionierte
Markdown-Dateien zusätzlich direkt geprüft. Roh-TAP nur temporär unter
`$env:TEMP/streamx-2b0-baseline.tap` bzw. `streamx-2b0-extra.tap`.
Keine neue Benchmark-/TV-Messung, kein frischer Remote-CI-Lauf ohne Commit/Push.
Vorherige Benchmark-/CI-Werte bleiben im Releasebericht historisch zugeordnet.
Externe Player und deren Tests wurden **nicht** ausgeführt. Keine neue
Geräteprüfung, kein Build/Commit/Push dieses Rechercheauftrags.

Offen für den nächsten Auftrag: konkreter Probe-Dateiscope, zulässige separat
bereitgestellte Quellen, nachgewiesener nativer Unterbrechungsweg, Enginewahl nach
Gate, empirisch geeignete Timeout-/Pufferwerte und tatsächliche Startup-Aufteilung.
Hardwareunterstützung bleibt eine Fähigkeits-/Inhaltskombination, keine Zusage
„alle 4K-Sender“. Scope und Phase-2A-Bestandsschutz müssen vor jedem Folgeschritt
sichtbar geprüft werden. **Nach Recherche/Planung stoppen.**
