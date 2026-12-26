/* Isolated host model: no browser storage or application integration. */
'use strict';
var catalog = require('../../js/catalog');

function bytes(value) {
  return unescape(encodeURIComponent(JSON.stringify(value))).length;
}
function fixture(count, offset) {
  var rows = [], i, type;
  offset = offset || 0;
  for (i = 0; i < count; i += 1) {
    type = ['live', 'movies', 'series'][i % 3];
    rows.push(catalog.encodeRecord({
      type: type, group: 'Group ' + (i % 30),
      name: type === 'series' ? 'Show ' + (i % 120) + ' S01E01' : 'Title ' + (i + offset),
      id: 'item-' + (i + offset), logo: '',
      url: 'https://example.invalid/media/' + (i + offset)
    }, 'fixture', i, 0));
  }
  return rows;
}
function dictionary() { return { values: [], lookup: Object.create(null) }; }
function intern(dict, value) {
  if (!Object.prototype.hasOwnProperty.call(dict.lookup, value)) {
    dict.lookup[value] = dict.values.length;
    dict.values.push(value);
  }
  return dict.lookup[value];
}
function create(kind, state) {
  if (['production', 'compact', 'hybrid'].indexOf(kind) < 0) throw new Error('kind');
  state = state || { active: null, generations: {} };
  function stage(id, limit) {
    if (state.generations[id]) throw new Error('generation exists');
    state.generations[id] = {
      id: id, rows: [], chunks: [], pending: [], keys: [], keyBytes: 0,
      dict: { types: dictionary(), groups: dictionary(), ids: dictionary() },
      bytes: 0, count: 0, sealed: false, limit: limit === undefined ? Infinity : limit
    };
  }
  function append(id, rows) {
    var g = state.generations[id], i, r, encoded, keys, added;
    if (!g || g.sealed) throw new Error('not staging');
    for (i = 0; i < rows.length; i += 1) {
      r = rows[i];
      if (r.sequence !== g.count) throw new Error('sequence');
      if (kind === 'production') {
        encoded = r;
        keys = [[id, r.sequence], [id, r.type, r.sequence],
          [id, r.type, r.groupId, r.sequence], [id, r.stableId]];
      } else {
        encoded = [r.sequence, intern(g.dict.types, r.type), intern(g.dict.groups, r.group),
          r.name, r.url, intern(g.dict.ids, r.stableId), r.id, r.logo,
          r.formatVersion, r.catalogId, r.duplicateIndex];
        keys = kind === 'compact' ? [[id, r.sequence], [id, encoded[1], r.sequence],
          [id, encoded[1], encoded[2], r.sequence], [id, encoded[5]]] : [[id, r.sequence]];
      }
      added = bytes(encoded) + bytes(keys);
      if (g.bytes + added > g.limit) throw new Error('quota');
      g.bytes += added;
      g.keyBytes += bytes(keys);
      g.keys.push(keys);
      if (kind === 'hybrid') {
        g.pending.push(encoded);
        if (g.pending.length === 100) {
          g.chunks.push(JSON.stringify(g.pending));
          g.pending = [];
        }
      } else g.rows.push(encoded);
      g.count += 1;
    }
  }
  function decode(g, row) {
    var base;
    if (kind === 'production') return row;
    base = catalog.encodeRecord({ type: g.dict.types.values[row[1]], group: g.dict.groups.values[row[2]],
      name: row[3], url: row[4], id: row[6], logo: row[7] }, row[9], row[0], row[10]);
    return { name: base.name, group: base.group, id: base.id, logo: base.logo, url: base.url, type: base.type,
      formatVersion: row[8], catalogId: base.catalogId, sequence: base.sequence, duplicateIndex: base.duplicateIndex,
      stableId: g.dict.ids.values[row[5]], groupId: base.groupId, searchName: base.searchName, searchGroup: base.searchGroup };
  }
  function read(id) {
    var g = state.generations[id], rows = [], i, j, chunk;
    if (!g) throw new Error('missing');
    if (kind === 'hybrid') {
      for (i = 0; i < g.chunks.length; i += 1) {
        chunk = JSON.parse(g.chunks[i]);
        for (j = 0; j < chunk.length; j += 1) rows.push(decode(g, chunk[j]));
      }
      for (i = 0; i < g.pending.length; i += 1) rows.push(decode(g, g.pending[i]));
    } else {
      for (i = 0; i < g.rows.length; i += 1) rows.push(decode(g, g.rows[i]));
    }
    return rows;
  }
  function verify(id, expected) {
    var rows = read(id), seen = Object.create(null), i, r;
    if (rows.length !== expected) throw new Error('count');
    for (i = 0; i < rows.length; i += 1) {
      r = rows[i];
      if (r.sequence !== i || typeof r.name !== 'string' || typeof r.url !== 'string' ||
          ['live', 'movies', 'series'].indexOf(r.type) < 0 || typeof r.group !== 'string' ||
          typeof r.stableId !== 'string' || seen[r.stableId]) throw new Error('corrupt');
      seen[r.stableId] = true;
    }
    return rows.length;
  }
  function seal(id, expected) {
    var g = state.generations[id];
    verify(id, expected);
    if (kind === 'hybrid' && g.pending.length) {
      g.chunks.push(JSON.stringify(g.pending));
      g.pending = [];
    }
    g.sealed = true;
  }
  function publish(id, source, abort) {
    var g = state.generations[id];
    if (!g || !g.sealed) throw new Error('unsealed');
    if (abort) throw new Error('publication aborted');
    state.active = { id: id, source: source };
  }
  function startup() {
    if (!state.active) return null;
    if (!state.generations[state.active.id] || !state.generations[state.active.id].sealed) throw new Error('invalid pointer');
    return { id: state.active.id, source: state.active.source };
  }
  function cleanup(id) {
    if (state.active && state.active.id === id) throw new Error('active');
    delete state.generations[id];
  }
  function size(id) {
    var g = state.generations[id], payload = 0, dict = 0, i;
    if (kind === 'hybrid') {
      for (i = 0; i < g.chunks.length; i += 1) payload += unescape(encodeURIComponent(g.chunks[i])).length;
      if (g.pending.length) payload += bytes(g.pending);
    } else payload = bytes(g.rows);
    if (kind !== 'production') dict = bytes([g.dict.types.values, g.dict.groups.values, g.dict.ids.values]);
    return { payload: payload, dictionary: dict, indexKeys: g.keyBytes, total: payload + dict + g.keyBytes };
  }
  return { state: state, stage: stage, append: append, read: read, verify: verify,
    seal: seal, publish: publish, startup: startup, cleanup: cleanup, size: size };
}
function query(rows, kind, value) {
  return rows.filter(function (r) {
    if (kind === 'group') return r.type === 'live' && r.group === value;
    if (kind === 'search') return r.searchName.indexOf(value) !== -1 || r.searchGroup.indexOf(value) !== -1;
    return r.type === 'series' && r.name === value + ' S01E01';
  });
}
module.exports = { create: create, fixture: fixture, query: query, bytes: bytes };
