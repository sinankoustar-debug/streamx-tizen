'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

function withoutScriptElements(source) {
    if (typeof source !== 'string') throw new TypeError('HTML_SOURCE_REQUIRED');
    try {
        return execFileSync('python3', [path.join(__dirname, 'strip-script-elements.py')], {
            encoding: 'utf8',
            input: source,
            maxBuffer: 4 * 1024 * 1024
        });
    } catch (_) {
        throw new Error('SCRIPT_FIXTURE_PARSE_FAILED');
    }
}

function parseEncodedEvidence(encoded) {
    return JSON.parse(decodeURIComponent(encoded));
}

function extractBetweenMarkers(source, opening, closing) {
    const start = source.indexOf(opening);
    if (start === -1) throw new Error('LAYOUT_EVIDENCE_MISSING');
    const contentStart = start + opening.length;
    const end = source.indexOf(closing, contentStart);
    if (end === -1) throw new Error('LAYOUT_EVIDENCE_MISSING');
    return source.slice(contentStart, end);
}

module.exports = { withoutScriptElements, parseEncodedEvidence, extractBetweenMarkers };
