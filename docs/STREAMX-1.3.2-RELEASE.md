# StreamX 1.3.2 – Releasebericht

## Status

Die gezielte Abschlussprüfung und der lokale Hosttestlauf sind bestanden. Der
Quellstand wurde als Release-Commit `a31336b382b76d81681028b1192015e4e7830327`
auf `origin/ui-redesign` gepusht. Der zugehörige tatsächliche GitHub-Actions-Lauf
[#33](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48669756321)
ist Run-ID `48669756321` / Job-ID `149592361011` und **completed / success**.
Der Build-Gate wurde damit erfüllt, aber ein WGT konnte wegen der unten
dokumentierten SDK-/Profilblockade nicht erstellt werden.

Der signierte Release ist **nicht abgeschlossen**: Auf diesem Rechner wurde
kein Tizen-CLI in PATH oder in den geprüften Standardinstallationspfaden und
kein vorhandenes `StreamX-Samsung`-Profil in den geprüften Standardprofilpfaden
gefunden. Deshalb wurde nach dem CI-Gate auch kein Paket gebaut oder signiert.
Es wurden weder lokale Playlist-Konfiguration noch Zertifikate oder
Schlüsseldateien geöffnet. Keine TV-Installation, Deinstallation oder SDB-Aktion
wurde durchgeführt.

Diese Release-Dokumentation wird als getrennter Dokumentationsnachtrag auf
denselben Branch gepusht. Dessen tatsächlicher Commit und CI-Lauf sind im
abschließenden Statusbericht ausgewiesen.

## Geprüfter Quellstand und Manifest

| Merkmal | Erwarteter und quellseitig geprüfter Wert |
| --- | --- |
| Repository / Branch | `sinankoustar-debug/streamx-tizen` / `ui-redesign` |
| Release-Commit | `a31336b382b76d81681028b1192015e4e7830327` |
| Geänderte Auftragsdateien | 37; private Konfiguration, Zertifikate, WGT und lokale `.vscode/`-/`tools/`-Bereiche ausgeschlossen |
| Version | `1.3.2` |
| App-ID / Package-ID | `StrmX2026A.StreamX` / `StrmX2026A` |
| Widget-ID | `http://streamx.local/streamx` |
| Tizen-Profil / Mindestversion | `tv-samsung` / `4.0` |

Die vorhandene XML-Manifestprüfung und der Projektvalidator bestanden. Das sind
Prüfungen des Quellmanifests, keine Prüfung eines gebauten WGT.

## Tests und CI

Der saubere 1.3.1-Baseline-Worktree am Release-Commit
`107dc24a0555ca4caa1d26e1618f3c59885fbd59` bestand **554/554** Produkttests.
Der aktuelle vollständige Lauf bestand **575/575** Produkttests und der
Player-Lab-Hostlauf **45/45**; insgesamt **620/620**, ohne Fehler, Abbrüche oder
Skips. Die ursprünglich genannte Zahl von 567 Produkttests wurde im finalen
Lauf nicht reproduziert. Der Bestand von 554 vorherigen Produkttests bleibt
repräsentiert; hinzugekommen sind 20 1.3.2-Regressionen und ein fokussierter
Serienreferenztest.

Lokale Prüfungen bestanden:

- JavaScript-Syntax, Produktions-ES5 und Player-Lab-ES5/Manifest.
- Offline-/Datenschutzprüfung, Release-Positivliste, Python-Projektvalidator,
  beide XML-Manifeste und `git diff --check`.
- Produkt- und Player-Lab-Layouts in installiertem Edge bei 1920×1080 und
  1280×720.
- Vorhandene synthetische Playlist-, Repository-, Offline-Startup- und
  historische Phase-2F-Benchmarks.
- Korrigierter 1.3.1/1.3.2-Hostvergleich: 36 gültige Messungen, drei je Version
  bei sechs Kataloggrößen, ausschließlich synthetische Daten und null
  automatische Playlist-Anfragen.

Der tatsächliche Remote-CI-Lauf #33 für genau den Release-Commit bestand:
**459 + 116 = 575** Produkttests und **45/45** Player-Lab-Hosttests, insgesamt
**620/620**, ohne Fehler, Abbrüche oder Skips. Syntax, ES5, Offline-/Privacy-,
Manifest-, Release-allowlist-, Python- und Benchmarkschritte waren ebenfalls
erfolgreich. Hosttests und CI ersetzen keine Prüfung auf dem physischen
Samsung-Tizen-4.0-Fernseher.

## Korrigierter Benchmarkvergleich

Der korrekte Vergleich verwendet den tatsächlichen 1.3.1-Release-Commit
`107dc24a0555ca4caa1d26e1618f3c59885fbd59`. Der frühere Commit
`da172894456188db7adfd8f3401d8e54d9a99529` ist 1.2.3 und bleibt ausschließlich
die historische Referenz für Phase 2F.

Die vollständige Methodik, Spannen und Resultate stehen im
[Implementierungsbericht](STREAMX-1.3.2-IMPLEMENTATION-REPORT.md). Bei
200.000 synthetischen Einträgen betrug die mediane Zeit bis zum ersten
DOM-Listenelement 1.539 ms in 1.3.1 und 314 ms in 1.3.2; vor der ersten
Bedienbarkeit wurden 200.221 gegenüber 101 Entryobjekten gelesen. Das vollständige
1.3.2-Hintergrundaudit benötigte 107.094 ms median (107.022–107.657 ms).
Der modellierte Wechsel zur Movies-Ansicht während des Audits lag bei 15 ms
Median (4–16 ms). Das ist weder physische Bildschirmdarstellung noch
Remote-Key-Latenz.

Das 50-Objekt-Limit zählt gemeinsam geprüfte Einträge und Gruppen pro
Hintergrundabschnitt. Es ist nicht das bestehende 250-Datensatz-Limit für
Importe und andere Repositoryoperationen. Der Hostbenchmark weist keine
native IndexedDB-Leistung, TV-RAM, Quota, AVPlay- oder TV-Reaktionszeit nach.

## Befunde zu den gemeldeten 1.3.1-Symptomen

- **Live-TV-Suche:** Die gerätespezifische Ursache bleibt **unbekannt**. Die
  Hosttests reproduzieren einen separaten paginierten Suchrandfall, bei dem ein
  nicht abschließendes Fenster keine Treffer hat, spätere Fenster aber schon.
  1.3.2 setzt die Suche fort und testet Treffer jenseits Datensatz 1.000 in
  Live TV, Movies und Series. Das reproduziert nicht den ursprünglichen
  1.3.1-TV-Fehler.
- **Serienwiederherstellung:** Ein Quellfehler ist mit einem synthetischen
  rohen M3U-Episodeneintrag reproduziert: 1.3.1 speicherte einen Eintrag ohne
  abgeleitetes `uiEpisode`-Kennzeichen als allgemeine Ebene ohne Staffel;
  1.3.2 erkennt Staffel und Episodenebene aus dem Datensatz. Ob dies die
  konkrete TV-Beobachtung verursacht hat, bleibt ohne Gerätetrace **unbekannt**.
- Der Audit-Recovery-Fehler wurde separat auf dem Host reproduziert: transiente
  Storage-I/O-Fehler wurden früher wie Korruption behandelt. Die Korrektur
  verhindert Quarantäne und Recovery bei bloßen I/O-Fehlern; bestätigte
  Korruption der noch aktiven Generation wird weiterhin sicher behandelt.

## WGT- und Signaturstatus

| Prüfung | Ergebnis |
| --- | --- |
| WGT-Dateipfad | **Nicht erstellt** |
| Größe / SHA-256 | Nicht anwendbar |
| Archivdateianzahl / ZIP-CRC | Nicht anwendbar; kein Archiv vorhanden |
| Author- und Distributor-RSA-SHA256-Signaturen | Nicht geprüft; kein signiertes Paket |
| Bytegleiche Übernahme privater Playlist-Konfiguration | Nicht durchgeführt; Konfiguration nicht geöffnet |
| Zertifikatsprofil `StreamX-Samsung` | Nicht verfügbar/verifiziert; kein Profil in den geprüften Standardpfaden |
| Source-Allowlist | **Bestanden:** 21 öffentliche Dateien plus lokaler Konfigurationsslot; `--check` las die lokale Konfiguration nicht |

Kein vorhandenes oder älteres WGT wird als 1.3.2-Artefakt ausgegeben oder
umetikettiert. Nach Bereitstellung des Tizen-SDK und des vorhandenen
`StreamX-Samsung`-Profils sind Build, opake Bytegleichheitsprüfung der privaten
Konfiguration, Manifest-/Archiv-/CRC-/Digest-/Signaturprüfungen und deren
Dokumentation noch auszuführen.

## Verbleibende Einschränkungen und Rückrollpunkt

- Es gibt keine signierte 1.3.2-Datei und keine Releasefreigabe zur
  Geräteinstallation.
- Native IndexedDB-, Speicherquota-, Flash-, AVPlay-, Display-, Remote- und
  Crash-Recovery-Eigenschaften sind nicht durch Hostmessungen bewiesen.
- Die Vorabkonsistenzprüfung ist begrenzt; der vollständige Katalogaudit läuft
  nach dem ersten View, in Abschnitten von höchstens 50 geprüften Objekten.
- Physische TV-Abnahme bleibt offen. Der Auftrag verbot eine Installation und
  Phase 3 wurde nicht begonnen.

Der geprüfte 1.3.1-Quell-Rollbackpunkt ist
`107dc24a0555ca4caa1d26e1618f3c59885fbd59`. Keine Deinstallation, Datenbanklöschung,
Force-Push- oder Versionsdowngrade-Aussage ist daraus abzuleiten.
