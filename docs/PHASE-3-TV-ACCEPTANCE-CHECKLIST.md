# Phase 3 – Consolidated Physical-TV Acceptance Checklist

One acceptance sequence covers the Phase 2 checkpoint (`f491d78`) and Phase
3A–3D, as integrated on `feature/phase-2-3-integration`. It replaces running
`PHASE-2-FINAL-TV-ACCEPTANCE-PLAN.md` (T01–T16) separately; those cases are
merged below and keep their IDs. Audit evidence:
`docs/PHASE-3E-INTEGRATION-REPORT.md`.

The owner runs this checklist on the physical TV. It is not an acceptance
result. Every TV status starts as **TV pending**. Storage capacity, quota and
flash remain **storage deferred** (#24).

## 0. Ground rules

- Target: Samsung **GQ55Q8FNG (2018), Tizen 4.0**. Record the actual firmware,
  CSS viewport, Inspector on/off, network and timing method.
- Only an **owner-authorized signed candidate** may be installed. Building,
  signing and installing are separate owner actions, outside this checklist's
  preparation.
- Update **in place**, without uninstalling. Do not reset data, reimport, force
  a sync, downgrade, migrate the database or delete files. Never deliberately
  exhaust storage. Do not run destructive storage tests or the
  `tests/tizen4-idb-probe`.
- Privacy:
  - Do not record private playlist names or URLs, credentials, tokens or raw
    SDK dumps.
  - Refer to media only by neutral IDs: L1/L2 (Live), V1/V2 (movie), E1/E2
    (episode).
  - Screenshots must not show credentials or private names.
- For every case, record: time, candidate SHA, firmware, prior state, action,
  observation, fixed error codes, numbers, and a result of **PASS / FAIL / NOT
  SHOWN**.
- Check picture **and** sound. Do not infer video from audio or a moving
  timeline.
- One install is **not guaranteed** to be enough. Any corrective install needs
  new owner authorization.
- Stop the run on data loss, wrong catalog, autoplay at startup, uncontrolled
  playback, or a credential visible on screen. Record the issue and do not
  attempt a repair on the TV.

## 1. Candidate identity (fill before install)

| Item | Value |
|---|---|
| Source commit (integration branch) | `__________` (expected runtime-identical to `75abef2` except owner-approved manifest version) |
| CI run for that commit | `__________` (must be green) |
| Signed WGT SHA-256 | `__________` |
| Version in package | 1.4.0 (owner-approved acceptance candidate) |
| App ID / package / `required_version` | `StrmX2026A.StreamX` / `StrmX2026A` / 4.0 |
| Author/distributor certificate matches installed build | yes / no — **if no, stop** (in-place update would fail or require uninstall) |
| Previously installed version and its catalog state | `__________` |

## 2. Pre-update snapshot (no changes)

Do these on the currently installed build before updating:

1. Note the area, group and title currently shown at startup, and the catalog
   entry count from **PLAYLIST → Speicherinformationen**.
2. Note whether a playlist source and Xtream credentials are stored (yes/no
   only).
3. Note one movie or episode with a saved resume position (neutral ID, approx.
   position).
4. Close the app normally.

## 3. Consolidated cases

Status columns:
- **Host**: result of the automated host evidence (Node model / Chrome).
- **TV**: filled in on the device.

### A. Install, identity and startup

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| A1 | 3A/§8 | After the in-place update, inspect the TV home/launcher | New StreamX icon is shown, not blurred or cropped; name unchanged | Icon/allow-list PASS | pending |
| A2 | T01 | First start after the update | Existing catalog and active source kept. Last valid area/group/title restored, otherwise Live TV. **No autoplay.** No import starts. | PASS (model) | pending |
| A3 | T01 | Restart the app; then start once **without internet** | Same restore. Offline start lists the local catalog, with no blocking error and no network-dependent stall. | PASS (model) | pending |
| A4 | 2/3E | Compare entry count and resume item with §2 | Unchanged | — | pending |

### B. Layout and legibility (3A–3D)

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| B1 | 3A | Note the actual logical viewport, 4K panel scaling, overscan and safe area | Nothing clipped at the edges; header and pagers fully visible | PASS 1920×1080/1280×720 | pending |
| B2 | 3A/3B | From viewing distance: focus ring, selected bar, `LÄUFT` badge, disabled state, search-result marker | Each one is distinguishable, and they stay distinguishable when combined | PASS | pending |
| B3 | 3B | Live TV three columns (groups / channels / sender info), 64 px rows | Readable; sender info follows focus ("Fokus"/"Auswahl") and shows "Aktuelle Wiedergabe" only while playing | PASS | pending |
| B4 | 3C | Movies and Series poster grid; long titles; missing covers | Two-line titles with ellipsis; initial-letter fallback; no layout jump while covers load | PASS | pending |
| B5 | 3D | Settings, reset, resume, error and operation dialogs | Readable, focus visible, no clipping | PASS (24 host PNGs) | pending |

### C. Navigation, paging and search

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| C1 | T02 | Move between Live/Movies/Series header areas, real groups, and search in group/area | No artificial "Alle" entry. Every area is reachable. **Focus never plays anything.** | PASS | pending |
| C2 | T03/3B | Large group with ≥134 entries: rows 49/50/51 and 99/100/101 and back; groups 50/51 if present; held arrows | No gap, duplicate or freeze; logical selection is correct; pagers reachable | PASS | pending |
| C3 | 3C | Poster grid: hold Left/Right/Up/Down; partial last row; page edges | No wrap to the next row. The left edge leads to groups, the right edge to the pager/search. Up/Down keep the column across page reads. | PASS | pending |
| C4 | T04 | While a read is pending, choose Settings, the header or another area; check the safe load error and retry | A stale response never steals focus or starts playback; retry is on the correct pager | PASS | pending |
| C5 | 3B | Native keyboard search: pending, partial, empty and error states; IME Done/Cancel | States are readable. Done/Cancel/Back return focus correctly, with no hidden focus. Record the IME key codes actually observed (65376/65385 expected). | PASS (host keys) | pending |
| C6 | 3B | Hold arrows in Live TV and watch the sender-info update latency | Keeps up without blocking input | — | pending |

### D. Series and movies

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| D1 | #37/3C | Open Series on a large catalog | First title page appears early (provisional), then completes. Opening a full title waits for the index and is not stuck. | PASS (benchmarks) | pending |
| D2 | T12 | Titles with S01E01 and 1x01 numbering, several seasons, >100 episodes, an ambiguous special | Series → numeric season → numeric episode. Back restores parent focus. Single episodes work. | PASS | pending |
| D3 | 3C | Restart while inside a Series path | Saved path restored, without autoplay | PASS | pending |
| D4 | 3C | Movie OK opens detail; then Back, Play (Continue/Restart if resume exists) | Detail shows only real name, group and container label. Opening it makes no image request. Play revalidates the record. Back restores grid focus. | PASS | pending |

### E. Playback (AVPlay)

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| E1 | T05 | Deliberately start SD/HD/FHD/4K sources and previously problematic sources, plus movies and episodes | AVPlay is the only engine; picture and sound; no double audio. Record the actual codec/source mix. | Stub/lab PASS | pending |
| E2 | T06 | ≥50 deliberate channel switches, including fast bursts and group boundaries | Only the newest valid choice plays; no parallel engine; no wrap into other groups. Switch time about 2 s (measure). | Stub PASS | pending |
| E3 | T07 | Safe network drop and return; Stop/Back during prepare/seek; unknown error | Bounded retry, clear safe message, no endless loop, BLOCKED respected | Stub PASS | pending |
| E4 | 3A/3D | Live fullscreen, then open the overlay/shell | **Native video visible through transparent layers**, full screen, not scaled | Host geometry PASS | pending |
| E5 | T08/3D | Live: fullscreen → menu → Return several times; same source; then a new source, then Stop | Live audio continues in the menu with video covered. Return or the same source causes no extra open/prepare. Stop ends the session. | PASS | pending |
| E6 | 3D/3E | Live channel/group overlay: browse with arrows, open Settings (Blue), Back | `Läuft:` label correct. **Arrows never retune.** The same row is focused after Settings. OK on the playing entry returns without reopening. | PASS (3E test 5) | pending |
| E7 | T09 | VOD playing or manually paused → menu → Return, also during prepare/seek | Pauses automatically in the menu. Resumes only if it was playing before. A manual pause is kept. No position jump. | PASS | pending |
| E8 | T10/3D | Seekable VOD: ±15 s, held arrows, progress bar, Play/Pause, start/end; unknown-duration VOD | Seeks coalesce and clamp; no parallel seek. Current/total/remaining time correct. Unknown/linear sources hide the timeline safely. | PASS | pending |
| E9 | T13/3D | Audio tracks, subtitles, subtitles off, three picture modes; overlays/settings over video | Supported choices work; missing ones are hidden or harmless. Picture overlays correctly. | PASS (stub) | pending |
| E10 | 3D/3E | Focus a VOD control (audio/format/progress), Blue → Settings → close | Focus returns to that control, or to Play if the control became unavailable. Navigation still works, with no reprepare. | PASS (3E tests 1–4) | pending |
| E11 | T11 | Save a position >10 s, fully restart, then Continue / Restart / Cancel (use an explicitly designated test item; do not clear all history) | Matching item only; explicit decision required; no Live history; nonseekable Continue plays from the start | PASS | pending |
| E12 | T15 | Home/background → return; new deliberate choice; repeated switches | Resources released safely; no automatic restart; old callbacks start nothing | PASS (model) | pending |
| E13 | T16 | ≥60 min real playback while switching lists, overlays, settings and media | Picture, sound and controls stay stable; no growing work; no freeze | — | pending |

### F. Settings, credentials and privacy

| ID | Origin | Action | Expected | Host | TV |
|---|---|---|---|---|---|
| F1 | 3D | Open PLAYLIST settings with stored M3U/Xtream data | Stored values show as `•••••••• (hinterlegt)`; no secret visible | PASS | pending |
| F2 | 3D | Edit a field with the IME; Done, Cancel and Back | Cancel/Back restore the masked proxy; Done keeps the new value masked afterwards | PASS (host keys) | pending |
| F3 | 3D | Relaunch the app with stored credentials | Still masked; source still active | PASS (model) | pending |
| F4 | 2/3D | Open Performance / Messwerte and Speicherinformationen | Opens and returns focus. Shows only logical estimates; no URLs or credentials. | PASS | pending |
| F5 | T14 | Inspect Sync and Reset controls only; do not activate either | Reachable controls; no catalog-changing operation | PASS (host) | storage deferred |

## 4. Responsiveness measurement (targets, not PASS criteria)

The targets are: start 2–5 s, group switch < 300 ms, channel list < 200 ms,
channel switch about 2 s. These are targets, not PASS criteria: a missed
target is recorded with its phase and its effect on usability, not hidden.

| Measurement | Runs | Median | Range | Notes |
|---|---|---|---|---|
| Cold start → visible, usable list | ≥5 (cold = first start after a confirmed TV restart) | | | |
| Warm start → visible, usable list | ≥5 (record how the app was closed and reopened) | | | |
| First deliberate arrow response after start | ≥5 | | | |
| Offline start | ≥1 | | | |
| Group switch (cold / cached separately) | ≥20 | | | |
| Overlay open | ≥20 | | | |
| Live channel switch to picture+sound | ≥20 | | | |
| Series first page / full index ready | ≥5 | | | |

- Do not call a start a process cold start unless the process stop is
  confirmed. Do not delete files to force a cold start. Keep Inspector-on and
  Inspector-off runs separate.
- After runs, note from **Performance / Messwerte**:
  - Navigation → first JS marker; module load.
  - DB open, pointer, active generation, entries/group integrity.
  - Cursor batches, records, IDB requests.
  - First group/sender query, DOM update, list ready, first input.
  - Background maintenance and logo queue.
  - Spans overlap; do not add them up. Unknown values stay unknown.
- Resource limits:
  - DOM: 40/24 rows per list, 80/48 globally; main poster/Live pool ≤ 40.
  - Read gate: 2 active / 4 waiting.
  - Cache: 3 × 100 entries plus one 50-entry group page.
  - Logos: 3 active / 40 queued / 64 cached.
  - Report only values actually read through a supported Inspector view.
  - RAM, flash, quota and decoder use stay **unknown / storage deferred**
    unless a working device tool exists.

## 5. Optional, stream-dependent and explicitly opt-in

These run only with explicit owner choice. They are not required for the core
decision.

- **T14 sync** remains deferred under #24 and is excluded from this entire
  consolidated acceptance, even as an optional case. Revisit only in a
  separately authorized storage investigation with its own reviewed safety plan.
- Inspect the clear-history control without activating it. Clearing all resume
  positions is excluded from this run; it requires separate owner approval.
  Explicit Restart on a designated test item may change only that item's saved
  position through the existing playback contract.
- Specific codec, HDR, 4K or multi-audio sources the owner has available.
- Any case needing sync, reset, reimport, uninstall, downgrade or storage exhaustion
  is **excluded** (#24 deferred).

## 6. Decision

| Outcome | Condition |
|---|---|
| GO for the next owner decision | All applicable non-deferred A–F cases PASS or explicitly accepted by the owner; no critical data, focus or playback defect |
| NO-GO | Any data loss, autoplay, uncontrolled playback, retune on arrows, credential exposure or identity mismatch. Record steps to reproduce; the fix goes through a new reviewed PR. |
| Open | Unrun optional, stream or resource cases stay **NOT SHOWN**. Only an explicit owner decision can accept them. Deferred storage cases are not accepted or waived by this run. |

Storage capacity/quota (#24) stays deferred regardless of the outcome, and
release/main merge stays blocked by it.

**Rollback:**
- Source: reviewed forward revert of the relevant merge on
  `feature/phase-2-3-integration`. Do not force-push.
- Device: a downgrade is not guaranteed. A corrective higher-versioned
  forward package needs separate owner approval.
- Never uninstall or clear data as a rollback step.
