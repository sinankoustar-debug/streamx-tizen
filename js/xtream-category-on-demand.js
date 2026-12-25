(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.StreamXXtreamCategoryOnDemand = factory();
}(this, function () {
'use strict';

var SCOPES = {
 live: { categories: 'get_live_categories', titles: 'get_live_streams', id: 'stream_id' },
 movies: { categories: 'get_vod_categories', titles: 'get_vod_streams', id: 'stream_id' },
 series: { categories: 'get_series_categories', titles: 'get_series', id: 'series_id' }
};
var SAFE_ERRORS = {
 XTREAM_FETCH_TOO_LARGE: 'oversize',
 XTREAM_FETCH_TIMEOUT: 'error',
 XTREAM_FETCH_CANCELLED: 'cancelled',
 XTREAM_FETCH_BUSY: 'error',
 XTREAM_FETCH_HTTP: 'error',
 XTREAM_FETCH_RESPONSE: 'error',
 XTREAM_FETCH_URL: 'error',
 XTREAM_FETCH_UNAVAILABLE: 'error',
 XTREAM_FETCH_FAILED: 'error',
 XTREAM_FETCH_REQUEST: 'error'
};
var SENSITIVE_FIELD = /(?:password|username|credential|token|secret|direct_source|stream_url|playback_url|api[_-]?key|authorization|^auth$|^url$)/i;

function safeId(value) {
 return (typeof value === 'string' || typeof value === 'number') &&
  String(value).length > 0 && String(value).length <= 256;
}
function safeSource(value) {
 return typeof value === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(value);
}
function safeGeneration(value) {
 return (typeof value === 'string' || typeof value === 'number') &&
  String(value).length > 0 && String(value).length <= 128;
}
function validInteger(value, min, max) {
 return typeof value === 'number' && isFinite(value) &&
  Math.floor(value) === value && value >= min && value <= max;
}
function cloneItems(items) {
 try { return JSON.parse(JSON.stringify(items)); }
 catch (ignore) { return []; }
}

function create(options) {
 options = options || {};
 var lifecycle = options.lifecycle, cache = options.cache, Url = options.URL;
 var base = null, valid = false, sourceId = options.sourceId;
 var generation = options.generation, operation = null, serial = 0, loggedOut = false;
 var maxCategoryItems = options.maxCategoryItems, maxCategories = options.maxCategories;
 var buildUrl = options.buildUrl;

 function notify(callback, result) {
  try { if (typeof callback === 'function') callback(result); } catch (ignore) {}
 }
 function keyFor(source, scope, categoryId, currentGeneration) {
  return JSON.stringify([source, scope, categoryId, String(currentGeneration)]);
 }
 function categoryKey(scope) {
  return keyFor(sourceId, scope, { type: 'categories' }, generation);
 }
 function titleKey(scope, categoryId) {
  return keyFor(sourceId, scope, { type: 'titles', id: String(categoryId) }, generation);
 }
 function contextFor(scope, categoryId, kind) {
  return {
   sourceId: sourceId, scope: scope,
   categoryId: categoryId === null ? null : String(categoryId),
   generation: String(generation), kind: kind
  };
 }
 function result(status, context, items, extra) {
  var value = {
   status: status, complete: false, sourceId: context.sourceId,
   scope: context.scope, categoryId: context.categoryId,
   generation: context.generation, items: cloneItems(items || [])
  };
  Object.keys(extra || {}).forEach(function (name) { value[name] = extra[name]; });
  return value;
 }
 function cacheSnapshot(key) { return key && cache ? cache.get(key) : null; }
 function markOld(key, errorCode) {
  if (!key || !cache) return null;
  return cache.markStale(key, errorCode);
 }
 function cancelOperation(status, discard) {
  var old = operation;
  serial += 1;
  operation = null;
  if (!old) {
   if (discard && cache && typeof cache.clear === 'function') cache.clear();
   return;
  }
  if (old.handle && typeof old.handle.cancel === 'function') {
   try { old.handle.cancel(); } catch (ignore) {}
  }
  if (discard && cache && typeof cache.clear === 'function') cache.clear();
  var cached = discard ? null :
   markOld(old.key, status === 'cancelled' ? 'XTREAM_FETCH_CANCELLED' : null);
  old.listeners.forEach(function (callback) {
   notify(callback, result(status, old.context, cached ? cached.items : [],
    { cached: !!cached, cacheState: cached ? cached.status : null }));
  });
 }
 function sameOriginHttps(value) {
  try {
   if (typeof value !== 'string' || !value || value.length > 8192) return false;
   var parsed = new Url(value, base.href);
   return parsed.protocol === 'https:' && parsed.origin === base.origin &&
    !parsed.username && !parsed.password && !parsed.hash;
  } catch (ignore) { return false; }
 }
 function copySafeRecord(record) {
  var output = {}, count = 0, changed = false;
  Object.keys(record).forEach(function (field) {
   if (count >= 64) { changed = true; return; }
   var value = record[field];
   if (SENSITIVE_FIELD.test(field)) { changed = true; return; }
   if (typeof value === 'string') {
    if (value.length > 65536) { changed = true; return; }
    output[field] = value;
   } else if (typeof value === 'number' && isFinite(value) ||
       typeof value === 'boolean' || value === null) {
    output[field] = value;
   } else if (Array.isArray(value)) {
    output[field] = value.filter(function (item) {
     return typeof item === 'string' && item.length <= 4096 ||
      typeof item === 'number' && isFinite(item) || typeof item === 'boolean' || item === null;
    }).slice(0, 64);
    if (output[field].length !== value.length) changed = true;
   } else changed = true;
   count += 1;
  });
  return { item: output, changed: changed };
 }
 function normalizeCategories(data) {
  var items = [], seen = Object.create(null), partial = false, invalid = false;
  if (!Array.isArray(data) || data.length > maxCategories) return null;
  data.forEach(function (item) {
   var id = item && item.category_id;
   if (!safeId(id) || !item || typeof item.category_name !== 'string' ||
       !item.category_name || item.category_name.length > 4096) {
    invalid = true; return;
   }
   id = String(id);
   if (seen['$' + id]) { partial = true; return; }
   seen['$' + id] = true;
   items.push({ category_id: id, category_name: item.category_name });
  });
  return invalid ? null : { items: items, partial: partial };
 }
 function normalizeTitles(scope, categoryId, data) {
  var spec = SCOPES[scope], items = [], seen = Object.create(null);
  var partial = false, invalid = false;
  if (!Array.isArray(data) || data.length > maxCategoryItems) return null;
  data.forEach(function (item) {
   var id = item && item[spec.id], returnedCategory = item && item.category_id;
   if (!item || !safeId(id) || typeof item.name !== 'string' ||
       !item.name || item.name.length > 8192 || !safeId(returnedCategory) ||
       String(returnedCategory) !== String(categoryId)) {
    invalid = true; return;
   }
   id = String(id);
   if (seen['$' + id]) { partial = true; return; }
   seen['$' + id] = true;
   var safe = copySafeRecord(item);
   safe.item[spec.id] = id;
   safe.item.category_id = String(categoryId);
   safe.item.name = item.name;
   if (safe.changed) partial = true;
   items.push(safe.item);
  });
  return invalid ? null : { items: items, partial: partial };
 }
 function settle(op, status, items, extra) {
  if (operation !== op || op.token !== serial) return;
  operation = null;
  var response = result(status, op.context, items, extra);
  op.listeners.forEach(function (callback) { notify(callback, response); });
 }
 function request(kind, scope, categoryId, callback, force) {
  var spec = SCOPES[scope], key, context, cached;
  if (!valid || loggedOut || !spec || kind !== 'categories' && kind !== 'titles' ||
      kind === 'titles' && !safeId(categoryId)) {
   notify(callback, result('error', contextFor(scope, categoryId, kind), [], { reason: 'unavailable' }));
   return;
  }
  key = kind === 'categories' ? categoryKey(scope) : titleKey(scope, categoryId);
  context = contextFor(scope, categoryId, kind);
  if (kind === 'titles') {
   cache.setActive(key);
   if (operation && operation.key !== key) {
    cancelOperation('cancelled');
    if (operation) {
     notify(callback, result('error', context, [], { errorCode: 'XTREAM_FETCH_BUSY' }));
     return;
    }
   }
  }
  cached = cacheSnapshot(key);
  if (operation && operation.key === key) {
   operation.listeners.push(callback);
   notify(callback, result('loading', context, cached ? cached.items : [],
    { cached: !!cached, cacheState: cached ? cached.status : null, deduplicated: true }));
   return;
  }
  if (cached && !force) {
   notify(callback, result(cached.status, context, cached.items,
    { cached: true, cacheState: cached.status, errorCode: cached.errorCode }));
   return;
  }
  if (operation) {
   cancelOperation('cancelled');
   if (operation) {
    notify(callback, result('error', context, cached ? cached.items : [],
     { errorCode: 'XTREAM_FETCH_BUSY', cached: !!cached }));
    return;
   }
  }
  if (cached) cache.markStale(key, null);
  var op = { token: ++serial, key: key, context: context, handle: null, listeners: [callback] };
  operation = op;
  notify(callback, result('loading', context, cached ? cached.items : [],
   { cached: !!cached, cacheState: cached ? 'stale' : null }));
  if (operation !== op) return;
  var url;
  try { url = buildUrl(scope, kind === 'categories' ? null : String(categoryId), kind); }
  catch (ignore) { url = null; }
  if (!sameOriginHttps(url)) {
   var previous = markOld(key, 'XTREAM_FETCH_URL');
   settle(op, 'error', previous ? previous.items : [], {
    errorCode: 'XTREAM_FETCH_URL', cacheState: previous ? 'stale' : null, cached: !!previous
   });
   return;
  }
  var handle;
  try {
   handle = lifecycle.request(url, function (error, data) {
    if (operation !== op || op.token !== serial) return;
    op.handle = null;
    if (error) {
     var errorCode = error && Object.prototype.hasOwnProperty.call(SAFE_ERRORS, error.code) ?
      error.code : 'XTREAM_FETCH_FAILED';
     var previous = markOld(key, errorCode);
     var failedStatus = SAFE_ERRORS[errorCode] || 'error';
     settle(op, failedStatus, previous ? previous.items : [], {
      errorCode: errorCode, cacheState: previous ? 'stale' : null, cached: !!previous
     });
     return;
    }
    var normalized = kind === 'categories' ?
     normalizeCategories(data) : normalizeTitles(scope, categoryId, data);
    if (!normalized) {
     var prior = markOld(key, 'XTREAM_FETCH_RESPONSE');
     settle(op, 'error', prior ? prior.items : [], {
      errorCode: 'XTREAM_FETCH_RESPONSE', cacheState: prior ? 'stale' : null, cached: !!prior
     });
     return;
    }
    var stored = cache.put(key, { status: 'partial', complete: false, items: normalized.items });
    if (!stored.stored) {
     var oldEntry = stored.entry || markOld(key, 'XTREAM_CACHE_BUDGET');
     settle(op, 'partial', oldEntry ? oldEntry.items : [], {
      reason: stored.reason === 'budget' ? 'cache-budget' : 'cache-invalid',
      cached: !!oldEntry, cacheState: oldEntry ? oldEntry.status : null,
      deduplicated: normalized.partial
     });
     return;
    }
    settle(op, 'partial', stored.entry.items, {
     reason: normalized.partial ? 'normalized-or-deduplicated' : 'provider-filter-unverified',
     cached: true, cacheState: 'partial', deduplicated: normalized.partial
    });
   });
  } catch (ignore) {
   var failed = markOld(key, 'XTREAM_FETCH_FAILED');
   settle(op, 'error', failed ? failed.items : [], {
    errorCode: 'XTREAM_FETCH_FAILED', cacheState: failed ? 'stale' : null, cached: !!failed
   });
   return;
  }
  if (operation === op) op.handle = handle;
 }
 function setContext(nextSourceId, nextGeneration) {
  if (!safeSource(nextSourceId) || !safeGeneration(nextGeneration) || loggedOut) return false;
  if (nextSourceId !== sourceId || String(nextGeneration) !== String(generation)) {
   sourceId = nextSourceId;
   generation = nextGeneration;
   cache.setActive(null);
   cancelOperation('cancelled');
  }
  return true;
 }
 function select(scope, categoryId) {
  if (!SCOPES[scope] || !safeId(categoryId) || loggedOut) return false;
  var key = titleKey(scope, categoryId);
  if (!cache.setActive(key)) return false;
  if (operation && operation.key !== key) cancelOperation('cancelled');
  return true;
 }
 function logout() {
  loggedOut = true;
  cancelOperation('cancelled', true);
  if (cache && typeof cache.clear === 'function') cache.clear();
 }
 try {
  valid = !!(lifecycle && typeof lifecycle.request === 'function' &&
   cache && cache.valid && typeof cache.get === 'function' &&
   typeof cache.put === 'function' && typeof cache.markStale === 'function' &&
   typeof cache.setActive === 'function' && typeof cache.clear === 'function' &&
   typeof Url === 'function' && typeof buildUrl === 'function' &&
   safeSource(sourceId) && safeGeneration(generation) &&
   typeof options.baseUrl === 'string' &&
   validInteger(maxCategoryItems, 1, 100000) &&
   validInteger(maxCategories, 1, 10000));
  if (valid) {
   base = new Url(options.baseUrl);
   valid = base.protocol === 'https:' && !!base.hostname &&
    !base.username && !base.password && !base.search && !base.hash;
  }
 } catch (ignore) { valid = false; }
 return {
  valid: valid,
  loadCategories: function (scope, callback, force) {
   request('categories', scope, null, callback, force === true);
  },
  loadCategory: function (scope, categoryId, callback, force) {
   request('titles', scope, categoryId, callback, force === true);
  },
  select: select,
  setContext: setContext,
  cancel: function () { cancelOperation('cancelled'); },
  logout: logout,
  cacheKey: function (scope, categoryId, kind) {
   if (!safeSource(sourceId) || !SCOPES[scope]) return null;
   if (kind === 'categories') return categoryKey(scope);
   if (kind === 'titles' && safeId(categoryId)) return titleKey(scope, categoryId);
   return null;
  }
 };
}

return { create: create };
}));
