(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-page-bridge'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamPageBridge = factory();
}(this, function () {
  'use strict';
  var TYPES = ['live', 'movies', 'series'];

  function create(adapter, options) {
    options = options || {};
    var maxRecords = typeof options.maxRecords === 'number' && isFinite(options.maxRecords) &&
      Math.floor(options.maxRecords) === options.maxRecords && options.maxRecords > 0 ?
      Math.min(options.maxRecords, 200000) : 200000;
    var pageSize = typeof options.pageSize === 'number' && isFinite(options.pageSize) &&
      Math.floor(options.pageSize) === options.pageSize && options.pageSize > 0 ?
      Math.min(options.pageSize, 100) : 100;
    var groupPageSize = typeof options.groupPageSize === 'number' && isFinite(options.groupPageSize) &&
      Math.floor(options.groupPageSize) === options.groupPageSize && options.groupPageSize > 0 ?
      Math.min(options.groupPageSize, 50) : 50;
    var cache = null, active = null, serial = 0, refreshSerial = 0, refreshActive = false;

    function call(callback, error, value) {
      if (typeof callback !== 'function') return;
      try { callback(error || null, value || null); } catch (ignore) {}
    }

    function readSnapshot() {
      try {
        return adapter && typeof adapter.snapshot === 'function' ? adapter.snapshot() : null;
      } catch (ignore) { return null; }
    }

    function sameScope(left, right) {
      return !!left && !!right && left.sourceId === right.sourceId &&
        left.epoch === right.epoch && left.generation === right.generation;
    }

    function staleValue(scope, type) {
      return {
        sourceId: scope && scope.sourceId || null,
        epoch: scope && scope.epoch,
        generation: scope && scope.generation,
        type: type,
        status: 'stale',
        complete: false,
        scopeComplete: false,
        errorCode: 'XTREAM_STALE',
        rows: [],
        groups: [],
        group: null,
        groupId: null,
        after: -1,
        nextAfter: -1,
        done: false,
        previousDone: true,
        groupAfter: -1,
        nextGroupAfter: -1,
        groupsDone: false,
        groupsPreviousDone: true
      };
    }

    function errorValue(scope, type, code) {
      var value = staleValue(scope, type);
      value.status = 'error';
      value.errorCode = code;
      return value;
    }

    function finish(op, error, value) {
      if (!op || !op.active) return;
      op.active = false;
      if (active === op) active = null;
      call(op.callback, error, value);
    }

    function current(op) {
      var now = readSnapshot();
      var valid = true;
      try {
        if (typeof op.request.current === 'function') valid = op.request.current();
      } catch (ignore) { valid = false; }
      return op.active && valid && sameScope(op.scope, now);
    }

    function fail(op, code) {
      var stale = code === 'XTREAM_STALE';
      finish(op, { code: code }, stale ? staleValue(op.scope, op.type) : errorValue(op.scope, op.type, code));
    }

    function categoryPage(op, page) {
      if (!current(op)) { fail(op, 'XTREAM_STALE'); return; }
      if (!validPage(op, page, op.categoryOffset, op.categoryTotal)) {
        fail(op, 'XTREAM_PAGE_INVALID');
        return;
      }
      if (op.categoryTotal === null) {
        op.categoryTotal = page.total;
        if (op.categoryTotal > maxRecords) { fail(op, 'XTREAM_LIMIT_EXCEEDED'); return; }
      }
      if (page.status !== 'complete' || page.complete !== true) op.partial = true;
      page.items.forEach(function (item) {
        if (!item || typeof item.id !== 'string' ||
            item.id.indexOf(op.scope.sourceId + ':' + op.type + ':category:') !== 0 || item.type !== op.type ||
            typeof item.name !== 'string' || Object.prototype.hasOwnProperty.call(op.groupById, '$' + item.id)) {
          op.partial = true;
          return;
        }
        var group = {
          id: item.id,
          stableId: item.id,
          type: op.type,
          name: item.name,
          providerId: item.providerId,
          firstSequence: op.groups.length
        };
        op.groupById['$' + group.id] = group;
        op.groups.push(group);
      });
      op.categoryOffset += page.items.length;
      if (page.hasMore && !page.items.length) { fail(op, 'XTREAM_PAGE_INVALID'); return; }
      if (!page.hasMore && op.categoryOffset !== op.categoryTotal) op.partial = true;
    }

    function titlePage(op, page) {
      if (!current(op)) { fail(op, 'XTREAM_STALE'); return; }
      if (!validPage(op, page, op.titleOffset, op.titleTotal)) {
        fail(op, 'XTREAM_PAGE_INVALID');
        return;
      }
      if (op.titleTotal === null) {
        op.titleTotal = page.total;
        if (op.categoryTotal + op.titleTotal > maxRecords) { fail(op, 'XTREAM_LIMIT_EXCEEDED'); return; }
      }
      if (page.status !== 'complete' || page.complete !== true) op.partial = true;
      page.items.forEach(function (item) {
        var group = item && typeof item.groupId === 'string' ? op.groupById['$' + item.groupId] : null;
        if (!item || typeof item.id !== 'string' ||
            item.id.indexOf(op.scope.sourceId + ':' + op.type + ':') !== 0 ||
            item.sourceId !== op.scope.sourceId || item.type !== op.type ||
            typeof item.name !== 'string' || !group ||
            Object.prototype.hasOwnProperty.call(op.byId, '$' + item.id)) {
          op.partial = true;
          return;
        }
        var row = {
          id: item.id,
          stableId: item.id,
          sourceId: item.sourceId,
          type: item.type,
          name: item.name,
          group: group.name,
          groupId: group.id,
          sequence: op.globalRows.length,
          globalSequence: op.globalRows.length
        };
        if (!op.rowsByGroup['$' + group.id]) op.rowsByGroup['$' + group.id] = [];
        row.sequence = op.rowsByGroup['$' + group.id].length;
        op.rowsByGroup['$' + group.id].push(row);
        op.globalRows.push(row);
        op.byId['$' + row.stableId] = row;
      });
      op.titleOffset += page.items.length;
      if (page.hasMore && !page.items.length) { fail(op, 'XTREAM_PAGE_INVALID'); return; }
      if (!page.hasMore && op.titleOffset !== op.titleTotal) op.partial = true;
    }

    function validPage(op, page, offset, knownTotal) {
      if (!page || !Array.isArray(page.items) || page.sourceId !== op.scope.sourceId ||
          page.epoch !== op.scope.epoch || page.generation !== op.scope.generation ||
          (page.status !== 'complete' && page.status !== 'partial') ||
          typeof page.complete !== 'boolean' || page.offset !== offset ||
          typeof page.total !== 'number' || !isFinite(page.total) || Math.floor(page.total) !== page.total ||
          page.total < 0 || page.total > maxRecords ||
          typeof page.limit !== 'number' || !isFinite(page.limit) || page.limit < 1 ||
          page.limit > pageSize || page.items.length > page.limit ||
          typeof page.hasMore !== 'boolean' || knownTotal !== null && page.total !== knownTotal) return false;
      return offset + page.items.length <= page.total &&
        page.hasMore === (offset + page.items.length < page.total);
    }

    function makeIndex(op) {
      return {
        sourceId: op.scope.sourceId,
        epoch: op.scope.epoch,
        generation: op.scope.generation,
        type: op.type,
        status: op.partial ? 'partial' : 'complete',
        complete: !op.partial,
        scopeComplete: !op.partial,
        scanned: op.globalRows.length,
        groups: op.groups,
        groupById: op.groupById,
        rowsByGroup: op.rowsByGroup,
        globalRows: op.globalRows,
        byId: op.byId
      };
    }

    function pump(op) {
      if (!op.active || op.pumping || op.waiting) return;
      op.pumping = true;
      try {
        while (op.active && !op.waiting) {
          if (!current(op)) { fail(op, 'XTREAM_STALE'); break; }
          var categoriesDone = op.categoryOffset >= op.categoryTotal && op.categoryTotal !== null;
          var titlesDone = op.titleOffset >= op.titleTotal && op.titleTotal !== null;
          if (categoriesDone && titlesDone) {
            cache = makeIndex(op);
            finish(op, null, serve(cache, op.request));
            break;
          }
          var isCategory = !categoriesDone;
          var method = isCategory ? 'listCategories' : 'listTitles';
          var offset = isCategory ? op.categoryOffset : op.titleOffset;
          var complete = false;
          var pageCalled = false;
          op.waiting = true;
          try {
            adapter[method](op.type, { offset: offset, limit: pageSize }, function (page) {
              if (!op.active || pageCalled) return;
              pageCalled = true;
              op.waiting = false;
              if (!current(op)) { fail(op, 'XTREAM_STALE'); return; }
              if (isCategory) categoryPage(op, page);
              else titlePage(op, page);
              if (op.active && !op.pumping) pump(op);
            });
            complete = true;
          } catch (ignore) {
            op.waiting = false;
            fail(op, 'XTREAM_PAGE_FAILED');
          }
          if (!complete || op.waiting) break;
        }
      } finally { op.pumping = false; }
    }

    function sequence(row, global) { return global ? row.globalSequence : row.sequence; }

    function findAfter(list, anchor, global) {
      var i = 0;
      while (i < list.length && sequence(list[i], global) <= anchor) i += 1;
      return i;
    }

    function findBefore(list, anchor, global) {
      var i = 0;
      while (i < list.length && sequence(list[i], global) < anchor) i += 1;
      return i;
    }

    function serve(index, request) {
      var selected = index.byId['$' + request.selectedId] || null;
      var focused = index.byId['$' + request.focusId] || null;
      var term = typeof request.search === 'string' ? request.search.trim().toLowerCase() : '';
      var isGlobal = !!(term && request.searchAll);
      var group = null, groupAfter = integer(request.groupAfter) ? request.groupAfter : -1;
      if (request.groupId) group = index.groupById['$' + request.groupId] || null;
      if (!group && request.preferFirst !== false) group = index.groups[0] || null;
      if (request.ensureGroup && group) groupAfter = group.firstSequence - 1;
      if (request.reconcile && focused && (request.searchAll || !group || focused.groupId === group.id)) {
        request = copy(request);
        request.after = (isGlobal ? focused.globalSequence : focused.sequence) - 1;
      }

      var groupStart, groupEnd;
      if (request.groupsBackward) {
        groupEnd = clamp(integer(request.groupsBefore) ? request.groupsBefore : index.groups.length, 0, index.groups.length);
        groupStart = Math.max(0, groupEnd - groupPageSize);
        groupAfter = groupStart - 1;
      } else {
        groupStart = clamp(groupAfter + 1, 0, index.groups.length);
        groupEnd = Math.min(index.groups.length, groupStart + groupPageSize);
      }
      var groups = index.groups.slice(groupStart, groupEnd);
      var groupBeforeDone = groupStart === 0;
      var groupDone = groupEnd >= index.groups.length;
      var groupNext = groupEnd - 1;

      if (!group) {
        return snapshot(index, {
          rows: [], groups: groups, group: null, groupId: null,
          after: request.after === undefined ? -1 : request.after, nextAfter: -1, done: true,
          previousDone: true, previousAnchor: -1, groupAfter: groupAfter,
          nextGroupAfter: groupNext, groupsDone: groupDone, groupsPreviousDone: groupBeforeDone,
          selectedMatch: selected, focusMatch: focused, total: 0
        });
      }
      var rows = isGlobal ? index.globalRows : index.rowsByGroup['$' + group.id] || [];
      var matches = term ? rows.filter(function (row) { return row.name.toLowerCase().indexOf(term) >= 0; }) : rows;
      var after = integer(request.after) ? request.after : -1, start, end, resultRows;
      if (request.backward) {
        var before = integer(request.before) ? request.before : matches.length;
        end = findBefore(matches, before, isGlobal);
        start = Math.max(0, end - pageSize);
        resultRows = matches.slice(start, end);
        after = resultRows.length ? sequence(resultRows[0], isGlobal) - 1 : after;
      } else {
        start = findAfter(matches, after, isGlobal);
        end = Math.min(matches.length, start + pageSize);
        resultRows = matches.slice(start, end);
      }
      if (isGlobal) resultRows = resultRows.map(function (row) {
        var copyRow = copy(row);
        copyRow.sequence = row.globalSequence;
        return copyRow;
      });
      var nextAfter = resultRows.length ? resultRows[resultRows.length - 1].sequence : after;
      return snapshot(index, {
        rows: resultRows,
        groups: groups,
        group: group,
        groupId: group.id,
        after: after,
        nextAfter: nextAfter,
        done: end >= matches.length,
        previousDone: start === 0,
        previousAnchor: resultRows.length ? resultRows[0].sequence : after,
        groupAfter: groupAfter,
        nextGroupAfter: groupNext,
        groupsDone: groupDone,
        groupsPreviousDone: groupBeforeDone,
        selectedMatch: selected,
        focusMatch: focused,
        total: matches.length,
        searchComplete: index.scopeComplete
      });
    }

    function snapshot(index, values) {
      var result = {
        sourceId: index.sourceId,
        epoch: index.epoch,
        generation: index.generation,
        type: index.type,
        status: index.status,
        complete: index.complete,
        scopeComplete: index.scopeComplete,
        scanned: index.scanned
      };
      Object.keys(values).forEach(function (key) { result[key] = values[key]; });
      return result;
    }

    function load(request, callback) {
      request = request || {};
      var intent = ++serial;
      if (active) fail(active, 'XTREAM_STALE');
      if (intent !== serial) { call(callback, { code: 'XTREAM_STALE' }, null); return; }
      var scope = readSnapshot(), type = TYPES.indexOf(request.type) >= 0 ? request.type : null;
      if (!type) { call(callback, { code: 'XTREAM_TYPE_INVALID' }, null); return; }
      if (!scope || !scope.ready || scope.status === 'error') {
        call(callback, { code: scope && scope.status === 'error' ? 'XTREAM_DATA_UNAVAILABLE' : 'XTREAM_NOT_CONNECTED' }, null);
        return;
      }
      var requestedCurrent = true;
      try { if (typeof request.current === 'function') requestedCurrent = request.current(); }
      catch (ignore) { requestedCurrent = false; }
      if (!requestedCurrent) {
        call(callback, { code: 'XTREAM_STALE' }, staleValue(scope, type));
        return;
      }
      if (cache && cache.sourceId === scope.sourceId && cache.epoch === scope.epoch &&
          cache.generation === scope.generation && cache.type === type) {
        call(callback, null, serve(cache, request));
        return;
      }
      cache = null;
      var op = {
        id: intent,
        active: true,
        callback: callback,
        request: request,
        scope: scope,
        type: type,
        categoryOffset: 0,
        categoryTotal: null,
        titleOffset: 0,
        titleTotal: null,
        partial: false,
        groups: [],
        groupById: Object.create(null),
        rowsByGroup: Object.create(null),
        globalRows: [],
        byId: Object.create(null),
        waiting: false,
        pumping: false
      };
      active = op;
      pump(op);
    }

    function refresh(type, callback) {
      if (TYPES.indexOf(type) < 0) { call(callback, { code: 'XTREAM_TYPE_INVALID' }, null); return; }
      if (!adapter || typeof adapter.refresh !== 'function') {
        call(callback, { code: 'XTREAM_REFRESH_UNAVAILABLE' }, null);
        return;
      }
      if (refreshActive) { call(callback, { code: 'XTREAM_BUSY' }, null); return; }
      var intent = ++refreshSerial;
      if (active) fail(active, 'XTREAM_STALE');
      if (intent !== refreshSerial) { call(callback, { code: 'XTREAM_STALE' }, null); return; }
      var called = false;
      refreshActive = true;
      try {
        adapter.refresh(type, function (result) {
          if (called) return;
          called = true;
          if (intent !== refreshSerial) return;
          refreshActive = false;
          if (result && result.status === 'complete') cache = null;
          call(callback, result && result.status === 'error' ? { code: result.errorCode || 'XTREAM_REFRESH_FAILED' } : null, result);
        });
      } catch (ignore) {
        if (!called) { refreshActive = false; call(callback, { code: 'XTREAM_REFRESH_FAILED' }, null); }
      }
    }

    function clear() {
      var intent = ++serial;
      if (active) fail(active, 'XTREAM_STALE');
      if (intent !== serial) return;
      cache = null;
    }

    return { load: load, refresh: refresh, clear: clear, cancel: clear };
  }

  function integer(value) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value;
  }
  function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }
  function copy(value) {
    var result = {};
    Object.keys(value).forEach(function (key) { result[key] = value[key]; });
    return result;
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-page-bridge'); } catch (streamxTraceIgnored) {} }());
