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
    var epoch = 0, status = 'idle', ready = false, complete = false;
    var logoutInProgress = false, sourceChangeInProgress = false, invalidationDepth = 0;
    var titles = { live: [], movies: [], series: [] };
    var categories = { live: [], movies: [], series: [] };
    var typeComplete = { live: false, movies: false, series: false };
    var seriesRefs = [], operations = [];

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
        complete: resultStatus === 'complete'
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
    function begin(callback) {
      var op = { epoch: epoch, sourceId: sourceId, active: true, callback: callback };
      operations.push(op);
      return op;
    }
    function invalidate(nextStatus, clear) {
      invalidationDepth += 1;
      try {
        epoch += 1;
        status = nextStatus;
        ready = false;
        complete = false;
        typeComplete = { live: false, movies: false, series: false };
        if (clear) {
          titles = { live: [], movies: [], series: [] };
          categories = { live: [], movies: [], series: [] };
          seriesRefs = [];
        }
        var stale = operations.slice();
        operations = [];
        stale.forEach(function (op) {
          if (!op.active) return;
          op.active = false;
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
      function done(error, data) {
        if (called) return;
        called = true;
        if (!op.active || op.epoch !== epoch) return;
        callback(error ? 'XTREAM_PROVIDER_ERROR' : null, data);
      }
      try {
        if (!transport || typeof transport.request !== 'function') {
          done(true);
          return;
        }
        transport.request(action, params || {}, secret, done);
      } catch (ignore) { done(true); }
    }
    function categoryName(list, id) {
      var i;
      for (i = 0; i < list.length; i += 1) {
        if (list[i].providerId === id) return list[i].name;
      }
      return null;
    }
    function addCategory(list, type, id, name, partial) {
      var i;
      for (i = 0; i < list.length; i += 1) {
        if (list[i].providerId === id) {
          partial.value = true;
          return;
        }
      }
      list.push({
        id: sourceId + ':' + type + ':category:' + id,
        type: type,
        name: name,
        providerId: id
      });
    }
    function normalizeType(type, categoryData, titleData) {
      var outputCategories = [], outputTitles = [], partial = { value: false };
      if (!Array.isArray(categoryData)) { categoryData = []; partial.value = true; }
      if (!Array.isArray(titleData)) { titleData = []; partial.value = true; }
      categoryData.forEach(function (item) {
        if (!objectValue(item)) { partial.value = true; return; }
        var id = safeString(field(item, 'category_id'), 256);
        if (id === null) id = safeString(field(item, 'id'), 256);
        var name = safeString(field(item, 'category_name'), 512);
        if (name === null) name = safeString(field(item, 'name'), 512);
        if (id === null || name === null) { partial.value = true; return; }
        addCategory(outputCategories, type, id, name, partial);
      });
      var seen = [];
      titleData.forEach(function (item) {
        if (!objectValue(item)) { partial.value = true; return; }
        var providerId = safeString(field(item, 'stream_id'), 256);
        if (providerId === null) providerId = safeString(field(item, 'series_id'), 256);
        var name = safeString(field(item, 'name'), 1024);
        if (providerId === null) { partial.value = true; return; }
        if (seen.indexOf(providerId) >= 0) { partial.value = true; return; }
        seen.push(providerId);
        if (name === null) { name = 'Unbenannt'; partial.value = true; }
        var categoryId = safeString(field(item, 'category_id'), 256);
        var group = categoryId === null ? null : categoryName(outputCategories, categoryId);
        if (categoryId !== null && !group) partial.value = true;
        if (!group) {
          group = 'Ohne Kategorie';
          if (!categoryName(outputCategories, '')) {
            addCategory(outputCategories, type, '', group, partial);
          }
        }
        var id = sourceId + ':' + type + ':' + providerId;
        outputTitles.push({
          id: id,
          sourceId: sourceId,
          type: type,
          name: name,
          group: group
        });
        if (type === 'series') seriesRefs.push({ id: id, providerId: providerId });
      });
      return { categories: outputCategories, titles: outputTitles, partial: partial.value };
    }
    function startLists(op, secret, callback) {
      var pending = 6, failures = 0, successes = 0, payloads = {};
      TYPES.forEach(function (type) {
        REQUESTS[type].forEach(function (action, index) {
          request(op, action, {}, secret, function (error, data) {
            if (error) failures += 1;
            else {
              successes += 1;
              payloads[action] = data;
            }
            pending -= 1;
            if (pending) return;
            if (!op.active || op.epoch !== epoch) return;
            var any = successes > 0, malformed = false;
            TYPES.forEach(function (kind) {
              var pair = REQUESTS[kind];
              var hasCategories = Object.prototype.hasOwnProperty.call(payloads, pair[0]);
              var hasTitles = Object.prototype.hasOwnProperty.call(payloads, pair[1]);
              var categoryData = hasCategories ? payloads[pair[0]] : [];
              var titleData = hasTitles ? payloads[pair[1]] : [];
              var normalized = normalizeType(kind, categoryData, titleData);
              if (!hasCategories || !hasTitles) normalized.partial = true;
              categories[kind] = normalized.categories;
              titles[kind] = normalized.titles;
              typeComplete[kind] = hasCategories && hasTitles && !normalized.partial;
              malformed = malformed || normalized.partial;
            });
            ready = true;
            complete = TYPES.every(function (kind) { return typeComplete[kind]; });
            status = !any && (failures || malformed) ? 'error' :
              (complete ? 'complete' : 'partial');
            callback({
              status: status,
              complete: complete,
              errorCode: status === 'error' ? 'XTREAM_PROVIDER_ERROR' :
                (status === 'partial' ? 'XTREAM_RESPONSE_PARTIAL' : undefined),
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
      if (!secret) {
        status = 'error';
        finish(op, response(op, 'error', { errorCode: 'CREDENTIAL_INVALID' }));
        return;
      }
      request(op, '', {}, secret, function (error, data) {
        if (error) {
          status = 'error';
          finish(op, response(op, 'error', { errorCode: 'XTREAM_PROVIDER_ERROR' }));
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
      var matches = [], lower = text.toLowerCase();
      selected.forEach(function (type) {
        titles[type].forEach(function (item) {
          if (item.name.toLowerCase().indexOf(lower) >= 0) matches.push(item);
        });
      });
      var allComplete = selected.every(function (type) { return typeComplete[type]; });
      call(callback, page(matches, pageOptions, allComplete));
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
      var op = begin(callback), secret = readCredentials();
      if (!secret) {
        finish(op, response(op, 'error', { errorCode: 'CREDENTIAL_INVALID' }));
        return;
      }
      request(op, 'get_series_info', { series_id: ref.providerId }, secret, function (error, data) {
        if (error) {
          finish(op, response(op, 'error', { errorCode: 'XTREAM_PROVIDER_ERROR' }));
          return;
        }
        var episodesObject = field(data, 'episodes');
        if (!objectValue(episodesObject)) {
          finish(op, response(op, 'error', { errorCode: 'XTREAM_RESPONSE_INVALID' }));
          return;
        }
        var episodes = [], partial = false;
        Object.keys(episodesObject).forEach(function (season) {
          var list = field(episodesObject, season);
          if (!Array.isArray(list)) { partial = true; return; }
          list.forEach(function (episode) {
            if (!objectValue(episode)) { partial = true; return; }
            var id = safeString(field(episode, 'id'), 256);
            if (id === null) { partial = true; return; }
            var name = safeString(field(episode, 'title'), 1024);
            if (name === null) name = safeString(field(field(episode, 'info'), 'name'), 1024);
            if (name === null) { name = 'Episode ' + id; partial = true; }
            var safeSeriesId = safeIdPart(ref.providerId);
            var safeSeason = safeIdPart(season);
            var safeEpisodeId = safeIdPart(id);
            if (safeSeriesId === null || safeSeason === null || safeEpisodeId === null) {
              partial = true;
              return;
            }
            episodes.push({
              id: sourceId + ':episode:' + safeSeriesId + ':' + safeSeason + ':' + safeEpisodeId,
              sourceId: sourceId,
              type: 'episode',
              seriesId: ref.id,
              name: name,
              group: 'Staffel ' + season
            });
          });
        });
        finish(op, response(op, partial ? 'partial' : 'complete', {
          items: episodes,
          total: episodes.length,
          complete: !partial,
          errorCode: partial ? 'XTREAM_RESPONSE_PARTIAL' : undefined
        }));
      });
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
      listEpisodes: listEpisodes,
      setSource: setSource,
      cancel: cancel,
      logout: logout,
      snapshot: snapshot
    };
  }
  return { create: create };
}));
