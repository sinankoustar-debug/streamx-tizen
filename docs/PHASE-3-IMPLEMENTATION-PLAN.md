# StreamX Phase 3 — Design handoff and implementation plan

## Status and authority (2026-12-12)
Owner approved the hybrid visual direction (variant C) and the original eight Figma screen concepts. Five search states and a remote-navigation reference were added subsequently; their detailed review is pending. This is a proposed technical plan, not permission to implement, merge, sign, deploy or release. Phase 2 functional work (#28–30) must be reviewed and integrated first. See #24 for deferred storage and the narrowly scoped development exception. Preserve the existing release gate; this design is not storage acceptance.

Development integration branch: `feature/phase-2-3-integration`, initially based on TV-tested 1.3.4 commit `16763e1d39093d71160e6436fb23c2f99b4c85fe`. At implementation time record the actual reviewed integration SHA; do not assume the initial SHA remains the head. All implementation PRs target the integration branch, not main. Verify ancestry before editing. Follow AGENTS.md and repository workflow; no incidental hotfix merge or storage migration.

## 1. Design references
Figma: https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8

| Screen | Figma node |
|---|---|
| Live browser | [7:46](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-46) |
| Movie library | [7:107](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-107) |
| Series library | [7:180](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-180) |
| Seasons / episodes | [7:253](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-253) |
| Movie detail | [7:287](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-287) |
| VOD controls | [7:311](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-311) |
| Live overlay | [7:339](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-339) |
| Settings | [7:368](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=7-368) |
| Search entry | [12:95](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-95) |
| Search results | [12:127](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-127) |
| Search pending | [12:165](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-165) |
| Search empty | [12:197](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-197) |
| Search error | [12:229](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-229) |
| Remote rules | [12:261](https://www.figma.com/design/OArIyGAfACIY8JUQnu30F8?node-id=12-261) |

Figma contains editable static concepts, 20 standalone reusable components, 20 design variables and partial click navigation. It is not a complete remote-control simulator or a functional spec for native playback. Do not generate or copy arbitrary Figma runtime code. Sample titles and counts are illustrative, covers/video are placeholders. No assets from other IPTV apps. The visual screenshot review covered search results, not every frame; inspect all relevant frames and fix discrepancies before coding. If the agent cannot read Figma, use this document and ask owner for sanitized frame exports where necessary; do not claim inspected visuals.

## 2. Foundations
Reference canvas 1920 × 1080; design coordinates are not a guarantee of CSS viewport resolution on the TV. Measure actual viewport and adapt proportionally; avoid clipping and oversized fixed rows at lower logical resolutions. Verify 1280 × 720 and 1920 × 1080 host layouts, and actual TV viewport, including 4K panel scaling. Avoid CSS zoom/transform scaling of native AVPlay surface. Safe edge reference 64px at 1080p, spacing 8/16/24/32, radius 6/12, focus stroke 4, channel row 64. Typography at reference: title 48, section 36, body 28, caption 22. Figma Inter is a design reference; baseline CSS uses Arial/Helvetica/sans-serif. Retain system font unless a separately approved and measured font change is necessary.

| Token | Value |
|---|---|
| Background | #0B1018 |
| Surface | #151E2B |
| Raised | #253244 |
| Accent | #54E0BD |
| Primary text | #F4F7FB |
| Secondary text | #A6B3C5 |
| Border | #35445A |

Focus is a visible inset mint outline with stable geometry; active group/tab is distinct from focus; playing identity is independently marked LIVE/current playback, not inferred from focus or selected CSS class. Preserve combined states and disabled/pending/error distinctions, not color alone. Reuse component styles and avoid excessive animation. Use physical edges, flex longhands and explicit margins; baseline styles.css already avoids Grid/gap dependency. Verify CSS/API support on Tizen 4.0 before use. Prefer literal fallback declarations; no assumption CSS custom properties work. ES5, no dependencies or build framework.

## 3. Work packages (sequential integration)
### 3A — Design foundations and application shell
Audit current DOM IDs, event handlers, focus state and tests at reviewed integration SHA. Inventory existing layouts and behavior contracts before refactoring. Implement colors, typography, spacing, reusable buttons/rows, main navigation and responsive safe bounds. Existing index.html uses #main-nav, #return-playback, #settings-btn, #search-focus, #search-clear, #search-status and .sync-line; preserve these behaviors and meaningful focus/accessibility. Return-to-playback, sync progress/cancel and operational status must remain reachable even if absent from mockups. Do not rename/remove IDs until all consumers and tests are migrated together. Acceptance: no behavioral change, visible remote focus, no clipping, no unintended retune, existing tests pass.

### 3B — Live TV and search
Three columns on reference canvas: groups (~378), channels (~738), sender information (~644); two 16px gaps fit 1792px content. Actual responsive widths may adjust for long text. No automatic video preview or EPG. Keep currently playing sender and focused candidate distinct. OK selects channel / opens fullscreen per existing contract, arrows only browse. Preserve group/content pagination, search-result group marker, search cancellation, bounded rendering and focus restoration. Search UI exposes separate area scope, edit/clear, TV native keyboard via existing proxy and search input, pending/partial/completed-empty/error states; no fabricated result counts and no definitive empty state while incomplete. Respect existing Phase 2 cross-area search behavior; visual scope is a presentation choice, not a request to change indexing. Preserve focus and playback while switching area. Search states must represent actual data, not sample strings. Use #category-list, #items, #group-pages, #catalog-pages and current logical selection model. Acceptance: reproduce boundary and stale callback tests from #28; only one logical focus, no extra downloads or source mutations.

### 3C — Movies and Series
Distinct visual libraries with categories and bounded poster grid; reference five columns at 1080p, adapt to logical viewport. Reuse existing image/logo only when available, use local text fallback; do not invent artwork, metadata, runtime, release year or remote artwork service. Lazy-load visible tiles only; no automatic preview. Keep stable catalog IDs, deterministic navigation, bounded data pages and DOM pools. Grid coordinate calculation must match actual row/column geometry and paging. Audit virtualizer fixed-row assumptions; do not turn existing list into CSS grid without updating virtualization, scroll and focus contracts. Series displays each title once and preserves actual season/episode hierarchy, including incomplete/unknown metadata. Follow reviewed #30 completeness/cancellation rules; do not expose false hierarchy or false empty results. Detail screen shows only available metadata and valid playback/resume actions; preserve explicit resume/restart modal, manual pause and episode identity. Acceptance: logical focus across pages, long titles, missing covers, sparse matches, generation changes, series return and startup restoration. Benchmark first usable list and navigation separately from full index.

### 3D — Player and settings
Implement real transparent fullscreen surface, separate opaque menu, compact overlays; Figma video rectangles are placeholders only. Preserve single AVPlay owner, actual video rectangle, native session lifecycle, delayed prepare/seek/error handling, explicit stop, background safety and no duplicate open/prepare on return. Live: overlay group/channel list, close to video; navigating does not tune. VOD: progress position/duration/remaining when known, pause/play, ±15s, existing seek coalescing, audio/subtitles/format only when supported, stop, menu and return. Keep native transparency on target TV; do not implement HTML5 fallback. Preserve #player-panel, #video, #playback-overlay, #vod-controls, #vod-resume, #playback-error and their behavior unless verified migration.
Settings mockup is simplified. Retain M3U/M3U Plus and Xtream configuration, manual sync/cancel, storage info, confirmed catalog reset, resume clearing, performance diagnostics and status. Mask credential-bearing values by default; only explicit edit reveals necessary value, remask on close/cancel/blur/complete. This is a proposed privacy presentation rule; coordinate with #14/PR18 and do not silently change transport policy or persistence. Never expose raw URLs in logs or samples. No storage redesign, write path changes, auto reset/reimport or privilege changes. Keep uncertain-operation fences; no UI enabling destructive action prematurely. Acceptance: all existing playback/settings controls reachable; overlays do not obscure video incorrectly; no regression in existing source or resume settings. Do not exercise production reset/sync while storage is deferred.

### 3E — Integration and acceptance
Integrate one reviewed PR at a time; update subsequent branches from reviewed integration tip through approved regular merge or fresh branch, never force-push/rebase shared work. Identify shared app.js / CSS / DOM conflicts before combining. Run existing validation and new focused tests after each merge, then full suite on final exact SHA. No production schema or package ID changes. Record source SHA, compatibility evidence and rollback point. Version/signing/TV install require separate owner decision. No release authorization here.

## 4. Remote and state contracts
- Arrows move logical focus, never initiate playback. Preserve appropriate position on focus changes, held keys, delayed/reordered callbacks and page transitions; do not strand focus on detached/hidden/disabled elements.
- OK activates focused control, enters hierarchy or explicitly begins playback; opening a detail view is not autoplay. Modal or keyboard gets priority. Back closes keyboard/modal/overlay before navigating hierarchy; preserve existing player-specific key behavior and document any proposed differences for owner approval.
- Live audio can continue while menu visible; VOD pauses on browsing but distinguish manual pause vs session pause. Return to same stream without unnecessary reopen/prepare. Background/explicit stop remains safe.
- Startup restores last valid area/group/title/series path without autoplay, Live TV fallback only; do not resurrect earlier always-live requirement.
- Preserve search term, group, logical selected item, focus and valid hierarchy across allowed read transitions. Honor generation invalidation and audit quarantine.
- No API or data contract changes hidden inside styling tasks. No new automatic network requests except existing visible image behavior; logo privacy policy changes require separate review.

## 5. Test and review matrix
| Gate | Evidence |
|---|---|
| Compatibility | ES5 syntax, project validation, no framework, unchanged manifest target/IDs/permissions |
| Layout | Host screenshots at two logical sizes, long names, missing images, visible focus, no clipped controls, all states reviewed against Figma |
| Navigation | Remote-only complete traversal, page boundaries 49/50/51 and 99/100/101 where applicable, sparse results, modal priority, back/restore |
| Catalog reads | Bounded DOM/data windows, no false empty/end, generation/cancellation tests, preserve integrity audit; no storage writes introduced |
| Playback | Single native owner, live browse, VOD pause/return/resume/seek, overlay and error path, no autoplay |
| Performance | Repeated median/range startup first usable view, group/list transition, series first/full results, search, channel switch; distinguish host from TV. Existing goals 2–5s startup, <300ms group, <200ms list, ~2s channel switch are targets, not verified claims |
| Privacy | Synthetic fixtures only, no raw source/credential display outside explicit edit; no secret screenshots/artifacts |
| Physical TV | Owner-authorized signed package only, actual viewport/remote/AVPlay/contrast/legibility, preserve catalog. Report untested separately |
| Deferred storage | #24 remains open; quota, reset and uncertainty not accepted; do not turn deferred tests into passes or rerun destructive checks |

Record commands and exact results, changed files, limitations, and follow-up TV cases in each PR. Use existing workflow gates and CI; no permission weakening. Draft plan and design approval do not constitute release readiness.

## 6. Open decisions before implementation
- Owner review of new search states and detailed remote reference.
- Confirm actual TV logical viewport, safe margins and desired tile density from physical tests.
- Finalize disabled/empty/pending, long-title, missing-logo, resume and playback-error visuals; retain capabilities omitted from sketches.
- Resolve any conflict between Figma static click demo and tested native remote semantics in favor of existing safe behavior unless owner approves explicit change.
- Complete reviewed Phase 2 integration and formal narrow workflow exception documentation. Determine exact source baseline and test status before coding.


## 7. Owner decision — one consolidated physical-TV acceptance (2026-12-12)
Minimize installations. Do not sign or install intermediate Phase 2 or Phase 3 builds. Review each task independently, run automated regression and compatibility checks, and integrate approved changes only into the development integration branch. Phase 2 can complete its development/host-verification milestone with TV checks explicitly pending; do not claim physical acceptance. This clarifies the sequencing above and does not waive independent code review, CI, or functional correctness gates before Phase 3 begins.

After all Phase 3 packages are integrated and the final exact source SHA has passed automated checks, request separate owner authorization for one signed candidate and one in-place TV installation. Combine the pending Phase 2 navigation/playback/performance cases with Phase 3 layout, remote, search, library, player and settings acceptance in one consolidated checklist. Use the existing catalog without automatic reimport, sync/reset experiments, uninstall or destructive migration. Record package hash and exact source SHA; any subsequent necessary corrective installation requires owner approval. Do not promise that one installation will suffice if a blocking defect is discovered. Storage acceptance and the existing release gate remain unresolved under #24; this is a sequencing decision, not a release waiver. No intermediate TV installations or physical acceptance claims.

## 8. Owner-approved app icon (2026-12-12)
Owner's final uploaded artwork supersedes the earlier turquoise-only S design: an integrated play/S ribbon in cyan–purple–magenta gradients on a deep navy background. Keep the exact supplied artwork, do not redraw or recolor. Original PNG 1050 × 630, SHA-256 `9ed5d325cf9a3badcb9666a68e7158c03d42457a9378e87b1aad8de195c71cee`. Prepared by center-cropping only the horizontal background to 630 × 630, then Lanczos downsampling to 117 × 117 RGB PNG for the test launcher, without stretching, clipping the symbol or redesigning it. Prepared file `StreamX-Icon-117.png`, SHA-256 `4edc7cd10600ddd9faae827395cf8eb453f9499eaaaacd290fe114d38a10e027`. The owner may attach this exact PNG to the 3A issue; direct binary transfer into GitHub/Figma has not been verified. Do not substitute a generated asset. Samsung's [design Q&A](https://developer.samsung.com/smarttv/design/smart-tv-application-design-qa.html) identifies the 117 × 117 package icon as the TV testing icon, separate from Seller Office artwork. The Phase 2 manifest currently has no `<icon>` element; in 3A add only the correct `<icon src="icon.png"/>` entry and include that PNG in the release allow-list and associated checks, preserving application/package IDs, privileges, target 4.0 and version. Verify visual legibility, exact hash and package inclusion; physical launcher acceptance remains at the end of Phase 3. No separate icon-only installation. Keep UI tokens otherwise unchanged.


## 9. Phase 2 integration checkpoint (2026-12-12)
Phase 2 functional development and host validation are complete at reviewed integration commit `f491d78d6ebe972bda6caea3e815d683bba2480e` on `feature/phase-2-3-integration`. PR #35 (navigation/focus), #36 (playback/resume), and #37 (progressive Series) were integrated with regular merges. The final push validation [48999762309](https://github.com/sinankoustar-debug/streamx-tizen/actions/runs/48999762309) completed successfully for that exact SHA. All focused regression and benchmark CI steps survived conflict resolution. Physical TV acceptance is pending and consolidated after Phase 3; no sign/install/release has occurred. Storage investigation remains deferred under #24.

Use this SHA as the reviewed functional baseline. After merging this documentation-only PR, verify the new integration tip contains no functional changes beyond this baseline; start 3A from that exact reviewed tip once the owner authorizes implementation. Keep the 3A scope to foundations, shell, and the exact approved launcher artwork if available; do not begin the other design packages or introduce speculative changes. Search/detail/overlay decisions may be completed before their respective packages. The exact approved artwork must be supplied before replacing the launcher icon; do not substitute a newly generated approximation.
