try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("m3u-parser"); } catch (streamxTraceIgnored) {}
/* StreamX M3U/M3U Plus reader. ES5; no I/O, DOM, storage, workers or Promises. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXM3U = factory();
}(this, function () {
  'use strict';
  function error(code) { var e = new Error(code); e.code = code; return e; }
  function positive(value, fallback) {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !isFinite(value) || value < 1 || Math.floor(value) !== value) throw error('M3U_OPTIONS_INVALID');
    return value;
  }
  function word(code) { return code === 45 || code === 95 || (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122); }
  function information(line) {
    var attrs = Object.create(null);
    var cursor = 8;
    var comma = line.indexOf(',', cursor);
    var valueEnd = /[\s,]/g;
    while (cursor < line.length) {
      var equals = line.indexOf('=', cursor);
      if (equals < 0 || (comma >= 0 && comma < equals)) break;
      var keyEnd = equals;
      while (keyEnd > cursor && /\s/.test(line.charAt(keyEnd - 1))) keyEnd -= 1;
      var keyStart = keyEnd;
      while (keyStart > cursor && word(line.charCodeAt(keyStart - 1))) keyStart -= 1;
      var start = equals + 1;
      while (start < line.length && /\s/.test(line.charAt(start))) start += 1;
      var quote = line.charAt(start);
      var end;
      var value;
      if (quote === '"' || quote === "'") {
        end = line.indexOf(quote, start + 1);
        if (end < 0) return null;
        value = line.slice(start + 1, end);
        cursor = end + 1;
      } else {
        valueEnd.lastIndex = start;
        var match = valueEnd.exec(line);
        end = match ? match.index : line.length;
        value = line.slice(start, end);
        cursor = end;
      }
      var key = line.slice(keyStart, keyEnd).toLowerCase();
      if (key === 'tvg-id' || key === 'tvg-logo' || key === 'group-title') attrs[key] = value;
      if (comma >= 0 && cursor > comma) comma = line.indexOf(',', cursor);
      // Empty unquoted value ending at a comma is already the name delimiter.
      if (cursor === comma) break;
    }
    return { comma: comma, attrs: attrs };
  }
  function classify(group) {
    group = group.toLowerCase();
    if (/series|serie|tv show|staffel/.test(group)) return 'series';
    if (/movie|film|vod|kino/.test(group)) return 'movies';
    return 'live';
  }
  function createReader(text, options) {
    if (typeof text !== 'string') throw error('M3U_TEXT_INVALID');
    options = options || {};
    var maxLineLength = positive(options.maxLineLength, 65536);
    var offset = 0;
    var length = text.length;
    var pending = null;
    var done = false;
    var cancelled = false;
    var released = false;
    var stats = { lines: 0, entries: 0, orphanUrls: 0, incompleteEntries: 0, invalidLines: 0 };
    function progress() {
      return { offset: offset, total: length, lines: stats.lines, entries: stats.entries,
        orphanUrls: stats.orphanUrls, incompleteEntries: stats.incompleteEntries, invalidLines: stats.invalidLines };
    }
    function finish() {
      if (pending) { stats.incompleteEntries += 1; pending = null; }
      done = true;
    }
    function consume(line) {
      line = line.trim();
      if (!line) return null;
      if (line.indexOf('#EXTINF:') === 0) {
        if (pending) stats.incompleteEntries += 1;
        pending = null;
        var info = information(line);
        if (!info) { stats.invalidLines += 1; return null; }
        var comma = info.comma;
        var attrs = info.attrs;
        pending = { name: comma >= 0 ? line.slice(comma + 1).trim() : 'Unbekannt',
          group: attrs['group-title'] || 'Ohne Kategorie', logo: attrs['tvg-logo'] || '',
          id: attrs['tvg-id'] || '', type: 'live' };
        return null;
      }
      if (line.indexOf('#EXTGRP:') === 0) { if (pending) pending.group = line.slice(8).trim(); return null; }
      if (line.charAt(0) === '#') return null;
      if (!pending) { stats.orphanUrls += 1; return null; }
      var entry = pending;
      pending = null;
      entry.url = line;
      entry.type = classify(entry.group);
      stats.entries += 1;
      return entry;
    }
    return {
      progress: progress,
      release: function () { released = true; text = ''; pending = null; },
      cancel: function () { cancelled = true; text = ''; pending = null; },
      readBatch: function (limits) {
        if (cancelled) throw error('M3U_CANCELLED');
        if (released) throw error('M3U_READER_RELEASED');
        limits = limits || {};
        var maxEntries = positive(limits.maxEntries, 250);
        var maxLines = positive(limits.maxLines, 500);
        var maxChars = positive(limits.maxChars, 65536);
        var maxMs = limits.maxMs === 0 ? 0 : positive(limits.maxMs, 8);
        var start = maxMs ? Date.now() : 0;
        var startOffset = offset;
        var lines = 0;
        var entries = [];
        while (!done && entries.length < maxEntries && lines < maxLines &&
            (lines === 0 || (offset - startOffset < maxChars && (!maxMs || Date.now() - start < maxMs)))) {
          if (offset >= length) { finish(); break; }
          var end = text.indexOf('\n', offset);
          if (end < 0) end = length;
          var size = end - offset;
          var entry = null;
          // Do not allocate/regex-process oversized lines or attach their URL to stale metadata.
          if (size > maxLineLength) { stats.invalidLines += 1; if (pending) stats.incompleteEntries += 1; pending = null; }
          else entry = consume(text.slice(offset, end));
          offset = end < length ? end + 1 : length;
          lines += 1;
          stats.lines += 1;
          if (entry) entries.push(entry);
          if (offset >= length) finish();
        }
        return { entries: entries, done: done, progress: progress() };
      }
    };
  }
  function parse(text, options) {
    var reader = createReader(text, options);
    var entries = [];
    var batch;
    do {
      batch = reader.readBatch({ maxEntries: 1000, maxLines: 2000, maxChars: 262144, maxMs: 0 });
      var i;
      for (i = 0; i < batch.entries.length; i += 1) entries.push(batch.entries[i]);
    } while (!batch.done);
    reader.release();
    return entries;
  }
  function parseAsync(text, options) {
    options = options || {};
    var reader = createReader(text, options);
    var limits = { maxEntries: positive(options.batchSize, 250), maxLines: positive(options.maxLines, 500),
      maxChars: positive(options.maxChars, 65536), maxMs: positive(options.maxMs, 8) };
    var schedule = options.schedule || function (fn) { return setTimeout(fn, 0); };
    var unschedule = options.unschedule || function (id) { clearTimeout(id); };
    var timer = null;
    var ended = false;
    var waiting = false;
    function fail(code) {
      if (ended) return;
      ended = true;
      waiting = false;
      if (timer !== null) { unschedule(timer); timer = null; }
      reader.cancel();
      if (options.onError) options.onError(error(code));
    }
    function enqueue() { if (!ended) timer = schedule(step); }
    function step() {
      timer = null;
      if (ended) return;
      var batch;
      try {
        batch = reader.readBatch(limits);
        if (options.onProgress) options.onProgress(batch.progress);
      } catch (ignore) { fail('M3U_CALLBACK_OR_READ_FAILED'); return; }
      if (ended) return;
      var acknowledged = false;
      waiting = true;
      function resume(err) {
        if (ended || acknowledged) return;
        acknowledged = true;
        waiting = false;
        if (err) { fail('M3U_SINK_FAILED'); return; }
        if (batch.done) {
          // Settle outside the sink's call stack. A sink which acknowledges and
          // then throws must still fail before completion can publish anything.
          timer = schedule(function () {
            timer = null;
            if (ended) return;
            ended = true;
            reader.release();
            if (options.onComplete) options.onComplete(batch.progress);
          });
        } else enqueue();
      }
      // An optional sink owns its batch and must acknowledge it exactly once.
      // Waiting for repository transaction completion supplies natural backpressure.
      if (batch.entries.length && options.onBatch) {
        try { options.onBatch(batch.entries, batch.progress, resume); }
        catch (ignoreSink) { fail('M3U_SINK_FAILED'); }
      } else resume();
    }
    enqueue();
    return { cancel: function () { fail('M3U_CANCELLED'); }, progress: reader.progress,
      isWaiting: function () { return !ended && waiting; } };
  }
  return { createReader: createReader, parse: parse, parseAsync: parseAsync, classify: classify };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("m3u-parser"); } catch (streamxTraceIgnored) {}
