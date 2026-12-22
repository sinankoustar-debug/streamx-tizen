# StreamX 1.3.4 Release Candidate

## Status and source baseline

**Release preparation only. Physical-TV acceptance is required before merging
PR #11. No signed WGT, installation, release tag or public release was produced
by this task.** Local build/signing instructions below are for the owner, not
evidence that a package exists.

- Branch: `hotfix/1.3.4-storage`; existing PR #11 targets `main`.
- Main integration baseline: `a7639109b4200877fd49b7601d0f489e5057f849`.
- Root cause analysis: `4d5eb74c11c6a67398ca974a336627e4a4c22475`
  ([analysis](STREAMX-1.3.4-ROOT-CAUSE-ANALYSIS.md)).
- Independently reviewed implementation:
  `fee22eb95399ab1268ac3e7857895c62892e1915`.
- Reviewed implementation CI: run **48892094138**, attempt 2, **success**,
  all **23/23 workflow steps** successful.
- The release-preparation commit introducing this record is the candidate
  source, including the version-only changes and documentation. Record its full
  SHA from PR #11 before building; do not build a moving branch name. Its CI
  result is recorded on PR #11 after push, separately from the green reviewed
  implementation run above.

The [implementation report](STREAMX-1.3.4-IMPLEMENTATION-REPORT.md) contains
source references, reproduction evidence and detailed safety reasoning.
Release preparation changes no application logic. Historical 1.3.3 release
and benchmark records retain their original versions and evidence.

## Release changes

- Safe native error names, exact storage steps, timing and aggregate counts;
  original, cleanup and lease-release failures are distinguished. No URLs,
  credentials, records, tokens or raw exceptions in diagnostic output.
- First-error precedence, bounded uncertain-outcome feedback and write fencing.
  Late native commits/aborts trigger persisted-state verification before writes
  resume; the app reconciles catalog, source, caches and navigation without
  silently reloading or restarting playback.
- Failed preflight cleanup stops sync before download or staging. The active
  catalog is not deleted to make space. Cleanup warnings and ownership are
  reported accurately.
- Repository-level reset refuses concurrent mutations without cancelling sync.
  Explicit confirmation, safe AVPlay stop and the atomic clear-and-verify
  transaction are preserved. Source, settings, navigation and independent resume
  history remain; no automatic re-import follows reset.
- Storage information has immediate visible feedback, per-caller cancellation,
  deduplication, bounded reads/yields and deadlines. Mixed/change-detected scans
  are interrupted; all sizes are logical estimates, never guaranteed snapshots.
- A confirmed late reset clears deleted overlay rows while leaving any running
  stream alone. Catalog-backed channel changes stay unavailable until an
  explicit successful sync. Xtream session playback is unchanged.

Version metadata and existing release assertions are updated from `1.3.3` to
`1.3.4`. Application ID `StrmX2026A.StreamX`, package `StrmX2026A`, widget ID
`http://streamx.local/streamx`, profile `tv-samsung`, required Tizen `4.0`,
the three privileges and database schema are unchanged. No dependencies,
performance-window/series changes, 1.3.5 or Phase 3 work are included.

## Release-candidate validation

All automated checks use public sources or synthetic fixtures. These checks
were rerun successfully on the version-bumped sources on Linux with Node.js
26.13.0, Python 3.12.3 and Chrome 158.0.8127.88. They are not device evidence.

| Check | Result |
| --- | --- |
| Full product suite, `node --test --test-concurrency=1 tests/*.test.js` | **618/618 pass**, 0 fail, 0 skipped |
| AVPlay lab host suite | **45/45 pass**, 0 fail, 0 skipped; **663/663** combined |
| Syntax and production ES5 including 21 inline startup markers | PASS |
| Probe validation/XML, offline/privacy, Python structural validation | PASS |
| Release positive-list, with no private configuration access | PASS; 21 public sources plus generated config slot |
| All workflow synthetic benchmarks | PASS: playlist, repository, paired series index, offline startup, Phase 2F baseline and optimized (all exit 0) |
| Chrome layout at 1920 x 1080 and 1280 x 720 | PASS, including dedicated storage-status visibility |
| Bash helper syntax, actionlint v1.7.7, `git diff --check` | PASS; helpers were not executed |
| Manifest comparison with reviewed implementation | PASS: only the version differs; application runtime, schema and workflow unchanged |

The reviewed implementation passed 618/618 product tests (including 34 storage
tests) and 45/45 AVPlay lab host tests. Four native Chrome IndexedDB checks
were recorded during implementation; they are prior host evidence, not a new
TV or native-browser run during version preparation. Benchmarks measure
synthetic host workloads, not first interactive list readiness or TV latency.

## Known limitations and risks

- The original TV quota, native I/O and terminal-event failures are not yet
  explained by a device trace. Host fault injection demonstrates handling, not
  the physical cause or a quota limit.
- A native terminal event that never arrives keeps mutations fenced for the
  session; restart is explicit user recovery, not an automatic reload.
- Timeout/grace and diagnostic deadlines are host-tested, not tuned on Tizen.
  Defaults are up to 5 seconds grace after a transaction timeout, a 20-second
  diagnostic deadline and a 25-second outer UI deadline.
- Cross-batch changes preserving pointers, lease signature and both counts can
  escape detection. All diagnostic sizes remain non-coherent logical estimates;
  native quota, physical use and flash reclamation remain unknown.
- Cleanup failure now refuses import, preserving the active catalog rather
  than accumulating another generation. Do not solve it by automatic reset.
- Series performance and the existing full derived-index dependency are
  unchanged. No 50-element UI window or device performance promise.
- Intermittent Actions `action_required` is tracked in issue #4; deprecated
  action runtimes are issue #3. Do not weaken CI permissions or bypass gates.

## Local signed-WGT preparation (Windows PowerShell 5.1 or later)

**Instructions only; not executed here.** First require successful CI for the
exact release-preparation HEAD. Use the existing Samsung TV SDK/CLI and the
existing **StreamX-Samsung** certificate profile on the owner's Windows
machine. Do not create/replace/export certificates or share profile files,
passwords, signatures, WGTs or private configuration. No cloud signing.

Open PowerShell in the local repository. Paste the final full commit SHA from
PR #11 into `$ExpectedHead` before running the block. The CLI must come from
the same SDK installation used by the existing Samsung signing profile.
If `tizen.bat` is not on PATH, set `$Tizen` to that installation's absolute
`tools\ide\bin\tizen.bat` path instead of the `Get-Command` line. If CLI or
profile resolution fails, stop; do not create a replacement profile or inspect
certificate/credential files as a workaround.

This stages a **non-private empty seed**, not `playlist-config.js` from the
repository. On upgrade the installed canonical catalog/source is retained;
an existing TV does not need a build-time seed. A fresh installation would
require explicit source configuration. Do not add `--include-local-config`.

```powershell
$ErrorActionPreference = 'Stop'
$ExpectedHead = '<paste the final release-preparation SHA from PR #11>'
if ($ExpectedHead -notmatch '^[0-9a-f]{40}$') { throw 'Set the exact approved SHA first.' }
if (git status --porcelain) { throw 'Working tree must be clean.' }
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed.' }
git switch hotfix/1.3.4-storage
if ($LASTEXITCODE -ne 0) { throw 'Branch switch failed.' }
git pull --ff-only origin hotfix/1.3.4-storage
if ($LASTEXITCODE -ne 0) { throw 'Fast-forward update failed.' }
if ((git rev-parse HEAD).Trim() -ne $ExpectedHead) { throw 'Unexpected source HEAD.' }

$Repo = (Get-Location).Path
$Tizen = (Get-Command tizen.bat -ErrorAction Stop).Source
$Profile = 'StreamX-Samsung'
node scripts/prepare-release.js --check
if ($LASTEXITCODE -ne 0) { throw 'Release source check failed.' }

# A unique retained directory OUTSIDE the repository; no deletion or overwrite.
$Base = Join-Path ([IO.Path]::GetTempPath()) ('StreamX-1.3.4-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Base | Out-Null
$Project = Join-Path $Base 'project'
node scripts/prepare-release.js --stage "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Allow-listed staging failed.' }

& $Tizen build-web -- "$Project"
if ($LASTEXITCODE -ne 0) { throw 'Tizen build failed; stop, do not package.' }
$Build = Join-Path $Project '.buildResult'
node scripts/prepare-release.js --verify "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Build file set/content check failed.' }

# Uses the existing local profile; never pass certificate paths or passwords.
& $Tizen package -t wgt -s "$Profile" -- "$Build"
if ($LASTEXITCODE -ne 0) { throw 'Signing/package failed; do not change the profile.' }
$Packages = @(Get-ChildItem -LiteralPath $Build -Filter '*.wgt' -File)
if ($Packages.Count -ne 1) { throw 'Expected exactly one WGT.' }
$Wgt = $Packages[0].FullName

# Read the archive locally for file-set, public-content and manifest checks.
# This does NOT cryptographically verify the certificate chain/signatures.
$Unpacked = Join-Path $Base 'verified-package'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Wgt, $Unpacked)
node scripts/prepare-release.js --verify "$Unpacked" --signed
if ($LASTEXITCODE -ne 0) { throw 'Signed archive file/content check failed.' }
[xml]$Manifest = Get-Content -LiteralPath (Join-Path $Unpacked 'config.xml') -Raw
$Ns = New-Object System.Xml.XmlNamespaceManager($Manifest.NameTable)
$Ns.AddNamespace('w', 'http://www.w3.org/ns/widgets')
$Ns.AddNamespace('t', 'http://tizen.org/ns/widgets')
$Widget = $Manifest.SelectSingleNode('/w:widget', $Ns)
$App = $Widget.SelectSingleNode('t:application', $Ns)
$TvProfile = $Widget.SelectSingleNode('t:profile', $Ns)
if ($Widget.GetAttribute('version') -ne '1.3.4' -or
    $Widget.GetAttribute('id') -ne 'http://streamx.local/streamx' -or
    $App.GetAttribute('id') -ne 'StrmX2026A.StreamX' -or
    $App.GetAttribute('package') -ne 'StrmX2026A' -or
    $App.GetAttribute('required_version') -ne '4.0' -or
    $TvProfile.GetAttribute('name') -ne 'tv-samsung') { throw 'Manifest mismatch.' }

$Output = Join-Path $Base 'StreamX-1.3.4.wgt'
Copy-Item -LiteralPath $Wgt -Destination $Output
Get-Item -LiteralPath $Output | Select-Object Name, Length, FullName
Get-FileHash -LiteralPath $Output -Algorithm SHA256
Set-Location $Repo
```

Keep the generated staging/build/extraction folders and WGT local. The expected
archive contains exactly **24 files**: 21 public sources, the generated empty
seed and the two signature files. The verifier compares public bytes and
signature filenames, not signature validity or signing identity. Successful
packaging alone is not cryptographic or device acceptance: before any future
installation, use the existing trusted local verification procedure to confirm
both signatures, their reference digests and the same author signing identity
as the installed app/retained 1.3.3 package. Do not upload certificates or WGTs.
Record only source SHA, package SHA-256, byte size and non-sensitive results.
Stop here: these commands do not connect to, install on or use SDB with a TV.

## Safe upgrade procedure (future owner-run acceptance only)

1. Retain the prior signed 1.3.3 WGT and its recorded hash locally. Record
   non-sensitive current catalog counts, last-sync time, navigation, settings
   and resume behavior; never export private catalog contents or provider URLs.
2. Require green CI on the exact candidate SHA and the local package/signing
   verification above. Do not substitute a build from a newer moving branch.
3. Only in a separately authorized TV session, perform an ordinary update of
   the existing app with the same application/package and author identity.
   **Do not uninstall, clear app data, delete the database, reset certificates
   or force an import to make an update succeed.** Stop on an identity,
   signing or update error rather than risking existing data.
4. On first launch verify retained state before choosing sync or reset.
   No version migration or automatic re-import is required.
5. Capture device results against source/package hashes. Do not merge PR #11,
   tag or publish until the physical-TV acceptance is reviewed and approved.

## Manual TV acceptance checklist (not yet run)

- Upgrade retention: catalog, committed source, settings, last area/group/title
  and series hierarchy, independent resume history. Cold start without autoplay;
  offline startup uses the saved catalog and does not request the playlist.
- Live TV, Movies and Series playback; remote focus, Back, paging, searching
  and switching between playback and library/settings. Overlays must not restart
  the stream. Existing series slowness is not a storage-hotfix performance claim.
- Storage information: pending feedback immediately, no duplicate scan, remote
  remains usable, estimate/interrupted/deadline result, unknown native quota,
  cancellation on closing Settings, no stale result on return.
- Explicit sync: successful publication keeps catalog/source/mirror paired.
  On naturally occurring quota/I/O failure, capture only safe code, native name,
  phase, elapsed time and aggregate counts; the old active catalog must still
  work. Do not deliberately exhaust quota or inject unsafe device failures.
- During sync, reset is refused without cancelling sync or deleting anything.
- If an uncertain result occurs naturally, changes remain fenced while the
  saved state is verified. Late publication adopts the verified catalog without
  restarting playback. If no terminal event arrives, record the restart hint;
  do not expect an unsafe forced unlock or claim a guaranteed 120-second cure.
- Reset testing is destructive and requires separate explicit owner consent
  after non-destructive checks. Confirm safe AVPlay stop, source/settings/
  navigation/resume retention and no automatic re-import. If a reset commits,
  empty browsing is correct; only explicit sync may restore deleted content.
- Recheck storage information and explicit sync after each operation; no
  unexplained permanent busy state. A foreign live lease may block until expiry
  and an uncertain native outcome may legitimately keep this session fenced.
- Record PASS/FAIL/NOT RUN and exact package/source hashes without URLs,
  credentials, tokens, private catalog records or unsafe screenshots.

## Rollback limitations

Use reviewed forward fixes or `git revert` commits, never force-push, reset,
rebase or squash. The source reference before 1.3.4 work is main
`a7639109b4200877fd49b7601d0f489e5057f849`; reviewed implementation before this
version-only preparation is `fee22eb95399ab1268ac3e7857895c62892e1915`.
Neither reference is a claim of storage-stable TV acceptance.

The schema and identity remain compatible, but a source revert **cannot
restore deleted catalog data**, undo committed catalog changes, reclaim flash,
or guarantee installation of an older version. Recovery of deleted content
requires explicit user-authorized sync. An older signed WGT may be rejected by
the TV or signing policy; do not uninstall or wipe data to force downgrade.
Retain the old package as evidence, not a promised device rollback. Signing and
TV deployment remain local, separate owner actions.
