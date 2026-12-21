'use strict';

function isTagBoundary(character) {
    return character === '' || character === ' ' || character === '\t' || character === '\n' || character === '\r' || character === '\f' || character === '/' || character === '>';
}

function findScriptStart(source, from) {
    let position = source.indexOf('<', from);
    while (position !== -1) {
        if (source.slice(position, position + 4) === '<!--') {
            const commentEnd = source.indexOf('-->', position + 4);
            if (commentEnd === -1) return -1;
            position = source.indexOf('<', commentEnd + 3);
            continue;
        }
        if (source.slice(position + 1, position + 7).toLowerCase() === 'script' && isTagBoundary(source.charAt(position + 7))) return position;
        position = source.indexOf('<', position + 1);
    }
    return -1;
}

function findScriptEnd(source, from) {
    let position = source.indexOf('<', from);
    while (position !== -1) {
        if (source.charAt(position + 1) === '/' && source.slice(position + 2, position + 8).toLowerCase() === 'script' && isTagBoundary(source.charAt(position + 8))) {
            const end = source.indexOf('>', position + 8);
            if (end === -1) throw new Error('SCRIPT_ELEMENT_UNTERMINATED');
            return end + 1;
        }
        position = source.indexOf('<', position + 1);
    }
    throw new Error('SCRIPT_ELEMENT_UNTERMINATED');
}

function findOpeningEnd(source, from) {
    let quote = '';
    for (let position = from; position < source.length; position++) {
        const character = source.charAt(position);
        if (quote) {
            if (character === quote) quote = '';
        } else if (character === '"' || character === "'") {
            quote = character;
        } else if (character === '>') {
            return position;
        }
    }
    throw new Error('SCRIPT_ELEMENT_UNTERMINATED');
}

function withoutScriptElements(source) {
    if (typeof source !== 'string') throw new TypeError('HTML_SOURCE_REQUIRED');
    let output = '';
    let cursor = 0;
    while (true) {
        const start = findScriptStart(source, cursor);
        if (start === -1) return output + source.slice(cursor);
        const openingEnd = findOpeningEnd(source, start + 7);
        const end = findScriptEnd(source, openingEnd + 1);
        output += source.slice(cursor, start);
        cursor = end;
    }
}

function parseEncodedEvidence(encoded) {
    return JSON.parse(decodeURIComponent(encoded));
}

module.exports = { withoutScriptElements, parseEncodedEvidence };
