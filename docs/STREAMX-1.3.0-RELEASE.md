# StreamX 1.3.0 – Release und gemeinsame Geräteabnahme

**Releasepaket erstellt, signiert und geprüft; bereit für die gemeinsame TV-Abnahme.**

Stand: **10.12.2026**. Branch **ui-redesign**, Ausgangspunkt
**da172894456188db7adfd8f3401d8e54d9a99529** (1.2.3).
Der Projektinhaber hat nach den vier Abschlussberichten die Releasevorbereitung
einschließlich Commit, Push, tatsächlicher erfolgreicher CI und anschließendem
signierten WGT freigegeben. Diese Freigabe ersetzt die damalige Stopgrenze der
lokalen Implementierungsberichte; deren historische Ergebnisse bleiben erhalten.
**Keine TV-Installation oder Deinstallation. Phase 2 bleibt bis zur gemeinsamen
TV-Abnahme offen. Phase 3 wird nicht begonnen.**

## Release-Gates und gezielte Prüfung

Alle **23** bisherigen geänderten/neuen Auftragsdateien gegen den Ausgangscommit
geprüft, einschließlich vier Abschlussberichte, beider synthetischer Messdateien,
Workflow, Testmodelle und neuer Tests. Dieses Releaseprotokoll ist die **24.**
Datei. README beschreibt nun die tatsächliche Releasefreigabe. Kein neuer
Funktionsumfang und kein zusätzlicher Refactor dieser Releasevorbereitung.

Kein kritischer Fehler im geprüften Releaseumfang nachgewiesen. Das ist eine
gezielte Code-/Hostprüfung und keine vorweggenommene reale TV-Abnahme.

- **Integrität vollständig erhalten:** jeder Eintrag wird weiterhin normalisiert
  und auf abgeleitete Felder, stabile Identität, Sequenz und Duplikatindex geprüft;
  Mengen nach Typ/Gruppe und erste tatsächliche Gruppeneinträge werden abgeglichen.
  Keine Abschaltung der Validierung oder ungeprüfte Wiederverwendung eines Siegels.
- **Bulk/Fallback:** optionales `getAll(range,250)`, vollständige Inhaltsprüfung
  jedes Ergebnisses; Cursor bei fehlender API oder synchronem `NotSupportedError`.
  Andere Fehler, asynchrone I/O-/Quota-/Abortfehler und inkonsistente Ergebnisse
  werden nicht durch einen Fallback verdeckt. Transaktionsabschluss bleibt bindend.
- **Bestandsschutz:** 18 öffentliche Produktdateien und 17 geschützte Repository-
  Funktionen gegen den Ausgangspunkt unverändert. Kein Eingriff in Schema, Parser,
  Datensatzformat, atomaren Publish-/Lease-/Schreibpfad, manuelle Synchronisierung,
  Katalog-/URL-Paar, Bootstrapbedingungen oder localStorage-Spiegelbehandlung.
- **AVPlay bleibt einzige produktive Engine.** Keine HTML5-/MSE-Fallbacks,
  pauschale 4K-Einstellung, neue Abhängigkeit oder zusätzliches Privileg.
- Bisherige Tests erhalten; drei Testdateien ausschließlich neue erwartete
  Versionsnummer. IDB-Bulkmodell opt-in; bestehende Cursorfälle bleiben erhalten.
- Private Konfiguration, Zertifikate, Schlüssel/Profile, WGTs, Debug-/Builddateien,
  `.vscode/` und unversionierter `tools/test-source-selector/` nicht im Commit.
  Vorhandene lokale Dateien bleiben erhalten. Private Konfiguration erst beim
  ausdrücklich freigegebenen Build als opake Bytes kopieren, nie protokollieren.

## Identitäten und Kompatibilität

| Feld | Unveränderter Wert, außer freigegebener Version |
| --- | --- |
| Version | **1.3.0** |
| App | **StrmX2026A.StreamX** |
| Package | **StrmX2026A** |
| Widget | **http://streamx.local/streamx** |
| Profil / Minimum | **tv-samsung / Tizen 4.0** |
| Zertifikatsprofil | **StreamX-Samsung**, vorhandene Konfiguration |
| Datenbank / Schema / Recordformat | **streamx-catalog-v1 / 1 / 1** |
| Privilegien | Internet, tv.display, tv.inputdevice, unverändert |

Manifestfingerprint nach Rücksetzen ausschließlich der Versionsangabe identisch.
ES5-Produktionssyntax und IDB-1-Cursorroute bleiben verbindlich. Native getAll-
Verfügbarkeit und Geschwindigkeit auf Tizen 4.0 noch nicht nachgewiesen.

## Lokale Abschlussvalidierung

Der erneute vollständige Release-Lauf ist erfolgreich abgeschlossen.
Remote-CI und Paketprüfung sind nach deren tatsächlicher Durchführung unten
ergänzt; der Quellcommit wurde dafür nicht umgeschrieben oder mit einem ungetesteten
Artefakt gleichgesetzt.

| Prüfung | Tatsächlicher Status |
| --- | --- |
| Produkte | **517/517 PASS**, 0 Fehler/Skips/Abbrüche; erneuter Gesamtlauf ca. 274 s |
| Player Lab | **45/45 PASS**, 0 Fehler/Skips/Abbrüche; insgesamt **562/562** |
| Syntax / ES5 | 57 öffentliche JS-Dateien; 18 Produktmodule + 21 Inline-Marker PASS |
| Lab / XML | 5 ES5-Labdateien und 4 XML-Manifeste PASS |
| Struktur / Datenschutz | Node-Offline-, Python-Struktur-, Release-Positivlistenprüfung PASS; keine private Konfiguration gelesen |
| Bestandsschutz | 18 Produktdateien, 17 Repositoryfunktionen und nur Versionsanpassung der 3 bisherigen Tests PASS |
| Messdateien | Sechs Größen, identische Vorher-/Nachher-Workload-Fingerprints, sämtliche Records und Ressourcenbudgets geprüft |
| Hostlayout | Produkt **2/2**, Lab **2/2** PASS bei 1920 × 1080 und 1280 × 720, installierter Edge, kein TV-Nachweis |
| Git / Shell | Arbeitsdiff und `git diff --cached --check` PASS; exakt 24 vorgemerkte Dateien geprüft; Bash- und vorhandene PowerShell-Helfersyntax PASS |

Die drei vorhandenen Benchmarks und die gepaarte 2F-Reihe wurden während 2G
ausgeführt; unveränderte Messungen stehen im [2F-Bericht](PHASE-2F-PERFORMANCE-REPORT.md).
Die neue Remote-CI hat alle Benchmarkkommandos erneut ausgeführt. Hostmodelle bleiben
ausdrücklich von nativem IndexedDB-/AVPlay-/TV-Verhalten getrennt.

## Commit, Remote-CI und Paket

**Release-Quellcommit:** `370c03b7ff53053d9ec2b7fea79923726c36b881`.
Nachricht: `Release StreamX 1.3.0 with bounded catalog validation and integrated Phase 2`.
**24 Dateien**, auf `origin/ui-redesign` gepusht; entfernter Branch-SHA bestätigt.
Kein Merge, Release-Tag oder Force-Push. Nur `.vscode/` und `tools/` blieben als
bereits vorhandene unversionierte lokale Bereiche ausgeschlossen.

**Tatsächliche Remote-CI:** [StreamX validation #29](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48517721088),
Workflow-ID **444633797**, Run-ID **48517721088**, Job-ID **149052059470**,
Status **completed / success** für genau diesen Quellcommit. Job und heruntergeladene
Logs geprüft: **402 + 115 = 517 Produktfälle**, **45 Labfälle**, zusammen **562 PASS**;
jeweils 0 Fehler, Abbrüche oder Skips. Alle Syntax-/ES5-/Struktur-/Privacy-/XML-/
Releaseprüfungen, die drei bestehenden Benchmarks und beide sechsgrößigen
Referenz-/Optimierungsreihen erfolgreich. Diese Remoteergebnisse sind unabhängig
vom lokalen PASS. GitHub hat den Workflow tatsächlich ausgeführt und geparst.

Erst nach dieser erfolgreichen CI mit dem bestehenden installierten Tizen-TV-
Erweiterungsprozess und **StreamX-Samsung** signiert. Vorhandenes
`scripts/prepare-release.js` übernimmt ausschließlich seine Positivliste in ein
neues temporäres Projekt außerhalb des Repositories. Public-Bytes gegen den
veröffentlichten Quellcommit geprüft; private Konfiguration ausschließlich opak
kopiert und auf Bytegleichheit vor/nach Build geprüft. Signaturprofil, Zertifikat-/
Schlüssel-/Passwortdateien unverändert; keine Neuerstellung oder TV-Aktion.

| Paketfeld | Tatsächliches Resultat |
| --- | --- |
| Datei | `%LOCALAPPDATA%\Temp\StreamX-1.3.0-XQJeiQ\project\StreamX-1.3.0.wgt` |
| Größe | **92.971 Bytes** |
| SHA256 | **543A0AAE0C5ED365F8CEECC9A06BAA29FCFBF6A4D30CE22F0D4B0BDF91147017** |
| Archiv | **24/24 Dateien**, exakt nach untenstehender Liste, keine zusätzlichen Ordner/Dateien |
| Quellen | **22/22** bytegleich zum vorbereiteten Projekt; 21 öffentliche Quellen gegen Quellcommit geprüft, privater Seed unverändert |
| ZIP-CRC | **24/24 PASS**, Node-ZIP-Prüfung und unabhängig Python `zipfile.testzip()` |
| AuthorSignature | **RSA-SHA256 PASS**, 22 Datei-Referenzdigests + Property-Digest **PASS** |
| DistributorSignature | **RSA-SHA256 PASS**, 23 Datei-Referenzdigests inklusive Authorsignatur + Property-Digest **PASS** |
| Manifest | **PASS**, Version 1.3.0, beide App-/Package-IDs, Widget-ID, tv-samsung, required_version 4.0, dieselben drei Privilegien |
| Separater Dateihash | PowerShell `Get-FileHash` stimmt mit Node-SHA256 überein |

Beide XML-Signaturwerte anhand der eingebetteten öffentlichen Schlüssel und
kanonisiertem SignedInfo unabhängig kryptografisch geprüft; alle SHA256-
Referenzen inklusive signierter Properties erfolgreich. Die tatsächlich erzeugte
Properties-Untermenge wurde auf die Voraussetzungen geprüft, unter denen die
verwendete inklusive Kanonisierung C14N 1.1 entspricht. Beide Signaturen enthalten
je zwei Zertifikate; je eine eingebettete Zertifikatsverknüpfung und das
Gültigkeitsdatum der Signierzertifikate am 10.12.2026 geprüft. Die vollständige
Root-Vertrauenskette ist nicht eingebettet; keine Behauptung einer Online-
Widerrufsprüfung oder vorweggenommenen TV-Installations-/Vertrauensprüfung.

Dieses Ergebnisprotokoll wird als **reiner Dokumentationsnachtrag** veröffentlicht.
Das bereits signierte WGT bleibt auf den obigen geprüften Release-Quellcommit
bezogen; kein erneuter Build und keine funktionale Änderung durch den Nachtrag.
Paket und privater Seed werden weder in Git noch als CI-Artefakt übernommen.

## Vollständige Paketgrenze

Unveränderte Positivliste: **22 Quellen = 21 öffentliche Dateien + privater Slot**.
Nach Signierung **exakt 24 Archivdateien**, keine zusätzlichen Verzeichniseinträge.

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
author-signature.xml
signature1.xml
```

Tests, Berichte, Messdaten, Lab, Source Selector, Entwicklerwerkzeuge, private Logs,
Zertifikatsdateien/Profile, alte WGTs und Build-/Debugordner ausgeschlossen.
`$WEBAPIS/webapis/webapis.js` ist eine Systemressource des TV, keine Paketdatei.

## Geräteabnahme, Risiken und Rückrollmöglichkeiten

Einzige abschließende Geräteabnahme gemäß
[gemeinsamem Plan](PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md).
Historisch 13/13 für 1.2.1 und 18/19 für AVPlay 1.2.2; keine Übertragung auf
Session-/Resume-/Serien-/Bulk- oder Langlaufnachweise für 1.3.0.

Die gemeldete **30-s-Startursache bleibt offen**. 2–5 s Start ist ein Ziel, kein
TV-Ergebnis. Das 2k-Hostmodell wurde langsamer; 200k-Senderoverlay **368.885 ms**
über Ziel, teils steigende Node-Heapsamples. Keine pauschale Beschleunigungs- oder
RAMzusage. Unbekannt: native Bulkroute, Flash-/RAM-/Quota-Grenzen, harter
Prozessabbruch/Crash-Recovery, echte Codec-/Seek-/Track-/Compositordetails und
60-Minuten-Langlauf. Der bekannte Bootstrap-Speicherkonflikt wurde nicht umgebaut.

Quellrückrollpunkt **da172894456188db7adfd8f3401d8e54d9a99529 / 1.2.3**;
zuletzt gemeldeter AVPlay-Gerätenachweis
**00f37f6c420d30b261421579eb756ceedf978e68 / 1.2.2**.
Bestehendes signiertes Paket privat aufbewahren. Gleiche App-Identität und
Autorsignatur verwenden, **nicht deinstallieren**, keine Datenlöschung oder
Schemamigration. Ein Versionsdowngrade ist nicht garantiert; falls erforderlich
separat freigegebener höher versionierter Forward-Rollback ohne Katalogreset.
