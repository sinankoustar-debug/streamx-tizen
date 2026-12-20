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

## Approved launcher icon (review follow-up)
- `icon.png` copied byte-for-byte from `assets/approved-streamx-icon` commit
  `d5ee6e532d1aa66983e5e1c2f9f3d0cf48d73fda` (#38 comment 7656419917):
  117×117 RGB PNG, SHA-256
  `4edc7cd10600ddd9faae827395cf8eb453f9499eaaaacd290fe114d38a10e027`. Not
  regenerated, resized or recoloured.
- `config.xml` gains only `<icon src="icon.png"/>`; app/package ID,
  `required_version="4.0"`, version 1.3.4 and privileges are unchanged.
- `scripts/prepare-release.js` allow-lists `icon.png` (22 public files) and
  fails with `RELEASE_ICON_MANIFEST_INVALID` / `RELEASE_ICON_HASH_INVALID`;
  staged-package byte comparison now includes the PNG.
  `scripts/validate-offline.js` keeps the original manifest hash pin and
  permits only the single icon line; `scripts/validate-project.py` requires
  exactly one icon element and the file. The icon is mandatory in
  `tests/phase3a-design.test.js`; release-package counts updated 22→23 / 24→25.
- No WGT built or signed; physical launcher appearance remains for the
  consolidated Phase 3 acceptance.

## Unverified
- **Figma visual parity unverified:** figma.com is unreachable from the agent
  environment (DNS). Implementation follows the documented tokens in
  `PHASE-3-IMPLEMENTATION-PLAN.md`.

## Validation added
- `scripts/check-layout.js`: shell controls unclipped (nav, return, settings,
  search, sync cancel, group/list paging, series back) with long title, safe
  edges ≥64/40px, focus stroke width, focus vs active/selected/playing/search
  /disabled distinctions — at 1920×1080 and 1280×720. Rows use the real item
  DOM (logo, title, group); a long-name row with selected + playing + focus
  must keep logo/title/group inside the row, ellipsize the title, show `▶`
  and `LÄUFT` without overflow; a focused active + search-result group must
  show both bars. CI runs ordinary sandboxed `/usr/bin/google-chrome` on the
  non-root runner (no `--no-sandbox`); a launch failure fails the step.
- `tests/phase3a-design.test.js`: literal tokens, forbidden CSS features,
  state rules, preserved DOM IDs, unchanged row geometry, manifest identity
  and mandatory exact icon.

## Remaining physical-TV checks (consolidated end-of-Phase-3 acceptance)
Actual logical viewport and 4K panel scaling, legibility/contrast of focus and
`LÄUFT` badge from viewing distance, overscan/safe area, remote traversal with
new styles, AVPlay transparency behind the shell, launcher icon on the TV home screen.

Rollback: revert the 3A merge commit on `feature/phase-2-3-integration` (base
`86c25da`). No data, storage or manifest migration is involved.
