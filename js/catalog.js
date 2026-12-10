try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("catalog"); } catch (streamxTraceIgnored) {}
/* Validated in-memory catalog and repository record contract. ES5, no I/O. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXCatalog = factory();
}(this, function () {
  'use strict';
  var FORMAT_VERSION = 1;
  function error(code) { var e = new Error(code); e.code = code; return e; }
  function integer(value) { return typeof value === 'number' && isFinite(value) && value >= 0 && value <= 9007199254740991 && Math.floor(value) === value; }
  function typeValid(type) { return type === 'live' || type === 'movies' || type === 'series'; }
  function field(value) { return value.length + ':' + value; }
  function groupId(type, group) { return 'g1:' + field(type) + field(group); }
  // Collision-free length-prefixed identity, not a truncated hash. Treat IDs as private
  // record data: they contain stream metadata and must never enter diagnostic output.
  function identity(entry) { return 'e1:' + field(entry.type) + field(entry.id) + field(entry.url) + field(entry.name) + field(entry.group) + field(entry.logo); }
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw error('CATALOG_RECORD_INVALID');
    if (!typeValid(raw.type)) throw error('CATALOG_TYPE_INVALID');
    if (typeof raw.url !== 'string' || !raw.url.trim() || /[\r\n]/.test(raw.url)) throw error('CATALOG_URL_INVALID');
    if (typeof raw.name !== 'string' || typeof raw.group !== 'string' ||
        (raw.id !== undefined && typeof raw.id !== 'string') || (raw.logo !== undefined && typeof raw.logo !== 'string')) throw error('CATALOG_FIELDS_INVALID');
    return { name: raw.name.trim() || 'Unbekannt', group: raw.group.trim() || 'Ohne Kategorie',
      id: raw.id || '', logo: raw.logo || '', url: raw.url.trim(), type: raw.type };
  }
  function validateStored(record, catalogId, sequence) {
    try {
      // Same checks as normalization, without allocating a second record for
      // every persisted entry during startup. Never trust a validation marker.
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw error('CATALOG_RECORD_INVALID');
      if (!typeValid(record.type)) throw error('CATALOG_TYPE_INVALID');
      if (typeof record.url !== 'string' || !record.url.trim() || /[\r\n]/.test(record.url)) throw error('CATALOG_URL_INVALID');
      if (typeof record.name !== 'string' || typeof record.group !== 'string' ||
          (record.id !== undefined && typeof record.id !== 'string') || (record.logo !== undefined && typeof record.logo !== 'string')) throw error('CATALOG_FIELDS_INVALID');
      if (record.formatVersion !== FORMAT_VERSION) throw error('CATALOG_FORMAT_INVALID');
      if (typeof record.catalogId !== 'string' || !record.catalogId || record.catalogId !== catalogId) throw error('CATALOG_GENERATION_INVALID');
      if (!integer(record.sequence) || record.sequence !== sequence || !integer(record.duplicateIndex)) throw error('CATALOG_SEQUENCE_INVALID');
      if (record.name !== (record.name.trim() || 'Unbekannt') || record.group !== (record.group.trim() || 'Ohne Kategorie') || record.url !== record.url.trim() ||
          record.id !== (record.id || '') || record.logo !== (record.logo || '') || record.groupId !== groupId(record.type, record.group) ||
          record.searchName !== record.name.toLowerCase() || record.searchGroup !== record.group.toLowerCase() ||
          record.stableId !== identity(record) + ':' + record.duplicateIndex) throw error('CATALOG_DERIVED_FIELDS_INVALID');
      return { valid: true };
    } catch (e) { return { valid: false, code: e.code || 'CATALOG_RECORD_INVALID' }; }
  }
  // Streaming repository encoder: no retained records, indexes or occurrence map.
  // Repository allocates duplicateIndex transactionally using its identity index.
  function encodeRecord(raw, catalogId, sequence, duplicateIndex) {
    if (typeof catalogId !== 'string' || !catalogId) throw error('CATALOG_GENERATION_INVALID');
    if (!integer(sequence) || !integer(duplicateIndex)) throw error('CATALOG_SEQUENCE_INVALID');
    var record = normalize(raw);
    record.formatVersion = FORMAT_VERSION;
    record.catalogId = catalogId;
    record.sequence = sequence;
    record.duplicateIndex = duplicateIndex;
    record.stableId = identity(record) + ':' + duplicateIndex;
    record.groupId = groupId(record.type, record.group);
    record.searchName = record.name.toLowerCase();
    record.searchGroup = record.group.toLowerCase();
    return Object.freeze(record);
  }
  function createBuilder(options) {
    options = options || {};
    var catalogId = options.catalogId === undefined ? 'memory' : options.catalogId;
    if (typeof catalogId !== 'string' || !catalogId) throw error('CATALOG_GENERATION_INVALID');
    var records = [];
    var types = { live: [], movies: [], series: [] };
    var groups = { live: [], movies: [], series: [] };
    var buckets = Object.create(null);
    var occurrences = Object.create(null);
    var byIdentity = Object.create(null);
    var closed = false;
    var failed = false;
    function append(raw, stored) {
      if (closed || failed) throw error('CATALOG_BUILDER_CLOSED');
      try {
        if (stored) {
          var check = validateStored(raw, catalogId, records.length);
          if (!check.valid) throw error(check.code);
        }
        var record = normalize(raw);
        var base = identity(record);
        var ordinal = occurrences[base] || 0;
        if (stored && raw.duplicateIndex !== ordinal) throw error('CATALOG_DUPLICATE_INDEX_INVALID');
        occurrences[base] = ordinal + 1;
        record.formatVersion = FORMAT_VERSION;
        record.catalogId = catalogId;
        record.sequence = records.length;
        record.duplicateIndex = ordinal;
        record.stableId = base + ':' + ordinal;
        record.groupId = groupId(record.type, record.group);
        record.searchName = record.name.toLowerCase();
        record.searchGroup = record.group.toLowerCase();
        Object.freeze(record);
        var bucket = buckets[record.groupId];
        if (!bucket) {
          bucket = { id: record.groupId, name: record.group, type: record.type, sequences: [] };
          buckets[record.groupId] = bucket;
          groups[record.type].push(bucket);
        }
        bucket.sequences.push(record.sequence);
        types[record.type].push(record.sequence);
        byIdentity[record.stableId] = record.sequence;
        records.push(record);
        return record;
      } catch (e) { failed = true; throw error(e.code || 'CATALOG_RECORD_INVALID'); }
    }
    return {
      add: function (record) { return append(record, false); },
      addStored: function (record) { return append(record, true); },
      addBatch: function (batch) {
        if (closed || failed) throw error('CATALOG_BUILDER_CLOSED');
        if (!Array.isArray(batch)) { failed = true; throw error('CATALOG_BATCH_INVALID'); }
        var i;
        for (i = 0; i < batch.length; i += 1) append(batch[i], false);
      },
      finish: function (expectedCount) {
        if (closed || failed) throw error('CATALOG_BUILDER_CLOSED');
        if (!records.length) { failed = true; throw error('CATALOG_EMPTY'); }
        if (expectedCount !== undefined && (!integer(expectedCount) || expectedCount !== records.length)) {
          failed = true; throw error('CATALOG_COUNT_MISMATCH');
        }
        closed = true;
        occurrences = null;
        // A catalog is validated, not persisted/published. Repository owns staging/complete.
        return makeCatalog(catalogId, records, types, groups, buckets, byIdentity);
      }
    };
  }
  function makeCatalog(catalogId, records, types, groups, buckets, byIdentity) {
    var cached = null; // Only the most recent scoped substring search; no unbounded cache.
    function scope(options) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) throw error('CATALOG_QUERY_INVALID');
      if (!typeValid(options.type)) throw error('CATALOG_TYPE_INVALID');
      if (options.groupId !== undefined && options.groupId !== null) {
        var bucket = buckets[options.groupId];
        return bucket && bucket.type === options.type ? bucket.sequences : [];
      }
      return types[options.type];
    }
    function range(options, defaultLimit) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) throw error('CATALOG_QUERY_INVALID');
      var offset = options.offset === undefined ? 0 : options.offset;
      var limit = options.limit === undefined ? defaultLimit : options.limit;
      if (!integer(offset) || !integer(limit)) throw error('CATALOG_RANGE_INVALID');
      return { offset: offset, limit: limit };
    }
    function page(sequences, bounds) {
      var result = [];
      var end = Math.min(sequences.length, bounds.offset + bounds.limit);
      var i;
      for (i = bounds.offset; i < end; i += 1) result.push(records[sequences[i]]);
      return result;
    }
    return Object.freeze({
      summary: function () {
        return { formatVersion: FORMAT_VERSION, catalogId: catalogId, count: records.length,
          counts: { live: types.live.length, movies: types.movies.length, series: types.series.length } };
      },
      count: function (options) { return scope(options).length; },
      getEntry: function (sequence) { return integer(sequence) ? records[sequence] || null : null; },
      getById: function (id) { if (typeof id !== 'string') return null; var sequence = byIdentity[id]; return sequence === undefined ? null : records[sequence]; },
      getBatch: function (offset, limit) {
        var bounds = range({ offset: offset, limit: limit }, 250);
        if (bounds.limit > 1000) throw error('CATALOG_RANGE_INVALID');
        return records.slice(bounds.offset, bounds.offset + bounds.limit);
      },
      getGroupId: function (type, name) {
        if (!typeValid(type) || typeof name !== 'string') return null;
        var id = groupId(type, name);
        return buckets[id] ? id : null;
      },
      getGroups: function (type) {
        if (!typeValid(type)) throw error('CATALOG_TYPE_INVALID');
        var result = [];
        var list = groups[type];
        var i;
        for (i = 0; i < list.length; i += 1) result.push({ id: list[i].id, name: list[i].name, type: type, count: list[i].sequences.length });
        return result;
      },
      resolveGroup: function (type, preferredId) {
        if (!typeValid(type)) throw error('CATALOG_TYPE_INVALID');
        var bucket = typeof preferredId === 'string' ? buckets[preferredId] : null;
        if (bucket && bucket.type === type) return bucket.id;
        return groups[type].length ? groups[type][0].id : null;
      },
      query: function (options) {
        var bounds = range(options, 250);
        var sequences = scope(options);
        if (options.search !== undefined && typeof options.search !== 'string') throw error('CATALOG_SEARCH_INVALID');
        var q = (options.search || '').toLowerCase();
        var scanned = 0;
        if (q) {
          if (cached && cached.source === sequences && cached.query === q) sequences = cached.matches;
          else {
            var matches = [];
            var i;
            scanned = sequences.length;
            for (i = 0; i < sequences.length; i += 1) {
              var record = records[sequences[i]];
              if (record.searchName.indexOf(q) >= 0 || record.searchGroup.indexOf(q) >= 0) matches.push(sequences[i]);
            }
            cached = { source: sequences, query: q, matches: matches };
            sequences = matches;
          }
        }
        return { items: page(sequences, bounds), total: sequences.length, scanned: scanned };
      }
    });
  }
  return { FORMAT_VERSION: FORMAT_VERSION, createBuilder: createBuilder, validateStored: validateStored, encodeRecord: encodeRecord };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("catalog"); } catch (streamxTraceIgnored) {}
