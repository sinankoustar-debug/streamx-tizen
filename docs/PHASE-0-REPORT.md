# StreamX Phase 0 — Baseline and synthetic workloads

Date: 2026-12-08  
Scope: measurement and synthetic test data only. No application behavior or production file was changed.

## Scope and method

Inspected the project tree, `app.js`, `index.html`, `styles.css`, `config.xml`, the existing Python project validator, README, and GitHub Actions validation workflow. The app is a dependency-free single-page application. Its M3U parser, view filtering, category collection, search filtering, and DOM creation are all in `app.js`; there is no separate data module or test suite.

Added a deterministic generator and an offline Node benchmark. The benchmark extracts and executes the current `parseAttributes()` and `parseM3U()` source from `app.js`, without modifying or loading the application. It times the production parser and the same active-view, category collection (`groups.indexOf`), and category/search filter passes used by `activeItems()` and `render()`. It checks the parsed entry count and confirms every generated stream URL uses the reserved `.invalid` domain. No network request is made.

Commands:

```text
node --check app.js
node --check scripts/generate-synthetic-playlist.js
node --check scripts/benchmark-playlist.js
node scripts/benchmark-playlist.js
```

The benchmark defaults to 2,000, 10,000, and 50,000 entries. To write a standalone synthetic playlist, use `node scripts/generate-synthetic-playlist.js 2000 synthetic-2000.m3u` (or another count and output path). The data contains fictional channel, film, and series names, M3U Plus attributes, periodic `#EXTGRP` lines, and URLs only under `streamx-test.invalid` / `images.streamx-test.invalid`.

## Measured host baseline

One run on Windows x64 with Node v26.14.0; generated data and parsing were entirely local. Times are milliseconds for one synchronous pass. This is a repeatable host baseline, not a Samsung TV measurement. The process-memory figures are Node RSS/heap snapshots around each case; they include runtime and retained prior-case allocations, and are not per-playlist or peak-memory measurements.

| Entries | Generated text | Parse M3U | Active-view filter | Category collection (`indexOf`) | Category/search filter | Heap used after case |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,000 | 501,189 B | 14.666 ms | 0.268 ms | 1.948 ms | 0.938 ms | 7.31 MiB |
| 10,000 | 2,528,136 B | 47.556 ms | 0.438 ms | 6.220 ms | 1.915 ms | 21.83 MiB |
| 50,000 | 12,862,794 B | 354.791 ms | 1.994 ms | 45.270 ms | 26.381 ms | 77.01 MiB |

The parser returned exactly the requested number of entries at every size. Generated type counts were 1,667 live / 133 movies / 200 series; 8,334 / 666 / 1,000; and 41,667 / 3,333 / 5,000, respectively. The live view had 42 categories including “Alle”; the synthetic search term matched 1,400 / 7,000 / 35,000 entries.

Download time, first DOM render, category button creation, image requests, remote focus movement, and actual TV memory were not measured. The benchmark intentionally does not approximate those as if it were the app runtime. No representative private playlist or network endpoint was used.

## Findings in the current code

1. **Download and parsing are unbounded synchronous work.** `loadPlaylist()` reads the entire response with `response.text()`, then calls `parseM3U()` synchronously. The parser removes a BOM, splits the full text into a second array of lines, trims each line, allocates metadata objects, and retains each resulting entry. At 50,000 entries this benchmark parses in 354.791 ms on the host; weaker TV hardware may take longer and the synchronous work blocks its UI thread. The response text, split lines, and parsed objects can coexist and raise peak memory.
2. **Every render repeats full-catalogue passes.** `activeItems()` filters all entries by type. `render()` then scans that list to build categories, filters it again for category/search, clears the list, and rebuilds the resulting DOM. Search calls `render()` on every input event. These costs repeat for keystrokes, view changes, category changes, and after playback selection.
3. **Category deduplication has avoidable repeated scans.** For every item, `groups.indexOf(e.group)` scans the category array built so far. Its cost grows with both item count and number of unique categories. The synthetic set has a bounded 41 content categories; real playlists may have many more. The measured category pass for the active Live TV list took 45.270 ms at 50,000 total entries on this host.
4. **Rendering scales with matching entries, not viewport size.** Each result gets a button, logo span, title/group spans, listeners, and potentially an image. `root.innerHTML = ''` discards the old list before all matching items are recreated. This can cause long layout/paint work, memory pressure, and large focusable-element scans.
5. **Logos are requested eagerly.** Every rendered item with a logo receives an `img.src` immediately, including entries far below the visible area. Large results can trigger many concurrent image requests and extra memory use.
6. **Remote-focus calculations also scale with DOM size.** `focusables()` queries every button/input/video; `moveFocus()` then reads geometry for each candidate on every arrow key. An all-entry DOM makes remote navigation more expensive as the list grows.
7. **Parser behavior worth preserving in later phases.** Current support includes UTF-8 BOM removal, CRLF/LF, quoted/single-quoted/unquoted attributes, commas in display names (split at the first comma), `#EXTGRP`, comments/blank lines, and group-name-based series/movie classification. There are no automated parser regression cases for malformed input or these fields today.

## Tizen 4.0 considerations

Samsung lists the 2018 Tizen 4.0 TV web engine as Chromium M56. Its compatibility table lists Fetch API support for Tizen 4.0, but does not establish `ReadableStream` support for that target; therefore current whole-response `response.text()` behavior is supported, while a streaming-download design cannot be assumed. The app's production JavaScript currently uses conservative ES5-style syntax. The new benchmark scripts are Node-only tooling and are not loaded by the TV app. Do not copy their Node APIs or newer syntax into production code.

Samsung's Web Inspector can inspect runtime memory/network and timeline activity on a TV, but it starts after the app and cannot capture startup allocation; its measurements can also differ from the actual device. A real-device run is needed to assess UI blocking, first render, focus, logo loading, and memory. [Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html) · [Samsung Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html)

## Checks and limitations

- `node --check app.js`: passed.
- `node --check scripts/generate-synthetic-playlist.js`: passed.
- `node --check scripts/benchmark-playlist.js`: passed.
- `node scripts/benchmark-playlist.js`: passed; parsed 2,000, 10,000, and 50,000 synthetic entries and completed all timed passes.
- Existing `python scripts/validate-project.py`: not run successfully. Python and the `py` launcher are unavailable in this environment (the `python` command resolves to the Microsoft Store alias). This existing structural validator remains to be run where Python 3 is installed.
- No signed WGT build, Samsung emulator, Web Inspector, or target television was available. No TV performance or compatibility result is claimed.

## Phase 0 status and next steps

Phase 0 is complete for repeatable synthetic workloads, host-side parser/data-pass measurements, and static source analysis. The exit criterion is met for test data and baseline notes; device-side baseline items remain outstanding and are explicitly unmeasured.

Recommended next steps are to run the synthetic workload in the Tizen 4.0 app/device workflow and record download/parse/UI responsiveness, DOM counts, image requests, and memory observations; then review these findings before authorizing Phase 1. Keep all test URLs synthetic and retain a manual physical-TV check for remote navigation and playback.

## Files added

- `scripts/generate-synthetic-playlist.js`
- `scripts/benchmark-playlist.js`
- `docs/PHASE-0-REPORT.md`

Rollback point: remove these three Phase-0 files. No production files were modified.
