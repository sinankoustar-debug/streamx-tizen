# StreamX 1.4.4 RC1 — interne TV-Testvorbereitung

## Status und gepinnte Quelle

Dies ist eine interne Testvorbereitung, keine TV-Abnahme oder Release-Freigabe.
Kein WGT wurde in diesem Auftrag gebaut oder signiert; es wurde nichts auf einem
TV installiert. Nicht mergen, taggen, veröffentlichen oder automatisch
deinstallieren.

- Funktionaler Ausgangsstand: `7669b54b48a3f7b058d49904eb49eb39778d745d`.
- Manifest-/RC-Versionscommit: `0014d5ef7e020853f30aea9800c951cb92004e31`
  (`config.xml` Version `1.4.4`; nur numerische Version und exakte
  Versionsassertions geändert).
- Für den lokalen Windows-Build genau den obigen Versionscommit detached
  auschecken. Der Dokumentationscommit liegt danach; `docs/` ist nicht Teil
  der Release-Allowlist und gehört nicht in den Build.
- Identität bleibt unverändert: Widget-ID
  `http://streamx.local/streamx`, Tizen-App-ID `StrmX2026A.StreamX`,
  Package-ID `StrmX2026A`, Profil `tv-samsung`, `required_version="4.0"`,
  Privilegien und Schema.

## CI-Status und autorisierte Aktivierung

Der letzte beobachtete Run für gepinnten SHA
`7669b54b48a3f7b058d49904eb49eb39778d745d` ist GitHub Actions Run
[51805033835](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/51805033835):
`conclusion=action_required`, **0 Jobs**, keine fehlgeschlagenen Jobs und keine
Job-Logs. Der Workflow ist aktiv; die Basisbranch-Läufe waren erfolgreich.
Die verfügbaren API-Antworten zeigen keinen konkreten Grund für
`action_required` und erlauben keine Genehmigung oder Aktivierung. Das ist kein
Testergebnis und kein CI-Fehler, den man durch Retry beheben kann.

Ein Repository-Maintainer muss den Run in GitHub Actions öffnen und die dort
angezeigte erforderliche Freigabe für genau diesen Workflowlauf gemäß der
bestehenden Repository-Policy erteilen. Falls GitHub keine zulässige
Freigabeaktion anbietet, ist CI bis zur Klärung durch einen Repository-Owner
blockiert. Keine Workflow-Permissions, Branch-Filter oder Schutzregeln lockern,
keine Checks überspringen, keinen anderen SHA als Ersatz freigeben. Erst nach
erfolgreichem vollständigem CI auf dem RC-Quell-SHA darf der Build erwogen
werden.

## Windows: reproduzierbarer Build, Allowlist und Signatur

Nur der Owner führt diese Anleitung lokal mit Windows PowerShell 5.1 oder neuer,
dem installierten Samsung Tizen Studio und dem bereits vorhandenen
Zertifikatsprofil **`StreamX-Samsung`** aus. Keine Zertifikate, Profildateien,
Passwörter, lokale `playlist-config.js`, Providerdaten oder WGTs hochladen.
Kein neues Profil erstellen, keine Zertifikatsidentität ersetzen. Bei Fehlern
stoppen.

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = '0014d5ef7e020853f30aea9800c951cb92004e31'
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
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-1.4.4-RC1-' + [guid]::NewGuid().ToString('N'))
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

$Output = Join-Path $Base 'StreamX-1.4.4-RC1.wgt'
Copy-Item -LiteralPath $Wgt -Destination $Output
Get-Item -LiteralPath $Output | Select-Object Name, Length, FullName
Get-FileHash -LiteralPath $Output -Algorithm SHA256
Set-Location $Repo
```

The allowlist stages 22 public files and generates an empty
`playlist-config.js`; the expected signed archive has 25 files including its
two signature files. Do not pass `--include-local-config`. The script checks
file names and public contents, not signature validity or signing identity.
Before any installation, use the Owner's existing trusted procedure to verify
both signatures, reference digests and the same author identity as the installed
app. Keep staging, build, extraction and WGT local. Record only pinned source
SHA, WGT SHA-256, byte size and non-sensitive results.

Building or signing does not authorize installation. The checklist below is
for a separately owner-authorized session on the target 2018 Samsung TV
(Tizen 4.0). Never uninstall, clear app data or use SDB as a workaround for an
upgrade failure.

## Physical-TV acceptance checklist — not run

Use only a separately approved internal test session and a playlist configured
privately on the device. Never include a URL, credentials, playlist rows,
screenshots with provider data or user catalog content in notes/artifacts.
Record `PASS`, `FAIL`, or `NOT RUN`, the WGT/source hashes, safe error code and
aggregate counts only.

1. **Pre-upgrade baseline:** record installed app/package identity and
   non-sensitive counts/status. Confirm the existing catalog, settings, last
   area/group/title, series hierarchy and independent resume history are
   present. Do not export catalog contents.
2. **Upgrade in place:** verify WGT signatures/author identity, then update the
   installed app without uninstalling. If identity, signature or update fails,
   stop; do not uninstall or clear app data. On first launch confirm the old
   catalog/source/settings/history remain and there is no autoplay or
   automatic import.
3. **Nonempty sync refusal:** while the catalog is active, attempt Sync. Confirm
   clear refusal, zero playlist downloads, and unchanged playback, navigation
   and focus. Do not approve any destructive prompt as part of this step.
4. **Confirmed reset:** only after explicit owner confirmation, use the
   existing reset flow. If the device has the reported 152,161-entry old or
   partial catalog, record counts only. Confirm AVPlay stops safely, both
   catalog stores become empty, source/settings/resume remain, and the app
   reloads with no auto-import. If reset aborts, times out, is uncertain, or
   reports quota/storage failure, **stop the test immediately**. Do not retry
   destructively, uninstall, clear data, or continue to import.
5. **Explicit manual import:** only after reset reports verified success and
   reload completes, manually import the approved test M3U. Confirm complete
   validation, one active catalog only, expected aggregate counts, saved source
   and preferences, no backup generation and no playback from deleted rows.
   Cancel and ordinary failure should leave no partial active catalog; restart
   after a naturally occurring uncertain result must follow the app's safe
   reconciliation behavior.
6. **Restart:** close/reopen normally. Confirm the imported catalog and
   settings persist, startup does not fetch/import automatically, and playback
   does not autoplay.
7. **Repeat reset/import:** after recording the prior results, repeat the
   separately confirmed reset and manual import once. Apply the same immediate
   stop rule to every reset error or uncertain outcome.
8. **F15 search Back:** during playback, search Live TV, Movies and Series.
   From each result row, press Back. Confirm focus returns to that active
   category, query remains, playback source/state is unchanged, and there is no
   exit or retune. Also verify Back from search entry and other non-result
   contexts retains their existing behavior.
9. **Playback/navigation regression:** check Live, Movies, Series and episode
   navigation, Back, paging, focus, settings overlays and return from playback.
   Confirm overlays do not retune or autoplay. Stop on any crash, catalog
   mismatch, stuck uncertainty fence or unexpected destructive action.
10. **Open limits:** F13 Xtream remains session/RAM-only; F14 storage info can
    be slow on large catalogs. Native quota, physical storage use and flash
    reclamation remain unknown. Record them as open, not as PASS claims.

## Current validation and release gate

Locally on the pinned functional source, the full Node suite passed **807/807**,
the AVPlay model suite **45/45**, and sandboxed Chromium layout/detail/
player-settings/2k IndexedDB smoke checks passed. ES5, offline/privacy,
structural/project validation, release allowlist and CodeQL (0 findings)
passed. The isolated 1.4.4 version-only change passed its version-sensitive
tests and validators. These local runs are not GitHub CI, signature validation
or physical-TV evidence.

CI approval for the exact RC source remains a blocker until an authorized
maintainer permits GitHub's existing required action. No checks were bypassed.
No WGT was built or installed here. Do not call this RC TV-accepted, merge it,
or release it until exact-SHA CI is green and the owner reviews the completed
physical-TV checklist.
