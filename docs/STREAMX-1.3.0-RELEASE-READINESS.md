# StreamX 1.3.0 – lokale Releasebereitschaft

Stand 10.12.2026. Branch **ui-redesign**, Basis
**da172894456188db7adfd8f3401d8e54d9a99529** / 1.2.3. Phase 2F/2G lokal bündeln,
eine gemeinsame Abnahme 1.3.0; keine zusätzlichen Zwischenreleases.

**Freigabegrenze:** vollständigen lokalen Implementierungs-/Prüfbericht vorlegen,
dann stoppen. Kein Commit, Push, WGT oder TV-Zugriff dieses Auftrags. Die bereits
erfolgreiche Remote-CI #28 gehört zum Ausgangscommit, nicht zum neuen lokalen Diff.
Ein zuvor freigegebenes 1.2.3-WGT wurde bereits lokal erstellt; es wurde nicht
installiert und liefert keinen neuen TV-Nachweis. Nicht erneut bauen/ausliefern.

## Identitäten und Bestandsschutz

| Feld | Lokaler Kandidat |
| --- | --- |
| Version | **1.3.0** |
| App / Package | **StrmX2026A.StreamX / StrmX2026A** |
| Widget | **http://streamx.local/streamx** |
| Profil / Minimum | **tv-samsung / Tizen 4.0** |
| Privilegien | Internet, tv.display, tv.inputdevice, unverändert |
| Engine | ausschließlich Samsung AVPlay |
| DB / Schema / Recordformat | **streamx-catalog-v1 / 1 / 1**, unverändert |
| Publikation | aktive und vorherige Generation samt URL, atomare manuelle Sync |
| Privater Seed | nicht gelesen, verändert oder für diesen Auftrag kopiert |

Kein Datenreset, Neuimport, erzwungene Migration, automatischer Playlistdownload,
neue Abhängigkeit, Zertifikatsänderung oder EPG. Player Lab und unversionierter
Source Selector bleiben unverändert; `.vscode/` bleibt lokal unberührt.

## Geänderte und neue Dateien

| Dateien | Zweck |
| --- | --- |
| `js/catalog-repository.js` | begrenzte optionale Bulk-Validierung, gleichwertiger Cursorfallback, vollständige Integrität |
| `js/performance-metrics.js` | feste Eintrags-/Gruppen-/Bulk-/Cursormessungen in bestehender Diagnose |
| `config.xml` | ausschließlich Version 1.2.3 → 1.3.0 |
| `scripts/prepare-release.js`, `scripts/validate-offline.js`, `scripts/validate-project.py` | strikte neue Versionsassertions, identische Positivliste/IDs |
| `tests/avplay.test.js`, `tests/phase2-b.test.js`, `tests/playback-session.test.js` | ausschließlich entsprechend neue erwartete Version, keine Testabschwächung |
| `tests/helpers/idb-model.js` | opt-in begrenztes getAll mit Klonen, Faults, Transaktionsabschluss und Zählern |
| `tests/helpers/app-model.js` | kontrollierte Referenz-Repositoryinjektion ausschließlich für vergleichbare Hostbenchmarks |
| `tests/phase2f-performance.test.js` **neu** | zusätzliche Bulk-, Integritäts-, Fehler-, Remote-/Sync-/Session- und Langlaufmodelle |
| `scripts/benchmark-phase2f.js` **neu** | sechs synthetische Größen, publizierte Referenz im RAM, Request-/Zeit-/Speicherindikatoren |
| `.github/workflows/validate.yml` | neue Tests/Syntax und Referenzbenchmark, bestehende Prüfkommandos erhalten |
| `README.md`, `docs/STREAMX-PERFORMANCE-PLAN.md`, `docs/PHASE-2-IMPLEMENTATION-PLAN.md` | gemeinsame Abnahmestrategie und aktueller Kandidat |
| `docs/PHASE-2F-BASELINE.json`, `docs/PHASE-2F-OPTIMIZED.json` **neu** | ausschließlich synthetische Vorher-/Nachher-Messdaten |
| `docs/PHASE-2F-PERFORMANCE-REPORT.md` **neu** | Architektur-/Critical-Path-Befund, Grenzen, Ergebnisse |
| `docs/PHASE-2G-INTEGRATION-REPORT.md` **neu** | integrierte Verträge, Regressionen und Prüfstatus |
| `docs/PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md` **neu** | gemeinsame noch offene Geräteabnahme |
| `docs/STREAMX-1.3.0-RELEASE-READINESS.md` **neu** | dieser Bereitschaftsbericht |

App-/UI-/Playercode, Parser/Encoder, IDB-Schema, atomarer Schreib-/Lease-/Publish-
Pfad und alle bisherigen Phase-2A-Korrekturen bleiben erhalten. Alte Berichte
werden nicht rückwirkend umgeschrieben oder gelöscht.

## Spätere exakte Paketgrenze

Unveränderte Positivliste: **21 öffentliche Dateien + privater Slot = 22 Quellen**.
Nach späterer Signierung **24 Archivdateien**. Noch kein neues Paket hier.

```text
config.xml
index.html
styles.css
app.js
js/startup-trace.js
js/performance-metrics.js
js/m3u-parser.js
js/catalog.js
js/idb-store.js
js/catalog-repository.js
js/list-data.js
js/series-browser.js
js/virtual-list.js
js/catalog-browser.js
js/logo-loader.js
js/remote-controller.js
js/player-avplay.js
js/resume-store.js
js/playback-session.js
js/vod-controls.js
js/playback-ui.js
playlist-config.js
```

Keine Tests, Messdaten, Dokumentation, Entwicklungswerkzeuge, Probes, Source
Selector, Debugordner, VS-Code-Dateien, privaten Logs, Zertifikate/Schlüssel oder
Profile ins WGT. `$WEBAPIS` kommt vom Gerät, kein kopiertes SDK. Der private Slot
bezeichnet den späteren ausdrücklich freigegebenen opaken Kopiervorgang, keinen
Inhalt oder Lesezugriff dieses Auftrags.

## Prüfstatus und verbleibende Freigaben

**Lokal vollständig vorbereitet, zur Prüfung durch den Projektinhaber bereit.**
Kein neuer nachgewiesener kritischer Funktionsfehler in diesem Hostumfang.
Das ist keine vorweggenommene reale TV-Abnahme oder garantierte Leistungszusage.

| Freigabepunkt | Tatsächlicher Status |
| --- | --- |
| Tests | **517/517 Produkte** (479 alte + 38 neue) und **45/45 unveränderte Labfälle**, zusammen **562 PASS**, keine Fehler/Skips/Abbrüche |
| Syntax / Kompatibilität | **57 öffentliche JS-Dateien**, ES5 **18 Module + 21 Inline-Marker**, Lab **5 Dateien** PASS |
| XML / Python / Privacy | **4 XML-Manifeste** und vorhandene Struktur-/Privacyvalidatoren PASS; keine private Konfiguration gelesen |
| Release / Identität | PASS, nur neue Version, sonst derselbe Manifestfingerprint; **22 Quellen / später 24 Archivdateien**, keine zusätzliche Runtimeabhängigkeit |
| Hostlayouts | Produkt **2/2** und unverändertes Lab **2/2** PASS bei 1920×1080/1280×720; bestehende Fokus-/DOMgrenzen erhalten |
| Benchmarks | **3/3 vorhandene Scripts PASS**, zusätzlich Vergleich der sechs Größen **2k/10k/50k/75k/100k/200k** erfolgreich, Ergebnisse einschließlich langsamerer Einzelwerte dokumentiert |
| Bestandsschutz | **18 öffentliche Produktdateien und 17 Repositoryfunktionen** gegen da17289 unverändert; drei bestehende Testdateien ausschließlich neue Version |
| Shell / Git | PowerShell-/Bashsyntax und Whitespaceprüfung; kein Staging/Commit/Push, HEAD bleibt da17289 |
| Workflow | Neue Tests und Referenzbenchmark verdrahtet, lokale Befehle geprüft; kein zusätzlicher lokaler YAML-Schemaparser verfügbar, kein neuer Remote-CI-Lauf ohne Push |
| Gerätefreigabe | **OFFEN**, gemeinsame neue Abnahme notwendig; bisherige Teilnachweise nicht auf neue Funktionen übertragen |

**23 geänderte/neue Auftragsdateien** gemäß obiger Liste; `.vscode/` und `tools/`
bleiben als vorhandene unversionierte Bereiche erhalten und ausgeschlossen.
Vorgesehene Dateien auf Secretmuster/URL-Herkunft geprüft, keine privaten Inhalte
oder Zertifikats-/Build-/Temporärdateien übernommen. Quelle und Begründung im
[2F-Bericht](PHASE-2F-PERFORMANCE-REPORT.md), Zusammenspiel und genaue Laufzahlen in
[2G](PHASE-2G-INTEGRATION-REPORT.md).

Die neue Bulkroute reduziert im 100k-Modell Requests von **100540 auf 940**, prüft
aber weiterhin alle Records. Der einzelne 2k-Start wird im Host langsamer, und der
200k-Senderoverlaywert **368.885 ms** liegt über dem Ziel; kein pauschales „alles
schneller“. JS-Start bei 100k **2108 → 1147 ms**, bei 200k **3157 → 2584 ms** sind
Hostwerte, keine TV-2–5-s-Zusage. Node-Modellheap steigt teilweise; kein nativer
Speicherverbesserungsnachweis. Die Ursache des gemeldeten 30-s-TV-Starts bleibt offen.

Nach Vorlage nur mit erneuter Freigabe: gezieltes Staging/Commit/Push,
tatsächliche neue Remote-CI, isolierter signierter 1.3.0-Build/Paketprüfung und
gemeinsame Geräteabnahme. Kein Tag/Merge oder Phase 3 automatisch daraus ableiten.
Ziele 2–5 s Start und andere Latenzen nicht nachgewiesen; native Bulkfähigkeit,
Flash/RAM/Quota, Crash-Recovery, Compositor, Codec-/Seek-/Trackdetails und echter
Langlauf bleiben Hardwarefragen. Bootstrapspeicherkonflikt nicht eigenmächtig
umgebaut oder als behoben ausgegeben.

Rückrollquellen **da17289 / 1.2.3**, betrieblicher AVPlay-Vergleich
**00f37f6 / 1.2.2**. Gleiche Identität/Autor, kein garantierter Versionsdowngrade;
ggf. höher versionierter Forward-Rollback nach Freigabe, ohne Katalogreset.
