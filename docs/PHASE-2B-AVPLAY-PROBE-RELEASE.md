# StreamX Player Lab 1.0.0 – Vorbereitung der Geräteprobe

Stand: 09.12.2026. Basis StreamX 1.2.1 / Commit
`14574417f7f5bd4cc1280e9546ee48f4f278df29`, Branch `ui-redesign`.

Der Projektinhaber gibt die isolierte Implementierung ausdrücklich für die
Geräteprobe frei und **überspringt ein zusätzliches ausführliches Code-Review**.
Dieses akzeptierte Risiko bleibt bestehen; lokale Checks und CI ersetzen weder
ein unabhängiges Review noch Samsung-Gerätenachweise. Phase 2B.2 beginnt nicht.

Dieser Auftrag erlaubt Commit/Push ausschließlich auf `origin/ui-redesign` und
nach erfolgreicher Remote-CI einen signierten Probe-Build mit dem vorhandenen
Profil **StreamX-Samsung**. Keine Installation oder Deinstallation, kein SDB,
keine Änderung produktiver Dateien, Identitäten, Datenbank oder Zertifikate.
Die vorherigen 2B.0-/2B.1-Dokumente bleiben als historische Nachweise erhalten.

## Umfang und Identitäten

Vorgesehener Commit: fünf vorhandene neue Forschungs-/Probe-/TV-Dokumente,
dieser Releasebericht, die 14 isolierten Probedateien und die zwei additiven
CI-Schritte in `.github/workflows/validate.yml`: **21 Dateien**. Keine weitere
funktionale Änderung. Die vollständige Probe-Dateiliste steht im
[Probeplan](PHASE-2B-AVPLAY-PROBE-PLAN.md).

| Merkmal | Probe | Produktives StreamX – unverändert |
| --- | --- | --- |
| Version | 1.0.0 | 1.2.1 |
| Package | `Sx2bP00001` | `StrmX2026A` |
| Application | `Sx2bP00001.PlaybackProbe` | `StrmX2026A.StreamX` |
| Widget | `http://streamx.local/playback-probe` | `http://streamx.local/streamx` |
| Profil / Minimum | tv-samsung / Tizen 4.0 | tv-samsung / Tizen 4.0 |
| Datenbank | keine | `streamx-catalog-v1`, unverändertes Schema |

Vor Commit stimmen lokaler HEAD und frisch abgerufener Remote-Branch mit
`1457441` überein, ohne Divergenz. Produktivdateien einschließlich Manifest,
Repository, Player und Release-Helfer sind unverändert gegen diesen Commit.
Vorhandene `.vscode/` bleibt lokal unversioniert und wird nicht geöffnet/gestaged.
Kein Force-Push, Reset, Merge nach main oder Release-Tag.

## Datenschutz und Paketgrenze

Der öffentliche Probe-Seed ist **leer**. Keine private Konfiguration oder echte
Streamadresse wird gesucht, gelesen oder kopiert. `playlist-config.js`,
`sources.private.js`, WGTs und lokale Build-/Diagnoseausgaben werden nicht
gestaged. Zertifikatsprofil und Schlüssel werden ausschließlich beim späteren
autorisierten Signieren verwendet, weder ausgegeben noch geändert.

Das Probe-WGT enthält genau diese **acht** Quellen:

```text
config.xml
index.html
lab.css
sources.js
core.js
engines.js
remote.js
lab.js
```

Mit `author-signature.xml` und `signature1.xml` werden **zehn Archivdateien**
erwartet. Keine Produktionskonfiguration, Tests, Tools, Dokumente, Debug-Ordner
oder alten Pakete. Vorbereitung erfolgt über den isolierten Probe-Helfer in
einem neuen temporären Verzeichnis außerhalb des Repositories. Anschließend
nur Build/Signierung über die bereits installierte Samsung-Tizen-TV-Erweiterung;
kein Projekt-Init, das Identitäten überschreiben könnte, und keine TV-Aktion.

Prüfungen nach Build: vollständige Archivdateiliste, Bytegleichheit aller acht
Quellen, Manifest/Identitäten/Profil/Tizen 4.0, beide XML-Signaturen, referenzierte
SHA256-Dateidigests und kryptografische RSA-SHA256-Signaturwerte. Offlineprüfung
ist keine Online-Sperrlistenprüfung oder TV-Installationsabnahme. Pfad, Größe,
Paket-SHA256 und tatsächliche CI-Run-ID können erst nach Commit/Push/Build
feststehen und werden deshalb im Auftragsabschluss ausgegeben.

## Lokale Abnahme vor Commit

- Bestandssuite erneut **364/364 PASS**, 0 Fehler/Skips/Abbrüche,
  **201006.3625 ms**.
- Probe erneut **45/45 PASS**, 0 Fehler/Skips/Abbrüche, **729.5155 ms**.
- Produktions-ES5 **12/12**, Probe-ES5 **5/5**, XML, Python-Projektstruktur,
  Offline-/Datenschutzvalidator und unveränderte produktive Release-Positivliste
  bestanden. Öffentliche JavaScript-Syntax **45/45** zusätzlich geprüft.
- Synthetische Hostlayouts erneut **1920×1080 und 1280×720 PASS**, 16
  Panelaktionen sichtbar und kein Bodyüberlauf. Keine Stream-/SDK-Ausführung.
- Drei bestehende synthetische Benchmarks erneut als Smokechecks **3/3 PASS**;
  keine neue TV-Performanceaussage daraus ableiten.
- Vor Staging nur die expliziten öffentlichen Kandidaten auf verbotene Pfade,
  Schlüssel-/Tokenmuster und URL-Benutzerinformationen prüfen. Öffentliche
  Hersteller-/GitHub-/Identitätsadressen und fiktive `.invalid`-Testwerte sind
  keine privaten Streams. Ein absichtlich ungültiger URL-Testfall bleibt erhalten.
- Gezieltes Staging und vollständige Index-Dateiliste gegen die 21-Dateien-Liste;
  `git diff --cached --check` vor Commit. Kein `git add -A`.

Der Workflow führt Bestandssuite und **45 Probe-Hosttests separat** aus. Ein
lokaler Erfolg wird nicht als Remote-PASS gewertet. Build erst nach erfolgreichem
Actions-Lauf zum tatsächlich gepushten Commit. Scheitert CI, kein Paketbau.

## Private Quellen später lokal konfigurieren

Das zunächst signierte WGT mit leerer Liste ermöglicht die Prüfung von Start,
Oberfläche und Identität, **aber keine Medienwiedergabe**. Es besitzt keinen
URL-Eingabedialog oder Fernimport. Für echte Vergleichsläufe muss der Eigentümer
die separate Konfiguration lokal erstellen und anschließend ein neues Probe-WGT
mit ihr signieren. Ein nachträgliches Ändern der ZIP-Inhalte zerstört die Signatur.

Beispiel ausschließlich mit erfundener Adresse, in einer separaten Datei wie
`C:\Private\StreamXPlayerLab\sources.private.js`, außerhalb des Repositories:

```javascript
window.PLAYER_LAB_SOURCES = [
    { url: 'https://media.example.invalid/fictional.mp4', kind: 'vod' }
];
```

Vorbereitung aus dem Repository:

```powershell
node --expose-internals tests/tizen4-avplay-probe/scripts/prepare.js --config 'C:\Private\StreamXPlayerLab\sources.private.js'
```

Der Helfer gibt ausschließlich einen neuen externen Projektpfad aus. Diesen in
VS Code öffnen und über die vorhandene Tizen-TV-Erweiterung mit dem bestehenden
Profil **StreamX-Samsung** nur bauen/signieren. Keine Launch-/Install-Aktion.
Die private Datei wird nicht ausgeführt oder ausgegeben; nur ihre Datenform
geprüft und als `sources.js` in das externe Projekt kopiert. Keine Änderung der
versionierten leeren `sources.js` und keine Nutzung der StreamX-Konfiguration.
Auch ein späteres privates WGT nicht in Git oder CI-Artefakte übernehmen.

Auf dem TV nach separat freigegebener Installation: mit Pfeilen/OK **Quelle −/+
→ S1/S2/… → Engine wählen → Start**. Dieselbe Quellenposition zuerst mit HTML5,
dann nach sicherer Freigabe mit AVPlay vergleichen. Enginewahl allein startet
nichts. Pause/Play/Stop/geeignete Seeks und Bildbewertung erfolgen explizit.
`kind:'live'` sperrt Seek; `kind:'vod'` garantiert noch keine Seekbarkeit.
4K-Experiment nur gemäß [README](../tests/tizen4-avplay-probe/README.md).

## Offene Geräteabnahme

Video-/Audio-/Codecunterstützung, echte Freigabe, Videoebene, Remote-Ereignisse,
Home/Rückkehr, Buffering und problematische Quellen müssen weiterhin auf dem
Q8FN geprüft werden. Bild niemals allein aus Audio oder Zeitfortschritt ableiten.
Die G01–G13-Matrix im Probeplan ist unverändert **nicht getestet**. Das bekannte
23-s-Startup und die früher akzeptierten Datenbank-/Recoverylücken werden nicht
behoben oder als nachgewiesen umgedeutet. StreamX-Rückrollpunkt bleibt `1457441`.
Nach erfolgreicher Paketprüfung stoppen.
