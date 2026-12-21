'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { withoutScriptElements, parseEncodedEvidence } = require('../scripts/html-fixtures');

test('layout fixture removes executable scripts but preserves comments and surrounding markup', () => {
    const html = '<!-- <script>commented</script> --><p>before</p><SCRIPT data-note=">">run()</SCRIPT><script src="remote.js"></script><p>after</p>';
    assert.equal(withoutScriptElements(html), '<!-- <script>commented</script> --><p>before</p><p>after</p>');
});

test('layout fixture fails closed on an unterminated script element', () => {
    assert.throws(() => withoutScriptElements('<div><script src="app.js">'), /SCRIPT_ELEMENT_UNTERMINATED/);
});

test('encoded browser evidence round-trips entities and Unicode without HTML replacement chains', () => {
    const expected = { text: '&quot; &amp; &#39; <fictional> Grüße' };
    const encoded = encodeURIComponent(JSON.stringify(expected));
    assert.deepEqual(parseEncodedEvidence(encoded), expected);
    assert.throws(() => parseEncodedEvidence('%'), URIError);
});
