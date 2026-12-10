# StreamX 1.3.1 – gemeinsame finale Phase-2-Korrekturen

Stand **10.12.2026**, Branch **ui-redesign**, Ausgangspunkt Release
`370c03b7ff53053d9ec2b7fea79923726c36b881` / Dokumentation
`bda412a7fd3b654401a266da061097d14e0fd5ab`. Ziel **1.3.1**, ausschließlich lokaler
Arbeitsstand. **Kein Commit, Push, WGT, TV-Zugriff oder Phase 3.** Die gemeinsame
Korrekturabnahme folgt erst nach diesem vollständigen Bericht und neuer Freigabe.

## Tatsächliche Grundlage und Architektur

Die [TV-Abnahme 1.3.0](PHASE-2-TV-ACCEPTANCE-1.3.0.md) meldet **61/62**
Formularpunkte plus Serien-Suchfehler in den Anmerkungen. Wiedergabe/Session/VOD/
Resume/Serienhierarchie/Tracks/Recovery/50 Wechsel/60 Minuten wurden bestätigt;
neue Korrekturen erhalten daraus noch kein Geräte-PASS.

| Aufgabe | Umsetzung / technische Grenze |
| --- | --- |
| A Start | Vollständige Prüfung erhalten; kein sicherer Cross-Start-Fast-Path allein aus Metadaten/Marker ableitbar. Weniger Normalisierungskopien und wiederholte Duplikatzählungen; Details im [Startupbericht](PHASE-2-STARTUP-OPTIMIZATION.md). 2–5 s weiterhin TV-Ziel, nicht erreicht behauptet. |
| B Quota, höchste Priorität | Just-validierter aktiver Katalog bleibt vollständig erhalten; ältere vorige Generation beim manuellen Preflight atomar abtrennen, danach bounded Cleanup; failed staging unmittelbar entfernen; verwaiste Einträge/Gruppen mit generationenweisen Keyset-Schritten finden. [Analyse und Grenzen](PHASE-2-QUOTA-ANALYSIS.md). |
| C Serien | Pro Katalog/Scope einen begrenzten Metadaten-/Nummernindex aufbauen, danach nach aggregiertem Serientitel case-insensitive und teilweise filtern. Neue Suche verlässt alten Serienpfad; gefundene Serie enthält alle Staffeln/Episoden. Ein Scopeindex und eine Resultatreferenzliste, keine vollständigen URL-/Recordkopien je Tastendruck. |
| D Auswahl | Begrenzter neuer `appState`-Datensatz `navigation` im bestehenden Store, Version 1, SHA256 für Titel-/Gruppenidentitäten, numerische Referenzen/Hierarchie. Direktauflösung beim Start, atomarer Remap beim Katalog-Publish, kein Autoplay. Live TV nur ohne gültigen Zustand/Fallback. |
| E Overlay | Warme Inhaltsabfrage nach RAM-Vollnachweis braucht eine statt zwei Transaktionen; konsistente Pointer-/Metadaten-/Recordprüfung bleibt im selben Snapshot. Keine neue UI-/Playerroute. <200 ms auf TV nicht nachgewiesen. |

Schema **1**, Recordformat **1**, DB **streamx-catalog-v1**, App
**StrmX2026A.StreamX**, Package **StrmX2026A**, Widget **http://streamx.local/streamx**,
Profil **tv-samsung**, Tizenminimum **4.0**, drei Privilegien unverändert.
AVPlay bleibt einzige Engine; Player-/Session-/Resume-/Remoteimplementierungen
werden nicht ersetzt. Keine EPG-/Abhängigkeits-/Privilegänderung, Datenbanklöschung,
Deinstallation oder automatischer Download. Private Konfiguration, Player Lab,
Source Selector und vorhandene `.vscode/`-Dateien unberührt und ausgeschlossen.

## Auswahl- und API-Vertrag

- `setSelection({catalogId?,type,groupId,sequence|null,level,season?,episode?}, cb)`:
  aktuellen aktiven Record und Gruppe prüfen; gehashte Identitäten plus
  generationengebundene Sequenz-/Gruppenanker speichern. Keine Roh-URLs, Namen,
  Zugangsdaten oder langen URL-haltigen stabilen IDs im neuen Präferenzdatensatz.
- `getSelection(cb)`: validen gespeicherten Zustand direkt über Primär- und
  Gruppenindex prüfen; nur kanonische aktuelle Records in RAM zurückgeben.
  Fehlender Titel → Gruppe; fehlende Gruppe → Browser wählt deterministische erste
  gültige Gruppe; ungültiger Bereich → Live. Keine zusätzliche Inhaltsvollsuche.
- Serien/Staffeln besitzen zusätzlich einen gehashten tatsächlichen Serienkey
  aus Providergruppe und normalisiertem Namen. Der Hash wird während des ohnehin
  nötigen begrenzten Serienaufbaus je Titel einmal berechnet. Entfernen der ersten
  Episode löscht daher nicht die weiterhin vorhandene Serien-/Staffelauswahl.
  Ein fehlender tatsächlich ausgewählter Episodentitel fällt sicher auf die Gruppe
  zurück. Keine persistierten Titel-/URL-Kopien oder neue native Datenbankindizes.
- Publication remappt den zuletzt committed Navigationszustand anhand der alten
  tatsächlichen stabilen Identität auf den neuen `byIdentity`-Index und publiziert
  Zeiger, URL, Metadaten und Navigationsreferenz gemeinsam. Entfernte Titel starten
  nicht erneut; laufende Wiedergabe bleibt unverändert.
- Die Oberfläche schreibt diese Referenz nicht beim bloßen Neurendern mit der
  ersten Zeile über. Settings-Rückkehrfokus wird vor dem Sync abgeglichen; verschobene
  Serienfenster werden nach Commit über das gemeinsame Read-Gate rekonstituiert.
  Neue Navigation/Fokuskontexte sind durch Revision, Generation und Fokusbesitz
  geschützt. Veraltete reguläre Bibliothekszeilen werden vor Playback im aktiven
  Katalog aufgelöst und dürfen auch keine falsche neue Präferenz überschreiben.
- Optionaler UI-Präferenzwriter: 80-ms-Entprellung, höchstens eine aktive und eine
  neueste ausstehende Präferenz. Explizite Auswahl/Gruppe und Sichtbarkeitswechsel
  flushen; Fehler blockieren weder Start noch Playback. Remote-Recycling wird nach
  verarbeiteter Eingabe ebenfalls erfasst. Kein unbegrenzter Schreibstau.
- `Series.reference()` liefert echte numerische Anker für abgeleitete Titel;
  `Series.restore()` rekonstruiert Pfad, Pagingposition, Fokus und Back-Eltern.
  Resume bleibt an der vorhandenen echten Episodenidentität, keine neue URL.
- Gleichnamige Serien innerhalb einer Providergruppe werden aggregiert. Identische
  Titel in unterschiedlichen tatsächlichen Providergruppen bleiben gemäß bestehendem
  Vertrag unterscheidbar. Nicht zuverlässig erkannte Episoden bleiben direkt
  abspielbar. Bestehende Grenzen 250.000 Records/25.000 Serien und expliziter
  Einzelentry-Fallback bei Überschreitung bleiben erhalten.
- `getStorageDiagnostics()` liefert nur feste Codes/Zähler und unbekannte native
  Kapazitätswerte; vorhandene Diagnoseoberfläche zeigt diese zusätzlich an.
- Dieser Persistenzvertrag gilt für den lokalen Katalog aller drei Medienbereiche.
  Xtream bleibt wie bisher eine flüchtige Sitzung: keine gespeicherten Zugangsdaten
  und keine automatische Provideranmeldung beim Neustart; lokaler Katalogzustand
  bleibt getrennt erhalten.

## Dateien

Produktiv: `app.js`, `js/catalog-repository.js`, `js/catalog.js`,
`js/series-browser.js`, `config.xml` (nur freigegebene Version).
Validatoren: `scripts/prepare-release.js`, `scripts/validate-offline.js`,
`scripts/validate-project.py` (Versionsassertionen). CI: `.github/workflows/validate.yml`.
Tests: neuer `tests/phase2-final-fixes.test.js`; `tests/helpers/app-model.js`,
`tests/avplay.test.js`, `tests/phase2-b.test.js`, `tests/playback-session.test.js`,
`tests/release-review.test.js`, `tests/repository.test.js`.
Dokumentation: `AGENTS.md`, `README.md`, beide Performance-/Phase-2-Pläne und
die vier neuen mit diesem Bericht verlinkten Abschluss-/Analyseberichte.
Endgültige **24 Auftragsdateien** (19 geändert, 5 neu):

```text
.github/workflows/validate.yml
AGENTS.md
README.md
app.js
config.xml
docs/PHASE-2-IMPLEMENTATION-PLAN.md
docs/STREAMX-PERFORMANCE-PLAN.md
docs/PHASE-2-TV-ACCEPTANCE-1.3.0.md                     (neu)
docs/PHASE-2-QUOTA-ANALYSIS.md                         (neu)
docs/PHASE-2-STARTUP-OPTIMIZATION.md                   (neu)
docs/STREAMX-1.3.1-IMPLEMENTATION-REPORT.md             (neu)
js/catalog-repository.js
js/catalog.js
js/series-browser.js
scripts/prepare-release.js
scripts/validate-offline.js
scripts/validate-project.py
tests/avplay.test.js
tests/helpers/app-model.js
tests/phase2-b.test.js
tests/playback-session.test.js
tests/release-review.test.js
tests/repository.test.js
tests/phase2-final-fixes.test.js                       (neu)
```

## Regressionen, Testanpassungen und Ergebnisse

Vor Korrektur **7/7 neue Regressions-/Anforderungstests fehlgeschlagen** (die
Auswahl-APIs waren zunächst noch nicht vorhanden), zusätzlich Overlaytest
**2 statt 1 Transaktionen** reproduziert. Anschließend die gezielten Fälle grün.
Weitere Rot-/Grün-Nachweise: konkurrierende Sync-/Navigationsvollscans **1.002 → 501**
Records, verschobene Film-/Episodenfenster bei Settings sowie weggefallene erste
Episodenanker für weiterhin vorhandene Serien/Staffeln. Keine Tests ausgeblendet.
Erster Gesamtlauf deckte drei weitere Fälle auf; Korrektur der Overlaygruppen-
Präferenz unmittelbar beim bewussten Gruppenwechsel, erfolgreicher gezielter Retry.

Alle 517 alten Tests bleiben enthalten. Begründete Anpassungen: drei Dateien
erwarten ausschließlich Version 1.3.1. Der alte Early-Startup-Test verlangte Live
trotz neuerer expliziter Movies-Auswahl; Titel und beide Assertions folgen nun
der ausdrücklich ersetzten Produktvorgabe. Beim Cleanup-Retrytest wird der gleiche
Löschfehler bereits **vor** Cancel-Cleanup injiziert, weil die Stagingreste nun
sofort entfernt werden. Sämtliche Fehler-/Pair-/Retryassertions bleiben erhalten.
DOM-Modell löst bei echtem Fokuswechsel nun `focus` aus. Historische Benchmark-
Repositoryinjektion erhält nur für fehlende neue optionale Auswahl-APIs einen
No-State-Shim, nicht die produktive oder normale Testimplementierung.

**Abschließende Gesamtvalidierung bestanden:** **554/554 Produkttests**
(517 bisherige + **37 neue**) sowie **45/45 unveränderte Player-Lab-Hosttests**,
zusammen **599/599 PASS**, keine Fehler, Abbrüche oder Skips. Produktsuite
**307.217 ms**, Lab **462 ms**; gemessene Hostlaufzeiten, keine TV-Performance.
Nach Ausbau der ausgeschriebenen Git-Referenz zusätzlich Validatorvergleich separat
PASS. Frühere Zwischenläufe/Rottests werden nicht als abschließende Ergebnisse benutzt.

Neue Fälle umfassen Cold-Marker/Korruption, Validatoräquivalenz, Duplikatpräfix,
konkurrierenden Vollscan, Pointerwechsel, echte Quota-Fehlerpfade im Modell,
Orphans/sofortigen Cleanup/Retry, kleine Diagnosezähler ohne erfundenen Platzgewinn,
große Importe, injizierte unterbrochene Stagingzustände, scoped/globale Seriensuche,
ausstehende alte Replies, alle drei gespeicherten Bereiche/Hierarchien ohne Autoplay,
Paging/Fokus, entfernte Ziele/Gruppen/Serienanker, Preference-I/O-Fehler und
Settings-Sync mit verschobenen Filmen/Episoden oder stale Bibliothekszeilen.
Alle früheren Remote-/Read-Gate-/Overlay-/Wiedergabe-/Rollbacktests bleiben enthalten.

| Zusätzliche Abschlussprüfung | Tatsächliches Resultat |
| --- | --- |
| Syntax | **58 öffentliche JS-Dateien PASS**, private Konfiguration ausgeschlossen |
| ES5 | **18 Produktmodule + 21 Inline-Marker PASS**, Lab **5 Dateien PASS** |
| XML / Struktur | **4 XML-Manifeste**, Python- und Node-Struktur-/Datenschutzvalidatoren PASS |
| Releasegrenze | Unverändert **21 öffentliche Quellen + privater Slot = 22**, später **24 signierte Archivdateien**; hier kein WGT erstellt |
| Identitäten / Bestand | Nur Manifestversion geändert; **16 öffentliche Produktionsdateien und 16 geschützte Repositoryfunktionen** gegen 1.3.0 byte-/ASTgleich; Schema-/Player-/Session-/Resume-/Parser-/Remote-/UI-/CSSquellen geschützt |
| Hostlayout | Produkt **2/2**, Lab **2/2** bei **1920 × 1080 / 1280 × 720 PASS**, installierter Edge, kein TV-Nachweis |
| Shell / Git | Bestehende Bash-/PowerShell-Helfersyntax und `git diff --check` PASS; kein Staging/Commit/Push |
| Workflow | Neue Tests verdrahtet; öffentliche 1.3.0-Referenz wird gezielt **vor** den Tests für einen shallow Checkout geholt, historische Benchmarkreferenz bleibt separat. Befehle lokal geprüft; keine neue Remote-CI ohne freigegebenen Commit/Push, kein separater lokaler YAML-Schemarunner |

Alle vier vorhandenen Benchmark-Scripts erfolgreich: Parser, Repository,
Offline-Startup sowie Phase-2F-Referenz/Optimierung. Die folgenden Rohwerte stammen
aus dem abschließenden Lauf, nicht aus früheren grünen Zwischenläufen.

### Große Import-/Quota-Regressionen

Je Größe: vollständiger Import mit retained Referenzkatalog, simulierte Quota
beim Folgestaging, Cleanup, unveränderte aktive URL/Generation und Wiederöffnung
mit Vollprüfung. Kein automatischer zweiter Download. Zeiten in **ms**.

| Einträge | Import | Quota-Abbruch + Cleanup | Wiederöffnung/Vollprüfung | Logische Modell-JSON-Bytes danach | Node-Heapsample MiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 75.000 | 7599 | 1887 | 1094 | 48250479 | 396 |
| 100.000 | 10109 | 1918 | 1070 | 64361391 | 692 |
| 200.000 | 20451 | 3554 | 2485 | 129801432 | 748 |

Größter beobachteter Eintragsschreibbatch **215**, Bulk-Lesebatch **250**, Limits
jeweils höchstens 250. JSON-Bytes umfassen logische Modellrecords/Metadaten/State
nach Fehlercleanup, **ohne native Index-/Datei-/Journalkosten**. Heap ist ein
Node-/Modellsample inklusive Testinfrastruktur und Input, kein Peak und keine
RAMangabe für den TV. Native Quote/Belegung/RAM **unbekannt**. Unterbrechungsmodelle
injizieren Staging/Validating/unreferenzierte Complete-Records und abgelaufene
Leases; keine ausgeführten physischen Crash-/Quota-Erschöpfungstests.

### Bestehende Benchmarks und Performancegrenzen

Windows x64, **Node v26.14.0**, `--expose-gc`; synthetische Daten, keine kontrollierte
Hardware-/Hostlastserie. Parsermediane gemäß bestehendem Script; Repository/
Startup je ein Durchlauf. **Cursorroute** im bestehenden Repository-/Startupscript,
optionale Bulkroute zusätzlich in Vergleichsreihe und 37 neuen Regressionen.

| Einträge | Parsermedian ms | Import/Vollprüfung ms | Reopen/Vollprüfung ms | Erstes Sender-DOM ms |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 6.649 | 244.514 | 29.564 | 145.762 |
| 10.000 | 29.450 | 1060.403 | 120.070 | 192.726 |
| 50.000 | 137.415 | 5031.437 | 602.217 | 749.122 |
| 100.000 | 272.955 | 10142.409 | 1186.345 | 1396.483 |

Der unveränderte historische 2F-Comparator verwendet bewusst **Repo-Referenz
da17289 / 1.2.3**, nicht die gesamte 1.3.0-App. Beide Seiten nutzen denselben
aktuellen Harness und dieselben übrigen Modul-/Workloadfingerprints; nur das
Repository wird im RAM aus Git geladen. Daher kein pauschaler Vorher-/Nachher-
Beweis speziell für 1.3.0 → 1.3.1 oder das echte TV. Die bereits in 1.3.0 vorhandene
Bulkverbesserung wird nicht als neue 1.3.1-Erfindung ausgegeben.

| Einträge | JS-bereit Referenz → aktuell ms | Gruppenwechsel ms | Senderoverlay ms | Startuprequests Referenz → aktuell |
| ---: | ---: | ---: | ---: | ---: |
| 2.000 | 134 → 122 | 28.923 | 28.029 | 2475 → 500 |
| 10.000 | 184 → 133 | 19.964 | 23.792 | 10540 → 597 |
| 50.000 | **646 → 1929** | 44.565 | **473.941** | 50540 → 757 |
| 75.000 | 970 → 701 | 23.033 | 114.592 | 75540 → 857 |
| 100.000 | 1415 → 940 | 20.801 | 135.574 | 100540 → 957 |
| 200.000 | 2504 → 1716 | 21.985 | **227.216** | 200540 → 1357 |

Auch die langsameren Werte bleiben dokumentiert. Zur Prüfung des auffälligen
50k-Einzelwerts drei **zusätzliche** aktuelle 50k-Modelldurchläufe, keine Ersetzung
des Originals: JS-bereit **896 / 1212 / 536 ms**, Overlay **165.331 / 155.436 /
91.884 ms**, Gruppen **38.532 / 31.835 / 15.157 ms**. Der große Ausreißer wiederholte
sich nicht in diesen drei Läufen; Ursache nicht eindeutig bewiesen. Keine
pauschale Beschleunigungsbehauptung. Das 200k-Overlay bleibt auch im Originallauf
über Ziel. Das Modell baut native Indexsichten teilweise durch JS-Sortierung auf;
das ist keine gemessene Ursache des 500-ms-TV-Overlays. Node-Heapsamples bis
**1176.24 MiB** in der Vergleichsreihe betreffen den kompletten künstlichen Store,
nicht TV-RAM oder reine Repository-Nutzung.

Alle sechs aktuellen Vergleichsgrößen: **0 Playlistrequests**, **0 vollständige
Stateeinträge**, **0 native Playercalls vor bewusster Auswahl**, max. **250**
Bulkrecords. Nach Overlay **298 DOM-Knoten**, **32 Sender / 16 Gruppen**, Readgate
innerhalb **2 aktiv / 4 queued**; keine versteckte Erweiterung der bisherigen
Budgets. Jeder Katalogrecord wird beim kalten Start weiterhin geprüft.

### Reproduktion

```powershell
node --test --test-reporter=tap --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js tests/release-review.test.js tests/release-package.test.js tests/phase2-a.test.js tests/phase2-b.test.js tests/phase2-c.test.js tests/navigation-paging.test.js tests/phase2a-remediation.test.js tests/avplay.test.js tests/playback-session.test.js tests/series-startup.test.js tests/phase2f-performance.test.js tests/phase2-final-fixes.test.js
node --expose-internals --test tests/tizen4-avplay-probe/host.test.js
node --expose-internals scripts/check-es5.js
node scripts/validate-offline.js
node scripts/prepare-release.js --check
& "$env:APPDATA\uv\python\cpython-3.15.2-windows-x86_64-none\python.exe" -B scripts/validate-project.py
node --expose-internals tests/tizen4-avplay-probe/scripts/validate.js
node --expose-gc scripts/benchmark-playlist.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-offline-app.js
node --expose-gc scripts/benchmark-phase2f.js baseline
node --expose-gc scripts/benchmark-phase2f.js optimized
node scripts/check-layout.js 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node tests/tizen4-avplay-probe/scripts/check-layout.js 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
git diff --check
```

Nur öffentliche Quellen/Referenzcommits, synthetische Fixtures und vorhandene
Werkzeuge. Vollständige TAP-/Benchmarklogs temporär unter
`$env:TEMP\streamx131-verified*`, Zusatzreihe `streamx131-50k-repeat.json`;
keine privaten Logs in Git. Produktionsfingerprints vor/nach den Abschlussläufen
und identische gepaarte Workloadfingerprints kontrolliert. Kein neues Paket gebaut.

## Offene Hardwarefragen und Rückrollpunkt

Reale native Quote/RAM/Flash und physischer harter Crash bleiben unbekannt;
simulierte Transaktions-/Unterbrechungszustände sind keine echten Gerätetests.
Nach Cleanup müssen möglicherweise weiterhin zwei große Kataloge gleichzeitig
in die native Quote passen. Kein UnlimitedStorage-Vorteil nachgewiesen oder
neues Privileg hinzugefügt. Kaltstart 2–5 s und Overlay <200 ms bleiben offen.
Die Startwiederherstellung eines großen Serienbereichs braucht zusätzlich den
ohnehin für diese Ansicht erforderlichen begrenzten Serienindex; das kann den
Start gegenüber Live TV verteuern. Keine native Geschwindigkeitsgarantie.

Vor einer späteren Freigabe gemeinsam prüfen: Update/Katalogerhalt ohne Neuimport,
manuelle Sync mit realem Bestand und aktiver Wiedergabe, Fehler-/URL-Erhalt,
Seriensuche über Gruppen/Seiten, alle drei gespeicherten Bereiche/Hierarchien ohne
Autoplay, Resume, frühe Remoteeingaben und Overlaylatenz. Keine Teilabnahmen hier.
Quellrückrollpunkt **370c03b7… / 1.3.0**, Dokumentation **bda412a7…**; signiertes
bekanntes WGT privat aufbewahren. Gleiche App-/Autorsignatur, keine Deinstallation
oder Datenlöschung; ein Versionsdowngrade ist nicht garantiert, gegebenenfalls
gesondert freigegebener höher versionierter Forward-Rollback.
