# StreamX 1.3.2 – Releasebericht

## Status

Die gezielte Abschlussprüfung und der lokale Hosttestlauf sind bestanden. Der
Quellstand wurde als Release-Commit `a31336b382b76d81681028b1192015e4e7830327`
auf `origin/ui-redesign` gepusht. Der zugehörige tatsächliche GitHub-Actions-Lauf
[#33](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48669756321)
ist Run-ID `48669756321` / Job-ID `149592361011` und **completed / success**.
Der Build-Gate wurde damit erfüllt. Auch der ursprüngliche Dokumentationscommit
`a3adae9ed1094ba9de1eec82f4498ed0239e1fc4` bestand den tatsächlichen
[CI-Lauf #34](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48671034605).

**Nachtrag 11.12.2026: Signiertes Releasepaket erstellt und vollständig lokal
geprüft; bereit für die gesonderte physische TV-Abnahme.** Die zuvor gemeldete
SDK-/Profilblockade beruhte auf einer unvollständigen Suche in Standardpfaden.
Die bestehende benutzerspezifische Samsung-Tizen-TV-Erweiterung samt SDK und
aktivem Profil `StreamX-Samsung` ist vorhanden und wurde erfolgreich verwendet.
Keine neue SDK-Installation, Zertifikatsgenerierung oder Profiländerung.

Dieser Nachtrag ändert ausschließlich diesen Releasebericht, keinen Produktcode.
Er wird separat auf `origin/ui-redesign` committet und gepusht; sein tatsächlicher
Commit und CI-Lauf werden im Abschlussbericht genannt. Das WGT bleibt auf den
obigen, bereits CI-geprüften Release-Quellcommit fixiert. Keine TV-Installation,
Deinstallation oder SDB-Aktion wurde durchgeführt; Phase 3 wurde nicht begonnen.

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

Die vorhandene XML-Manifestprüfung und der Projektvalidator bestanden.
Zusätzlich wurden dieselben Manifestwerte jetzt direkt im signierten WGT geprüft.
Die drei Privilegien Internet, tv.display und tv.inputdevice bleiben unverändert.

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
erfolgreich. Der Dokumentationslauf #34 bestätigte dieselben **620/620** Tests
und erfolgreiche Validierungsschritte. Für den reinen Build-/Dokumentationsnachtrag
wurde lokal keine neue Produktimplementierung oder erneute vollständige
Produkttestphase begonnen; Paketprüfungen stehen unten. Der zugehörige neue
Remote-CI-Lauf wird nach dem Push geprüft. Hosttests und CI ersetzen keine Prüfung
auf dem physischen Samsung-Tizen-4.0-Fernseher.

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

## Tatsächlicher Build und Signaturprüfung am 11.12.2026

Die installierte Erweiterung
`%USERPROFILE%\.vscode\extensions\tizensdk.tizentv-1.3.3` implementiert
`tizentv.buildPackage` in `lib/buildPackage.js`. Der Handler ruft
`TVWebApp.openProject()` und anschließend `TVWebApp.buildWidget(profilePath,
excludeFiles)` aus `@tizentv/webide-common-tizentv` auf. Dessen
`lib/projectHelper.js` verwendet den lokalen `PackageSigner` und erstellt das
ZIP-Archiv; die Buildroute ruft keine Installations-/Launcher-/SDB-Methode auf.
`lib/common.js` legt den tatsächlich verwendeten Profilpfad auf
`C:\tizen-studio-data\vscode-tizentv\resource\profiles.xml` fest.

Diese vorhandene Route wurde direkt mit dem isolierten Releaseprojekt und leerer
Ausschlussliste verwendet, ohne VS-Code-Oberflächenaktion oder separate Tizen-CLI.
`openProject()` liest Namen und Package-ID aus dem unveränderten Manifest;
die erzeugte Datei wurde anschließend nur in `StreamX-1.3.2.wgt` umbenannt.
SDK vorhanden unter `%USERPROFILE%\Tizen\SDK\server\sdktools\data`, einschließlich
`platforms\tizen-10.0\tv-samsung`. Die installierte SDK-Version ist **nicht**
die Mindestversion des Pakets: `required_version="4.0"` bleibt unverändert.

Das bestehende `scripts/prepare-release.js` kopierte seine Positivliste in ein
neues temporäres Projekt außerhalb des Repositorys. Alle 21 öffentlichen Dateien
wurden vor und nach dem Build gegen den Release-Commit geprüft (nur Git-/Windows-
Zeilenendennormalisierung beim Commitvergleich); Staging und Archiv sind bytegleich.
Die private `playlist-config.js` wurde ausschließlich als opake Bytes übernommen,
nicht ausgegeben oder ausgewertet; Original, Staging und Archiv sind bytegleich.
Beide vorhandenen Profil-XMLs und alle referenzierten Schlüssel-, Passwort- und
gegebenenfalls CA-Dateien waren nach dem Build digestgleich zum Vorzustand.
Keine Geheimnisse oder Zertifikatspasswörter wurden protokolliert.

| Prüfung | Tatsächliches Ergebnis |
| --- | --- |
| WGT-Dateipfad | `C:\Users\Ipek.HOUSEIN\AppData\Local\Temp\StreamX-1.3.2-QpBYuP\project\StreamX-1.3.2.wgt` |
| Größe | **105.158 Bytes** |
| SHA-256 | `C9371971544F99612E1FF3E55BE074EF19C8DBD41B73C401BC2654F3C4DBC396` |
| Quellen / Archivdateien | **22 / 24**, exakt Positivliste, keine Verzeichniseinträge oder Zusatzdateien |
| Source-Allowlist / Bytes | **PASS**, 21 öffentliche Dateien + privater Konfigurationsslot; alle 22 Archivquellen bytegleich zum Staging |
| ZIP-CRC | **24/24 PASS**, Node-Dekompression/CRC und unabhängig Python `zipfile.testzip()` |
| Autor | **22/22 Dateireferenzdigests + Eigenschaftsdigest PASS**, RSA-SHA256 **PASS** |
| Distributor | **23/23 Dateireferenzdigests einschließlich Authorsignatur + Eigenschaftsdigest PASS**, RSA-SHA256 **PASS** |
| Manifest / Privilegien | **PASS**, 1.3.2, `StrmX2026A.StreamX`, `StrmX2026A`, unveränderte Widget-ID, `tv-samsung`, Tizen **4.0**, unveränderte drei Privilegien |
| Signierprofil | Vorhandenes aktives **StreamX-Samsung**, keine Änderungen |
| Signiereridentität | Autor und Distributor stimmen mit dem vorhandenen signierten 1.3.1-WGT überein |
| Private Konfiguration / Signierdateien | **PASS**, unverändert; keine Inhalte ausgegeben |
| Unabhängiger Gesamthash | Node-SHA256 und PowerShell `Get-FileHash` stimmen überein |

Der tatsächliche Arbeits-/Buildpfad wurde von Windows auch als
`C:\Users\IPEK~1.HOU\AppData\Local\Temp\StreamX-1.3.2-QpBYuP\project\StreamX-1.3.2.wgt`
aufgelöst; beide Schreibweisen bezeichnen dieselbe Datei.

Alle SHA256-Referenzen und die kanonisierten SignedInfo-Bytes wurden mit einer vom
Signierer getrennten XML-Kanonisierungsimplementierung kryptografisch geprüft.
Für die erzeugte Properties-Untermenge wurden die Voraussetzungen geprüft, unter
denen inklusive C14N 1.0 dieselben Bytes wie die deklarierte C14N 1.1 liefert.
Je Signatur zwei eingebettete Zertifikate, ein verifizierter Zertifikatskettenlink
und gültiges Signierzertifikatsdatum am 11.12.2026. Die Wurzel ist nicht vollständig
eingebettet; keine vollständige Truststore-/Online-Widerrufsprüfung und keine
vorweggenommene Installierbarkeitszusage für den TV.

Exakter Archivinhalt:

```text
app.js
author-signature.xml
config.xml
index.html
js/catalog-browser.js
js/catalog-repository.js
js/catalog.js
js/idb-store.js
js/list-data.js
js/logo-loader.js
js/m3u-parser.js
js/performance-metrics.js
js/playback-session.js
js/playback-ui.js
js/player-avplay.js
js/remote-controller.js
js/resume-store.js
js/series-browser.js
js/startup-trace.js
js/virtual-list.js
js/vod-controls.js
playlist-config.js
signature1.xml
styles.css
```

Keine Tests, Berichte, Labdateien, Werkzeuge, alten WGTs, Schlüssel, Profile oder
Zertifikatsdateien im Archiv; öffentliche Zertifikate innerhalb der beiden
Signatur-XMLs sind notwendiger Signaturbestandteil. Das Paket enthält die private
Konfiguration und bleibt außerhalb von Git und öffentlichen CI-Artefakten.
Vorhandene lokale Änderungen am Implementierungsbericht sowie unversionierte
`.vscode/`-/`tools/`-Bereiche wurden weder geändert noch mitcommittet.

## Verbleibende Einschränkungen und Rückrollpunkt

- Das signierte 1.3.2-Paket ist lokal geprüft, aber noch nicht am TV abgenommen.
  Keine TV-Aktion war Teil dieses Auftrags.
- Native IndexedDB-, Speicherquota-, Flash-, AVPlay-, Display-, Remote- und
  Crash-Recovery-Eigenschaften sind nicht durch Hostmessungen bewiesen.
- Die Vorabkonsistenzprüfung ist begrenzt; der vollständige Katalogaudit läuft
  nach dem ersten View, in Abschnitten von höchstens 50 geprüften Objekten.
- Physische TV-Abnahme bleibt offen. Der Auftrag verbot eine Installation und
  Phase 3 wurde nicht begonnen.

Der geprüfte 1.3.1-Quell-Rollbackpunkt ist
`107dc24a0555ca4caa1d26e1618f3c59885fbd59`. Keine Deinstallation, Datenbanklöschung,
Force-Push- oder Versionsdowngrade-Aussage ist daraus abzuleiten. Das vorhandene
signierte 1.3.1-Paket bleibt unverändert erhalten. Ein eventuell benötigter höher
versionierter Forward-Rollback erfordert einen gesonderten Auftrag.
