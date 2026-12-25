(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.StreamXXtreamCategoryRamCache = factory();
}(this, function () {
'use strict';

function validInteger(value, min, max) {
 return typeof value === 'number' && isFinite(value) &&
  Math.floor(value) === value && value >= min && value <= max;
}

function clone(value) {
 try { return JSON.parse(JSON.stringify(value)); }
 catch (ignore) { return null; }
}

function create(options) {
 options = options || {};
 var valid = validInteger(options.maxEntries, 1, 500) &&
  validInteger(options.maxLogicalBytes, 1, 16777216);
 var entries = Object.create(null), activeKey = null, clock = 0;
 var count = 0, bytes = 0;

 function keyName(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 2048 ?
   '$' + key : null;
 }
 function copiedEntry(entry) {
  return entry ? {
   key: entry.key, status: entry.status, complete: false,
   items: clone(entry.items) || [], logicalBytes: entry.logicalBytes,
   errorCode: entry.errorCode || null
  } : null;
 }
 function touch(entry) { entry.usedAt = ++clock; }
 function remove(name) {
  var entry = entries[name];
  if (!entry) return;
  bytes -= entry.logicalBytes;
  count -= 1;
  delete entries[name];
 }
 function get(key) {
  var name = keyName(key), entry;
  if (!valid || !name || !entries[name]) return null;
  entry = entries[name];
  touch(entry);
  return copiedEntry(entry);
 }
 function setActive(key) {
  if (!valid) return false;
  if (key === null) {
   activeKey = null;
   return true;
  }
  var name = keyName(key);
  if (!name) return false;
  activeKey = name;
  return true;
 }
 function put(key, value) {
  var name = keyName(key), serialized, copied, old, targetBytes, targetCount, victims, names;
  if (!valid || !name || !value || !Array.isArray(value.items) ||
      value.status !== 'partial' || value.complete === true) {
   return { stored: false, reason: 'invalid', entry: null };
  }
  try {
   serialized = JSON.stringify(value.items);
   if (typeof serialized !== 'string') throw new Error('invalid');
   copied = JSON.parse(serialized);
  } catch (ignore) { return { stored: false, reason: 'invalid', entry: null }; }
  var logicalBytes = serialized.length * 2;
  if (!validInteger(logicalBytes, 0, options.maxLogicalBytes)) {
   return { stored: false, reason: 'budget', entry: get(key) };
  }
  old = entries[name];
  targetBytes = bytes - (old ? old.logicalBytes : 0) + logicalBytes;
  targetCount = count + (old ? 0 : 1);
  victims = [];
  names = Object.keys(entries).filter(function (candidate) {
   return candidate !== name && candidate !== activeKey;
  }).sort(function (left, right) {
   return entries[left].usedAt - entries[right].usedAt;
  });
  while ((targetBytes > options.maxLogicalBytes || targetCount > options.maxEntries) &&
         names.length) {
   var victim = names.shift();
   victims.push(victim);
   targetBytes -= entries[victim].logicalBytes;
   targetCount -= 1;
  }
  if (targetBytes > options.maxLogicalBytes || targetCount > options.maxEntries) {
   return { stored: false, reason: 'budget', entry: copiedEntry(old) };
  }
  victims.forEach(remove);
  if (old) {
   bytes -= old.logicalBytes;
   count -= 1;
  }
  var entry = {
   key: key, status: 'partial', complete: false, items: copied,
   logicalBytes: logicalBytes, errorCode: null, usedAt: ++clock
  };
  entries[name] = entry;
  bytes += logicalBytes;
  count += 1;
  return { stored: true, reason: null, entry: copiedEntry(entry) };
 }
 function markStale(key, errorCode) {
  var name = keyName(key), entry;
  if (!valid || !name || !entries[name]) return null;
  entry = entries[name];
  entry.status = 'stale';
  entry.errorCode = typeof errorCode === 'string' ? errorCode : null;
  touch(entry);
  return copiedEntry(entry);
 }
 function clear() {
  entries = Object.create(null);
  activeKey = null;
  count = 0;
  bytes = 0;
 }
 return {
  valid: valid,
  get: get,
  put: put,
  markStale: markStale,
  setActive: setActive,
  clear: clear,
  stats: function () { return { entries: count, logicalBytes: bytes }; }
 };
}

return { create: create };
}));
