# Issue 29: playback session and resume regressions

## Baseline and coordination

Started from `feature/phase-2-3-integration` at exactly
`16763e1d39093d71160e6436fb23c2f99b4c85fe`, on the separate branch
`feature/issue-29-playback-resume`. PR target is the integration branch,
not `main`. The blocked PR #32 branch was not reused.

Read `AGENTS.md`, the performance plan, repository workflow, issue #29,
the #24 owner decision and PR #27 audit/owner response. The owner's
explicit baseline decision supersedes the workflow's historical `main`
recommendation for this isolated functional assignment only. Storage and
release acceptance gates remain unchanged.

Coordinated scope in a comment on PR #35. Its navigation changes affect
`app.js` and `js/virtual-list.js`; neither file is changed here. The only
shared file is the validation workflow, where this PR adds a playback-only
step after the existing playback suite.

## Demonstrated defects and changes

| Defect | Correction |
| --- | --- |
| Resume on a linear or unknown-duration VOD source leaves transport paused when native seeking is unavailable. | Preserve conscious Play intent independently of seek availability. Keep explicit Pause/menu intent; use the existing sanitized seek-unavailable message and the same AVPlay source, without reopen. |
| Pause, Stop or background during the initial resume seek samples the temporary zero position and can delete the existing history record. | Only refresh the cached progress snapshot when no native operation is busy. A forced save may still use previously confirmed progress; it does not invent progress or change history storage. |
| Natural completion during a pending native seek becomes IDLE after release, retaining the matching resume record. | Carry completion intent until the native callback permits safe release, then report ENDED so the session removes matching history. Explicit Stop, background, replacement and timeout retain their existing precedence. |

Files changed:

- `js/playback-session.js`: resume intent and confirmed progress sampling.
- `js/player-avplay.js`: deferred completion intent and existing seek notification.
- `tests/playback-session.test.js`: six focused cases using synthetic native models.
- `.github/workflows/validate.yml`: explicitly run the new playback regressions.
- `docs/STREAMX-ISSUE-29-PLAYBACK-REPORT.md`: evidence, scope and device checklist.

No catalog, source, settings, history schema, manifest IDs/profile/version,
privileges, storage architecture, navigation/search, indexing or Phase 3
implementation changes. No dependency, HTML5 fallback or EPG.

## Automated evidence

Local Node.js: `v26.13.0`. GitHub Actions selects Node 20; its execution is
separate from these local results.

| Check | Exact local result |
| --- | --- |
| Six focused cases against unchanged baseline production | 2 passed, 4 failed, reproducing the three defects; no skips/cancellations. |
| `node --test --test-name-pattern='nonseekable Resume\|pending Resume seek cannot\|completion during pending seek\|Stop after completion' tests/playback-session.test.js` | 6/6 passed, 0 failures/skips/cancellations. |
| `node --test tests/avplay.test.js tests/playback-session.test.js tests/series-startup.test.js` | 122/122 passed, 0 failures/skips/cancellations. |
| `node --test --test-concurrency=1 tests/*.test.js` | 624/624 passed, 0 failures/skips/cancellations. |
| `node --expose-internals --test tests/tizen4-avplay-probe/host.test.js` | 45/45 passed, 0 failures/skips/cancellations. |
| `node --check` for every tracked `app.js`, `js/*.js`, `scripts/*.js` | All passed, exit 0. |
| `node --expose-internals scripts/check-es5.js` | 18 production files and 21 inline startup markers passed. |
| `node scripts/validate-offline.js` | Passed, exit 0. |
| `python scripts/validate-project.py` | Passed, exit 0. |
| `node scripts/prepare-release.js --check` | Passed, 21 public files plus local-config slot; private local config not accessed. |
| Isolated AVPlay lab validator and XML parse | Passed, exit 0; 5 ES5 runtime files and 8 release sources. |
| Six existing CI synthetic benchmark invocations | All passed, exit 0: playlist, repository, paired series index, offline app, Phase 2F baseline and optimized. |
| `git diff --check` | Passed, exit 0. |
| Optional `node scripts/check-layout.js /usr/bin/google-chrome` | Blocked, exit 1: installed Chrome refuses this root environment without disabling its sandbox. No sandbox bypass or repository tooling change attempted. |

The first full-suite attempt passed 623/624 tests; its sole failure was the
missing historical integrity reference required by the existing CI workflow.
Fetched that reference using the existing CI command, then reran the full
suite successfully. Benchmark references were likewise fetched as specified
by CI. No fixture or validation rule was weakened.

Existing regressions cover exclusive native ownership, Live audio during
browsing, VOD manual pause, same-source return without prepare/open, explicit
Stop/background, delayed prepare/seek, blocked operations, bounded retries,
resume/restart, catalog revalidation and episode identity. The new cases
add nonseekable resume intent, saved-progress preservation during pending
resume, and completion/Stop ordering without parallel native calls.

Host models and synthetic benchmarks are not native decoder, IndexedDB,
first-list timing, physical-TV performance or acceptance evidence.

## Tizen 4.0 and remaining physical-TV checks

Production remains dependency-free ES5. No new browser, storage, CSS or
Samsung API is introduced: the changes use existing AVPlay callbacks,
transport methods and in-memory state. Unresolved native operations still
hold the exclusive lease; JavaScript timeout does not imply native release.

Separately authorized testing of the exact reviewed candidate on the 2018
Samsung TV must still verify:

- Live audio and same-source return while browsing Movies/Series/Settings.
- VOD menu pause, conscious return and explicit manual pause during prepare
  and seek, with no extra open/prepare.
- Resume on seekable, nonseekable and unknown-duration sources; unavailable
  seek feedback must be visible without leaving requested playback paused.
- Pause, Stop and app background during resume seek; foreground must not
  autoplay, and saved progress must survive until a conscious selection.
- Natural completion around native seek completion, matching history
  removal, explicit Stop precedence, and distinct episode resume/restart.
- Failed/delayed prepare and seek, bounded network retries and late callbacks,
  with no overlapping AVPlay calls or navigation focus regression.

No signing, WGT build, deployment, TV/SDB access, merge or release performed.
Existing sync/reset acceptance failures remain unresolved and out of scope.

## Risks and rollback

Native callback ordering and decoder behavior remain unverified on this
candidate. If a resumed source cannot seek, requested playback starts at its
current native position with explicit unavailable feedback, not at the saved
position. While native work is pending, saves retain confirmed rather than
speculative progress. Optional installed-browser layout validation remains
blocked by the execution environment; no layout source changed.

Rollback source is `16763e1d39093d71160e6436fb23c2f99b4c85fe`. If integration
is separately approved and rollback is needed, use a reviewed forward revert.
A source revert does not restore deleted data or guarantee package downgrade.
