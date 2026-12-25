(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.StreamXXtreamFetchSlotPool = factory();
}(this, function () {
'use strict';

function validLimit(value) {
 return typeof value === 'number' && isFinite(value) &&
  Math.floor(value) === value && value >= 1 && value <= 6;
}

function create(options) {
 options = options || {};
 var capacity = options.capacity, active = [], valid = validLimit(capacity);
 var onChange = typeof options.onChange === 'function' ? options.onChange : null;

 function notify() {
  if (!onChange) return;
  try { onChange(active.length, capacity); } catch (ignore) {}
 }
 function acquire() {
  if (!valid || active.length >= capacity) return null;
  var lease = Object.create(null);
  active.push(lease);
  notify();
  return lease;
 }
 function release(lease) {
  if (!valid || !lease) return false;
  var index = active.indexOf(lease);
  if (index < 0) return false;
  active.splice(index, 1);
  notify();
  return true;
 }

 return {
  valid: valid,
  capacity: valid ? capacity : 0,
  acquire: acquire,
  release: release,
  activeCount: function () { return valid ? active.length : 0; },
  availableCount: function () { return valid ? capacity - active.length : 0; }
 };
}

return { create: create };
}));
