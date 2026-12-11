# StreamX repository consolidation report

Consolidation was limited to a fast-forward of `main`, followed by a separate
infrastructure PR. The fast-forward adopted the existing `ui-redesign` tree
unchanged; the PR does not modify the app source, IndexedDB schema, manifest
or version. No private playlist configuration, WGT build, TV or SDB access
was used.

## Ancestry and branch results

The worktree was clean on `ui-redesign`; no pending or stashed analysis work
was found. The common ancestor of `tv-redesign` and `ui-redesign` was
`2726daeb474940f5ee96662c3901bfdfc55bbdca`. In that comparison there were 10
exclusive commits on `tv-redesign` and 34 on `ui-redesign`. `main` was an
ancestor of `ui-redesign`, 36 commits behind and none ahead.

| Remote branch | Before consolidation | After fast-forward |
| --- | --- | --- |
| `main` | `71d0b8915e9ea5ea41450efa11c935e2b6036fe0` | `2d8220743b342b70226c62237b210509256ab6e9` |
| `ui-redesign` | `2d8220743b342b70226c62237b210509256ab6e9` | Unchanged |
| `tv-redesign` | `112b2b6e3529efa14e3f3cd40d91fc4e045d572f` | Unchanged |

All three remote SHAs were checked again immediately before pushing. `main`
was advanced with `git merge --ff-only` to the audited SHA, then
`git push origin refs/heads/main:refs/heads/main` succeeded without force.
The remote refs were verified afterward. No merge commit or rewritten
history was introduced. The old `main` remains an ancestor; the 10 exclusive
commits remain reachable through `tv-redesign`.

## Audit of the 10 exclusive commits

Compared each patch and its intended behavior against
`ui-redesign` at `2d8220743b342b70226c62237b210509256ab6e9`. Different
patch IDs are not evidence of missing functionality.

| Commit | Classification | Evidence and decision |
| --- | --- | --- |
| `c2bd461` TV interface markup | Superseded by newer architecture | [`index.html`](../index.html#L13-L94) keeps Live TV/Movies/Series, a visible Playlist button, search, groups, media lists, M3U/Xtream controls and status feedback. The compact layout uses top navigation, vertical groups, and a separate fullscreen AVPlay surface instead of the decorative sidebar and inline HTML5 player. |
| `28dfa81` 1080p layout | Superseded by newer architecture | [`styles.css`](../styles.css#L29-L88) and its [catalog layout](../styles.css#L150-L274) keep readable type, a visible focus outline, large targets and contained scrolling. Flex and virtualized compact lists replace the three-column Grid/cards. [`scripts/check-layout.js`](../scripts/check-layout.js) checks both 1920x1080 and 1280x720 on a host browser. |
| `9e7520b` saved playlist auto-load | Conflicting or unsafe | The old path fetches and reparses the saved URL on every launch. [`app.js` startup](../app.js#L437-L505) opens the local catalog, restores navigation and only permits an attempt-marked first bootstrap on a fresh DB with a seed. Restoring unconditional fetches would violate offline startup and explicit sync. |
| `8a71b6e` Tizen 4.0 compatibility | Already implemented equivalently | [`config.xml`](../config.xml#L2-L12) retains `StrmX2026A.StreamX`, package `StrmX2026A`, `tv-samsung` and `required_version="4.0"`; [`scripts/validate-project.py`](../scripts/validate-project.py) checks the manifest. |
| `1553a83` dependency-free validator | Superseded by newer architecture | The [current validator](../scripts/validate-project.py) checks the manifest, DOM hooks, TV/focus selectors, source privacy and module order. It checks for local startup and explicit sync instead of requiring the retired auto-fetch and in-app parser. |
| `98041f0` push/PR static checks | Already implemented equivalently | The [validation workflow](../.github/workflows/validate.yml) retains push/PR coverage on both redesign branches and the original syntax and Python checks. ES5, integration, privacy, Player Lab and synthetic checks were added later. Branch-filter expansion is isolated to the infrastructure PR. |
| `9dd0ce9` TV UI/startup README | Obsolete | The old instructions describe an inline HTML5 player, startup downloads and a two-command check. The [current README](../README.md) documents TV-first navigation, native AVPlay, offline startup, manual synchronization and current validation. |
| `fc10aa8` distinguish manual load and startup | Superseded by newer architecture | The old listener wrapper stopped a click event being interpreted as `isStartup=true`. [`app.js`](../app.js#L387-L419) now has an explicit synchronization handler without that flag; the [startup guards](../app.js#L499-L503) and [host tests](../tests/offline-app.test.js#L23-L69) cover bootstrap and manual sync separately. |
| `33fa701` older WebKit layout fallbacks | Superseded by newer architecture | The [stylesheet](../styles.css#L280-L340) avoids `aspect-ratio` and CSS `min()` using a full-viewport AVPlay surface and explicit dialog dimensions. Physical margins and Flex longhands replace flex-gap assumptions; the inline 16:9 preview is no longer part of navigation. |
| `112b2b6` predictable startup focus | Already implemented equivalently | [`app.js`](../app.js#L697-L700) focuses `.nav-btn.active` or `settings-btn` immediately before initialization, even when a playlist is saved. The local catalog can then restore remembered focus; setup/error paths bring focus into Settings. |

No missing important functionality was identified. No commits were merged or
cherry-picked from `tv-redesign`; it remains a historical branch. The audit
compares source behavior and does not itself establish TV-engine compatibility.

## Review and handoff

The [pre-consolidation validation run](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48858262810)
passed at the exact audited SHA on `ui-redesign`. The unchanged workflow at
that SHA did not trigger on pushes to `main`, so that run is evidence for the
source SHA, not a post-push run on `main`. Review the infrastructure branch's
push and PR checks separately.

Local validation passed with Node.js 26 and Python 3.12: 584/584 product
tests, 45/45 Player Lab host tests, the 28-file syntax check, ES5, privacy,
manifest/XML, release allow-list, and all configured synthetic benchmarks.
The product and Player Lab layout checks passed at 1920x1080 and 1280x720
in Chrome. Workflow lint passed; only the two branch filters changed.

The [repository workflow](STREAMX-REPOSITORY-WORKFLOW.md) records the branch
and release sequence. The [1.3.3 release](STREAMX-1.3.3-RELEASE.md) passed host
validation, but owner-reported sync, deletion and diagnostics defects still
block full [physical-TV acceptance](STREAMX-1.3.3-TV-ACCEPTANCE.md). No storage
root cause is established by this audit. Do not start the 1.3.4 branch until
the infrastructure PR has been independently reviewed and merged; 1.3.5
follows accepted 1.3.4. A later correction to the integration baseline must
preserve history and must not assume source rollback recovers device data.
