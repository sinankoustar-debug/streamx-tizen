# StreamX 1.2.1 – Phase-2A-TV-Testkandidat

Stand: 09.12.2026. Branch `ui-redesign`, Repository
`sinankoustar-debug/streamx-tizen`. Ausgangs-/Vergleichspunkt:
`2614eba6c76b5f6514583f28a5c3c1d43f68a017`.

## 1. Ausdrückliche Freigabe und Grenzen

Der Projektinhaber **verzichtet ausdrücklich auf ein weiteres unabhängiges
Re-Review** der nachgebesserten Phase 2A und **akzeptiert das verbleibende Risiko
für diesen TV-Testkandidaten**. Er beauftragt Version 1.2.1, Dokumentation,
wiederholte automatische Prüfungen, einen zusammenhängenden Commit und Push
ausschließlich nach `origin/ui-redesign` sowie die Prüfung des tatsächlichen
GitHub-Actions-Laufs.

Das empfohlene Re-Review wird **übersprungen, nicht als PASS bewertet**. Es gibt
keine neue unabhängige GO-Bewertung. Die frühere NO-GO-Analyse bleibt als
historische Evidenz erhalten; die sieben Befunde und ihre Hostkorrekturen stehen
im [Remediation-Bericht](PHASE-2A-REMEDIATION-REPORT.md). Die Eigentümerentscheidung
ersetzt die dortige Re-Review-Voraussetzung ausschließlich für die Vorbereitung
dieser Testversion. Eine tatsächliche Geräte-/Releaseabnahme ist weiter offen.

**Kein WGT/Build, keine Installation, Deinstallation oder sonstige Geräteaktion,
kein Release-Tag, Merge nach main oder Beginn von Phase 2B.** Kein privates
Releaseverzeichnis wird erstellt. Releasetests verwenden ausschließlich
synthetische temporäre Verzeichnisse und eine künstliche Konfiguration.

## 2. Versionsverfügbarkeit und Änderungsscope

Vor Änderungen: `git fetch origin`; lokaler HEAD und `origin/ui-redesign` beide
`2614eba`, **0 ahead / 0 behind**. Remote-Refs/Tags, Manifestgeschichte aller lokal
vorhandenen Remote-Branches und die GitHub-Releases wurden geprüft. Keine
Manifestversion 1.2.1 in der Historie, keine Remote-Tags, GitHub-Releases leer;
`main` und `tv-redesign` tragen Manifest 1.0.0, `ui-redesign` zuvor 1.2.0.
Damit ist **1.2.1 im geprüften Repository-/Releasebestand frei**. Daraus wird keine
Behauptung über unbekannte privat erzeugte Pakete abgeleitet.

1.2.1 ist ein Patch-Testkandidat für Navigation/Paging und die sieben
Reviewkorrekturen gegenüber installiertem 1.2.0. Die bestehenden lokalen
Phase-2A-Änderungen werden zusammen veröffentlicht. In diesem Vorbereitungsauftrag
werden **keine weiteren Funktionen, Refactorings oder Fehlerkorrekturen** ergänzt.
Quellfingerprints der übernommenen Produktivmodule und Navigationstests wurden
vor/nach der Versionsvorbereitung verglichen und bleiben identisch.

Neu geändert werden ausschließlich die Manifestversion, die dazu passenden
Versionsassertions in drei Release-/Strukturvalidatoren und einem vorhandenen
Manifesttest sowie README/Release-Dokumentation und ein Entscheidungsnachtrag im
Remediation-Bericht. Keine alte Testanforderung wird gelockert; die neue Version
wird weiterhin exakt geprüft, der normalisierte Manifest-Identitätshash bleibt
unverändert.

## 3. Identitäten und Bestandsschutz

| Merkmal | Unverändert |
| --- | --- |
| App | `StrmX2026A.StreamX` |
| Package | `StrmX2026A` |
| Widget | `http://streamx.local/streamx` |
| Profil / Mindestversion | `tv-samsung` / `required_version="4.0"` |
| IndexedDB | `streamx-catalog-v1`, Schema 1, Recordformat 1 |
| Katalog | Bestehende Generationen, aktive/vorherige Katalog-/URL-Paare und Gruppenpräferenz; kein Reset, Schemawechsel, Neuimport oder automatischer Sync. |
| Signatur | Bestehender Autor/Zertifikatsprofil unverändert; Zertifikate und Profile weder gelesen noch geändert. |
| Private Konfiguration | Nicht geöffnet, verändert oder gestaged. `.gitignore`-Schutz für `playlist-config.js` erhalten. |

Vorhandener TV-Katalog mit 74.799 Einträgen bleibt formatkompatibel. Dies ist ein
Quell-/Datenvertragsnachweis; **Update und Datenerhalt unter 1.2.1 müssen auf dem
TV noch bestätigt werden**. Späteres Update mit gleichem Autor ohne Deinstallation;
keine Änderung an den TV-Daten in diesem Auftrag. ES5/Tizen 4.0 bleiben verbindlich,
keine neue API/CSS-Voraussetzung, Abhängigkeit oder Berechtigung, kein EPG.

## 4. Vollständige Release-Positivliste

Die unveränderte Positivliste aus `scripts/prepare-release.js` enthält:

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
js/playback-ui.js
js/virtual-list.js
playlist-config.js
```

**15 öffentliche Quelldateien plus ein privater Konfigurationsslot = 16 Quellen**.
Erwartetes späteres signiertes Archiv: zusätzlich `author-signature.xml` und
`signature1.xml`, also **18 Archivdateien**. Kein Archiv wurde erstellt oder
geprüft; die tatsächliche Dateiliste und Signatur nach einem gesondert
freigegebenen Build bleiben zu prüfen. Der Konfigurationsslot gehört zum privaten
WGT, **niemals zum Git-Commit**.

Scriptreihenfolge in `index.html`: privater Seed → Metrics → Parser → Catalog →
IDB-Driver → Repository → ListData → VirtualList → CatalogBrowser → Logos →
Remote → PlaybackUI → App. Alle benötigten Module vorhanden; der HTML-/Manifest-
Referenzcheck und die Positivliste stimmen überein.

Ausgeschlossen: Tests/Fixtures/Benchmarks und Messdateien, isolierte Probe,
Dokumentation, Skripte/Entwicklungswerkzeuge, `.git`, `.vscode`, Debug-/temporäre
Buildverzeichnisse, alte WGTs und Signaturprofile. Die vorhandenen
Release-Integrationstests prüfen unerlaubte zusätzliche Dateien und veränderte
öffentliche Bytes; Prüfmodus liest keine echte lokale Konfiguration.

## 5. Vorgesehener Commitumfang und Datenschutz

Zusammenhängender Commit für die bereits erstellte Phase 2A samt Korrekturen und
dieser Vorbereitung; gezieltes Staging folgender **19 Dateien**:

```text
.github/workflows/validate.yml
README.md
app.js
config.xml
js/list-data.js
js/playback-ui.js
js/virtual-list.js
scripts/prepare-release.js
scripts/validate-offline.js
scripts/validate-project.py
tests/app-data.test.js
tests/helpers/app-model.js
tests/phase2-b.test.js
tests/navigation-paging.test.js
tests/phase2a-remediation.test.js
docs/PHASE-2A-NAVIGATION-REPORT.md
docs/PHASE-2A-REVIEW.md
docs/PHASE-2A-REMEDIATION-REPORT.md
docs/PHASE-2A-RELEASE-1.2.1.md
```

Der historische Reviewbericht wird unverändert aufgenommen. Die übernommenen
`virtual-list`-/Hostmodelländerungen stammen aus dem ursprünglichen 2A-Auftrag,
nicht aus neuen Funktionsarbeiten in dieser Vorbereitung. Alle vorherigen
Phase-0-/Phase-1-/Phase-2-Berichte und Probe-Tests bleiben in der Historie erhalten.

Private Konfiguration, Playlistinhalte, Zugangsdaten/Tokens, Zertifikate/Schlüssel,
WGTs, Debug-/Builddateien, lokale Diagnoselogs und `.vscode/` werden nicht gestaged.
Privacyprüfung betrifft ausschließlich die expliziten öffentlichen Kandidaten,
keine privaten Dateien. Vor Commit vollständige Index-Dateiliste gegen diese
Positivliste und `git diff --cached --check` prüfen. Kein `git add -A`, Reset oder
Force-Push. Vor Push Remote erneut gegen Ausgangspunkt vergleichen.

## 6. Erneute automatische Abnahme für 1.2.1

Erneut ausgeführt auf dem endgültigen 1.2.1-Quellstand, Windows x64, vorhandenes
Node v26.14.0, PowerShell 5.1, Python 3.15.2 und Edge 158.0.4370.61:

| Prüfung | Tatsächliches lokales Ergebnis |
| --- | --- |
| Gesamtsuite | **364/364 PASS**, 0 Fehler/Skips/Abbrüche, **169254.545 ms**. Alle bisherigen Tests einschließlich 68 Navigation-/Reviewregressionen enthalten. |
| Vier bestehende Zusatzprüfungen | **4/4 PASS**, **498.772 ms**, keine zusätzlichen unterschiedlichen Fälle zur 364er-Zählung. |
| Öffentliche JavaScript-Syntax | **34/34 PASS**. |
| Produktions-ES5-Grammatik | **12/12 PASS**. |
| XML / App-Identitäten | **PASS**, Version exakt 1.2.1; normalisierter Manifesthash und alle übrigen Angaben unverändert. |
| Python-Struktur | **PASS**, vorhandenes Python, keine Installation. |
| Offline-Struktur / Datenschutz / Modulreihenfolge | **PASS**. |
| Release-Positivliste und Integrationstests | **PASS**, 15 öffentliche Dateien + privater Slot, 16 Quellen / später 18 signierte Dateien; keine echte private Konfiguration gelesen. |
| Produktiv-/Testfingerprints | **PASS**, erfasste Phase-2A-Module/Navigationstests seit Beginn dieses Vorbereitungsauftrags unverändert; Repository/Schema/Parser/Remote/HTML/CSS ebenfalls unverändert gegen Ausgangspunkt. |
| Kandidaten-Datenschutz | **PASS**, explizite 19 öffentliche Dateien: keine verbotenen Dateipfade, erkannten Schlüssel-/Zugriffstokenmuster oder URL-Benutzerinformationen. URL-Fixtures synthetisch `.invalid`; Identitäts-/Standard-URLs öffentlich. Keine Prüfung privater Dateien. |
| Hostlayouts | **PASS**, 1920×1080 und 1280×720; kein Bodyoverflow, Settingsfokus 9/9, globale Pools 43/43 bzw. 30/30 innerhalb 80/48. Kein TV-Layoutnachweis. |
| Bestehende Bash-/PowerShell-Syntax | **PASS**, nur Parser/-n, keine Skript-/Build-/Geräteausführung. |
| Drei bestehende Benchmarks | **3/3 PASS**, nacheinander, jeweils 2000/10000/50000/100000 synthetische Einträge und sämtliche Assertions. |
| Git-Index / Whitespace | **PASS**, exakt die 19 vorgesehenen öffentlichen Dateien, Index-/Arbeitskopie-Inhalte identisch, `git diff --cached --check` sauber. Vor Commit Remote weiter auf `2614eba`. |

Die Startup-Modellbenchmarks ergeben in jeder Größe **null Playlistrequests** und
**null vollständig materialisierte State-Einträge**, jeweils 16 Sender- und
Gruppenbuttons. Erster Senderknoten nach 91.581 / 125.411 / 538.639 / 1054.820 ms;
Idle mit Wartung nach 114.736 / 131.488 / 557.765 / 1082.167 ms. Kein Paint-/TV-
Bedienbereitschaftsnachweis, keine native RAM-/Flashmessung oder belastbare
Vorher/Nachher-Beschleunigung; Hostlast, JIT und GC beeinflussen diese Einzelwerte.
Die vollständige Startvalidierung wurde nicht abgeschwächt. Die bestehende
Gesamtsuite enthält außerdem 75000-/200000er-Skalierung und große Einzelgruppen.

Rohresultate ausschließlich temporär unter `$env:TEMP`: `streamx-121-tests.tap`,
`streamx-121-extra.tap`, `streamx-121-layout.log` und
`streamx-121-{parser,repository,startup}.json`. Keine bestehenden Messdateien
überschrieben und keine privaten Diagnoseartefakte in den Commit aufgenommen.

Prüfkommandos: vollständiges Testkommando in `.github/workflows/validate.yml`
(364 Fälle), vier vorhandene Zusatzprüfungen, `node --check` für öffentliche
JS-Dateien, `node --expose-internals scripts/check-es5.js`,
`node scripts/validate-offline.js`, `node scripts/prepare-release.js --check`,
vorhandenes Python `-B scripts/validate-project.py`, alle drei bestehenden
`node --expose-gc scripts/benchmark-*.js` sowie isolierter Edge-Layoutcheck bei
1920×1080 und 1280×720. Keine Softwareinstallation. Hostdaten sind keine
Chromium-M56-/TV-Messungen.

GitHub Actions wird erst **für den tatsächlich gepushten Commit** abgefragt.
Workflow `StreamX validation` (`validate.yml`), Workflow-ID **444633797**, ist
vor Push als `active` bestätigt. Lokale Erfolge werden nicht als Remote-PASS
bezeichnet. Run-ID, Commit-SHA und tatsächlicher Status werden nach Push im
Auftragsabschluss ausgegeben; dieses vor Commit erstellte Dokument behauptet
keinen erst danach möglichen CI-Erfolg.

## 7. Akzeptierte Restrisiken und spätere TV-Prüfung

- Kein weiteres unabhängiges Re-Review; diese Lücke ist ausdrücklich akzeptiert.
- Hostmodelle vereinfachen IndexedDB-Parallelität, Fokus/Scrolltasks, Medien und
  Remote-Gesten. Die genaue ursprüngliche TV-Ereignisfolge bleibt unbekannt.
- Native Hänger halten einen Readslot bis zum echten Callback; keine neue
  Abbruch-/Timeoutstrategie. Queue/aktive Reads sind begrenzt, kein RAM-Beweis.
- Native Crash-Recovery, harte Prozessabbrüche, Quota-/RAM-/Flashgrenzen,
  UnlimitedStorage-Vergleich und Probe-Isolation nach Deinstallation bleiben
  entsprechend den früheren Entscheidungen nicht nachgewiesen/übersprungen.
- Bekannte Bootstrap-/Startzeitlücken, volle Xtream-Sessionarrays und die
  Wiedergabe-/Menü-/VOD-/Vollbildrandthemen der Folgephasen bleiben offen.
  Insbesondere 2B wurde nicht begonnen; kein neuer Codec-/Playbackenginewechsel.

Nach gesonderter Build-/Gerätefreigabe: Update ohne Deinstallation, Datenerhalt und
Offline-Live-Start; 134er-Gruppe in beide Richtungen über 99/100/101 und Gruppen
50/51; feste Rechts-zur-Senderliste-Route und Links-Pager; verzögerte Erfolge/Fehler
bei Settings-/Headerfokus; bewusster Rückwärts-Retry auf 99; Sync mit entfernter/
verkleinerter Gruppe und offenen Overlays ohne Retune; schneller Info-/Back-
Wechsel und Ressourcenbudgets. Private Daten nicht exportieren und keinen Speicher
absichtlich erschöpfen. Einzelheiten im Remediation-Bericht. Keine dieser noch
ausstehenden Geräteprüfungen wird hier als bestanden markiert.

Rückroll-/Vergleichspunkt bleibt `2614eba`, mit dessen bekannten Fehlern, nicht als
fehlerfreie Version bezeichnet. Späterer Forward-Rollback nur nach Freigabe mit
gleicher Identität/Autor und höherer geeigneter Version, ohne Datenlöschung oder
Schema-Downgrade. Kein angenommener WGT-Downgrade.
