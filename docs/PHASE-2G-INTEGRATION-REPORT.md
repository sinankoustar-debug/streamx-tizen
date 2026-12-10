# Phase 2G – gemeinsame lokale Integration für StreamX 1.3.0

Stand 10.12.2026, `ui-redesign`, Basis **da17289**, vorher **479 Produkt- und
45 Labtests**, tatsächliche Remote-CI #28. Der neue Auftrag bündelt die restliche
Phase 2; keine separate TV-Abnahme/Installation von 1.2.3. Lokale Implementierung
und Validierung, **kein Commit/Push/WGT/TV-Zugriff**. Phase 3 nicht begonnen.

Historie unverändert: 2A/1.2.1 laut Eigentümer 13/13 bestanden; AVPlay 1.2.2 18/19,
Filme und betroffene 4K-Quellen funktionieren, 15 Minuten Betrieb, ca. 2 s Wechsel.
M3U-Serien fehlten dort; Start zuletzt 30 s ohne bewiesene Ursache. Neue Session-,
VOD-/Resume-, Serien- und 2F-Funktionen erhalten keine erfundenen Geräte-PASS.

## 1. Paketübergreifende Verträge

| Bereich | Geprüfte Integration / verbleibender Gerätenachweis |
| --- | --- |
| 2A Navigation/Paging | Echte Remote-Handler, 100/101-/50/51-Grenzen, Vor/Zurück, Retry, Sparse-Suche, alte Antworten und Settingsfokus. Sämtliche R1–R7-Regressionsfälle bleiben erhalten. Neue Fälle kombinieren dieselben Routen mit Bulk-Start/Sync. |
| 2B AVPlay | Ein nativer Owner, keine alternative Engine, begrenzte Retry/Timeout/BLOCKED-Regeln. Transportcode unverändert. Tatsächliche Codec-/Netz-/Decoder-/Freigabeeigenschaften bleiben Gerätefragen. |
| 2C Session | Live im Menü, Return/gleiche Quelle ohne Open/Prepare, Pauseabsicht erhalten, Stop, Hintergrund. Bulk-Validierung/Commit darf laufenden nativen Run nicht ersetzen. |
| 2D VOD/Serien/Resume | Bestehende ±15-s-Coalescing-/Seek-/Historygrenzen und ursprüngliche Episodenidentitäten. 75k/100k-Serienmodelle, Back, numerische Ordnung, Mehrdeutigkeiten, Resume-/Generationwechsel erhalten. Keine Umklassifizierung oder Metadatenmigration. |
| 2E Layer/Fokus | Eine permanente native Fläche, kompakte Overlays, modaler Vorrang, sichtbare Controls; kein CSS-/DOM-Umbau in 2F. Hostgeometrie separat von Samsung-Compositor. |
| 2F Validierung/Performance | Alle Einträge vollständig vor Startfreigabe prüfen, optional in 250er-Reads. Gleiche aktive/vorherige Paare, strenge Transaktionsabschlüsse und sicherer Fehlerabbruch. Neue Diagnosewerte ohne private Daten. |

Datenbank `streamx-catalog-v1`, Schema/Recordformat **1**; dieselben Stores/Indizes,
stabilen Identitäten, kanonischen Sequenzen und atomaren Katalog-/URL-Verträge.
Keine aktive Generation zur Speicherfreigabe löschen. Sync ausschließlich manuell
nach erfolgreichem Bootstrap; keine erzwungene Migration oder Neuimportpflicht.
App `StrmX2026A.StreamX`, Package `StrmX2026A`, Widget `http://streamx.local/streamx`,
Profil `tv-samsung`, Tizen 4.0 und drei Privilegien bleiben geschützt.

## 2. Neue Testfälle und Modellgrenzen

Neue Suite `tests/phase2f-performance.test.js`:

- Batchgrenzen 1/249/250/251/1000; tatsächlich ausgeführte Bulk-Reads, vollständige
  Recordzahl und höchstens 250 Rückgaberecords. Erzwungener Cursor mit demselben
  Ergebnis und deterministisch weniger Requestevents im Bulk-Modell.
- Fehlende API und synchrones NotSupported; andere synchrone Fehler bleiben der
  bestehende Driver-Abortcode. Asynchrone Fehler/Quota/Abort dürfen keinen Erfolg
  oder ungerechtfertigte Rückschaltung des Zeigers ergeben.
- Je Cursor und Bulk: fehlender Record, beschädigte abgeleitete Felder, falsche
  Metadatencounts, falsche Gruppe, zusätzliche Sequenz, unzulässiger Duplikatordinal.
  Gültige Duplikate bleiben fünf verschiedene Records/Identitäten.
- Null/überlange/falsch geordnete Modellantworten, vorherige Generation nur nach
  Vollprüfung wiederherstellen, Zeigeränderung während Validierung erkennen.
- Messobserver darf werfen, ohne Prüfung oder Ergebnis zu ändern. Keine nativen
  Playeraufrufe, Historylesung oder Netzwerkrequests vor bedienbarer Live-Liste.
- Einmaliger Bootstrap im frischen Modell; erneuter Start aus Bestand mit null
  Downloads. Das beweist keine Behebung des früheren realen Bootstrapkonflikts.
- Echte Remote-Routen über beide Paginggrenzen, Bulk-Sync mit offenem Overlay und
  weiterlaufender Wiedergabe; entfernte Rows nicht aktivieren. Quota bei Settings
  erhält Fokus, Session und altes URL-/Katalogpaar.
- **Beschleunigtes 60-Minuten-VOD-Zeitmodell**: ein Open/Prepare, höchstens zwei
  Timer, Eventring ≤128, maximal 120 reguläre Historywrites, vollständiges Destroy.
  Das ist keine 60-minütige Decoder-/TV-Wiedergabe.

Vor Produktivkorrektur: vier gezielte Fälle **1 PASS / 3 FAIL**, weil die alte
Implementierung die Bulkroute nicht nutzt. Nach erster Korrektur **29/30**: der
neue synchrone Fehlerfall erwartete irrtümlich `REPO_STORAGE_FAILED`, der bestehende
Driver klassifiziert synchrone Bodyexceptions korrekt als `REPO_TRANSACTION_ABORTED`.
Neue Assertion auf diesen unveränderten exakten Vertrag berichtigt; kein
Produktionsfehler versteckt. Nach weiteren Fällen **36/36** gezielt grün; finale
Suite ergänzt zusätzlich Paarvergleich und werfende Instrumentierung.

Alle **479 vorhandenen Fälle bleiben erhalten**. Änderungen bestehender Tests
betreffen ausschließlich die ausdrücklich freigegebene Zielversion **1.3.0**,
einschließlich des entsprechenden Release-Testtitels. Keine Assertion entfernt,
kein Test deaktiviert, keine alten Ergebnisse als neue TV-Resultate übernommen.

Das IDB-Modell erhält **opt-in** `getAll`; alte IDB-1-Tests behalten den bisherigen
Cursor-/Faultpfad. Neue Tests aktivieren Bulk explizit. Requestergebnisse werden
strukturiert geklont, in Primärschlüsselordnung geliefert, nur in Requestcallbacks
zugestellt; Abort/Commit, Fehlereinspritzung und Aktivitätsfenster bleiben erhalten.
Readonly-/Readwrite-Transaktionen werden konservativ seriell simuliert: keine
vollständige native Readparallelität, Flash-, Crash- oder Quota-Kapazitätsaussage.

## 3. Validierung, CI und Umfang

Abgeschlossene Gesamtsuite auf Windows x64, PowerShell 5.1, vorhandenem Node
**v26.14.0**, Python **3.15.2**, installiertem Edge. Keine Installation oder
Änderung von Sicherheitsrichtlinien. Endgültige Messwerte im
[2F-Bericht](PHASE-2F-PERFORMANCE-REPORT.md) und beiden dort verlinkten JSONs.

| Lokale Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| Gesamte Produktsuite | **517/517 PASS** = 479 erhaltene + **38 neue**, 262835.8018 ms, 0 Fehler/Skips/Abbrüche |
| Player Lab, unverändert | **45/45 PASS**, 506.0234 ms; zusammen **562 unterschiedliche Tests** |
| Öffentliche JS-Syntax | **57/57 PASS**, private Konfiguration/Source Selector ausgeschlossen |
| ES5 | **18 Produktionsmodule + 21 Inline-Marker PASS**, Lab zusätzlich **5/5 PASS** |
| XML / Python / Offline-/Datenschutz | **4/4 Manifeste PASS**, Struktur-/Modulfolge-/Identitäts- und Datenschutzvalidatoren PASS |
| Releasegrenze | PASS, dieselben **21 öffentlichen Dateien + privater Slot**, 22 Quellen / später 24 signierte Archivdateien; kein privates Staging/WGT |
| Produkt-Hostlayout | **2/2 PASS**, 1920×1080/1280×720, 11/11 Transportbuttons innerhalb des Overlays, Resume erreichbar, kein Overflow |
| Surface-/Fokus-/DOMgrenzen | PASS: Surfaceborder/-outline 0 px, Shadow none; Controloutline 3 px; Haupt-/Overlaypools 43/43 bzw. 30/30 innerhalb 80/48 |
| Unverändertes Lab-Hostlayout | **2/2 PASS**, dieselben Auflösungen, je 16 Controls innerhalb der Oberfläche |
| Bestehende Benchmarks | **3/3 PASS**, Parser-/Repository-/Offline-Modelle 2k/10k/50k/100k; nicht native TV-Leistung |
| Bestandsschutz | **18 öffentliche Produktdateien byteinhaltlich gegen da17289 unverändert**, **17 Repositoryfunktionen AST-genau unverändert**; Manifest nur Version, drei alte Testdateien ausschließlich Versionsanpassung |
| Syntax vorhandener Shellhelfer | PowerShell-Parser und beide Bash-Helfer mit `bash -n` PASS; keine Build-/SDB-Ausführung |

Ein Bash-Syntaxaufruf scheiterte zunächst an einer Windows-Sandbox-Signalpipe
(Error 5); mit zugelassenem lokalem Prozessstart bestanden. Kein Skript ausgeführt,
keine Richtlinie geändert. Ein zusätzlicher YAML-Schemaparser ist lokal weder im
Projekt-Node noch im vorhandenen Python verfügbar; Workflow-Diff/Einrückung und
alle lokalen Prüfkommandos wurden überprüft. Kein YAML-Schemaparser-PASS erfunden.

Große Serienmodelle in der Gesamtsuite: 75.000 Records **18884 ms**, 750 Querybatches;
100.000 Records **19770 ms**, 1000 Batches, maximal 100 nachgeladene Episodenrecords.
Ein kooperativer Metadatenindex, keine neue URL-/Recordkopie oder Schemaänderung.
Diese Werte schließen Modell-/Timerarbeit ein und bleiben **keine TV-Leistung**.
Weiterhin vorhandene 200k-Fälle und große Einzelgruppen bestanden mit ihren
bisherigen Ressourcenassertions.

Gesamtkommando:

```powershell
node --test --test-reporter=tap --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js tests/navigation-paging.test.js tests/phase2a-remediation.test.js tests/avplay.test.js tests/playback-session.test.js tests/series-startup.test.js tests/phase2f-performance.test.js
node --expose-internals --test --test-reporter=tap tests/tizen4-avplay-probe/host.test.js
```

Lokale Rohlogs ausschließlich unter `$env:TEMP/streamx130-*`; kein privater Inhalt.
Der neue Benchmark hatte zunächst mit Links das Gruppenoverlay statt der benannten
Senderliste geöffnet. Vor der endgültigen Vergleichsreihe auf neues OK korrigiert
und tatsächlichen `sender-overlay`-Kontext assertiert; beide Seiten neu gemessen.
Fixturesynthese liegt ausdrücklich außerhalb des Parser-Messfensters. Keine alten
Zwischenwerte als endgültige Overlay-/Parsermessung übernommen.

Workflow nimmt neue Tests und Benchmarksyntax auf. Für den veröffentlichten
Referenzvergleich wird in der späteren CI ausschließlich der öffentliche
`da17289`-Commit nachgeladen. Kein privater Seed und kein Build/Signaturmaterial
in CI. **Kein neuer Remote-CI-Lauf ohne Commit/Push in diesem Auftrag**; #28
bestätigt ausschließlich den Ausgangsstand. Lokale Prüfung ist kein Remote-PASS.

Produktivänderung eng begrenzt auf `catalog-repository.js` (optionale vollständige
Leseroute) und `performance-metrics.js` (feste zusätzliche Phasen), Manifestversion
1.3.0. App, Parser/Encoder/IDB-Schema, sämtliche Player-/Session-/Remote-/UI-/Logo-
Module unverändert. Dazu Versionvalidatoren, Tests/Harness, Benchmark, Workflow,
README/Roadmap und vier aktuelle Abschlussdokumente sowie zwei synthetische JSONs.
Vollständige Dateiliste im [Bereitschaftsbericht](STREAMX-1.3.0-RELEASE-READINESS.md).

## 4. Status und offene Grenzen

Ziel: lokal integrierter Kandidat für eine gemeinsame Abnahme. Technischer
Phase-2-Abschluss bleibt bis zum [TV-Plan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md)
offen. Insbesondere kein Nachweis nativen Bulkverhaltens, tatsächlicher 2–5 s,
universeller Medienfähigkeiten, Ressourcenlimits oder Crash-Recovery. Frühere
ausdrücklich akzeptierte Probe-/Phase-1-Lücken bleiben so gekennzeichnet.
Rückrollquellstand `da17289`, zuletzt TV-abgenommener AVPlay-Stand `00f37f6`;
kein angenommener WGT-Downgrade und keine Datenbanklöschung.
