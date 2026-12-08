# StreamX – Samsung Tizen IPTV Player

A lightweight, dependency-free Samsung Smart TV web app for M3U/M3U Plus playlists and Xtream Codes-compatible APIs.

## Features
- M3U and M3U Plus parsing, Live TV categories, search, VOD and series catalogue
- Xtream Codes-compatible API support
- TV-first 1080p interface with large remote-control focus targets
- Playlist URL can be stored on the TV or supplied privately at build time
- No EPG

## Private playlist URL included in a local build

To have StreamX start with your playlist immediately after installation:

1. In the project folder, copy `playlist-config.example.js` to `playlist-config.js`.
2. Open `playlist-config.js` and set `playlistUrl` to your full M3U URL.
3. Prepare the isolated release project as described below, then build that folder in the Samsung Tizen TV extension.
4. Install that WGT on your TV.

The existing local configuration runs before startup and seeds the legacy URL key only if absent. The committed IndexedDB catalog/URL pair takes precedence. Only a genuinely new catalog database with a configured URL permits one automatic initial import; later launches use local data and refresh only through **Synchronisieren**. The URL is not committed to Git: `playlist-config.js` is listed in `.gitignore`. Do not remove that ignore rule or force-add the file.

**Security:** the local file stays out of the Git repository, but the URL is included in the generated WGT package. Anyone who can obtain and inspect that package may be able to recover the URL and its credentials. Use a provider URL/account that you are comfortable embedding in a private installation package, and do not publish or share the WGT.

## Build and validation

The project targets Samsung Tizen 4.0. Build only an isolated release folder, rather than the repository root: the repository also contains tests, probe projects and development files. GitHub Actions validates syntax, tests and structure; signing and real-TV playback still require the Samsung Tizen SDK, the existing signing certificate and the physical TV.

Check the public release sources without accessing local playlist configuration:

```text
node scripts/prepare-release.js --check
```

For a later, explicitly authorized build, prepare a **new absolute path outside this repository**. In PowerShell, for example:

```powershell
$releaseProject = Join-Path $env:TEMP ('streamx-release-' + [guid]::NewGuid().ToString('N'))
node scripts/prepare-release.js --stage $releaseProject --include-local-config
```

Open that folder in VS Code and use **Tizen TV: Build Signed Package** with the existing StreamX signing profile. The optional `--include-local-config` copies an existing local config as opaque bytes; omit it to generate an empty seed file while preserving settings already on the TV. Staging never signs, builds, installs or modifies certificates. The folder and any later WGT containing an embedded seed are private; do not upload them or attach them to CI artifacts.

The Bash build helper uses the same allow-list in a fresh external staging folder and retains the existing `TIZEN_CERT_PROFILE` selection. Its pre-package verification fails if the SDK output has unexpected files or changes public sources; investigate any SDK-specific difference before releasing. Neither that SDK behavior nor the VS Code packaging output has been exercised in D.1. After an authorized build, inspect the archive names: ten application source files plus the two signature files are expected. Verification of a separately extracted signed package is available through `--verify ABSOLUTE_EXTRACTED_DIRECTORY --signed`; it checks filenames and public bytes, not signature validity.

Version **1.1.0** introduces the offline catalog while retaining the existing application identities and schema version 1. Update the installed application with the same author certificate, **without uninstalling**. A lower-version reinstall is not a guaranteed rollback. Retain the previous signed package and source checkpoint privately; if a downgrade is refused, prepare a separately approved forward rollback with a higher version, the same identities/certificate, and no catalog deletion or schema downgrade. Old application code does not understand the new catalog and resumes its previous startup behavior. See the [D.1 review and device acceptance plan](docs/PHASE-1-PACKAGE-D-REPORT.md) for limitations.

## Known limitations
- Provider servers must allow browser requests (CORS). Some providers block this.
- Playback depends on codecs and stream formats supported by the TV's Tizen version.
- No EPG, favorites, parental controls, multi-profile management, or catch-up playback.

Use only playlists and streams you are authorized to access. Avoid sharing provider credentials in chat or public repositories.

## Phase 1, package A: parser and catalog

Package A introduced ES5 modules with timer-sliced parsing, validated records and
indexed type/group queries. That checkpoint preserved the old startup download policy.
Package B added the IndexedDB repository; package C now connects offline startup and
manual synchronization while retaining UI, playback and Xtream behavior.
No Phase-2 virtualization or overlay redesign is included.

Local checks use Node built-ins and synthetic data only; no package installation:

```text
node --test tests/parser-catalog.test.js tests/app-data.test.js
node --expose-internals scripts/check-es5.js
node --expose-gc scripts/benchmark-playlist.js
python scripts/validate-project.py
```

The ES5 grammar check reuses Node's bundled Acorn through an internal host-tool path
and fails explicitly if unavailable. It is not a TV dependency. Python 3 is required
for the existing structural validator. CI runs these checks; a local result does not
claim an executed CI run or real-TV validation.

See [package-A architecture, results and repository contract](docs/PHASE-1-PACKAGE-A-REPORT.md)
and [recorded host benchmark](docs/PHASE-1-PACKAGE-A-BENCHMARK.json).

## Phase 1, package B: standalone local repository

`js/idb-store.js` and `js/catalog-repository.js` provide callback-based ES5 storage
in the separate `streamx-catalog-v1` database. Imports stage bounded batches, validate
all persisted records/groups, and publish the complete generation and source URL in
one transaction. The old active generation remains readable. A failed post-commit
URL mirror update is a warning; IndexedDB remains authoritative.

At completion of package B these modules were standalone. Package C now connects
them to app startup and settings with playback, focus and navigation preservation.
Creating or loading the repository module alone
does not download anything or open a database. Private configuration is injected by
the future caller; repository code never reads the private config file.

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js
node --expose-internals scripts/check-es5.js
node --expose-gc scripts/benchmark-repository.js
node --expose-gc scripts/benchmark-playlist.js
python scripts/validate-project.py
```

Repository tests and measurements use a dependency-free **host IndexedDB API model**,
not native browser storage. Simulated aborts, quota errors and connection loss do not
prove physical crash recovery or TV performance. Logical JSON sizes exclude native
index/flash overhead; model-process RAM includes test storage and the source text.
No new package, privilege, build or device action is required for these checks.

See [package-B schema, complete API contracts, checks and C integration risks](docs/PHASE-1-PACKAGE-B-REPORT.md)
and [reproducible host-model measurements](docs/PHASE-1-PACKAGE-B-BENCHMARK.json).

## Phase 1, package C: offline startup and manual synchronization

StreamX opens the validated local M3U catalog in Live TV and restores its last real
Live group. A missing group falls back deterministically. Startup does not download
the playlist once a catalog exists. A failed initial import, existing empty/corrupt
database or storage error requires an explicit retry through **PLAYLIST → Synchronisieren**.

Settings accept either the current address or a replacement. A candidate address
becomes active only with the complete catalog commit. Progress is also visible in
the library; **Abbrechen** in settings and **Synchronisierung abbrechen** in the
library cancel pre-commit work. Back closes settings while the operation continues.
Network cancellation is logical: a pending legacy Fetch request may finish later,
but its stale result is ignored. No unverified AbortController support is required.

The existing cards, “Alle” selector and immediate logos for a committed page remain.
Explicit next/back pages hold at most 100 sender records and 50 real groups per
view, avoiding a full catalog array. A sparse search can require **Weiter** before
finding matches. Virtualization, lazy logos and playback overlays remain Phase 2.
Xtream and episode playback remain session-based; the offline catalog concerns M3U.

```text
node --test --test-concurrency=1 tests/parser-catalog.test.js tests/app-data.test.js tests/repository.test.js tests/offline-app.test.js
node --expose-internals scripts/check-es5.js
node scripts/validate-offline.js
node --expose-gc scripts/benchmark-offline-app.js
python scripts/validate-project.py
```

See [package-C architecture, results, risks and D checklist](docs/PHASE-1-PACKAGE-C-REPORT.md)
and [offline-startup host-model measurements](docs/PHASE-1-PACKAGE-C-BENCHMARK.json).
Model event sequences and first-node timings are not Samsung remote or TV-paint evidence.
