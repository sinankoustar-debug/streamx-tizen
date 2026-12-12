# StreamX Phase 3A — Design foundations and application shell

Issue: #38. Base: `feature/phase-2-3-integration` at
`86c25da85b50de9a6c5cd20c2a5a436a8734e3dc` (PR #34 merge, contains reviewed
Phase 2 baseline `f491d78d6ebe972bda6caea3e815d683bba2480e`). Host-only
evidence; no signing, packaging, TV installation or physical acceptance.

## Scope implemented
- `styles.css` rewritten against the §2 tokens as literal values (no CSS custom
  properties, Grid, `gap`, `inset`, zoom, transform, transitions or web fonts;
  Arial/Helvetica/sans-serif retained). Reference scale at 1920×1080: safe edge
  64px, spacing 8/16/24/32, radius 6/12, focus stroke 4, type 48/36/28/22. At
  ≤1450px logical width the existing breakpoint applies a ~2/3 scale (40px
  edge, 3px focus stroke).
- Independent, combinable states: focus = 4px inset mint outline + raised
  background (white outline on accent primary buttons); active nav/group =
  accent text + inset bar; selected row = inset left bar; playing = existing
  `▶` marker + new `LÄUFT` badge on `.now-playing-entry`; search-result group =
  amber right bar; disabled = dashed border + reduced opacity. Geometry is
  stable (outline/box-shadow only).
- `#return-playback` gets a play marker; the search proxy fills its field.
- No HTML, DOM ID, event, JavaScript, storage, manifest or allow-list changes.
  Virtual-list row height stays 52px (JS contract); the 64px channel row is
  deferred to 3B together with virtualizer geometry.

## Blocked / unavailable
- **Launcher icon blocked:** the exact approved `StreamX-Icon-117.png`
  (SHA-256 `4edc7cd1…e027`) is not attached to #38 or present in the repository.
  Per instruction no substitute was generated; `config.xml` and the release
  allow-list are unchanged. A new test enforces that `icon.png`, the
  `<icon src="icon.png"/>` entry and the allow-list appear together and only
  with the approved hash.
- **Figma not inspected:** figma.com is unreachable from the agent environment
  (DNS blocked). Implementation follows the documented tokens in
  `PHASE-3-IMPLEMENTATION-PLAN.md`; no claim of visual parity with frames.

## Validation added
- `scripts/check-layout.js`: shell controls unclipped (nav, return, settings,
  search, sync cancel, group/list paging, series back) with long title, safe
  edges ≥64/40px, focus stroke width, focus vs active/selected/playing/search
  /disabled distinctions — at 1920×1080 and 1280×720. Now run in CI with the
  runner's Chrome (`--no-sandbox`, synthetic local DOM only).
- `tests/phase3a-design.test.js`: literal tokens, forbidden CSS features,
  state rules, preserved DOM IDs, unchanged row geometry, manifest identity
  and icon guard.

## Remaining physical-TV checks (consolidated end-of-Phase-3 acceptance)
Actual logical viewport and 4K panel scaling, legibility/contrast of focus and
`LÄUFT` badge from viewing distance, overscan/safe area, remote traversal with
new styles, AVPlay transparency behind the shell, launcher icon once supplied.

Rollback: revert the 3A merge commit on `feature/phase-2-3-integration` (base
`86c25da`). No data, storage or manifest migration is involved.
