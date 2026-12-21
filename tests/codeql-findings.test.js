'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { withoutScriptElements, parseEncodedEvidence, extractBetweenMarkers } = require('../scripts/html-fixtures');

test('layout fixture removes executable scripts but preserves comments and surrounding markup', () => {
    const html = '<!-- <script>commented</script> --><p>before</p><SCRIPT data-note=">">run()</SCRIPT><script src="remote.js"></script><p>after</p>';
    assert.equal(withoutScriptElements(html), '<!-- <script>commented</script> --><p>before</p><p>after</p>');
});

test('layout fixture fails closed on an unterminated script element', () => {
    assert.throws(() => withoutScriptElements('<div><script src="app.js">'), /SCRIPT_FIXTURE_PARSE_FAILED/);
});

test('layout fixture uses HTML parsing to retain inert script text and comments', () => {
    const html = '<p>before &lt;script&gt;text&lt;/script&gt;</p><!-- <script>comment</script> --><script>var text = "<b>";</script><p>after</p>';
    assert.equal(withoutScriptElements(html), '<p>before &lt;script&gt;text&lt;/script&gt;</p><!-- <script>comment</script> --><p>after</p>');
});

test('encoded browser evidence round-trips entities and Unicode without HTML replacement chains', () => {
    const expected = { text: '&quot; &amp; &#39; <fictional> Grüße' };
    const encoded = encodeURIComponent(JSON.stringify(expected));
    assert.deepEqual(parseEncodedEvidence(encoded), expected);
    assert.throws(() => parseEncodedEvidence('%'), URIError);
});

test('browser evidence extraction uses exact markers and rejects incomplete output', () => {
    const output = '<main><pre id="layout-evidence">%7B%22ok%22%3Atrue%7D</pre></main>';
    assert.equal(extractBetweenMarkers(output, '<pre id="layout-evidence">', '</pre>'), '%7B%22ok%22%3Atrue%7D');
    assert.throws(() => extractBetweenMarkers(output, '<pre id="missing">', '</pre>'), /LAYOUT_EVIDENCE_MISSING/);
    assert.throws(() => extractBetweenMarkers('<pre id="layout-evidence">partial', '<pre id="layout-evidence">', '</pre>'), /LAYOUT_EVIDENCE_MISSING/);
});

function checkInline(html) {
    return spawnSync(process.execPath, ['--expose-internals', '-e',
        "const check=require('./scripts/check-es5').checkInlineScripts; console.log(check(require('node:fs').readFileSync(0,'utf8')));"
    ], { input: html, encoding: 'utf8' });
}

test('ES5 checker counts inline scripts and skips external scripts', () => {
    const result = checkInline('<!-- <script>let ignored = 1;</script> --><script data-src="inline" data-note=">">var a = 1;</script><SCRIPT SRC="synthetic.js">let ignored = 1;</SCRIPT><script>var b = 2;</script><script></script>');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '3');
});

test('ES5 checker fails on malformed script markup', () => {
    for (const html of ['<script>var a = 1;', '<script src="broken"', '<script />', '<script>var a = 1;</script']) {
        const result = checkInline(html);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /INLINE_SCRIPT_EXTRACTION_FAILED/);
    }
});

test('ES5 checker rejects non-ES5 syntax in any inline script', () => {
    const result = checkInline('<script>var a = 1;</script><script>let b = 2;</script>');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SyntaxError/);
});
