# Phase 5G CodeQL follow-up

The JavaScript CodeQL default-suite audit of integration commit
`863537cbc070fad066b9e4680ecef92a79b12985` reported these three matches
(workflow run `50758137737`, job `156630618081`):

| Finding | File and location | Intended behavior | Disposition |
|---|---|---|---|
| `js/bad-tag-filter` | `scripts/check-layout.js:11` | Keep production and external scripts out of the synthetic app-layout fixture. | Replaced the tag-filter regex with a shared scanner that removes script elements, handles quoted `>` characters and comments, and fails closed on incomplete elements. |
| `js/bad-tag-filter` | `tests/tizen4-avplay-probe/scripts/check-layout.js:10` | Keep app scripts out of the isolated player-lab geometry fixture. | Uses the same scanner and synthetic regression coverage as the app-layout fixture. |
| `js/incomplete-multi-character-sanitization` | `tests/tizen4-avplay-probe/scripts/check-layout.js:22` | Recover JSON evidence from the browser's serialized DOM output. | Browser evidence is URI-component encoded before serialization and decoded once before JSON parsing; the HTML-entity replacement chain is removed. |

These are host-test helpers only. The fixes do not alter production behavior,
weaken the geometry assertions, load private configuration, or contact a
playlist. Focused regression tests cover script removal, fail-closed handling,
and entity-like/Unicode evidence round-tripping.
