# Phase 4C layout validation

## Scope and status

This is a Phase 4C-only follow-up on the existing draft PR targeting
`feature/phase-2-3-integration`. The prior Phase 4C changes preserve Live
group context in search and reduce poster pitch while keeping five columns at
the tested browser sizes. This follow-up suppresses the redundant default Live
navigation hint only in normal Live and gives poster copy enough measured
height for two title lines, the group label, spacing and padding.

The Live three-column layout, selected-versus-playing information, movie
details and explicit resume choice, and progressive Series/season/episode
navigation were existing behavior exercised here with synthetic data; this
report does not claim Figma parity. No storage, playback, package identity,
playlist-source or release behavior changed.

## Production-markup Chrome evidence

Tested the app served locally with its production `index.html`, `styles.css`
and JavaScript in Headless Chrome 158.0.0.0 at device scale factor 1. The
temporary browser catalog contained only fictional entries, reserved
`.invalid` URLs and an inline synthetic portrait SVG. It was not real playlist
data, a Samsung TV, native AVPlay or a signed package.

| Browser viewport | `#items` bounds (x, y, width, height) | Client height | Poster metric / row pitch | Fully visible cards / columns | Copy box |
|---|---:|---:|---:|---:|---:|
| 1920 × 1080 | 458, 304, 1398, 602 | 600 px | 220 × 300 px | 10 / 5 | 94 px |
| 1280 × 720 | 308, 208, 932, 382 | 380 px | 160 × 190 px | 10 / 5 | 70 px |

Both viewports showed two complete poster rows and no horizontal document or
poster-list overflow. The production virtual list rendered a bounded 20-card
pool. At 720p the long-title content occupied 44 px (two 22 px lines); its
group line occupied 16 px with a 4 px margin, plus 6 px top padding, exactly
70 px. At 1080p the title occupied 60 px (two 30 px lines); the group line
occupied 22 px with a 4 px margin, plus 8 px top padding, exactly 94 px. Long
titles were clamped to two lines. A 200 × 300 portrait retained its aspect
ratio with `object-fit: contain`; entries without covers showed the existing
letter fallback. A deliberately long group label was substituted into the
rendered DOM at both sizes: it remained within its 16 px (720p) / 22 px
(1080p) line box and used the existing hidden-overflow/ellipsis treatment
(513 px scroll width in a 158 px box at 720p; 660 px in a 240 px box at
1080p). No catalog data was changed for this check.

Repeated ArrowDown key events advanced through the virtual list to the
synthetic movie ending in `105.mp4` at both viewports. Its focused card stayed
inside `#items` after paging (1920 × 1080: ten complete cards, five columns;
1280 × 720: focus bounds 309, 399, 176.4, 178 inside bounds 308, 208, 932,
382). At 720p, activating the previous-page control restored the first page
and focus to movie `0.mp4`.

At 1280 × 720 normal Live rendered `#list-hint` as `display:none` while the
channel-specific `#info-hint` remained visible; the group, channel and sender
information panels stayed within the viewport. In dedicated Live search for
`Synthetic Live Channel 6`, the result retained its real `Synthetic Live
Sports` group label and the search instruction/status remained visible.

At 1280 × 720 a synthetic movie detail displayed its actual title and group;
both detail actions stayed inside the viewport. A valid synthetic resume record
opened the existing Continue / Restart / Cancel dialog only after explicit
Play. Cancel returned focus to Play; Escape returned to the library and restored
focus to the same movie. No playback was started. Series title → numeric season
→ `S01E01` episode navigation and both Back steps returned to the parent
selection at 720p; the same nesting/back path was also checked at 1080p.

## Host validation

- Focused Phase 4C/Live/library tests: 35 passed.
- Complete top-level host suite: `node --test --test-concurrency=1 tests/*.test.js` — 724 passed.
- Chrome layout, production detail/resize, and player/settings checks passed at
  1920 × 1080 and 1280 × 720.
- Tizen 4 probe host tests: 45 passed; probe ES5/manifest validation passed.
- Production ES5 check, offline/privacy validation, release allow-list,
  project validator and `git diff --check` passed.

These are host checks only. The regular PR workflow on the then-current head
was gated as `action_required`, not reported as a failing job; the passing
integration-base run is not CI evidence for this PR's latest changes.

## Reproduction and remaining review

Run the existing real-Chrome production detail geometry check with an installed
Chrome binary:

```sh
node scripts/check-detail-geometry.js /usr/bin/google-chrome
```

For the broader interaction evidence above, the production app was served from
the repository root and opened in Chrome with an isolated, browser-only
synthetic catalog (two Live groups, 125 long-titled Movies, and synthetic
Series/seasons/episodes). No app or stylesheet copy was used. Repeat in an
isolated browser profile at both viewports, then in DevTools measure the live
DOM with:

```js
(() => {
  const root = document.getElementById('items');
  const bounds = root.getBoundingClientRect();
  const cards = [...root.querySelectorAll('.item')].filter(card => {
    const box = card.getBoundingClientRect();
    return box.top >= bounds.top && box.bottom <= bounds.bottom;
  });
  return {
    viewport: [innerWidth, innerHeight],
    items: [bounds.x, bounds.y, bounds.width, bounds.height],
    clientHeight: root.clientHeight,
    visibleCards: cards.length,
    columns: new Set(cards.map(card =>
      Math.round(card.getBoundingClientRect().left))).size,
    focus: document.activeElement.textContent,
    focusBounds: (() => {
      const box = document.activeElement.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height];
    })()
  };
})();
```

Exercise repeated ArrowDown through a paging boundary, activate the previous
pager, then check focus and bounds again. Also open a movie, test a synthetic
resume record using explicit Play, cancel and use Escape; traverse a Series,
season and episode and Back twice; and search a Live title from a non-default
group. Use only reserved `.invalid` URLs and synthetic inline artwork. Never
use a private playlist, credentials, or real user media data in fixtures,
screenshots, logs or reports.

**Figma parity remains unverified.** The Phase 4 plan records the Movie library
frame (node 7:107) as unavailable because of the design-tool limit; request a
sanitized export or renewed access before judging that frame. Do not treat
these synthetic browser measurements as a visual-design approval.

**Physical-TV checks remain pending.** The owner must validate remote repeat/
held-key focus and paging, Live search and group context, movie detail/resume
and Back, Series hierarchy/Back, real cover variants and the native fullscreen
player overlay on the Samsung GQ55Q8FNG (2018, Tizen 4.0). This work did not
sign, install, merge or release a WGT.
