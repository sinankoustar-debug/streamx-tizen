(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-source-adapter'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamSourceAdapter = factory();
}(this, function () {
  'use strict';
  var TYPES = ['live', 'movies', 'series'];
  var REQUESTS = {
    live: ['get_live_categories', 'get_live_streams'],
    movies: ['get_vod_categories', 'get_vod_streams'],
    series: ['get_series_categories', 'get_series']
  };
  var nextInstance = 1;
  function create(options) {
    options = options || {};
    var credentials = options.credentials || null;
    var transport = options.transport || null;
    var sourceId = validSourceId(options.sourceId) ? options.sourceId : 'xtream-' + nextInstance++;
    var pageSize = validInteger(options.pageSize) && options.pageSize > 0 ?
      Math.min(options.pageSize, 100) : 50;
    var maxRecords = validInteger(options.maxRecords) && options.maxRecords > 0 ?
      Math.min(options.maxRecords, 200000) : 200000;
    var maxLogicalBytes = validInteger(options.maxLogicalBytes) && options.maxLogicalBytes > 0 ?
      Math.min(options.maxLogicalBytes, 134217728) : 67108864;
    var inFlight = 0, generation = 0, refreshOperation = null;
    var scopeBytes = { live: 0, movies: 0, series: 0 };
    var epoch = 0, status = 'idle', ready = false, complete = false;
    var credentialRevision = null;
    var logoutInProgress = false, sourceChangeInProgress = false, invalidationDepth = 0;
    var titles = { live: [], movies: [], series: [] };
    var categories = { live: [], movies: [], series: [] };
    var typeComplete = { live: false, movies: false, series: false };
    var seriesRefs = [], episodeRecords = Object.create(null), episodeRecordBytes = 0, operations = [];
    var episodeSeries = Object.create(null), episodeRequests = Object.create(null), episodeSerial = 0, episodeSeasonCount = 0;

    function validSourceId(value) {
      return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
    }
    function validInteger(value) {
      return typeof value === 'number' && isFinite(value) && Math.floor(value) === value;
    }
    function safeString(value, maxLength) {
      if (typeof value !== 'string' && typeof value !== 'number') return null;
      if (typeof value === 'number' && !isFinite(value)) return null;
      var text;
      try { text = String(value); } catch (ignore) { return null; }
      if (!text || text.length > maxLength) return null;
      return text;
    }
    function safeIdPart(value) {
      try { return encodeURIComponent(value); } catch (ignore) { return null; }
    }
    function field(object, name) {
      try { return object && object[name]; } catch (ignore) { return undefined; }
    }
    function objectValue(value) {
      return !!value && typeof value === 'object' && !Array.isArray(value);
    }
    function call(callback, value) {
      if (typeof callback !== 'function') return;
      try { callback(value); } catch (ignore) {}
    }
    function response(op, resultStatus, values) {
      var result = {
        sourceId: op ? op.sourceId : sourceId,
        epoch: op ? op.epoch : epoch,
        status: resultStatus,
        complete: resultStatus === 'complete',
        generation: generation
      };
      if (values) Object.keys(values).forEach(function (key) { result[key] = values[key]; });
      return result;
    }
    function removeOperation(op) {
      var index = operations.indexOf(op);
      if (index >= 0) operations.splice(index, 1);
    }
    function finish(op, result) {
      if (!op.active || op.epoch !== epoch) return;
      op.active = false;
      removeOperation(op);
      call(op.callback, result);
    }
    function cancelRequests(op) {
      if (!op || !op.requests) return;
      op.requests.slice().forEach(function (request) {
        if (request.settled || !request.handle || typeof request.handle.cancel !== 'function') return;
        try { request.handle.cancel(); } catch (ignore) {}
      });
    }
    function safeTransportError(error) {
      var code = null;
      try { code = error && typeof error.code === 'string' ? error.code : error; } catch (ignore) {}
      return code === 'XTREAM_FETCH_TOO_LARGE' ? code : 'XTREAM_PROVIDER_ERROR';
    }
    function invalidateOtherOperations(except) {
      var stale = operations.filter(function (op) { return op !== except && op.active; });
      stale.forEach(function (op) {
        op.active = false;
        removeOperation(op);
      });
      stale.forEach(cancelRequests);
      stale.forEach(function (op) {
        call(op.callback, response(op, 'stale', { errorCode: 'XTREAM_STALE' }));
      });
    }
    function begin(callback) {
      var op = { epoch: epoch, sourceId: sourceId, active: true, callback: callback, requests: [] };
      operations.push(op);
      return op;
    }
    function invalidate(nextStatus, clear) {
      invalidationDepth += 1;
      try {
        epoch += 1;
        generation += 1;
        refreshOperation = null;
        scopeBytes = { live: 0, movies: 0, series: 0 };
        status = nextStatus;
        ready = false;
        credentialRevision = null;
        complete = false;
        typeComplete = { live: false, movies: false, series: false };
        if (clear) {
          titles = { live: [], movies: [], series: [] };
          categories = { live: [], movies: [], series: [] };
          seriesRefs = [];
          episodeRecords = Object.create(null);
          episodeRecordBytes = 0;
          episodeSeries = Object.create(null);
          episodeRequests = Object.create(null);
          episodeSeasonCount = 0;
        }
        var stale = operations.slice();
        operations = [];
        stale.forEach(function (op) { op.active = false; });
        stale.forEach(cancelRequests);
        stale.forEach(function (op) {
          call(op.callback, response(op, nextStatus, {
            errorCode: nextStatus === 'cancelled' ? 'XTREAM_CANCELLED' : 'XTREAM_STALE'
          }));
        });
      } finally { invalidationDepth -= 1; }
    }
    function sessionMethod(name) {
      try { return credentials && credentials[name]; } catch (ignore) { return null; }
    }
    function readCredentials() {
      var read = sessionMethod('read');
      if (typeof read !== 'function') return null;
      var value;
      try { value = read.call(credentials); } catch (ignore) { return null; }
      if (!objectValue(value)) return null;
      var host = safeString(field(value, 'host'), 4096);
      var user = safeString(field(value, 'user'), 4096);
      var pass = safeString(field(value, 'pass'), 4096);
      if (!host || !user || !pass) return null;
      return { host: host, user: user, pass: pass };
    }
    function request(op, action, params, secret, callback) {
      var called = false;
      var started = false;
      var pendingRequest = { handle: null, settled: false };
      if (!op.requests) op.requests = [];
      op.requests.push(pendingRequest);
      function done(error, data) {
        if (called) return;
        called = true;
        pendingRequest.settled = true;
        if (started) inFlight -= 1;
        var index = op.requests.indexOf(pendingRequest);
        if (index >= 0) op.requests.splice(index, 1);
        if (!op.active || op.epoch !== epoch) return;
        callback(error ? safeTransportError(error) : null, data);
      }
      try {
        if (!op.active || op.epoch !== epoch) return;
        if (inFlight >= 6) { done(true); return; }
        if (!transport || typeof transport.request !== 'function') {
          done(true);
          return;
        }
        started = true;
        inFlight += 1;
        pendingRequest.handle = transport.request(action, params || {}, secret, done) || null;
        if ((!op.active || op.epoch !== epoch) && !pendingRequest.settled &&
            pendingRequest.handle && typeof pendingRequest.handle.cancel === 'function') {
          try { pendingRequest.handle.cancel(); } catch (ignore) {}
        }
      } catch (ignore) { done(true); }
    }
    function addCategory(list, lookup, type, id, name, partial) {
      if (Object.prototype.hasOwnProperty.call(lookup, '$' + id)) {
        partial.value = true;
        return;
      }
      lookup['$' + id] = name;
      list.push({
        id: sourceId + ':' + type + ':category:' + id,
        type: type,
        name: name,
        providerId: id
      });
    }
    function normalizeType(type, categoryData, titleData) {
      var outputCategories = [], outputTitles = [], lookup = Object.create(null);
      var partial = { value: false }, logicalBytes = 0, exceeded = false;
      if (!Array.isArray(categoryData)) { categoryData = []; partial.value = true; }
      if (!Array.isArray(titleData)) { titleData = []; partial.value = true; }
      if (categoryData.length + titleData.length > maxRecords) {
        return { categories: [], titles: [], refs: [], bytes: 0, partial: true, limit: true };
      }
      categoryData.forEach(function (item) {
        if (exceeded) return;
        if (!objectValue(item)) { partial.value = true; return; }
        var id = safeString(field(item, 'category_id'), 256);
        if (id === null) id = safeString(field(item, 'id'), 256);
        var name = safeString(field(item, 'category_name'), 512);
        if (name === null) name = safeString(field(item, 'name'), 512);
        if (id === null || name === null) { partial.value = true; return; }
        logicalBytes += 2 * (sourceId.length + type.length * 2 + id.length * 2 + name.length + 11) + 128;
        if (logicalBytes > maxLogicalBytes) { exceeded = true; return; }
        addCategory(outputCategories, lookup, type, id, name, partial);
      });
      var seen = Object.create(null), refs = [];
      titleData.forEach(function (item) {
        if (exceeded) return;
        if (!objectValue(item)) { partial.value = true; return; }
        var providerId = safeString(field(item, 'stream_id'), 256);
        if (providerId === null) providerId = safeString(field(item, 'series_id'), 256);
        var name = safeString(field(item, 'name'), 1024);
        if (providerId === null) { partial.value = true; return; }
        if (seen['$' + providerId]) { partial.value = true; return; }
        seen['$' + providerId] = true;
        if (name === null) { name = 'Unbenannt'; partial.value = true; }
        var categoryId = safeString(field(item, 'category_id'), 256);
        var groupProviderId = categoryId !== null && Object.prototype.hasOwnProperty.call(lookup, '$' + categoryId) ?
          categoryId : '';
        var group = groupProviderId ? lookup['$' + groupProviderId] : null;
        if (categoryId !== null && !group) partial.value = true;
        if (!group) {
          group = 'Ohne Kategorie';
          if (!lookup.$) {
            addCategory(outputCategories, lookup, type, '', group, partial);
          }
        }
        var id = sourceId + ':' + type + ':' + providerId;
        logicalBytes += 2 * (id.length + sourceId.length + type.length + name.length + group.length) + 128;
        if (logicalBytes > maxLogicalBytes) { exceeded = true; return; }
        outputTitles.push({
          id: id,
          sourceId: sourceId,
          type: type,
          name: name,
          group: group,
          groupId: sourceId + ':' + type + ':category:' + groupProviderId,
          providerId: providerId,
          format: type === 'movies' ? (safeString(field(item, 'container_extension'), 16) || '').toLowerCase() : undefined
        });
        if (type === 'series') refs.push({ id: id, providerId: providerId });
      });
      return { categories: outputCategories, titles: outputTitles, refs: refs, bytes: logicalBytes,
        partial: partial.value, limit: exceeded };
    }
    function startLists(op, secret, callback) {
      var pending = 6, failures = 0, successes = 0, tooLarge = false, payloads = {};
      TYPES.forEach(function (type) {
        REQUESTS[type].forEach(function (action, index) {
          request(op, action, {}, secret, function (error, data) {
            if (error) {
              failures += 1;
              if (error === 'XTREAM_FETCH_TOO_LARGE') tooLarge = true;
            }
            else {
              successes += 1;
              payloads[action] = data;
            }
            pending -= 1;
            if (pending) return;
            if (!op.active || op.epoch !== epoch) return;
            var any = successes > 0, malformed = false, limited = false, existingRecords = 0;
            TYPES.forEach(function (kind) {
              var pair = REQUESTS[kind];
              var hasCategories = Object.prototype.hasOwnProperty.call(payloads, pair[0]);
              var hasTitles = Object.prototype.hasOwnProperty.call(payloads, pair[1]);
              var categoryData = hasCategories ? payloads[pair[0]] : [];
              var titleData = hasTitles ? payloads[pair[1]] : [];
              var normalized = normalizeType(kind, categoryData, titleData);
              var otherBytes = scopeBytes.live + scopeBytes.movies + scopeBytes.series;
              if (normalized.limit || otherBytes + normalized.bytes > maxLogicalBytes ||
                  existingRecords + normalized.titles.length + normalized.categories.length > maxRecords) {
                normalized = { categories: [], titles: [], refs: [], bytes: 0, partial: true, limit: true };
              }
              limited = limited || normalized.limit;
              if (!hasCategories || !hasTitles) normalized.partial = true;
              categories[kind] = normalized.categories;
              titles[kind] = normalized.titles;
              scopeBytes[kind] = normalized.bytes;
              existingRecords += normalized.titles.length + normalized.categories.length;
              if (kind === 'series') seriesRefs = normalized.refs;
              typeComplete[kind] = hasCategories && hasTitles && !normalized.partial;
              malformed = malformed || normalized.partial;
            });
            ready = true;
            complete = TYPES.every(function (kind) { return typeComplete[kind]; });
            status = tooLarge || (!any && (failures || malformed)) ? 'error' :
              (complete ? 'complete' : 'partial');
            callback({
              status: status,
              complete: complete,
              errorCode: tooLarge ? 'XTREAM_FETCH_TOO_LARGE' :
                (limited ? 'XTREAM_LIMIT_EXCEEDED' : (status === 'error' ? 'XTREAM_PROVIDER_ERROR' :
                (status === 'partial' ? 'XTREAM_RESPONSE_PARTIAL' : undefined))),
              counts: { live: titles.live.length, movies: titles.movies.length, series: titles.series.length },
              failedRequests: failures,
              successfulRequests: successes
            });
          });
        });
      });
    }
    function connect(callback) {
      if (logoutInProgress) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_LOGOUT_IN_PROGRESS' }));
        return;
      }
      if (sourceChangeInProgress) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_SOURCE_CHANGE_IN_PROGRESS' }));
        return;
      }
      if (invalidationDepth) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_TRANSITION_IN_PROGRESS' }));
        return;
      }
      invalidate('stale', true);
      status = 'loading';
      var op = begin(callback), secret = readCredentials();
      try {
        credentialRevision = credentials && typeof credentials.revision === 'function' ? credentials.revision() : null;
      } catch (ignore) { credentialRevision = null; }
      if (!secret) {
        status = 'error';
        finish(op, response(op, 'error', { errorCode: 'CREDENTIAL_INVALID' }));
        return;
      }
      request(op, '', {}, secret, function (error, data) {
        if (error) {
          status = 'error';
          finish(op, response(op, 'error', { errorCode: safeTransportError(error) }));
          return;
        }
        if (!objectValue(data)) {
          status = 'error';
          finish(op, response(op, 'error', { errorCode: 'XTREAM_RESPONSE_INVALID' }));
          return;
        }
        var info = field(data, 'user_info');
        if (objectValue(info) && (field(info, 'auth') === 0 || field(info, 'auth') === '0')) {
          status = 'error';
          finish(op, response(op, 'error', { errorCode: 'XTREAM_AUTH_FAILED' }));
          return;
        }
        startLists(op, secret, function (result) {
          finish(op, response(op, result.status, result));
        });
      });
    }
    function selectType(type) {
      return TYPES.indexOf(type) >= 0 ? type : null;
    }
    function page(array, optionsValue, isComplete, op) {
      var offset = optionsValue && validInteger(optionsValue.offset) && optionsValue.offset >= 0 ?
        optionsValue.offset : 0;
      var requested = optionsValue && validInteger(optionsValue.limit) && optionsValue.limit > 0 ?
        Math.min(optionsValue.limit, pageSize) : pageSize;
      var items = array.slice(offset, offset + requested).map(function (item) {
        var copy = {};
        Object.keys(item).forEach(function (key) { copy[key] = item[key]; });
        return copy;
      });
      return response(op, isComplete ? 'complete' : 'partial', {
        items: items,
        total: array.length,
        offset: offset,
        limit: requested,
        hasMore: offset + items.length < array.length,
        complete: isComplete
      });
    }
    function listCategories(type, pageOptions, callback) {
      type = selectType(type);
      if (!type) { call(callback, response(null, 'error', { errorCode: 'XTREAM_TYPE_INVALID' })); return; }
      if (!ready || status === 'error') {
        call(callback, response(null, 'error', { errorCode: ready ? 'XTREAM_DATA_UNAVAILABLE' : 'XTREAM_NOT_CONNECTED' }));
        return;
      }
      call(callback, page(categories[type], pageOptions, typeComplete[type]));
    }
    function listTitles(type, pageOptions, callback) {
      type = selectType(type);
      if (!type) { call(callback, response(null, 'error', { errorCode: 'XTREAM_TYPE_INVALID' })); return; }
      if (!ready || status === 'error') {
        call(callback, response(null, 'error', { errorCode: ready ? 'XTREAM_DATA_UNAVAILABLE' : 'XTREAM_NOT_CONNECTED' }));
        return;
      }
      call(callback, page(titles[type], pageOptions, typeComplete[type]));
    }
    function refresh(type, callback) {
      type = selectType(type);
      if (!type) { call(callback, response(null, 'error', { errorCode: 'XTREAM_TYPE_INVALID' })); return; }
      if (!ready || status === 'error') {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_NOT_CONNECTED' }));
        return;
      }
      if (refreshOperation || inFlight > 4 || invalidationDepth || logoutInProgress || sourceChangeInProgress) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_BUSY' }));
        return;
      }
      var secret = readCredentials();
      if (!secret) { call(callback, response(null, 'error', { errorCode: 'CREDENTIAL_INVALID' })); return; }
      var op = begin(callback), received = {}, remaining = 2, pair = REQUESTS[type];
      refreshOperation = op;
      function fail(code) {
        if (refreshOperation !== op || !op.active) return;
        refreshOperation = null;
        finish(op, response(op, 'error', { errorCode: code, scope: type }));
        cancelRequests(op);
      }
      pair.forEach(function (action) {
        if (!op.active) return;
        request(op, action, {}, secret, function (error, data) {
          if (error) { fail(safeTransportError(error)); return; }
          if (!Array.isArray(data)) { fail('XTREAM_RESPONSE_INVALID'); return; }
          if (data.length > maxRecords) { fail('XTREAM_LIMIT_EXCEEDED'); return; }
          received[action] = data;
          remaining -= 1;
          if (remaining) return;
          try {
            var candidate = normalizeType(type, received[pair[0]], received[pair[1]]);
            var existingRecords = TYPES.reduce(function (sum, kind) {
              return sum + titles[kind].length + categories[kind].length;
            }, 0);
            var existingBytes = scopeBytes.live + scopeBytes.movies + scopeBytes.series;
            if (candidate.limit || existingRecords + candidate.titles.length + candidate.categories.length > maxRecords ||
                existingBytes + candidate.bytes > maxLogicalBytes) {
              fail('XTREAM_LIMIT_EXCEEDED'); return;
            }
            if (candidate.partial) { fail('XTREAM_RESPONSE_PARTIAL'); return; }
            invalidateOtherOperations(op);
            categories[type] = candidate.categories;
            titles[type] = candidate.titles;
            scopeBytes[type] = candidate.bytes;
            if (type === 'series') seriesRefs = candidate.refs;
            episodeRecords = Object.create(null);
            episodeRecordBytes = 0;
            episodeSeries = Object.create(null);
            episodeRequests = Object.create(null);
            episodeSeasonCount = 0;
            typeComplete[type] = true;
            complete = TYPES.every(function (kind) { return typeComplete[kind]; });
            status = complete ? 'complete' : 'partial';
            generation += 1;
            refreshOperation = null;
            finish(op, response(op, 'complete', { scope: type }));
          } catch (ignore) { fail('XTREAM_RESPONSE_INVALID'); }
        });
      });
    }
    function cancelRefresh() {
      var op = refreshOperation;
      if (!op) return false;
      refreshOperation = null;
      finish(op, response(op, 'cancelled', { errorCode: 'XTREAM_CANCELLED' }));
      cancelRequests(op);
      return true;
    }
    function search(query, pageOptions, callback) {
      var text = safeString(query, 512), scopes = pageOptions && pageOptions.types;
      if (text === null || !text.trim()) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_QUERY_EMPTY' }));
        return;
      }
      if (!ready || status === 'error') {
        call(callback, response(null, 'error', { errorCode: ready ? 'XTREAM_DATA_UNAVAILABLE' : 'XTREAM_NOT_CONNECTED' }));
        return;
      }
      if (!Array.isArray(scopes)) scopes = TYPES;
      var selected = [], invalid = false;
      scopes.forEach(function (type) {
        type = selectType(type);
        if (!type) { invalid = true; return; }
        if (selected.indexOf(type) < 0) selected.push(type);
      });
      if (!selected.length || invalid) {
        call(callback, response(null, 'error', { errorCode: 'XTREAM_TYPE_INVALID' }));
        return;
      }
      if (pageOptions && pageOptions.generation !== undefined && pageOptions.generation !== generation) {
        call(callback, response(null, 'stale', { errorCode: 'XTREAM_STALE' }));
        return;
      }
      var offset = pageOptions && validInteger(pageOptions.offset) && pageOptions.offset >= 0 ? pageOptions.offset : 0;
      var limit = pageOptions && validInteger(pageOptions.limit) && pageOptions.limit > 0 ?
        Math.min(pageOptions.limit, pageSize) : pageSize;
      var matches = [], count = 0, lower = text.toLowerCase(), completeness = {};
      selected.forEach(function (type) {
        completeness[type] = typeComplete[type];
        titles[type].forEach(function (item) {
          if (item.name.toLowerCase().indexOf(lower) < 0) return;
          if (count >= offset && matches.length < limit) {
            matches.push({ id: item.id, sourceId: item.sourceId, type: item.type, name: item.name,
              group: item.group, groupId: item.groupId });
          }
          count += 1;
        });
      });
      var allComplete = selected.every(function (type) { return typeComplete[type]; });
      call(callback, response(null, allComplete ? 'complete' : 'partial', {
        items: matches, total: count, offset: offset, limit: limit,
        hasMore: offset + matches.length < count, scopeComplete: completeness
      }));
    }
    function listEpisodes(seriesId, callback) {
      if (!ready || !typeComplete.series || status === 'error') {
        call(callback, response(null, ready ? 'partial' : 'error', {
          errorCode: !ready ? 'XTREAM_NOT_CONNECTED' :
            (status === 'error' ? 'XTREAM_DATA_UNAVAILABLE' : 'XTREAM_SOURCE_INCOMPLETE')
        }));
        return;
      }
      var ref = null;
      seriesRefs.some(function (item) { if (item.id === seriesId) { ref = item; return true; } return false; });
      if (!ref) { call(callback, response(null, 'error', { errorCode: 'XTREAM_SERIES_NOT_FOUND' })); return; }
      var op = begin(callback), secret = readCredentials(), episodeGeneration = generation;
      var seriesKey = '$' + seriesId, requestId = ++episodeSerial;
      episodeRequests[seriesKey] = requestId;
      if (!secret) {
        finish(op, response(op, 'error', { errorCode: 'CREDENTIAL_INVALID' }));
        return;
      }
      request(op, 'get_series_info', { series_id: ref.providerId }, secret, function (error, data) {
        if (episodeGeneration !== generation || episodeRequests[seriesKey] !== requestId) {
          finish(op, response(op, 'stale', { errorCode: 'XTREAM_STALE' }));
          return;
        }
        if (error) {
          finish(op, response(op, 'error', { errorCode: safeTransportError(error) }));
          return;
        }
        var episodesObject = field(data, 'episodes');
        if (!objectValue(episodesObject)) {
          finish(op, response(op, 'error', { errorCode: 'XTREAM_RESPONSE_INVALID' }));
          return;
        }
        var episodes = [], seasons = [], records = Object.create(null), partial = false, limited = false, recordBytes = 0;
        Object.keys(episodesObject).forEach(function (season) {
          var list = field(episodesObject, season);
          if (!Array.isArray(list) || safeString(season, 256) === null) { partial = true; return; }
          var safeSeriesId = safeIdPart(ref.providerId), safeSeason = safeIdPart(season);
          if (safeSeriesId === null || safeSeason === null || seasons.length + episodes.length >= maxRecords) {
            partial = true; limited = seasons.length + episodes.length >= maxRecords; return;
          }
          var seasonId = sourceId + ':season:' + safeSeriesId + ':' + safeSeason;
          var seasonCost = 128 + 2 * (seasonId.length + season.length);
          if (recordBytes + seasonCost > maxLogicalBytes) { partial = true; limited = true; return; }
          recordBytes += seasonCost;
          seasons.push({ id: seasonId, seriesId: ref.id, name: 'Staffel ' + season });
          list.forEach(function (episode) {
            if (episodes.length + seasons.length >= maxRecords) { partial = true; limited = true; return; }
            if (!objectValue(episode)) { partial = true; return; }
            var id = safeString(field(episode, 'id'), 256);
            if (id === null) { partial = true; return; }
            var name = safeString(field(episode, 'title'), 1024);
            if (name === null) name = safeString(field(field(episode, 'info'), 'name'), 1024);
            if (name === null) { name = 'Episode ' + id; partial = true; }
            var safeEpisodeId = safeIdPart(id);
            if (safeSeriesId === null || safeSeason === null || safeEpisodeId === null) {
              partial = true;
              return;
            }
            var episodeStableId = sourceId + ':episode:' + safeSeriesId + ':' + safeSeason + ':' + safeEpisodeId;
            if (Object.prototype.hasOwnProperty.call(records, '$' + episodeStableId)) {
              partial = true;
              return;
            }
            var cost = 256 + 2 * (episodeStableId.length + id.length + name.length + season.length);
            if (recordBytes + cost > maxLogicalBytes) {
              partial = true;
              limited = true;
              return;
            }
            records['$' + episodeStableId] = {
              stableId: episodeStableId,
              providerId: id,
              format: (safeString(field(episode, 'container_extension'), 16) || '').toLowerCase(),
              seriesId: ref.id,
              season: season
            };
            episodes.push({
              id: episodeStableId,
              sourceId: sourceId,
              type: 'episode',
              seriesId: ref.id,
              seasonId: seasonId,
              name: name,
              group: 'Staffel ' + season
            });
            recordBytes += cost;
          });
        });
        var old = episodeSeries[seriesKey], recordCount = Object.keys(episodeRecords).length;
        if (!partial && (recordCount + episodeSeasonCount + Object.keys(records).length + seasons.length > maxRecords ||
            episodeRecordBytes + recordBytes > maxLogicalBytes)) {
          partial = true;
          limited = true;
        }
        if (!partial && op.active && episodeGeneration === generation) {
          if (old) old.keys.forEach(function (key) { delete episodeRecords[key]; });
          Object.keys(records).forEach(function (key) { episodeRecords[key] = records[key]; });
          episodeRecordBytes += recordBytes - (old ? old.bytes : 0);
          episodeSeasonCount += seasons.length - (old ? old.seasons : 0);
          episodeSeries[seriesKey] = { keys: Object.keys(records), bytes: recordBytes, seasons: seasons.length };
        }
        finish(op, response(op, partial ? 'partial' : 'complete', {
          items: episodes,
          seasons: seasons,
          total: episodes.length,
          complete: !partial,
          errorCode: partial ? (limited ? 'XTREAM_LIMIT_EXCEEDED' : 'XTREAM_RESPONSE_PARTIAL') : undefined
        }));
      });
    }
    function lookupPlay(ref, callback) {
      var state = snapshot(), record = null, result;
      function complete(error, value) {
        if (typeof callback !== 'function') return;
        try { callback(error, value); } catch (ignore) {}
      }
      if (!ref || !state.ready || state.status === 'error' ||
          ref.sourceId !== sourceId || ref.epoch !== epoch || ref.generation !== generation ||
          typeof ref.stableId !== 'string') {
        complete({ code: 'XTREAM_PLAY_STALE' });
        return;
      }
      if (ref.type === 'live' || ref.type === 'movies') {
        if (!typeComplete[ref.type]) {
          complete({ code: 'XTREAM_PLAY_INCOMPLETE' });
          return;
        }
        titles[ref.type].some(function (item) {
          if (item.id === ref.stableId) { record = item; return true; }
          return false;
        });
        if (!record || !/^[A-Za-z0-9_-]{1,256}$/.test(record.providerId)) {
          complete({ code: 'XTREAM_PLAY_NOT_FOUND' });
          return;
        }
        result = { providerId: record.providerId, format: ref.type === 'live' ? 'ts' : record.format };
      } else if (ref.type === 'episode') {
        record = episodeRecords['$' + ref.stableId] || null;
        if (!record || ref.seriesId !== record.seriesId ||
            !/^[A-Za-z0-9_-]{1,256}$/.test(record.providerId)) {
          complete({ code: 'XTREAM_PLAY_NOT_FOUND' });
          return;
        }
        result = { providerId: record.providerId, format: record.format, seriesId: record.seriesId };
      } else {
        complete({ code: 'XTREAM_PLAY_NOT_FOUND' });
        return;
      }
      result.sourceId = sourceId;
      result.epoch = epoch;
      result.generation = generation;
      result.type = ref.type;
      result.stableId = ref.stableId;
      complete(null, result);
    }
    function setSource(nextSourceId) {
      if (!validSourceId(nextSourceId) || logoutInProgress || sourceChangeInProgress || invalidationDepth) return false;
      sourceChangeInProgress = true;
      invalidate('stale', true);
      sourceId = nextSourceId;
      status = 'idle';
      sourceChangeInProgress = false;
      return true;
    }
    function cancel() {
      if (invalidationDepth) return;
      invalidate('cancelled', true);
    }
    function logout(callback) {
      if (logoutInProgress || invalidationDepth) {
        call(callback, response(null, 'error', { errorCode: 'CREDENTIAL_BUSY' }));
        return;
      }
      logoutInProgress = true;
      invalidate('cancelled', true);
      var logoutMethod = sessionMethod('logout');
      if (typeof logoutMethod !== 'function') {
        logoutInProgress = false;
        call(callback, response(null, 'error', { errorCode: 'CREDENTIAL_SESSION_UNAVAILABLE' }));
        return;
      }
      try {
        logoutMethod.call(credentials, function (error) {
          logoutInProgress = false;
          call(callback, response(null, error ? 'error' : 'cancelled', {
            loggedOut: !error,
            errorCode: error ? (error === 'CREDENTIAL_DELETE_UNCONFIRMED' ?
              'CREDENTIAL_DELETE_UNCONFIRMED' : 'CREDENTIAL_FAILED') : undefined
          }));
        });
      } catch (ignore) {
        logoutInProgress = false;
        call(callback, response(null, 'error', { errorCode: 'CREDENTIAL_FAILED' }));
      }
    }
    function snapshot() {
      return {
        sourceId: sourceId,
        epoch: epoch,
        generation: generation,
        credentialRevision: credentialRevision,
        status: status,
        ready: ready,
        complete: complete,
        counts: { live: titles.live.length, movies: titles.movies.length, series: titles.series.length }
      };
    }
    return {
      connect: connect,
      listCategories: listCategories,
      listTitles: listTitles,
      search: search,
      refresh: refresh,
      cancelRefresh: cancelRefresh,
      listEpisodes: listEpisodes,
      setSource: setSource,
      cancel: cancel,
      logout: logout,
      snapshot: snapshot,
      lookupPlay: lookupPlay
    };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-source-adapter'); } catch (streamxTraceIgnored) {} }());
