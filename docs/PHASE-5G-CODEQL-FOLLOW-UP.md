# Phase 5G CodeQL follow-up

The JavaScript CodeQL default-suite audit of integration commit
`863537cbc070fad066b9e4680ecef92a79b12985` reported these three matches
(workflow run `50758137737`, job `156630618081`):

The initial job reported counts by directory, not file locations. The following
table describes the initial changes; it does not assert that the script-area
finding was located in `scripts/check-layout.js`.

| Area | File and original location | Intended behavior | Disposition |
|---|---|---|---|
| Layout helper | `scripts/check-layout.js:11` | Keep production and external scripts out of the synthetic app-layout fixture. | The original tag-filter regex was replaced; the current shared helper uses a standard-library HTML parser. |
| Player-lab layout helper | `tests/tizen4-avplay-probe/scripts/check-layout.js:10` | Keep app scripts out of the isolated player-lab geometry fixture. | Uses the same parser and synthetic regression coverage as the app-layout fixture. |
| Player-lab evidence | `tests/tizen4-avplay-probe/scripts/check-layout.js:22` | Recover JSON evidence from the browser's serialized DOM output. | Browser evidence is URI-component encoded before serialization and decoded once before JSON parsing; the HTML-entity replacement chain is removed. |

The follow-up audit (workflow run `50761956292`, job `156643282766`) checked
corrected commit `32081c8e1e34a3f6a9f1b9a24859e5542fec10fc` and reported
`js/bad-tag-filter`: one result in `scripts/`, zero in `tests/`. Its aggregate
output did not identify a file or line. The JavaScript fixture scanner has now
been replaced with Python's standard-library `HTMLParser` in
`scripts/strip-script-elements.py`; the Node helper delegates parsing to that
parser and fails closed on parser errors. The app layout helper also extracts
its encoded evidence using exact markers rather than a tag-matching regex.
Those changes were made before the remaining location was known; their
attribution to the remaining finding was not verified.

The location-enabled rerun (workflow run `50765009231`, job `156653462879`)
analyzed `ddc5767d326cf1bad8b0f1c82574c3a5e6ed2325` and identified the
remaining `js/bad-tag-filter` at `scripts/check-es5.js:15`. That expression
extracted inline scripts for Acorn's ES5 check; it was not a security
sanitizer. The validator now uses Python's standard-library HTML parser to
extract all inline scripts, skips scripts with a `src` attribute, and fails
on incomplete markup before Acorn validates each inline script. A full
default-suite rerun on the new commit remains necessary to confirm the result;
earlier changed-code checker results did not establish the full-suite outcome.

These are host-test helpers only. The fixes do not alter production behavior,
weaken the geometry assertions, load private configuration, or contact a
playlist. Focused regression tests cover script removal, inert script-like text,
fail-closed handling, and entity-like/Unicode evidence round-tripping.
