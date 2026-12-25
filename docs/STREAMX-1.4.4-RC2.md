# StreamX 1.4.4 RC2 — interne Build- und TV-Testvorbereitung

## Status und gepinnte Quelle

RC2 ist ein Kandidat, keine TV-Abnahme oder Release-Freigabe. Kein WGT wurde
für RC2 gebaut oder signiert und nichts wurde auf einem Fernseher installiert.
Nicht mergen, taggen, veröffentlichen oder automatisch deinstallieren.

- Funktionaler Build-SHA: `497f2be3d50a89fb3526c0a2344d42b87fcab6fb`.
- TV-getesteter 1.4.3 Vergleichsstand: `4cadf0992afca9f9e40ae51f53d832738eddf7fb`.
- RC1 Vergleichsstand: funktionaler SHA
  `7669b54b48a3f7b058d49904eb49eb39778d745d`, Manifest-Commit
  `0014d5ef7e020853f30aea9800c951cb92004e31`. Die Prüfung vergleicht die
  Quellbäume direkt.
- Für den lokalen Windows-Build ausschließlich den funktionalen Build-SHA
  detached auschecken. Dieses Dokument wird separat ergänzt; `docs/` ist nicht
  Teil des Release-Allowlist-Builds.
- Identität bleibt unverändert: Widget-ID
  `http://streamx.local/streamx`, Tizen-App-ID `StrmX2026A.StreamX`,
  Package-ID `StrmX2026A`, Profil `tv-samsung`, `required_version="4.0"`,
  IndexedDB-Version 1 und bestehendes Schema.

## Quellprüfung und Grenzen

Der Vergleich mit 1.4.3 umfasst 37 geänderte Dateien; die Laufzeitänderungen
betreffen hauptsächlich Ein-Katalog-Synchronisierung/Reset, begrenzte
Katalogabfragen, Suche und Serienwiederherstellung. Der Manifest-Diff ist
ausschließlich die Versionsnummer `1.4.3` → `1.4.4`. Der direkte Baumvergleich
mit RC1 umfasst 17 geänderte Dateien (einschließlich Tests und Validierung).
Es wurden keine Hybrid-/Dual-Katalogmodule oder Schemaänderungen gefunden.

Die Quellen und Regressionstests prüfen:

- F12: Reset verweigert Änderungen während Sync/Cleanup, hält Lease/Fence bis
  zur Reconciliation, wartet auf den nativen Transaktionsabschluss, prüft
  beide Katalog-Stores auf Leere und behält Quelle/Einstellungen/Resume.
  Timeout oder ungewisser Abschluss gilt nicht als bestätigter Erfolg.
- F15/F17: Suche-Back, zwei getrennte Links-Tastenschritte aus Gruppenliste
  zur aktiven Kategorie nach Paging und Wiedergabe ohne Retune.
- F18: flache Suchseiten mit höchstens 50 Treffern je Medientyp und
  Weiter/Zurück; normale Listen und Serienhierarchie bleiben unverändert.
- F19: Suchauswahl stellt den normalen Bereich samt Gruppe und
  Serienhierarchie nach Neustart wieder her, ohne Autoplay; Resume bleibt
  unabhängig.
- Settings, AVPlay und Resume-/Seek-Races bleiben durch die Host-Suiten
  abgedeckt.

F16 wird als RC2-Messaufgabe zurückgestellt. Es gibt keinen Beleg, dass der
Serienindex die berichtete Startzeit verursacht. Die Messung muss „erste
bedienbare Ansicht“ und vollständigen Restore getrennt erfassen; JS-/DOM-
Bereitschaft ist kein Paint- oder TV-Launch-Nachweis.

## Prüfung auf dem gepinnten Kandidaten

Am 2026-12-25 auf `497f2be3d50a89fb3526c0a2344d42b87fcab6fb`:

- CI-Node-Regressionen: **657/657 bestanden**.
- ES5-Grammatik, Projekt-/Manifestprüfung, Offline-/Privacy-Validierung und
  Release-Allowlist: bestanden.
- Native IndexedDB-Prüfung in Chromium mit synthetischen Daten: 2k-UI-Smoke,
  50k-Importe, Leereprüfung, bestätigte modellierte Resets und Reopen bestanden.
- AVPlay-Lifecycle-Hostmodell: **45/45 bestanden**; sandboxed Chromium
  Layout, Detailansicht, Settings/Player und 2k-IDB-Smoke bestanden.
- Transferprüfung und isolierte Tizen-4.0-AVPlay-Lab-Hostprüfung: bestanden.
- Unabhängige Quellprüfung: keine wesentlichen Probleme gemeldet.
- CodeQL wurde in dieser Vorbereitungsrunde nicht erneut ausgeführt; die
  dokumentierte Vorprüfung des unveränderten Kandidaten meldete 0 Befunde.
  Diese Aussage ersetzt keine GitHub-CI-Freigabe.

GitHub-Actions-Validation auf exakt diesem SHA:

- Push-Run [51831289198](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51831289198)
  und PR-Run
  [51831294276](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51831294276)
  melden `action_required`, jeweils **0 Jobs**. Es gibt keine Job-Logs oder
  CI-Testergebnisse; Retry ist kein Ersatz für die Freigabe.
- Ein Repository-Maintainer muss die erforderliche Freigabe für den exakten
  Workflowlauf gemäß Repository-Policy erteilen. Keine Permissions, Filter
  oder Schutzregeln lockern und keine Checks umgehen.

Host-Chromium/IndexedDB und native Modelle sind keine Samsung-TV-, Tizen-
IndexedDB- oder AVPlay-Abnahme. Kein WGT-Build und keine Signaturprüfung
wurden hier durchgeführt.

## Windows PowerShell: reproduzierbarer Build und Signatur

Nur der Owner führt diese Schritte lokal mit Windows PowerShell 5.1 oder
neuer, installiertem Samsung Tizen Studio und dem bestehenden
Zertifikatsprofil **`StreamX-Samsung`** aus. Erst beginnen, wenn die
GitHub-Validation für den gepinnten SHA erfolgreich und freigegeben ist.
Keine Zertifikate, Profildateien, Passwörter, lokale `playlist-config.js`,
Providerdaten oder WGTs hochladen. Bei Fehlern stoppen.

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = '497f2be3d50a89fb3526c0a2344d42b87fcab6fb'
if (git status --porcelain) { throw 'Working tree must be clean.' }
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed.' }
git switch --detach $ExpectedHead
if ($LASTEXITCODE -ne 0) { throw 'Pinned source checkout failed.' }
if ((git rev-parse HEAD).Trim() -ne $ExpectedHead) { throw 'Unexpected source SHA.' }

$Repo = (Get-Location).Path
$Tizen = (Get-Command tizen.bat -ErrorAction Stop).Source
# If tizen.bat is not on PATH, set this to the installed SDK's absolute path:
# $Tizen = 'C:\tizen-studio\tools\ide\bin\tizen.bat'
$Profile = 'StreamX-Samsung'
node scripts/prepare-release.js --check
if ($LASTEXITCODE -ne 0) { throw 'Release allow-list check failed.' }

# Unique retained staging area outside the repository; never overwrite/delete.
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-1.4.4-RC2-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Base | Out-Null
$Project = Join-Path $Base 'project'
node scripts/prepare-release.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Allow-listed staging failed.' }

& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Build failed; stop.' }
$Build = Join-Path $Project '.buildResult'
node scripts/prepare-release.js --verify "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Unsigned build verification failed.' }

# Use the existing local signing profile; never provide certificate paths/passwords.
& $Tizen package -t wgt -s "$Profile" -- "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Package/signing failed; do not alter the profile.' }
$Packages = @(Get-ChildItem -LiteralPath $Build -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT.' }
$Wgt = $Packages[0].FullName

# Local archive file-set/content check only; not cryptographic signature verification.
$Unpacked = Join-Path $Base 'verified-package'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Wgt, $Unpacked)
node scripts/prepare-release.js --verify "$Unpacked" --signed
if ($LASTEXITCODE -ne 0) { throw 'Signed archive content verification failed.' }
[xml]$Manifest = Get-Content -LiteralPath (Join-Path $Unpacked 'config.xml') -Raw
$Ns = New-Object System.Xml.XmlNamespaceManager($Manifest.NameTable)
$Ns.AddNamespace('w', 'http://www.w3.org/ns/widgets')
$Ns.AddNamespace('t', 'http://tizen.org/ns/widgets')
$Widget = $Manifest.SelectSingleNode('/w:widget', $Ns)
$App = $Widget.SelectSingleNode('t:application', $Ns)
$TvProfile = $Widget.SelectSingleNode('t:profile', $Ns)
if ($Widget.GetAttribute('version') -ne '1.4.4' -or
    $Widget.GetAttribute('id') -ne 'http://streamx.local/streamx' -or
    $App.GetAttribute('id') -ne 'StrmX2026A.StreamX' -or
    $App.GetAttribute('package') -ne 'StrmX2026A' -or
    $App.GetAttribute('required_version') -ne '4.0' -or
    $TvProfile.GetAttribute('name') -ne 'tv-samsung') { throw 'Manifest mismatch.' }

$Output = Join-Path $Base 'StreamX-1.4.4-RC2.wgt'
Copy-Item -LiteralPath $Wgt -Destination $Output
Get-Item -LiteralPath $Output | Select-Object Name, Length, FullName
Get-FileHash -LiteralPath $Output -Algorithm SHA256
```

Vor Installation müssen Owner-seitig beide Signaturen, Referenz-Digests und
dieselbe Autoridentität wie bei der installierten App über das vorhandene
vertrauenswürdige Verfahren geprüft werden. `prepare-release.js` prüft
Dateinamen und öffentliche Inhalte, nicht Signaturgültigkeit oder
Zertifikatsidentität.

## In-place-Update und physische TV-Abnahme — nicht ausgeführt

Nur nach erfolgreicher Signatur-/Autorprüfung und separater Freigabe durch den
Owner. Vorher Zielnamen im Tizen Device Manager verifizieren. Der CLI-Aufruf
installiert das Paket auf dem angegebenen Ziel; bei passender installierter
App-ID/Package-ID und gleichem vertrauenswürdigem Autor ist ausschließlich ein
Update in place beabsichtigt:

```powershell
$Target = 'OWNER_VERIFIED_TIZEN_TARGET'
$PackageName = [IO.Path]::GetFileName($Wgt)
& $Tizen install -t "$Target" --name "$PackageName" -- "$Project"
if ($LASTEXITCODE -ne 0) {
    throw 'In-place update failed; stop. Never uninstall or clear app data.'
}
```

Bei Identitäts-, Signatur-, Versions- oder Updatefehlern sofort stoppen.
Nicht deinstallieren, keine App-Daten löschen und SDB nicht als Workaround
verwenden. Build/Signierung autorisiert keine Installation.

Nur eine separat genehmigte Testsession am 2018 Samsung TV (Tizen 4.0) darf
folgende Prüfpunkte ausführen. Playlist und Zugangsdaten bleiben privat auf
dem Gerät; Notizen enthalten nur SHA, Status, sichere Fehlercodes und
aggregierte Zahlen.

1. Vor dem Update installierte IDs/Version, aggregierte Katalogzahlen,
   Einstellungen, letzte Auswahl und unabhängige Resume-Historie notieren.
2. Update in place ohne Uninstall. Vorhandener Katalog, Quelle, Einstellungen
   und Resume bleiben erhalten; kein Autoplay und kein automatischer Import.
3. Mit nichtleerem Katalog Sync versuchen: klare Ablehnung, kein Download und
   keine Änderung an Playback, Auswahl oder Katalog.
4. Nur nach ausdrücklicher Bestätigung Reset auf dem genehmigten
   Testkatalog (bei Verfügbarkeit **76.080 Einträge**). AVPlay sicher stoppen;
   native Transaktion muss `complete` oder `abort` melden, Timeout/Unsicherheit
   gilt nicht als Erfolg. Bei bestätigtem `complete` beide Katalog-Stores als
   leer verifizieren, Quelle/Einstellungen/Resume erhalten und keinen
   Autoimport beobachten. Bei `abort`, Quota, Timeout oder ungewissem Ergebnis
   sofort stoppen; nicht wiederholen und nicht importieren.
5. Erst nach verifiziert erfolgreichem Reset den genehmigten Test-Playlist-
   Import manuell starten. Einen Katalog, vollständige Validierung und
   erwartete aggregierte Zahlen prüfen; danach normal neu starten und
   Autoimport/Autoplay ausschließen.
6. Suche für Live TV, Filme und Serien mit mindestens 51 synthetisch oder
   genehmigt verfügbaren Treffern prüfen: maximal 50 pro Seite, Weiter/Zurück
   erreicht weitere Treffer, kein Retune/Autoplay.
7. F19: aus Suche ausgewählte Live-, Film- und Serieninhalte über normalen
   App-Neustart prüfen. Kategorie/Gruppe/Auswahl bzw. Serienhierarchie,
   Staffel/Episode und Resume müssen stimmen; keine Suchansicht und kein
   Autoplay.
8. F17: nach Scrollen/Paging/Gruppen- und Senderwechsel zwei getrennte
   ArrowLeft-Ereignisse prüfen. Erst Sender → Gruppe, dann Gruppe → aktive
   obere Kategorie; Fokus ohne Aktivierung, Retune oder Playback-Unterbrechung.
9. F16: Live/Film/Serie unter denselben Neustartbedingungen mehrfach messen.
   „erste bedienbare Ansicht/erste Eingabe“ und „Restore abgeschlossen“
   getrennt erfassen; keine Garantie vor Messung. JS-/DOM-Marker nicht als
   TV-Paint oder native Launchzeit ausgeben.
10. Settings-Overlay, Resume/Seek, Player-Back und Live-/VOD-Playback
    regressionsprüfen. Bei Crash, Katalogabweichung, stuck uncertainty fence
    oder unerwartetem destruktivem Verhalten abbrechen.

Keine TV-Ergebnisse liegen vor. Native TV-Quota, physische Speicherbelegung,
Flash-Reclamation, native Resetdauer und tatsächliche Start-/Paintzeiten sind
unbekannt. Rücksprungpunkt der Quelle ist `4cadf0992afca9f9e40ae51f53d832738eddf7fb`;
ein Code-Rollback stellt gelöschte Katalogdaten nicht wieder her.
